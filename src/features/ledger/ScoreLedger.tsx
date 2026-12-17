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
    <section className="ruled-paper rounded-2xl border-2 border-[#E5DAC2] p-6 pl-12 space-y-4 text-[#1E3A8A] animate-fade-slide">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A8A]/15 pb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-[#B91C1C]" />
          <h3 className="text-2xl font-bold text-[#1E3A8A]" style={{ fontFamily: 'var(--font-hand)' }}>
            {ML.ledger.title} — Round {roundNumber}
          </h3>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView('round')}
            className={`px-3 py-1 rounded-lg text-xs font-bold ${
              view === 'round' ? 'bg-[#1E3A8A] text-white' : 'bg-[#FAF5E8] text-[#1E3A8A] border border-[#E5DAC2]'
            }`}
          >
            {ML.ledger.roundLedger}
          </button>
          <button
            type="button"
            onClick={() => setView('overall')}
            className={`px-3 py-1 rounded-lg text-xs font-bold ${
              view === 'overall' ? 'bg-[#1E3A8A] text-white' : 'bg-[#FAF5E8] text-[#1E3A8A] border border-[#E5DAC2]'
            }`}
          >
            {ML.ledger.overallLedger}
          </button>
        </div>
      </div>

      {view === 'round' ? (
        <div className="divide-y divide-[#1E3A8A]/15">
          {roundScores.slice(0, writtenRows).map((s, idx) => {
            const member = members.find((m) => m.id === s.memberId);
            const label = member ? formatScoreboardPlayerName(member) : s.memberId;
            const isWritingThisRow = idx === writtenRows - 1 && writtenRows < roundScores.length;
            return (
              <div
                key={`${s.roundId}-${s.memberId}`}
                className="flex items-center justify-between py-2.5 text-lg animate-fade-slide"
                style={{ fontFamily: 'var(--font-hand)' }}
              >
                <span className="font-bold text-[#1E3A8A] flex items-center gap-1.5">
                  <PenTool
                    className={`w-3.5 h-3.5 ${
                      isWritingThisRow ? 'text-[#B91C1C] animate-bounce' : 'opacity-60'
                    }`}
                  />
                  {label}
                </span>
                <span className="text-[#3B5998] text-base" style={{ fontFamily: 'var(--font-ml)' }}>
                  {s.roleNameMl}
                </span>
                <span className="font-bold text-[#1E3A8A]">+{s.awardedPoints}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-[#1E3A8A]/15">
          {overallTotals.map(({ member, total }, idx) => (
            <div
              key={member.id}
              className="flex items-center justify-between py-2.5 text-lg"
              style={{ fontFamily: 'var(--font-hand)' }}
            >
              <span className="font-bold text-[#1E3A8A]">
                #{idx + 1} {formatScoreboardPlayerName(member)}
              </span>
              <span className="font-bold text-[#B91C1C]">{total} pts</span>
            </div>
          ))}
        </div>
      )}

      {isHost && (
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextRound}
            className="ink-button inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold"
          >
            {isFinalRound ? ML.ledger.gameCompleted : ML.ledger.nextRound}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
