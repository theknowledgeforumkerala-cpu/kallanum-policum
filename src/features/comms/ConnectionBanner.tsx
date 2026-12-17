import { getPlayerConnectionLabel, getRemainingGraceSec } from '@/lib/game/connectionMonitor';
import type { RoomMember } from '@/lib/types/game';

interface ConnectionBannerProps {
  members: RoomMember[];
  currentMemberId: string;
  nowMs?: number;
}

export function formatScoreboardPlayerName(member: RoomMember): string {
  return member.connectionStatus === 'removed_due_to_disconnect'
    ? `${member.displayName} (X)`
    : member.displayName;
}

export function ConnectionBanner({ members, currentMemberId, nowMs = Date.now() }: ConnectionBannerProps) {
  const me = members.find((m) => m.id === currentMemberId);
  const myLabel = me ? getPlayerConnectionLabel(me, currentMemberId) : 'Connected';
  const myGraceSec = me ? getRemainingGraceSec(me, nowMs) : 0;

  const otherDisconnected = members.filter(
    (m) =>
      m.id !== currentMemberId &&
      (m.connectionStatus === 'disconnected' ||
        m.connectionStatus === 'reconnecting' ||
        m.connectionStatus === 'unstable')
  );

  if (myLabel === 'Connected' && otherDisconnected.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2" role="status" aria-live="polite">
      {myLabel === 'Reconnecting...' && (
        <div className="rounded-lg border border-[#9B2226]/40 bg-[#9B2226]/10 px-4 py-2 text-sm text-[#9B2226] font-semibold">
          Reconnecting... ({myGraceSec}s remaining to restore your session)
        </div>
      )}
      {otherDisconnected.map((m) => (
        <div
          key={m.id}
          className="rounded-lg border border-[#C6922C]/40 bg-[#EDE0C8] px-4 py-1.5 text-xs text-[#6E472B]"
        >
          {m.displayName}: {getPlayerConnectionLabel(m, currentMemberId)}
        </div>
      ))}
    </div>
  );
}
