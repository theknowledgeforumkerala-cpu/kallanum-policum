import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  ChevronLeft,
  Clock,
  Download,
  History,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  DEFAULT_STATISTICS,
  localDb,
  type CompletedMatchRecord,
  type EarnedTitleRecord,
  type PlayerStatistics,
  type UnlockedAchievement,
} from '@/features/localRecords/localDb';
import { ACHIEVEMENT_DEFINITIONS } from '@/features/localRecords/matchProcessor';
import { AchievementArtwork } from '@/features/localRecords/AchievementArtwork';
import { shareOrDownloadResultsCard } from '@/features/localRecords/resultsCardGenerator';

interface MyRecordsModalProps {
  open: boolean;
  onClose: () => void;
}

type RecordsTab = 'stats' | 'achievements' | 'history';

export function MyRecordsModal({ open, onClose }: MyRecordsModalProps) {
  const [tab, setTab] = useState<RecordsTab>('stats');
  const [stats, setStats] = useState<PlayerStatistics>(DEFAULT_STATISTICS);
  const [achievements, setAchievements] = useState<UnlockedAchievement[]>([]);
  const [titles, setTitles] = useState<EarnedTitleRecord[]>([]);
  const [matches, setMatches] = useState<CompletedMatchRecord[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<CompletedMatchRecord | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      localDb.getStatistics(),
      localDb.getAchievements(),
      localDb.getEarnedTitles(),
      localDb.getAllMatches(),
    ]).then(([st, ach, tit, mat]) => {
      if (cancelled) return;
      setStats(st);
      setAchievements(ach);
      setTitles(tit);
      setMatches(mat);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const unlockedMap = new Map(achievements.map((a) => [a.id, a]));

  const handleShare = async (match: CompletedMatchRecord) => {
    setSharingId(match.matchId);
    setShareNote(null);
    try {
      const mode = await shareOrDownloadResultsCard(match);
      setShareNote(mode === 'shared' ? 'Results card shared!' : 'Results card downloaded!');
    } catch {
      setShareNote('Could not generate results card.');
    } finally {
      setSharingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1F2D3D]/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-3xl bg-[#FAF5E8] border-2 border-[#C9972C] shadow-2xl flex flex-col overflow-hidden animate-page">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FFFDF7] border-b border-[#1F2D3D]/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {selectedMatch ? (
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                className="p-1.5 rounded-full hover:bg-[#EFECE3] text-[#1F2D3D]"
                aria-label="Back to match history"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#C9972C]/20 text-[#C9972C] flex items-center justify-center">
                <Trophy className="w-5 h-5" />
              </div>
            )}
            <div>
              <h2 className="font-hand text-2xl font-bold text-[#1F2D3D] leading-none">
                {selectedMatch ? selectedMatch.roomName : 'My Records'}
              </h2>
              <p className="text-[11px] text-[#7A828C] mt-0.5">
                Saved locally on this device
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedMatch(null);
              onClose();
            }}
            className="p-2 rounded-full hover:bg-[#EFECE3] text-[#1F2D3D]"
            aria-label="Close My Records"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs (hidden when viewing a match detail) */}
        {!selectedMatch && (
          <div className="px-5 pt-3 flex gap-2 border-b border-[#1F2D3D]/10 bg-[#FFFDF7]">
            {[
              { id: 'stats' as const, label: 'Stats', icon: BarChart3 },
              { id: 'achievements' as const, label: 'Awards & Titles', icon: Award },
              { id: 'history' as const, label: 'Match History', icon: History },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold rounded-t-xl border-b-2 transition-colors ${
                  tab === id
                    ? 'border-[#C9972C] text-[#1F2D3D] bg-[#FAF5E8]'
                    : 'border-transparent text-[#7A828C] hover:text-[#1F2D3D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {selectedMatch ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#2F6F73]">
                    {new Date(selectedMatch.completedAt).toLocaleString()}
                  </div>
                  <div className="font-hand text-2xl font-bold text-[#1F2D3D] mt-0.5">
                    Winner: {selectedMatch.winnerNames.join(' & ') || 'Champion'}
                  </div>
                  {selectedMatch.durationSec && (
                    <div className="flex items-center gap-1 text-xs text-[#7A828C] mt-1">
                      <Clock className="w-3.5 h-3.5" />
                      Duration: {Math.floor(selectedMatch.durationSec / 60)}m{' '}
                      {selectedMatch.durationSec % 60}s
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleShare(selectedMatch)}
                  disabled={sharingId === selectedMatch.matchId}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F2D3D] text-white text-xs font-extrabold hover:bg-[#2c3f55] transition-colors disabled:opacity-60"
                >
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                    <Share2 className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {sharingId === selectedMatch.matchId ? 'Creating...' : 'Share Results Card'}
                </button>
              </div>

              {shareNote && (
                <div className="px-3 py-2 rounded-xl bg-[#2F6F73]/10 text-[#2F6F73] text-xs font-bold text-center">
                  {shareNote}
                </div>
              )}

              <div className="rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 p-4 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#1F2D3D] mb-2">
                  Final Standings & Revealed Roles
                </div>
                {selectedMatch.standings.map((s) => (
                  <div
                    key={s.memberId}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${
                      s.isWinner
                        ? 'bg-[#C9972C]/15 border-[#C9972C]'
                        : 'bg-[#FAF5E8] border-[#1F2D3D]/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-[#2F6F73]">#{s.rank}</span>
                        <span className="text-sm font-bold text-[#1F2D3D] truncate">
                          {s.displayName}
                          {s.isRemoved ? ' (Left)' : ''}
                        </span>
                      </div>
                      {s.revealedRoles.length > 0 && (
                        <div className="text-[11px] text-[#7A828C] mt-0.5 truncate">
                          Revealed: {s.revealedRoles.join(', ')}
                        </div>
                      )}
                    </div>
                    <span className="text-sm font-extrabold text-[#1F2D3D] shrink-0">
                      {s.totalPoints} pts
                    </span>
                  </div>
                ))}
              </div>

              {selectedMatch.earnedTitles.length > 0 && (
                <div className="rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 p-4">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#1F2D3D] mb-2">
                    Titles Earned
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedMatch.earnedTitles.map((t) => (
                      <span
                        key={t}
                        className="px-3 py-1 rounded-full bg-[#C9972C]/20 text-[#1F2D3D] text-xs font-bold"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'stats' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Matches Played', value: stats.matchesPlayed },
                  { label: 'Matches Won', value: stats.matchesWon },
                  { label: 'Win Rate', value: `${stats.winRate}%` },
                  { label: 'Total Points', value: stats.totalPoints.toLocaleString() },
                  { label: 'Police Catches', value: stats.successfulPoliceGuesses },
                  { label: 'Thief Escapes', value: stats.successfulThiefEscapes },
                  { label: 'Best Win Streak', value: stats.bestWinStreak },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/12 p-4 text-center paper-card-shadow"
                  >
                    <div className="font-hand text-3xl font-bold text-[#1F2D3D]">{card.value}</div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#7A828C] mt-1">
                      {card.label}
                    </div>
                  </div>
                ))}
              </div>

              {stats.matchesPlayed === 0 && (
                <div className="rounded-2xl bg-[#FFFDF7] border border-dashed border-[#1F2D3D]/20 p-6 text-center">
                  <Shield className="w-8 h-8 text-[#C9972C] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#1F2D3D]">No completed matches recorded yet</p>
                  <p className="text-xs text-[#7A828C] mt-1">
                    Finish a game with your family or friends to build your personal ledger!
                  </p>
                </div>
              )}
            </div>
          ) : tab === 'achievements' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACHIEVEMENT_DEFINITIONS.map((def) => {
                  const unlocked = unlockedMap.get(def.id);
                  return (
                    <div
                      key={def.id}
                      className={`rounded-2xl border p-3.5 flex items-center gap-3 ${
                        unlocked
                          ? 'bg-[#FFFDF7] border-[#C9972C] paper-card-shadow'
                          : 'bg-[#F7F1E1]/60 border-[#1F2D3D]/10'
                      }`}
                    >
                      <AchievementArtwork achievementId={def.id} unlocked={Boolean(unlocked)} />
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#1F2D3D]">{def.name}</div>
                        <div className="text-xs text-[#7A828C] leading-snug">{def.description}</div>
                        <div className="text-[10px] font-bold text-[#2F6F73] mt-1">
                          {unlocked
                            ? `Unlocked ${new Date(unlocked.unlockedAt).toLocaleDateString()}`
                            : def.conditionText}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/12 p-4">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#1F2D3D] mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#C9972C]" />
                  Recent Match Titles
                </div>
                {titles.length === 0 ? (
                  <p className="text-xs text-[#7A828C]">
                    Complete a match to earn your first title.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {Array.from(new Set(titles.map((t) => t.title))).map((title) => (
                      <span
                        key={title}
                        className="px-3 py-1 rounded-full bg-[#C9972C]/20 text-[#1F2D3D] text-xs font-bold"
                      >
                        {title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {matches.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFDF7] border border-dashed border-[#1F2D3D]/20 p-6 text-center">
                  <Calendar className="w-8 h-8 text-[#2F6F73] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#1F2D3D]">No match history yet</p>
                  <p className="text-xs text-[#7A828C] mt-1">
                    Completed matches are saved here automatically on your device.
                  </p>
                </div>
              ) : (
                matches.map((m) => (
                  <button
                    key={m.matchId}
                    type="button"
                    onClick={() => setSelectedMatch(m)}
                    className="w-full text-left rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 hover:border-[#C9972C] p-4 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-[#1F2D3D] truncate">
                          {m.roomName}
                        </span>
                        {m.localWon && (
                          <span className="px-2 py-0.5 rounded-full bg-[#C9972C]/20 text-[#B84A39] text-[10px] font-extrabold">
                            WON
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#7A828C] mt-0.5">
                        {new Date(m.completedAt).toLocaleDateString()} &bull; Winner:{' '}
                        {m.winnerNames.join(' & ')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-extrabold text-[#1F2D3D]">
                        {m.localPoints} pts
                      </div>
                      <div className="text-[11px] text-[#2F6F73] font-bold">
                        Rank #{m.localRank}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#FFFDF7] border-t border-[#1F2D3D]/10 text-[11px] text-[#7A828C] text-center">
          Records are stored locally on this device and are not synced across devices.
        </div>
      </div>
    </div>
  );
}
