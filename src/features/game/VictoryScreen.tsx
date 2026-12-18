import { useState } from 'react';
import { Trophy, RotateCcw, LogOut, Flame, Shield, Award, Star, Loader2, Clock, Share2 } from 'lucide-react';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';
import { extractCompletedMatchRecord } from '@/features/localRecords/matchProcessor';
import { shareOrDownloadResultsCard } from '@/features/localRecords/resultsCardGenerator';
import type { RoomSnapshot } from '@/lib/transport/types';
import type { LeaderboardEntry } from '@/lib/types/game';

interface VictoryScreenProps {
  snapshot: RoomSnapshot;
  currentMemberId: string;
  isHost: boolean;
  loadingAction: string | null;
  onPlayAgain: () => void;
  onStopAndExitHost: () => void;
  onLeavePlayer: () => void;
}

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: `${(i * 4.2 + (i % 3) * 2) % 98}%`,
  delay: `${(i % 6) * 0.18}s`,
  duration: `${2.2 + (i % 4) * 0.45}s`,
  color: ['#C9972C', '#B84A39', '#2F6F73', '#1F2D3D'][i % 4],
}));

export function VictoryScreen({
  snapshot,
  currentMemberId,
  isHost,
  loadingAction,
  onPlayAgain,
  onStopAndExitHost,
  onLeavePlayer,
}: VictoryScreenProps) {
  const [stayingForReplay, setStayingForReplay] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const handleShareCard = async () => {
    const record = extractCompletedMatchRecord(snapshot, currentMemberId);
    if (!record) return;
    try {
      const mode = await shareOrDownloadResultsCard(record);
      setShareStatus(mode === 'shared' ? 'Results card shared!' : 'Results card saved!');
    } catch {
      setShareStatus('Unable to generate card.');
    }
  };

  const activeEligibleCount = snapshot.members.filter(
    (m) => m.connectionStatus !== 'removed_due_to_disconnect' && !m.isSpectator
  ).length;

  const standings = snapshot.members
    .filter((m) => !m.isSpectator)
    .map((m) => ({
      member: m,
      total: snapshot.scores
        .filter((s) => s.memberId === m.id)
        .reduce((sum, s) => sum + s.awardedPoints, 0),
    }))
    .sort((a, b) => b.total - a.total);

  const winnerIds =
    snapshot.winnerMemberIds && snapshot.winnerMemberIds.length > 0
      ? snapshot.winnerMemberIds
      : standings[0]
        ? [standings[0].member.id]
        : [];
  const winners = standings.filter((s) => winnerIds.includes(s.member.id));

  // Compute real Game Statistics from room_leaderboard
  const lbEntries = Object.values(snapshot.leaderboard || {}) as LeaderboardEntry[];
  const memberName = (id: string) =>
    snapshot.members.find((m) => m.id === id)?.displayName ?? 'Player';

  const topScoreEntry = [...lbEntries].sort(
    (a, b) => b.highestSingleGameScore - a.highestSingleGameScore
  )[0];
  const topWinsEntry = [...lbEntries].sort((a, b) => b.wins - a.wins)[0];
  const topPoliceEntry = [...lbEntries].sort((a, b) => b.policeCorrect - a.policeCorrect)[0];
  const topStreakEntry = [...lbEntries].sort((a, b) => b.bestWinStreak - a.bestWinStreak)[0];

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col gap-5 relative overflow-hidden animate-page">
      {/* Confetti Burst */}
      <style>{`
        @keyframes confettiFall {
          0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(440px) rotate(320deg); opacity: 0; }
        }
        .animate-confetti { animation: confettiFall linear infinite; }
      `}</style>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 overflow-hidden z-0">
        {CONFETTI_PIECES.map((c) => (
          <span
            key={c.id}
            className="absolute top-0 w-2.5 h-3.5 rounded-sm animate-confetti"
            style={{
              left: c.left,
              backgroundColor: c.color,
              animationDelay: c.delay,
              animationDuration: c.duration,
            }}
          />
        ))}
      </div>

      {/* Winner Celebration Hero */}
      <div className="relative z-10 rounded-3xl bg-gradient-to-br from-[#FFFDF7] via-[#FBF4E4] to-[#F7F1E1] border-2 border-[#C9972C] p-6 text-center paper-card-shadow">
        <div className="flex items-center justify-center gap-4 mb-3">
          <CharacterIllustration roleId="police" roleName="Police" size="md" className="hidden sm:block" />
          <div className="w-16 h-16 rounded-full bg-[#C9972C] text-white flex items-center justify-center shadow-lg animate-bounce">
            <Trophy className="w-9 h-9" />
          </div>
          <CharacterIllustration roleId="king" roleName="King" size="md" className="hidden sm:block" />
        </div>

        <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#B84A39]">
          GAME COMPLETED &bull; VICTORY
        </div>
        <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#1F2D3D] mt-1">
          {winners.map((w) => w.member.displayName).join(' & ') || 'Champion'} Wins!
        </h2>
        {winners[0] && (
          <div className="inline-block mt-2 px-4 py-1 rounded-full bg-[#C9972C]/20 text-[#1F2D3D] text-sm font-extrabold">
            Final Score: {winners[0].total} pts
          </div>
        )}
      </div>

      {/* Final Standings + Game Statistics */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#FFFDF7] rounded-3xl border-2 border-[#1F2D3D]/15 p-5 paper-card-shadow">
          <div className="flex items-center justify-between pb-3 border-b border-dashed border-[#1F2D3D]/15 mb-3">
            <span className="font-hand text-2xl font-bold text-[#1F2D3D]">Final Standings</span>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#2F6F73]">
              {activeEligibleCount} Active in Room
            </span>
          </div>

          <div className="space-y-2">
            {standings.map(({ member, total }, idx) => {
              const isRemoved = member.connectionStatus === 'removed_due_to_disconnect';
              const isWinner = winnerIds.includes(member.id);
              return (
                <div
                  key={member.id}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl border ${
                    isWinner
                      ? 'bg-[#C9972C]/15 border-[#C9972C]'
                      : 'bg-[#F7F1E1]/70 border-[#1F2D3D]/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        idx === 0
                          ? 'bg-[#C9972C] text-white'
                          : idx === 1
                            ? 'bg-[#1F2D3D] text-white'
                            : 'bg-[#1F2D3D]/10 text-[#1F2D3D]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-[#1F2D3D] truncate">
                        {member.displayName}
                        {member.id === currentMemberId ? ' (You)' : ''}
                        {isRemoved ? ' (Left)' : ''}
                      </div>
                    </div>
                  </div>
                  <span className="font-hand text-2xl font-bold text-[#2F6F73] shrink-0">
                    {total} pts
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Game Statistics */}
        <div className="lg:col-span-5 bg-[#FFFDF7] rounded-3xl border-2 border-[#1F2D3D]/15 p-5 paper-card-shadow space-y-3">
          <div className="flex items-center gap-2 pb-2.5 border-b border-dashed border-[#1F2D3D]/15">
            <Award className="w-5 h-5 text-[#B84A39]" />
            <span className="font-hand text-2xl font-bold text-[#1F2D3D]">Room Statistics</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#1F2D3D]/60">
                <Star className="w-3 h-3 text-[#C9972C]" /> Highest Score
              </div>
              <div className="font-hand text-2xl font-bold text-[#1F2D3D] mt-0.5">
                {topScoreEntry ? topScoreEntry.highestSingleGameScore : standings[0]?.total ?? 0}
              </div>
              <div className="text-[11px] font-bold text-[#2F6F73] truncate">
                {topScoreEntry ? memberName(topScoreEntry.memberId) : winners[0]?.member.displayName ?? '—'}
              </div>
            </div>

            <div className="rounded-2xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#1F2D3D]/60">
                <Trophy className="w-3 h-3 text-[#C9972C]" /> Most Wins
              </div>
              <div className="font-hand text-2xl font-bold text-[#1F2D3D] mt-0.5">
                {topWinsEntry ? topWinsEntry.wins : 1}
              </div>
              <div className="text-[11px] font-bold text-[#2F6F73] truncate">
                {topWinsEntry ? memberName(topWinsEntry.memberId) : winners[0]?.member.displayName ?? '—'}
              </div>
            </div>

            <div className="rounded-2xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#1F2D3D]/60">
                <Shield className="w-3 h-3 text-[#2F6F73]" /> Best Police
              </div>
              <div className="font-hand text-2xl font-bold text-[#1F2D3D] mt-0.5">
                {topPoliceEntry ? topPoliceEntry.policeCorrect : 0}
              </div>
              <div className="text-[11px] font-bold text-[#2F6F73] truncate">
                {topPoliceEntry ? memberName(topPoliceEntry.memberId) : '—'}
              </div>
            </div>

            <div className="rounded-2xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#1F2D3D]/60">
                <Flame className="w-3 h-3 text-[#B84A39]" /> Win Streak
              </div>
              <div className="font-hand text-2xl font-bold text-[#1F2D3D] mt-0.5">
                {topStreakEntry ? topStreakEntry.bestWinStreak : 1}
              </div>
              <div className="text-[11px] font-bold text-[#2F6F73] truncate">
                {topStreakEntry ? memberName(topStreakEntry.memberId) : winners[0]?.member.displayName ?? '—'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleShareCard()}
            className="mt-3 w-full py-2.5 px-4 rounded-xl bg-[#1F2D3D] text-white text-xs font-extrabold flex items-center justify-center gap-2 hover:bg-[#2c3f55] transition-colors"
          >
            <Share2 className="w-4 h-4" />
            Share Results Card
          </button>
          {shareStatus && (
            <div className="mt-1.5 text-[11px] font-bold text-[#2F6F73] text-center">{shareStatus}</div>
          )}
        </div>
      </div>

      {/* Post-Game Actions */}
      <div className="relative z-10 max-w-xl mx-auto w-full space-y-2.5">
        {activeEligibleCount < 4 && (
          <div className="rounded-xl bg-[#C9972C]/15 border border-[#C9972C]/40 px-4 py-2.5 text-center text-xs font-extrabold text-[#1F2D3D]">
            WAITING FOR MORE PLAYERS ({activeEligibleCount}/4 minimum needed for next game)
          </div>
        )}

        {isHost ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={activeEligibleCount < 4 || loadingAction !== null}
              onClick={onPlayAgain}
              className="py-4 rounded-2xl bg-[#2F6F73] text-white font-extrabold text-sm tracking-wider shadow-lg hover:opacity-95 transition flex items-center justify-center gap-2 disabled:opacity-45"
            >
              {loadingAction === 'play_again' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              PLAY AGAIN
            </button>

            <button
              type="button"
              disabled={loadingAction !== null}
              onClick={onStopAndExitHost}
              className="py-4 rounded-2xl bg-[#B84A39] text-white font-extrabold text-sm tracking-wider shadow-lg hover:opacity-95 transition flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <LogOut className="w-4 h-4" />
              STOP &amp; EXIT (CLOSE ROOM)
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setStayingForReplay(true)}
              className={`py-4 rounded-2xl font-extrabold text-sm tracking-wider shadow-lg transition flex items-center justify-center gap-2 ${
                stayingForReplay
                  ? 'bg-[#2F6F73] text-white'
                  : 'bg-[#1F2D3D] text-[#F7F1E1] hover:bg-[#2a3b4f]'
              }`}
            >
              {stayingForReplay ? <Clock className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
              {stayingForReplay ? 'WAITING FOR HOST...' : 'PLAY AGAIN'}
            </button>

            <button
              type="button"
              disabled={loadingAction !== null}
              onClick={onLeavePlayer}
              className="py-4 rounded-2xl bg-[#B84A39] text-white font-extrabold text-sm tracking-wider shadow-lg hover:opacity-95 transition flex items-center justify-center gap-2 disabled:opacity-45"
            >
              {loadingAction === 'leave_room' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              STOP &amp; EXIT
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
