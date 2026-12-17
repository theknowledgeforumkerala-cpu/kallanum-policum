import { useEffect, useState } from 'react';
import { BookOpen, ArrowRight, PenTool } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { formatScoreboardPlayerName } from '@/features/comms/ConnectionBanner';
import type { RoomMember, ScoreRecord } from '@/lib/types/game';

interface ScoreLedgerProps {
  roundId: string;
  roundNumber: number;
  members: RoomMember[];
  scores: ScoreRecord[];
  isHost: boolean;
  isFinalRound: boolean;
  onNextRound: () => void;
}

export function ScoreLedger({
  roundId,
  roundNumber,
  members,
  scores,
  isHost,
  isFinalRound,
  onNextRound,
}: ScoreLedgerProps) {
  const [view, setView] = useState<'round' | 'overall'>('round');
  const roundScores = scores.filter((s) => s.roundId === roundId);
  const [writtenRows, setWrittenRows] = useState(roundScores.length);

  // Animate pen writing row-by-row when a new round ledger opens
  useEffect(() => {
    if (roundScores.length <= 1) {
      setWrittenRows(roundScores.length);
      return;
    }
    setWrittenRows(1);
    const id = window.setInterval(() => {
      setWrittenRows((prev) => {
        if (prev >= roundScores.length) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 320);
    return () => window.clearInterval(id);
  }, [roundId, roundScores.length]);

  const overallTotals = members
    .map((m) => {
      const total = scores
        .filter((s) => s.memberId === m.id)
        .reduce((acc, s) => acc + s.awardedPoints, 0);
      return { member: m, total };
    })
    .sort((a, b) => b.total - a.total);

  return (
    <section className="relative rounded-2xl border-4 border-[#6E472B] bg-[#FBF4E4] p-6 shadow-2xl space-y-4 text-[#2B1B12] animate-fade-slide overflow-hidden">
      {/* Classic Red Margin Line */}
      <div className="absolute top-0 bottom-0 left-10 w-[2px] bg-[#9B2226]/30 pointer-events-none" />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#C6922C]/50 pb-3 pl-6">
        <div className="flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-[#6E472B]" />
          <h3 className="text-2xl font-bold text-[#2B1B12]" style={{ fontFamily: 'var(--font-ledger)' }}>
            {ML.ledger.title} — Round {roundNumber}
          </h3>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView('round')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
              view === 'round' ? 'bg-[#2B1B12] text-[#F6EFE2]' : 'bg-[#EDE0C8] text-[#6E472B]'
            }`}
          >
            {ML.ledger.roundLedger}
          </button>
          <button
            type="button"
            onClick={() => setView('overall')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
              view === 'overall' ? 'bg-[#2B1B12] text-[#F6EFE2]' : 'bg-[#EDE0C8] text-[#6E472B]'
            }`}
          >
            {ML.ledger.overallLedger}
          </button>
        </div>
      </div>

      {view === 'round' ? (
        <div className="relative z-10 divide-y divide-[#1D3557]/20 pl-6">
          {roundScores.slice(0, writtenRows).map((s, idx) => {
            const member = members.find((m) => m.id === s.memberId);
            const label = member ? formatScoreboardPlayerName(member) : s.memberId;
            const isWritingThisRow = idx === writtenRows - 1 && writtenRows < roundScores.length;
            return (
              <div
                key={`${s.roundId}-${s.memberId}`}
                className="flex items-center justify-between py-2.5 text-lg animate-fade-slide"
                style={{ fontFamily: 'var(--font-ledger)' }}
              >
                <span className="font-bold text-[#1D3557] flex items-center gap-1.5">
                  <PenTool
                    className={`w-3.5 h-3.5 ${
                      isWritingThisRow ? 'text-[#9B2226] animate-bounce' : 'opacity-60'
                    }`}
                  />
                  {label}
                </span>
                <span className="text-[#6E472B] text-base">{s.roleNameMl}</span>
                <span className="font-bold text-[#2B1B12]">+{s.awardedPoints}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="relative z-10 divide-y divide-[#1D3557]/20 pl-6">
          {overallTotals.map(({ member, total }, idx) => (
            <div
              key={member.id}
              className="flex items-center justify-between py-2.5 text-lg"
              style={{ fontFamily: 'var(--font-ledger)' }}
            >
              <span className="font-bold text-[#1D3557]">
                #{idx + 1} {formatScoreboardPlayerName(member)}
              </span>
              <span className="font-bold text-[#2B1B12]">{total} pts</span>
            </div>
          ))}
        </div>
      )}

      {isHost && (
        <div className="relative z-10 pt-2 flex justify-end pl-6">
          <button
            type="button"
            onClick={onNextRound}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2B1B12] px-6 py-2.5 text-sm font-bold text-[#F6EFE2] hover:bg-[#2B1B12]/90"
          >
            {isFinalRound ? ML.ledger.gameCompleted : ML.ledger.nextRound}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
