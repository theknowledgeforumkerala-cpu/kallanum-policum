import { Eye, Hand, Search, Sparkles } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { RealisticPaperTable } from '@/features/game/RealisticPaperTable';
import { ConnectionBanner } from '@/features/comms/ConnectionBanner';
import type { GameRole, TurnAction } from '@/lib/types/game';
import type { RoomSnapshot } from '@/lib/transport/types';

interface GameTableViewProps {
  snapshot: RoomSnapshot;
  currentMemberId: string;
  mySecretRole: GameRole | null;
  onTurnAction: (action: TurnAction) => void;
  onPickPaper: (paperIndex: number) => void;
  onPoliceGuess: (guessedMemberId: string) => void;
  onRevealRole: () => void;
}

export function GameTableView({
  snapshot,
  currentMemberId,
  mySecretRole,
  onTurnAction,
  onPickPaper,
  onPoliceGuess,
  onRevealRole,
}: GameTableViewProps) {
  const round = snapshot.currentRound;
  if (!round) return null;

  const folder = snapshot.members.find((m) => m.id === round.folderMemberId);
  const isFolder = round.folderMemberId === currentMemberId;
  const alreadyPicked = snapshot.papers.some((p) => p.pickedByMemberId === currentMemberId);
  const canPick = round.phase === 'picking' && !alreadyPicked;
  const isPolice = round.policeMemberId === currentMemberId;

  const suspects = snapshot.members.filter(
    (m) =>
      m.id !== currentMemberId &&
      !m.isSpectator &&
      m.connectionStatus !== 'removed_due_to_disconnect'
  );

  return (
    <div className="space-y-4">
      <ConnectionBanner members={snapshot.members} currentMemberId={currentMemberId} />

      {/* Round Status Bar */}
      <div className="rounded-xl bg-[#2B1B12] text-[#F6EFE2] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold">
          റൗണ്ട് {round.roundNumber} / {snapshot.totalRounds} · സൈക്കിൾ {round.cycleNumber}
        </div>
        <div className="text-xs text-[#C6922C] font-semibold">
          പേപ്പർ ഊഴം: {folder?.displayName ?? 'Player'}
        </div>
      </div>

      {round.isPausedForDisconnect && (
        <div className="rounded-xl border border-[#9B2226] bg-[#9B2226]/10 p-3 text-center text-sm font-semibold text-[#9B2226]">
          പേപ്പർ ഊഴമുള്ള കളിക്കാരൻ Reconnect ചെയ്യുന്നതിനായി താൽക്കാലികമായി നിർത്തിവെച്ചിരിക്കുന്നു...
        </div>
      )}

      {/* Realistic Tactile Paper Table (No Fake 3D) */}
      <RealisticPaperTable
        members={snapshot.members}
        papers={snapshot.papers}
        foldState={round.foldState}
        canPick={canPick}
        onPickPaper={onPickPaper}
      />

      {/* Phase A/C: Fold -> Shake -> Drop (Antique-Gold Glowing Pill Buttons) */}
      {round.phase === 'fold_shake_drop' && isFolder && !round.isPausedForDisconnect && (
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            disabled={round.foldState !== 'idle'}
            onClick={() => onTurnAction('fold')}
            className="inline-flex items-center gap-2.5 rounded-full border-2 border-[#F6EFE2] bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-7 py-2.5 text-sm font-bold text-[#2B1B12] shadow-[0_0_18px_rgba(198,146,44,0.6)] hover:brightness-105 disabled:opacity-40"
          >
            <img src="/assets/paper-folded.jpg" alt="" className="w-6 h-6 rounded-full object-cover" />
            {ML.turn.fold}
          </button>
          <button
            type="button"
            disabled={round.foldState !== 'folded'}
            onClick={() => onTurnAction('shake')}
            className="inline-flex items-center gap-2 rounded-full border-2 border-[#F6EFE2]/70 bg-[#6E472B] px-6 py-2.5 text-sm font-bold text-[#F6EFE2] shadow disabled:opacity-40"
          >
            {ML.turn.shake}
          </button>
          <button
            type="button"
            disabled={round.foldState !== 'shaken'}
            onClick={() => onTurnAction('drop')}
            className="inline-flex items-center gap-2 rounded-full border-2 border-[#F6EFE2]/70 bg-[#2B1B12] px-6 py-2.5 text-sm font-bold text-[#F6EFE2] shadow disabled:opacity-40"
          >
            {ML.turn.drop}
          </button>
        </div>
      )}

      {/* Phase Picking Hint on Old Ruled Paper */}
      {canPick && (
        <div className="ruled-paper rounded-xl border-2 border-[#C6922C] p-3 pl-11 text-center text-sm font-bold text-[#1D3557] shadow flex items-center justify-center gap-2">
          <Hand className="w-4 h-4 text-[#9B2226]" />
          {ML.turn.pickPaper} (ടേബിളിലെ ഏതെങ്കിലും ഒരു പേപ്പർ ക്ലിക്ക് ചെയ്യുക)
        </div>
      )}

      {/* Private Role Card on Unfolded Ruled Notebook Paper */}
      {mySecretRole && (
        <div
          className="relative mx-auto max-w-xs rounded-xl overflow-hidden border-2 border-[#6E472B]/60 shadow-2xl p-6 text-center space-y-2 bg-cover bg-center"
          style={{ backgroundImage: "url('/assets/paper-unfolded.jpg')" }}
        >
          <div className="ruled-paper rounded-lg border border-[#6E472B]/25 px-4 py-4 space-y-1">
            <p className="text-[10px] uppercase tracking-widest text-[#6E472B] font-semibold">
              PRIVATE ROLE CARD · രഹസ്യ കഥാപാത്രം
            </p>
            <h3
              className="text-3xl font-bold text-[#1D3557]"
              style={{ fontFamily: 'var(--font-ledger)' }}
            >
              {mySecretRole.nameMl}
            </h3>
            <p
              className="text-xl font-bold text-[#1D3557] underline decoration-double"
              style={{ fontFamily: 'var(--font-ledger)' }}
            >
              {mySecretRole.points}
            </p>
          </div>
        </div>
      )}

      {/* Police Investigation UI on Old Ruled Paper */}
      {round.phase === 'police_guess' && isPolice && (
        <div className="ruled-paper rounded-2xl border-2 border-[#1D3557] p-4 pl-11 space-y-3 shadow-xl">
          <div className="flex items-center gap-2 font-bold text-[#1D3557]">
            <Search className="w-5 h-5 text-[#9B2226]" />
            <span>{ML.turn.policeGuessPrompt}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {suspects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onPoliceGuess(s.id)}
                className="rounded-xl border border-[#1D3557]/35 bg-white/85 px-3 py-2 text-sm font-bold text-[#1D3557] hover:bg-[#1D3557] hover:text-white transition"
              >
                {s.displayName}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Public Reveal Action */}
      {round.phase === 'public_reveal' && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onRevealRole}
            className="inline-flex items-center gap-2 rounded-full border-2 border-[#F6EFE2] bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-7 py-3 text-sm font-bold text-[#2B1B12] shadow-[0_0_18px_rgba(198,146,44,0.5)] hover:brightness-105"
          >
            <Eye className="w-4 h-4" />
            {ML.turn.revealRole}
          </button>
        </div>
      )}

      {/* Police Guess Outcome on Old Ruled Paper */}
      {round.guessOutcome && (
        <div className="ruled-paper rounded-xl border-2 border-[#C6922C] p-3 pl-11 text-center text-sm font-bold text-[#1D3557] shadow flex items-center justify-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C6922C]" />
          {round.guessOutcome === 'correct'
            ? 'പോലീസ് കള്ളനെ ശരിയായി കണ്ടെത്തി! (+100)'
            : 'കള്ളൻ രക്ഷപ്പെട്ടു! (കള്ളന് +100)'}
        </div>
      )}
    </div>
  );
}
