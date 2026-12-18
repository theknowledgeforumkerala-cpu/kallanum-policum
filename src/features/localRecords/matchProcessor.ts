import type { RoomSnapshot } from '@/lib/transport/types';
import {
  DEFAULT_STATISTICS,
  localDb,
  type CompletedMatchRecord,
  type MatchStandingEntry,
  type PlayerStatistics,
  type UnlockedAchievement,
} from '@/features/localRecords/localDb';

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  conditionText: string;
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: 'champion',
    name: 'Champion',
    description: 'Claimed first place on the family ledger.',
    conditionText: 'Win 1 completed match',
  },
  {
    id: 'sharpest_police',
    name: 'Sharpest Police',
    description: 'Caught the Thief red-handed with keen observation.',
    conditionText: 'Make 3 successful Police guesses',
  },
  {
    id: 'master_of_disguise',
    name: 'Master of Disguise',
    description: 'Slipped past the Police without raising suspicion.',
    conditionText: 'Escape as Thief 3 times',
  },
  {
    id: 'unlucky_detective',
    name: 'Unlucky Detective',
    description: 'Even the best detectives have a rough night at the table.',
    conditionText: 'Miss 3 Police guesses or play 3+ matches without a win',
  },
  {
    id: 'veteran',
    name: 'Veteran',
    description: 'A seasoned regular at the Kallanum Policum table.',
    conditionText: 'Complete 10 matches',
  },
];

function isPoliceRoleName(nameMl: string): boolean {
  const n = nameMl.toLowerCase();
  return nameMl.includes('പോലീസ്') || n.includes('police');
}

function isThiefRoleName(nameMl: string): boolean {
  const n = nameMl.toLowerCase();
  return nameMl.includes('കള്ളൻ') || n.includes('thief') || n.includes('kallan');
}

export function extractCompletedMatchRecord(
  snapshot: RoomSnapshot,
  currentMemberId: string,
  fallbackDisplayName?: string
): CompletedMatchRecord | null {
  if (snapshot.gameStatus !== 'completed' || !snapshot.gameId) {
    return null;
  }

  const participants = snapshot.members.filter((m) => !m.isSpectator);
  if (participants.length === 0) return null;

  const totals = new Map<string, number>();
  const rolesByMember = new Map<string, string[]>();

  for (const p of participants) {
    totals.set(p.id, 0);
    rolesByMember.set(p.id, []);
  }

  // Only completed rounds in score_history have publicly revealed roles & awarded points
  for (const s of snapshot.scores) {
    totals.set(s.memberId, (totals.get(s.memberId) ?? 0) + s.awardedPoints);
    const list = rolesByMember.get(s.memberId) ?? [];
    if (s.roleNameMl && !list.includes(s.roleNameMl)) {
      list.push(s.roleNameMl);
    }
    rolesByMember.set(s.memberId, list);
  }

  const maxScore = Math.max(0, ...Array.from(totals.values()));
  const winnerIds =
    snapshot.winnerMemberIds && snapshot.winnerMemberIds.length > 0
      ? snapshot.winnerMemberIds
      : Array.from(totals.entries())
          .filter(([, pts]) => pts === maxScore)
          .map(([id]) => id);

  const sorted = [...participants].sort(
    (a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0)
  );

  // Tie-aware ranking (e.g. 1, 1, 3)
  const standings: MatchStandingEntry[] = [];
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const member = sorted[i];
    const pts = totals.get(member.id) ?? 0;
    if (i > 0 && pts < (totals.get(sorted[i - 1].id) ?? 0)) {
      currentRank = i + 1;
    }
    standings.push({
      memberId: member.id,
      displayName: member.displayName,
      totalPoints: pts,
      rank: currentRank,
      isWinner: winnerIds.includes(member.id),
      isRemoved: member.connectionStatus === 'removed_due_to_disconnect',
      revealedRoles: rolesByMember.get(member.id) ?? [],
    });
  }

  const localStanding =
    standings.find((s) => s.memberId === currentMemberId) ??
    standings.find((s) => fallbackDisplayName && s.displayName === fallbackDisplayName);

  const localMember = participants.find((m) => m.id === (localStanding?.memberId ?? currentMemberId));

  let localPoliceCorrect = 0;
  let localPoliceWrong = 0;
  let localThiefEscapes = 0;

  for (const s of snapshot.scores) {
    if (s.memberId !== (localStanding?.memberId ?? currentMemberId)) continue;
    if (isPoliceRoleName(s.roleNameMl)) {
      if (s.awardedPoints >= 100) localPoliceCorrect += 1;
      else localPoliceWrong += 1;
    } else if (isThiefRoleName(s.roleNameMl)) {
      if (s.awardedPoints >= 100) localThiefEscapes += 1;
    }
  }

  const completedAt = new Date().toISOString();
  const firstEventMs = snapshot.events?.[snapshot.events.length - 1]?.createdAt
    ? Date.parse(snapshot.events[snapshot.events.length - 1].createdAt)
    : NaN;
  const durationSec = Number.isFinite(firstEventMs)
    ? Math.max(10, Math.round((Date.now() - firstEventMs) / 1000))
    : null;

  const titles: string[] = [];
  if (localStanding?.isWinner) titles.push('Grand Champion');
  if (localPoliceCorrect >= 2) titles.push('Eagle-Eyed Inspector');
  if (localThiefEscapes >= 2) titles.push('Phantom Thief');
  if (!localStanding?.isWinner && localStanding && localStanding.rank <= 2) {
    titles.push('Close Contender');
  }
  if (titles.length === 0) titles.push('Table Regular');

  return {
    matchId: snapshot.gameId,
    roomCode: snapshot.roomCode,
    roomName: snapshot.roomName,
    completedAt,
    durationSec,
    localMemberId: localStanding?.memberId ?? currentMemberId,
    localPlayerName: localMember?.displayName ?? fallbackDisplayName ?? 'Player',
    localRank: localStanding?.rank ?? standings.length,
    localPoints: localStanding?.totalPoints ?? 0,
    localWon: Boolean(localStanding?.isWinner),
    localPoliceCorrect,
    localPoliceWrong,
    localThiefEscapes,
    winnerNames: standings.filter((s) => s.isWinner).map((s) => s.displayName),
    standings,
    earnedTitles: titles,
    unlockedAchievementIds: [],
  };
}

