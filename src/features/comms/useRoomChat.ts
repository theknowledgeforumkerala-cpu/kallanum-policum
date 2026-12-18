import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { localDb } from '@/features/localRecords/localDb';
import type { ChatMessage } from '@/lib/types/game';

interface UseRoomChatOptions {
  roomId?: string;
  currentMemberId: string;
  currentMemberName: string;
  currentMemberAvatar: string;
  isOpen: boolean;
}

export function computeUnreadFromMessages(
  messages: ChatMessage[],
  currentMemberId: string,
  lastReadAt: string | null,
  lastReadMessageId: string | null
): number {
  const others = messages.filter((m) => m.memberId !== currentMemberId);
  if (others.length === 0) return 0;
  if (!lastReadAt && !lastReadMessageId) return others.length;

  let startIdx = 0;
  if (lastReadMessageId) {
    const foundIdx = messages.findIndex((m) => m.id === lastReadMessageId);
    if (foundIdx >= 0) startIdx = foundIdx + 1;
  }

  let count = 0;
  for (let i = startIdx; i < messages.length; i++) {
    const m = messages[i];
    if (m.memberId === currentMemberId) continue;
    if (lastReadMessageId && startIdx > 0) {
      count += 1;
    } else if (lastReadAt && m.createdAt > lastReadAt) {
      count += 1;
    }
  }
  return count;
}

export function useRoomChat({
  roomId,
  currentMemberId,
  currentMemberName,
  currentMemberAvatar,
  isOpen,
}: UseRoomChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasNewMessage, setHasNewMessage] = useState(false);
  const isOpenRef = useRef(isOpen);
  const countedIdsRef = useRef<Set<string>>(new Set());

  const persistMarkAsRead = useCallback(
    (targetRoomId: string, list: ChatMessage[]) => {
      const latest = list[list.length - 1];
      void localDb.saveChatReadState({
        roomId: targetRoomId,
        lastReadMessageId: latest?.id ?? null,
        lastReadAt: latest?.createdAt ?? new Date().toISOString(),
      });
    },
    []
  );

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setUnreadCount(0);
      setHasNewMessage(false);
      if (roomId) {
        persistMarkAsRead(roomId, messages);
      }
    }
  }, [isOpen, messages, persistMarkAsRead, roomId]);

  const appendMessage = useCallback(
    (msg: ChatMessage) => {
      let isDuplicate = false;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) {
          isDuplicate = true;
          return prev;
        }
        return [...prev, msg].slice(-150);
      });
      if (isDuplicate || countedIdsRef.current.has(msg.id)) return;
      countedIdsRef.current.add(msg.id);

      if (msg.memberId === currentMemberId) return;

      if (isOpenRef.current) {
        if (roomId) {
          void localDb.saveChatReadState({
            roomId,
            lastReadMessageId: msg.id,
            lastReadAt: msg.createdAt,
          });
        }
      } else {
        setUnreadCount((c) => c + 1);
        setHasNewMessage(true);
      }
    },
    [currentMemberId, roomId]
  );

  useEffect(() => {
    countedIdsRef.current.clear();
    if (!roomId) {
      setMessages([]);
      setUnreadCount(0);
      setHasNewMessage(false);
      return;
    }
    setMessages([]);
    setUnreadCount(0);
    setHasNewMessage(false);
    let supabase;
    try {
      supabase = getSupabaseClient();
    } catch {
      return;
    }

    let cancelled = false;

    // Load persisted read state + recent room chat history
    Promise.all([
      localDb.getChatReadState(roomId),
      supabase
        .from('chat_messages')
        .select('id, room_id, member_id, sender_name, sender_avatar, message_text, created_at')
        .eq('room_id', roomId)
        .order('created_at', { ascending: true })
        .limit(80),
    ]).then(([readState, { data }]) => {
      if (cancelled || !data) return;
      const loaded: ChatMessage[] = data.map((row) => ({
        id: row.id,
        roomId: row.room_id,
        memberId: row.member_id,
        senderName: row.sender_name,
        senderAvatar: row.sender_avatar,
        text: row.message_text,
        createdAt: row.created_at,
      }));
      for (const m of loaded) countedIdsRef.current.add(m.id);
      setMessages(loaded);

      if (isOpenRef.current) {
        persistMarkAsRead(roomId, loaded);
        setUnreadCount(0);
        setHasNewMessage(false);
      } else {
        const unread = computeUnreadFromMessages(
          loaded,
          currentMemberId,
          readState?.lastReadAt ?? null,
          readState?.lastReadMessageId ?? null
        );
        setUnreadCount(unread);
        setHasNewMessage(unread > 0);
      }
    });

    // Subscribe to real-time inserts
    const channel = supabase
      .channel(`room-chat:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string;
            room_id: string;
            member_id: string;
            sender_name: string;
            sender_avatar: string;
            message_text: string;
            created_at: string;
          };
          appendMessage({
            id: row.id,
            roomId: row.room_id,
            memberId: row.member_id,
            senderName: row.sender_name,
            senderAvatar: row.sender_avatar,
            text: row.message_text,
            createdAt: row.created_at,
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [appendMessage, roomId]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim().slice(0, 500);
      if (!text) return;

      const msgId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const optimistic: ChatMessage = {
        id: msgId,
        roomId: roomId ?? 'local-room',
        memberId: currentMemberId,
        senderName: currentMemberName,
        senderAvatar: currentMemberAvatar,
        text,
        createdAt: new Date().toISOString(),
      };

      appendMessage(optimistic);

      if (!roomId) return;
      try {
        const supabase = getSupabaseClient();
        await supabase.from('chat_messages').insert({
          id: msgId,
          room_id: roomId,
          member_id: currentMemberId,
          sender_name: currentMemberName,
          sender_avatar: currentMemberAvatar,
          message_text: text,
        });
      } catch {
        // Local optimistic message remains visible in offline/demo mode
      }
    },
    [appendMessage, currentMemberAvatar, currentMemberId, currentMemberName, roomId]
  );

  const markAllRead = useCallback(() => {
    setUnreadCount(0);
    setHasNewMessage(false);
  }, []);

  return {
    messages,
    unreadCount,
    hasNewMessage,
    sendMessage,
    markAllRead,
  };
}
