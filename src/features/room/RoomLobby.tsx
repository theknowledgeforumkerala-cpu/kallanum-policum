import { Lock, Play, XCircle } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { computeCountdownState } from '@/lib/game/stateMachine';
import { ConnectionBanner } from '@/features/comms/ConnectionBanner';
import type { RoomSnapshot } from '@/lib/transport/types';

interface RoomLobbyProps {
  snapshot: RoomSnapshot;
  currentMemberId: string;
  nowMs: number;
  onToggleReady: (isReady: boolean) => void;
}

export function RoomLobby({
  snapshot,
  currentMemberId,
  nowMs,
  onToggleReady,
}: RoomLobbyProps) {
  const me = snapshot.members.find((m) => m.id === currentMemberId);
  const evalCountdown = computeCountdownState(snapshot.countdown, nowMs);
  const remainingSec = Math.ceil(evalCountdown.remainingMs / 1000);
  const isCountingDown =
    evalCountdown.status === 'start_countdown' || evalCountdown.status === 'ready_locked';

  return (
    <div className="space-y-4">
      <ConnectionBanner
        members={snapshot.members}
        currentMemberId={currentMemberId}
        nowMs={nowMs}
      />

      {isCountingDown && (
        <div
          className={`rounded-2xl p-4 border-2 text-center shadow-md ${
            evalCountdown.isJoinLocked
              ? 'border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]'
              : 'border-[#CA8A04] bg-[#FEF9C3] text-[#172554]'
          }`}
        >
          <div className="flex items-center justify-center gap-2 font-bold text-base sm:text-lg">
            {evalCountdown.isJoinLocked ? (
              <>
                <Lock className="w-5 h-5" />
                <span>{ML.lobby.countdownLocked} ({remainingSec}s)</span>
              </>
            ) : (
              <span>
                {ML.lobby.countdownStarting} {remainingSec}s (You can cancel in the first 4s)
              </span>
            )}
          </div>
        </div>
      )}

      {me && (
        <div className="flex justify-center py-1">
          {!me.isReady ? (
            <button
              type="button"
              onClick={() => onToggleReady(true)}
              className="marigold-button inline-flex items-center gap-2 rounded-2xl px-10 py-3.5 text-base font-bold hover:brightness-105"
            >
              <Play className="w-5 h-5" />
              {ML.lobby.startConfirm}
            </button>
          ) : (
            <button
              type="button"
              disabled={!evalCountdown.canCancelReady}
              onClick={() => onToggleReady(false)}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#B91C1C] px-10 py-3.5 text-base font-bold text-white shadow hover:brightness-110 disabled:opacity-40"
            >
              <XCircle className="w-5 h-5" />
              {evalCountdown.canCancelReady ? ML.lobby.cancelReady : 'Locked'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
