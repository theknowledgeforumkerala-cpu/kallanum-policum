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

      {/* 8-Second Countdown & 4-Second Irreversible Lock Banner */}
      {isCountingDown && (
        <div
          className={`rounded-2xl p-4 border-2 text-center backdrop-blur-md ${
            evalCountdown.isJoinLocked
              ? 'border-[#9B2226] bg-[#9B2226]/25 text-[#F6EFE2]'
              : 'border-[#F3C86A] bg-[#2B1B12]/85 text-[#F3C86A]'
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

      {/* Centered START / NOT READY Action */}
      {me && (
        <div className="flex justify-center py-1">
          {!me.isReady ? (
            <button
              type="button"
              onClick={() => onToggleReady(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F6EFE2]/60 bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-10 py-3 text-base font-bold text-[#2B1B12] shadow-[0_0_24px_rgba(198,146,44,0.5)] hover:brightness-105 transition"
            >
              <Play className="w-5 h-5" />
              {ML.lobby.startConfirm}
            </button>
          ) : (
            <button
              type="button"
              disabled={!evalCountdown.canCancelReady}
              onClick={() => onToggleReady(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F6EFE2]/40 bg-[#9B2226] px-10 py-3 text-base font-bold text-[#F6EFE2] shadow hover:bg-[#9B2226]/90 disabled:opacity-40 transition"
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
