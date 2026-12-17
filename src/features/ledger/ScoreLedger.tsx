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
  const [writtenCols, setWrittenCols] = useState(members.length);

  // Group scores by roundId in insertion order so each round is one horizontal row
  const roundIds = Array.from(new Set(scores.map((s) => s.roundId)));
  if (roundId && !roundIds.includes(roundId)) {
    roundIds.push(roundId);
  }

  useEffect(() => {
    if (members.length <= 1) {
      setWrittenCols(members.length);
      return;
    }
    setWrittenCols(1);
    const id = window.setInterval(() => {
      setWrittenCols((prev) => {
        if (prev >= members.length) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 320);
    return () => window.clearInterval(id);
  }, [roundId, members.length]);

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
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left min-w-max" style={{ fontFamily: 'var(--font-hand)' }}>
            <thead>
              <tr className="border-b-2 border-[#1E3A8A]/25">
                <th className="sticky left-0 z-20 bg-[#FFFDF7] px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A]/75 border-r border-[#B91C1C]/35 whitespace-nowrap">
                  Round
                </th>
                {members.map((m) => (
                  <th
                    key={m.id}
                    className="px-3 py-2 text-center text-lg font-bold text-[#1E3A8A] whitespace-nowrap min-w-[84px] border-r border-[#1E3A8A]/10 last:border-r-0"
                  >
                    {formatScoreboardPlayerName(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roundIds.map((rId, rIdx) => {
                const isLatest = rId === roundId || rIdx === roundIds.length - 1;
                const displayRoundNum = rId === roundId ? roundNumber : rIdx + 1;
                return (
                  <tr key={rId} className="border-b border-[#1E3A8A]/15">
                    <td className="sticky left-0 z-10 bg-[#FFFDF7] px-3 py-2 text-lg font-bold text-[#1E3A8A] border-r border-[#B91C1C]/35 whitespace-nowrap">
                      {String(displayRoundNum).padStart(2, '0')}
                    </td>
                    {members.map((m, colIdx) => {
                      const rec = scores.find((s) => s.roundId === rId && s.memberId === m.id);
                      const pts = rec ? rec.awardedPoints : 0;
                      const isWritten = !isLatest || colIdx < writtenCols;
                      const isWritingHere = isLatest && colIdx === writtenCols && writtenCols < members.length;
                      return (
                        <td
                          key={m.id}
                          className="px-3 py-2 text-center text-xl font-bold border-r border-[#1E3A8A]/10 last:border-r-0 whitespace-nowrap"
                        >
                          {isWritingHere ? (
                            <PenTool className="w-4 h-4 text-[#B91C1C] animate-bounce inline-block" />
                          ) : isWritten ? (
                            <span className={pts > 0 ? 'text-[#1E3A8A]' : 'text-[#B91C1C]/75'}>
                              {pts === 0 ? '000' : pts}
                            </span>
                          ) : (
                            <span className="text-transparent select-none">000</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#1E3A8A]/30 bg-[#FAF5E8]/70">
                <td className="sticky left-0 z-10 bg-[#FAF5E8] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#1E3A8A] border-r border-[#B91C1C]/35 whitespace-nowrap">
                  TOTAL
                </td>
                {members.map((m, colIdx) => {
                  const total = scores
                    .filter((s) => s.memberId === m.id && (s.roundId !== roundId || colIdx < writtenCols))
                    .reduce((acc, s) => acc + s.awardedPoints, 0);
                  return (
                    <td
                      key={m.id}
                      className="px-3 py-2 text-center text-xl font-bold text-[#B91C1C] border-r border-[#1E3A8A]/10 last:border-r-0 whitespace-nowrap"
                    >
                      {total === 0 ? '000' : total}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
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
