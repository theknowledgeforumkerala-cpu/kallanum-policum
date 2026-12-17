import { describe, it, expect } from 'vitest';
import {
  advanceFoldState,
  canJoinRoomSession,
  canPerformTurnAction,
  canPickPaper,
  canStartCountdown,
  canSubmitPoliceGuess,
  computeCountdownState,
  createNextRoundPlan,
  resolveVideoMode,
  validateGameRoles,
} from '@/lib/game/stateMachine';
import type { GameRole, RoundState } from '@/lib/types/game';

const sampleRoles = (count: number): GameRole[] => {
  const base: GameRole[] = [
    { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
    { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
    { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
    { id: 'r4', nameMl: 'രാജ്ഞി', points: 1500, isPolice: false, isThief: false, slotIndex: 3 },
  ];
  for (let i = 4; i < count; i++) {
    base.push({
      id: `r${i + 1}`,
      nameMl: `കഥാപാത്രം-${i + 1}`,
      points: 500,
      isPolice: false,
      isThief: false,
      slotIndex: i,
    });
  }
  return base.slice(0, count);
};

describe('Game State Machine & Start Countdown Lock', () => {
  it('validates mandatory Police and Thief and rejects duplicates or wrong counts', () => {
    expect(validateGameRoles(sampleRoles(4), 4)).toEqual({ ok: true });
    expect(validateGameRoles(sampleRoles(4), 5).ok).toBe(false);

    const noPolice = sampleRoles(4).map((r) => ({ ...r, isPolice: false }));
    expect(validateGameRoles(noPolice, 4).ok).toBe(false);

    const dupRoles = sampleRoles(4);
    dupRoles[3] = { ...dupRoles[3], nameMl: 'രാജാവ്' };
    expect(validateGameRoles(dupRoles, 4).ok).toBe(false);
  });

  it('enforces 1-10 video+voice and 11-15 voice-only rule', () => {
    expect(resolveVideoMode(4)).toBe('video_voice');
    expect(resolveVideoMode(10)).toBe('video_voice');
    expect(resolveVideoMode(11)).toBe('voice_only');
    expect(resolveVideoMode(15)).toBe('voice_only');
  });

  it('enforces 8-second start countdown with 0-4s cancellation and 4-8s irreversible lock', () => {
    const readyPlayers = [
      { isReady: true },
      { isReady: true },
      { isReady: true },
      { isReady: true },
    ];
    expect(canStartCountdown(readyPlayers, sampleRoles(4))).toEqual({ ok: true });
    expect(canStartCountdown([{ isReady: true }, { isReady: false }, { isReady: true }, { isReady: true }], sampleRoles(4)).ok).toBe(false);

    const t0 = 1_700_000_000_000;
    const snapshot = {
      status: 'start_countdown' as const,
      countdownStartedAt: new Date(t0).toISOString(),
      countdownLockAt: new Date(t0 + 4_000).toISOString(),
      countdownEndsAt: new Date(t0 + 8_000).toISOString(),
      isJoinLocked: false,
    };

    // At +2s: cancellation allowed, join not yet locked
    const at2s = computeCountdownState(snapshot, t0 + 2_000);
    expect(at2s.status).toBe('start_countdown');
    expect(at2s.canCancelReady).toBe(true);
    expect(at2s.isJoinLocked).toBe(false);
    expect(canJoinRoomSession(snapshot, t0 + 2_000, 4).ok).toBe(true);

    // At +4s boundary: irreversible lock!
    const at4s = computeCountdownState(snapshot, t0 + 4_000);
    expect(at4s.status).toBe('ready_locked');
    expect(at4s.canCancelReady).toBe(false);
    expect(at4s.isJoinLocked).toBe(true);
    expect(canJoinRoomSession(snapshot, t0 + 4_000, 4).ok).toBe(false);

    // At +8s: game starts
    const at8s = computeCountdownState(snapshot, t0 + 8_000);
    expect(at8s.status).toBe('in_progress');
    expect(at8s.remainingMs).toBe(0);
  });

  it('enforces Fold -> Shake -> Drop order only by active folder', () => {
    const round: RoundState = {
      id: 'rnd-1',
      gameId: 'g-1',
      roundNumber: 1,
      cycleNumber: 1,
      folderMemberId: 'm1',
      phase: 'fold_shake_drop',
      foldState: 'idle',
      phaseDeadlineAt: null,
      policeMemberId: null,
      policeGuessMemberId: null,
      guessOutcome: null,
      isPausedForDisconnect: false,
      pausedReason: null,
    };

    expect(canPerformTurnAction(round, 'm2', 'fold')).toBe(false);
    expect(canPerformTurnAction(round, 'm1', 'shake')).toBe(false);
    expect(canPerformTurnAction(round, 'm1', 'fold')).toBe(true);

    const folded = advanceFoldState('idle', 'fold');
    const shaken = advanceFoldState(folded, 'shake');
    const dropped = advanceFoldState(shaken, 'drop');
    expect(dropped).toBe('dropped');
    expect(() => advanceFoldState('idle', 'drop')).toThrow();
  });

  it('prevents double paper pick and Police self-guess', () => {
    const pickingRound: RoundState = {
      id: 'rnd-1',
      gameId: 'g-1',
      roundNumber: 1,
      cycleNumber: 1,
      folderMemberId: 'm1',
      phase: 'picking',
      foldState: 'dropped',
      phaseDeadlineAt: null,
      policeMemberId: null,
      policeGuessMemberId: null,
      guessOutcome: null,
      isPausedForDisconnect: false,
      pausedReason: null,
    };

    const papers = [
      { paperIndex: 0, pickedByMemberId: 'm1', pickedAt: '2026-01-01T00:00:00Z' },
      { paperIndex: 1, pickedByMemberId: null, pickedAt: null },
    ];

    expect(canPickPaper(pickingRound, papers, 'm1', 1)).toBe(false);
    expect(canPickPaper(pickingRound, papers, 'm2', 0)).toBe(false);
    expect(canPickPaper(pickingRound, papers, 'm2', 1)).toBe(true);

    const guessRound: RoundState = { ...pickingRound, phase: 'police_guess', policeMemberId: 'm2' };
    expect(canSubmitPoliceGuess(guessRound, 'm2', 'm1', 'm3')).toBe(false);
    expect(canSubmitPoliceGuess(guessRound, 'm2', 'm2', 'm2')).toBe(false);
    expect(canSubmitPoliceGuess(guessRound, 'm2', 'm2', 'm3')).toBe(true);
  });

  it('schedules 1 Player Turn = 1 Complete Scoring Round across multiple cycles', () => {
    const activePlayerIds = ['m1', 'm2', 'm3', 'm4'];
    // 4 players x 3 cycles = 12 rounds
    expect(createNextRoundPlan({ activePlayerIds, totalCycles: 3, currentRoundNumber: 0 })).toEqual({
      isGameComplete: false,
      nextRoundNumber: 1,
      nextCycleNumber: 1,
      nextFolderMemberId: 'm1',
    });

    expect(createNextRoundPlan({ activePlayerIds, totalCycles: 3, currentRoundNumber: 4 })).toEqual({
      isGameComplete: false,
      nextRoundNumber: 5,
      nextCycleNumber: 2,
      nextFolderMemberId: 'm1',
    });

    expect(createNextRoundPlan({ activePlayerIds, totalCycles: 3, currentRoundNumber: 12 })).toEqual({
      isGameComplete: true,
      nextRoundNumber: 13,
      nextCycleNumber: 3,
      nextFolderMemberId: null,
    });
  });
});
