import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { ReactionKind } from '@/lib/types/game';

export interface ActiveReaction {
  id: string;
  memberId: string;
  kind: ReactionKind;
  createdAt: number;
}

const COOLDOWN_MS = 2500;
const DISPLAY_TTL_MS = 3200;

export function useLiveReactions(roomId?: string, currentMemberId?: string | null) {
  const [reactions, setReactions] = useState<ActiveReaction[]>([]);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const pushReaction = useCallback((item: ActiveReaction) => {
    if (seenIdsRef.current.has(item.id)) return;
    seenIdsRef.current.add(item.id);
    setReactions((prev) => [...prev.filter((r) => r.memberId !== item.memberId), item].slice(-8));

    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, DISPLAY_TTL_MS);
  }, []);

  useEffect(() => {
    setReactions([]);
    seenIdsRef.current.clear();
    if (!roomId) return;

    let supabase;
    try {
      supabase = getSupabaseClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel(`room-reactions:${roomId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'live-reaction' }, ({ payload }) => {
        if (!payload || typeof payload.memberId !== 'string' || typeof payload.kind !== 'string') {
          return;
        }
        pushReaction({
          id: String(payload.id ?? `${payload.memberId}-${Date.now()}`),
          memberId: payload.memberId,
          kind: payload.kind as ReactionKind,
          createdAt: Date.now(),
        });
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [pushReaction, roomId]);

  const sendReaction = useCallback(
    (kind: ReactionKind) => {
      if (!currentMemberId) return false;
      const now = Date.now();
      if (now < cooldownUntil) return false;

      setCooldownUntil(now + COOLDOWN_MS);
      const id = `${currentMemberId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
      pushReaction({ id, memberId: currentMemberId, kind, createdAt: now });

      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'live-reaction',
          payload: { id, memberId: currentMemberId, kind },
        });
      }
      return true;
    },
    [cooldownUntil, currentMemberId, pushReaction]
  );

  return { reactions, sendReaction, cooldownUntil };
}
