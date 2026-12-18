import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomSnapshot } from '@/lib/transport/types';
import type { RoomMember } from '@/lib/types/game';
import {
  localDb,
  type ActivityEventKind,
  type ActivityNotificationRecord,
} from '@/features/localRecords/localDb';

export function useActivityNotifications(snapshot: RoomSnapshot | null, currentMemberId: string | null) {
  const [history, setHistory] = useState<ActivityNotificationRecord[]>([]);
  const [toasts, setToasts] = useState<ActivityNotificationRecord[]>([]);
  const prevRoomCodeRef = useRef<string | null>(null);
  const prevMembersRef = useRef<Map<string, RoomMember>>(new Map());
  const prevHostIdRef = useRef<string | null>(null);
  const prevClosedRef = useRef<boolean>(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRoomRef = useRef<boolean>(false);

  // Load persisted history on room change without replaying old notifications as toasts
  useEffect(() => {
    const code = snapshot?.roomCode ?? null;
    if (prevRoomCodeRef.current === code) return;
    prevRoomCodeRef.current = code;
    prevMembersRef.current = new Map();
    prevHostIdRef.current = null;
    prevClosedRef.current = false;
    initializedRoomRef.current = false;
    setToasts([]);

    if (!code) {
      setHistory([]);
      return;
    }

    let cancelled = false;
    void localDb.getActivityNotifications(code).then((items) => {
      if (cancelled) return;
      for (const item of items) {
        seenIdsRef.current.add(item.id);
      }
      setHistory(items);
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot?.roomCode]);

  const pushActivity = useCallback(
    (id: string, kind: ActivityEventKind, message: string, roomCode: string) => {
      if (seenIdsRef.current.has(id)) return;
      seenIdsRef.current.add(id);

      const record: ActivityNotificationRecord = {
        id,
        roomCode,
        kind,
        message,
        createdAt: new Date().toISOString(),
        seen: true,
      };

      setHistory((prev) => [record, ...prev.filter((p) => p.id !== id)].slice(0, 30));
      setToasts((prev) => [record, ...prev].slice(0, 3));
      void localDb.saveActivityNotification(record);

      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  useEffect(() => {
    if (!snapshot) return;
    const code = snapshot.roomCode;

    // First snapshot after mount/refresh establishes baseline so we never replay old events
    if (!initializedRoomRef.current) {
      initializedRoomRef.current = true;
      prevMembersRef.current = new Map(snapshot.members.map((m) => [m.id, m]));
      prevHostIdRef.current = snapshot.hostMemberId;
      prevClosedRef.current = Boolean(snapshot.isRoomClosed);
      return;
    }

    const prevMembers = prevMembersRef.current;
    const nextMembers = new Map(snapshot.members.map((m) => [m.id, m]));

    for (const m of snapshot.members) {
      const prev = prevMembers.get(m.id);
      if (!prev) {
        if (m.id !== currentMemberId) {
          pushActivity(`${code}:join:${m.id}`, 'player_joined', `${m.displayName} joined the room`, code);
        }
        continue;
      }

      if (m.id === currentMemberId) continue;

      // Status transitions (ignoring heartbeats / unstable jitter)
      if (
        prev.connectionStatus !== 'removed_due_to_disconnect' &&
        m.connectionStatus === 'removed_due_to_disconnect'
      ) {
        pushActivity(
          `${code}:left:${m.id}:${m.removedAt ?? ''}`,
          'player_left',
          `${m.displayName} left the room`,
          code
        );
      } else if (prev.connectionStatus === 'connected' && m.connectionStatus === 'reconnecting') {
        pushActivity(
          `${code}:reconnecting:${m.id}:${m.disconnectedAt ?? ''}`,
          'player_reconnecting',
          `${m.displayName} is reconnecting`,
          code
        );
      } else if (prev.connectionStatus === 'connected' && m.connectionStatus === 'disconnected') {
        pushActivity(
          `${code}:disconnected:${m.id}:${m.disconnectedAt ?? ''}`,
          'player_disconnected',
          `${m.displayName} disconnected`,
          code
        );
      } else if (
        (prev.connectionStatus === 'disconnected' || prev.connectionStatus === 'reconnecting') &&
        m.connectionStatus === 'connected'
      ) {
        pushActivity(
          `${code}:reconnected:${m.id}:${m.lastHeartbeatAt}`,
          'player_reconnected',
          `${m.displayName} reconnected`,
          code
        );
      }
    }

    if (
      prevHostIdRef.current &&
      snapshot.hostMemberId &&
      prevHostIdRef.current !== snapshot.hostMemberId
    ) {
      const newHost = nextMembers.get(snapshot.hostMemberId);
      if (newHost) {
        pushActivity(
          `${code}:host:${snapshot.hostMemberId}`,
          'host_changed',
          `${newHost.displayName} is now the Host`,
          code
        );
      }
    }

    if (!prevClosedRef.current && snapshot.isRoomClosed) {
      pushActivity(`${code}:closed`, 'room_closed', 'Room closed', code);
    }

    prevMembersRef.current = nextMembers;
    prevHostIdRef.current = snapshot.hostMemberId;
    prevClosedRef.current = Boolean(snapshot.isRoomClosed);
  }, [currentMemberId, pushActivity, snapshot]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, history, dismissToast };
}