export function recalculateStatistics(matches: CompletedMatchRecord[]): PlayerStatistics {
  if (matches.length === 0) {
    return { ...DEFAULT_STATISTICS, updatedAt: new Date().toISOString() };
  }

  const chronological = [...matches].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  let matchesWon = 0;
  let totalPoints = 0;
  let successfulPoliceGuesses = 0;
  let successfulThiefEscapes = 0;
  let currentWinStreak = 0;
  let bestWinStreak = 0;

  for (const m of chronological) {
    totalPoints += m.localPoints;
    successfulPoliceGuesses += m.localPoliceCorrect;
    successfulThiefEscapes += m.localThiefEscapes;
    if (m.localWon) {
      matchesWon += 1;
      currentWinStreak += 1;
      if (currentWinStreak > bestWinStreak) bestWinStreak = currentWinStreak;
    } else {
      currentWinStreak = 0;
    }
  }

  const totalWrongPolice = chronological.reduce((sum, m) => sum + m.localPoliceWrong, 0);
  void totalWrongPolice;

  return {
    id: 'default',
    matchesPlayed: chronological.length,
    matchesWon,
    totalPoints,
    successfulPoliceGuesses,
    successfulThiefEscapes,
    winRate: Math.round((matchesWon / chronological.length) * 100),
    bestWinStreak,
    currentWinStreak,
    updatedAt: new Date().toISOString(),
  };
}

export function evaluateNewAchievements(
  matches: CompletedMatchRecord[],
  stats: PlayerStatistics,
  existingIds: Set<string>
): UnlockedAchievement[] {
  const totalPoliceWrong = matches.reduce((sum, m) => sum + m.localPoliceWrong, 0);
  const nowIso = new Date().toISOString();
  const newlyUnlocked: UnlockedAchievement[] = [];

  const check = (id: string, condition: boolean) => {
    if (!condition || existingIds.has(id)) return;
    const def = ACHIEVEMENT_DEFINITIONS.find((d) => d.id === id);
    if (!def) return;
    newlyUnlocked.push({
      ...def,
      unlockedAt: nowIso,
    });
  };

  check('champion', stats.matchesWon >= 1);
  check('sharpest_police', stats.successfulPoliceGuesses >= 3);
  check('master_of_disguise', stats.successfulThiefEscapes >= 3);
  check('unlucky_detective', totalPoliceWrong >= 3 || (stats.matchesPlayed >= 3 && stats.matchesWon === 0));
  check('veteran', stats.matchesPlayed >= 10);

  return newlyUnlocked;
}

export async function processCompletedMatchLocally(
  snapshot: RoomSnapshot,
  currentMemberId: string,
  fallbackDisplayName?: string
): Promise<{
  alreadyProcessed: boolean;
  record: CompletedMatchRecord | null;
  statistics: PlayerStatistics;
  newlyUnlocked: UnlockedAchievement[];
}> {
  if (snapshot.gameStatus !== 'completed' || !snapshot.gameId) {
    return {
      alreadyProcessed: false,
      record: null,
      statistics: await localDb.getStatistics(),
      newlyUnlocked: [],
    };
  }

  const existing = await localDb.getMatch(snapshot.gameId);
  if (existing) {
    return {
      alreadyProcessed: true,
      record: existing,
      statistics: await localDb.getStatistics(),
      newlyUnlocked: [],
    };
  }

  const record = extractCompletedMatchRecord(snapshot, currentMemberId, fallbackDisplayName);
  if (!record) {
    return {
      alreadyProcessed: false,
      record: null,
      statistics: await localDb.getStatistics(),
      newlyUnlocked: [],
    };
  }

  const previousMatches = await localDb.getAllMatches();
  const allMatches = [record, ...previousMatches];
  const statistics = recalculateStatistics(allMatches);

  const existingAchievements = await localDb.getAchievements();
  const existingIds = new Set(existingAchievements.map((a) => a.id));
  const newlyUnlocked = evaluateNewAchievements(allMatches, statistics, existingIds);

  record.unlockedAchievementIds = newlyUnlocked.map((a) => a.id);

  await localDb.put('completed_matches', record as unknown as Record<string, unknown>);
  await localDb.put('player_statistics', statistics as unknown as Record<string, unknown>);

  for (const ach of newlyUnlocked) {
    await localDb.put('achievements', ach as unknown as Record<string, unknown>);
  }

  for (const title of record.earnedTitles) {
    await localDb.put('earned_titles', {
      id: `${record.matchId}:${title}`,
      title,
      matchId: record.matchId,
      earnedAt: record.completedAt,
    });
  }

  return {
    alreadyProcessed: false,
    record,
    statistics,
    newlyUnlocked,
  };
}
