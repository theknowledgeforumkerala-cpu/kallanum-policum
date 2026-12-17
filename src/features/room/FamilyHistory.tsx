import { Trophy, History } from 'lucide-react';
import { formatScoreboardPlayerName } from '@/features/comms/ConnectionBanner';
import type { LeaderboardEntry, RoomMember } from '@/lib/types/game';

interface DailyGameRecord {
  id: string;
  playedAt: string;
  winnerNames: string[];
  highestScore: number;
}

interface FamilyHistoryProps {
  roomName: string;
  members: RoomMember[];
  leaderboard: Record<string, LeaderboardEntry>;
  recentGames: DailyGameRecord[];
}

export function FamilyHistory({
  roomName,
  members,
  leaderboard,
  recentGames,
}: FamilyHistoryProps) {
  const memberById = new Map(members.map((m) => [m.id, m]));
  const sortedBoard = Object.values(leaderboard).sort((a, b) => b.totalPoints - a.totalPoints);

  return (
    <section className="ruled-paper rounded-2xl border border-[#E5DAC2] p-5 pl-11 space-y-5 text-[#1E3A8A]">
      <div className="flex items-center gap-2 border-b border-[#1E3A8A]/15 pb-3">
        <Trophy className="w-5 h-5 text-[#CA8A04]" />
        <h3 className="text-lg font-bold text-[#1E3A8A]" style={{ fontFamily: 'var(--font-display)' }}>
          {roomName} — Family Leaderboard & History
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[#1E3A8A]/20 text-[#3B5998]">
              <th className="py-2">Player</th>
              <th className="py-2">Wins</th>
              <th className="py-2">Total Score</th>
              <th className="py-2">Highest Score</th>
              <th className="py-2">Police Accuracy</th>
              <th className="py-2">Best Streak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E3A8A]/15">
            {sortedBoard.map((entry) => {
              const member = memberById.get(entry.memberId);
              const policePct =
                entry.policeAttempts > 0
                  ? Math.round((entry.policeCorrect / entry.policeAttempts) * 100)
                  : 0;
              return (
                <tr key={entry.memberId}>
                  <td className="py-2 font-bold text-[#1E3A8A]">
                    {member ? formatScoreboardPlayerName(member) : entry.memberId}
                  </td>
                  <td className="py-2">{entry.wins}</td>
                  <td className="py-2 font-bold">{entry.totalPoints}</td>
                  <td className="py-2">{entry.highestSingleGameScore}</td>
                  <td className="py-2">{policePct}%</td>
                  <td className="py-2">{entry.bestWinStreak}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {recentGames.length > 0 && (
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#3B5998]">
            <History className="w-4 h-4" />
            <span>Recent Games (Daily History)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {recentGames.map((g) => (
              <div
                key={g.id}
                className="rounded-xl bg-[#FAF5E8] px-3 py-2 border border-[#E5DAC2] flex items-center justify-between text-xs"
              >
                <span>{g.playedAt}</span>
                <span className="font-bold text-[#1E3A8A]">{g.winnerNames.join(', ')}</span>
                <span className="font-bold text-[#CA8A04]">{g.highestScore}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
