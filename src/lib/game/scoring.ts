import type { GameRole, GuessOutcome, LeaderboardEntry } from '@/lib/types/game';

export const POLICE_WIN_POINTS = 100;
export const THIEF_ESCAPE_POINTS = 100;

export function calculateRoundScores(
  assignments: { memberId: string; role: GameRole }[],
  guessOutcome: Exclude<GuessOutcome, null>
): { memberId: string; gameRoleId: string; basePoints: number; awardedPoints: number }[] {
  return assignments.map(({ memberId, role }) => {
    let awardedPoints = role.points;

    if (role.isPolice) {
      awardedPoints = guessOutcome === 'correct' ? POLICE_WIN_POINTS : 0;
    } else if (role.isThief) {
      awardedPoints = guessOutcome === 'correct' ? 0 : THIEF_ESCAPE_POINTS;
    }

    return {
      memberId,
      gameRoleId: role.id,
      basePoints: role.points,
      awardedPoints,
    };
  });
}

export function computeGameWinners(totals: { memberId: string; totalPoints: number }[]): string[] {
  if (totals.length === 0) return [];
  const maxScore = Math.max(...totals.map((t) => t.totalPoints));
  return totals.filter((t) => t.totalPoints === maxScore).map((t) => t.memberId);
}

export function computeLeaderboard(
  games: {
    winnerMemberIds: string[];
    scores: { memberId: string; totalPoints: number }[];
    policeRounds: { policeMemberId: string; isCorrect: boolean }[];
  }[]
): Record<string, LeaderboardEntry> {
  const board: Record<string, LeaderboardEntry> = {};

  const ensure = (memberId: string): LeaderboardEntry => {
    if (!board[memberId]) {
      board[memberId] = {
        memberId,
        gamesPlayed: 0,
        wins: 0,
        totalPoints: 0,
        highestSingleGameScore: 0,
        policeAttempts: 0,
        policeCorrect: 0,
        currentWinStreak: 0,
        bestWinStreak: 0,
      };
    }
    return board[memberId];
  };

  for (const game of games) {
    const winnerSet = new Set(game.winnerMemberIds);

    for (const s of game.scores) {
      const entry = ensure(s.memberId);
      entry.gamesPlayed += 1;
      entry.totalPoints += s.totalPoints;
      if (s.totalPoints > entry.highestSingleGameScore) {
        entry.highestSingleGameScore = s.totalPoints;
      }

      if (winnerSet.has(s.memberId)) {
        entry.wins += 1;
        entry.currentWinStreak += 1;
        if (entry.currentWinStreak > entry.bestWinStreak) {
          entry.bestWinStreak = entry.currentWinStreak;
        }
      } else {
        entry.currentWinStreak = 0;
      }
    }

    for (const pr of game.policeRounds) {
      const entry = ensure(pr.policeMemberId);
      entry.policeAttempts += 1;
      if (pr.isCorrect) {
        entry.policeCorrect += 1;
      }
    }
  }

  return board;
}
