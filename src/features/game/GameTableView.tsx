import { Eye, Hand, Search, Sparkles } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { RealisticPaperTable } from '@/features/game/RealisticPaperTable';
import { ConnectionBanner } from '@/features/comms/ConnectionBanner';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';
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
      <div className="ruled-paper rounded-xl border border-[#E5DAC2] px-4 py-3 pl-11 flex flex-wrap items-center justify-between gap-2 text-[#1E3A8A]">
        <div className="text-sm font-bold">
          റൗണ്ട് {round.roundNumber} / {snapshot.totalRounds} · സൈക്കിൾ {round.cycleNumber}
        </div>
        <div className="text-xs font-bold text-[#B91C1C]">
          പേപ്പർ ഊഴം: {folder?.displayName ?? 'Player'}
        </div>
      </div>

      {round.isPausedForDisconnect && (
        <div className="rounded-xl border-2 border-[#B91C1C] bg-[#FEE2E2] p-3 text-center text-sm font-bold text-[#B91C1C]">
          പേപ്പർ ഊഴമുള്ള കളിക്കാരൻ Reconnect ചെയ്യുന്നതിനായി താൽക്കാലികമായി നിർത്തിവെച്ചിരിക്കുന്നു...
        </div>
      )}

      {/* Realistic Tactile Paper Table */}
      <RealisticPaperTable
        members={snapshot.members}
        papers={snapshot.papers}
        foldState={round.foldState}
        canPick={canPick}
        onPickPaper={onPickPaper}
      />

      {/* Fold -> Shake -> Drop */}
      {round.phase === 'fold_shake_drop' && isFolder && !round.isPausedForDisconnect && (
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            disabled={round.foldState !== 'idle'}
            onClick={() => onTurnAction('fold')}
            className="marigold-button inline-flex items-center gap-2 rounded-2xl px-7 py-2.5 text-sm font-bold disabled:opacity-40"
          >
            <img src="/assets/paper-folded.jpg" alt="" className="w-6 h-6 rounded-full object-cover" />
            {ML.turn.fold}
          </button>
          <button
            type="button"
            disabled={round.foldState !== 'folded'}
            onClick={() => onTurnAction('shake')}
            className="ink-button inline-flex items-center gap-2 rounded-2xl px-6 py-2.5 text-sm font-bold disabled:opacity-40"
          >
            {ML.turn.shake}
          </button>
          <button
            type="button"
            disabled={round.foldState !== 'shaken'}
            onClick={() => onTurnAction('drop')}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#B91C1C] px-6 py-2.5 text-sm font-bold text-white shadow disabled:opacity-40"
          >
            {ML.turn.drop}
          </button>
        </div>
      )}

      {canPick && (
        <div className="ruled-paper rounded-xl border border-[#CA8A04] p-3 pl-11 text-center text-sm font-bold text-[#1E3A8A] flex items-center justify-center gap-2">
          <Hand className="w-4 h-4 text-[#B91C1C]" />
          {ML.turn.pickPaper} (ടേബിളിലെ ഏതെങ്കിലും ഒരു പേപ്പർ ക്ലിക്ക് ചെയ്യുക)
        </div>
      )}

      {/* Private Role Card */}
      {mySecretRole && (
        <div className="ruled-paper mx-auto max-w-xs rounded-2xl border-2 border-[#1E3A8A]/25 p-6 pl-10 text-center space-y-1.5">
          <p className="text-[10px] uppercase tracking-widest text-[#3B5998] font-bold">
            PRIVATE ROLE CARD · രഹസ്യ കഥാപാത്രം
          </p>
          <div className="flex justify-center py-1">
            <CharacterIllustration roleName={mySecretRole.nameMl} size="xl" />
          </div>
          <h3 className="text-3xl font-bold text-[#1E3A8A]" style={{ fontFamily: 'var(--font-ml)' }}>
            {mySecretRole.nameMl}
          </h3>
          <p
            className="text-2xl font-bold text-[#B91C1C] underline decoration-double"
            style={{ fontFamily: 'var(--font-hand)' }}
          >
            {mySecretRole.points}
          </p>
        </div>
      )}

      {/* Police Investigation */}
      {round.phase === 'police_guess' && isPolice && (
        <div className="ruled-paper rounded-2xl border-2 border-[#1E3A8A] p-4 pl-11 space-y-3">
          <div className="flex items-center gap-2 font-bold text-[#1E3A8A]">
            <CharacterIllustration roleId="thief" roleName="Thief" size="xs" />
            <Search className="w-5 h-5 text-[#B91C1C]" />
            <span>{ML.turn.policeGuessPrompt}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {suspects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onPoliceGuess(s.id)}
                className="rounded-xl border border-[#1E3A8A]/30 bg-white px-3 py-2 text-sm font-bold text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white transition"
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
            className="marigold-button inline-flex items-center gap-2 rounded-2xl px-7 py-3 text-sm font-bold"
          >
            <Eye className="w-4 h-4" />
            {ML.turn.revealRole}
          </button>
        </div>
      )}

      {/* Guess Outcome */}
      {round.guessOutcome && (
        <div className="ruled-paper rounded-xl border border-[#CA8A04] p-3 pl-11 text-center text-sm font-bold text-[#1E3A8A] flex items-center justify-center gap-2">
          <Sparkles className="w-4 h-4 text-[#CA8A04]" />
          {round.guessOutcome === 'correct'
            ? 'പോലീസ് കള്ളനെ ശരിയായി കണ്ടെത്തി! (+100)'
            : 'കള്ളൻ രക്ഷപ്പെട്ടു! (കള്ളന് +100)'}
        </div>
      )}
    </div>
  );
}
