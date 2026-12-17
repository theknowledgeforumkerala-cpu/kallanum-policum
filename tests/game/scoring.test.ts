import { describe, it, expect } from 'vitest';
import { calculateRoundScores, computeGameWinners, computeLeaderboard } from '@/lib/game/scoring';
import type { GameRole } from '@/lib/types/game';

const roles: GameRole[] = [
  { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
  { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
  { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
  { id: 'r4', nameMl: 'മന്ത്രി', points: 1000, isPolice: false, isThief: false, slotIndex: 3 },
];

describe('Scoring Engine & Leaderboard', () => {
  const assignments = [
    { memberId: 'm1', role: roles[0] },
    { memberId: 'm2', role: roles[1] },
    { memberId: 'm3', role: roles[2] },
    { memberId: 'm4', role: roles[3] },
  ];

  it('awards +100 to Police and 0 to Thief on correct guess', () => {
    const scores = calculateRoundScores(assignments, 'correct');
    expect(scores.find((s) => s.memberId === 'm1')?.awardedPoints).toBe(100);
    expect(scores.find((s) => s.memberId === 'm2')?.awardedPoints).toBe(0);
    expect(scores.find((s) => s.memberId === 'm3')?.awardedPoints).toBe(2000);
  });

  it('awards 0 to Police and +100 to Thief on wrong guess or no_guess', () => {
    for (const outcome of ['wrong', 'no_guess'] as const) {
      const scores = calculateRoundScores(assignments, outcome);
      expect(scores.find((s) => s.memberId === 'm1')?.awardedPoints).toBe(0);
      expect(scores.find((s) => s.memberId === 'm2')?.awardedPoints).toBe(100);
    }
  });

  it('returns all co-winners on exact score ties', () => {
    const winners = computeGameWinners([
      { memberId: 'm1', totalPoints: 2500 },
      { memberId: 'm2', totalPoints: 2500 },
      { memberId: 'm3', totalPoints: 1800 },
    ]);
    expect(winners).toEqual(['m1', 'm2']);
  });

  it('computes lifetime leaderboard, police accuracy, and win streaks', () => {
    const board = computeLeaderboard([
      {
        winnerMemberIds: ['m1'],
        scores: [
          { memberId: 'm1', totalPoints: 3000 },
          { memberId: 'm2', totalPoints: 1500 },
        ],
        policeRounds: [{ policeMemberId: 'm1', isCorrect: true }],
      },
      {
        winnerMemberIds: ['m1'],
        scores: [
          { memberId: 'm1', totalPoints: 4500 },
          { memberId: 'm2', totalPoints: 2000 },
        ],
        policeRounds: [{ policeMemberId: 'm1', isCorrect: false }],
      },
    ]);

    expect(board.m1.wins).toBe(2);
    expect(board.m1.bestWinStreak).toBe(2);
    expect(board.m1.highestSingleGameScore).toBe(4500);
    expect(board.m1.policeAttempts).toBe(2);
    expect(board.m1.policeCorrect).toBe(1);
    expect(board.m2.wins).toBe(0);
  });
});
