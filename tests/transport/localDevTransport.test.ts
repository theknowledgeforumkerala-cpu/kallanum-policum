import { describe, it, expect } from 'vitest';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import type { GameRole } from '@/lib/types/game';

const roles: GameRole[] = [
  { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
  { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
  { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
  { id: 'r4', nameMl: 'മന്ത്രി', points: 1000, isPolice: false, isThief: false, slotIndex: 3 },
];

describe('LocalDevTransport End-to-End 4-Player Game Cycle', () => {
  it('runs Start Countdown (with 4s lock) and 4 complete scoring rounds (1 turn = 1 round)', async () => {
    const api = new LocalDevTransport();
    const { roomCode, memberId: m1 } = await api.createRoom({
      roomName: 'Family Room',
      displayName: 'Muhammed',
    });
    const { memberId: m2 } = await api.joinRoom({ roomCode, displayName: 'Nihal' });
    const { memberId: m3 } = await api.joinRoom({ roomCode, displayName: 'Muhammed K' });
    const { memberId: m4 } = await api.joinRoom({ roomCode, displayName: 'Ameen' });
    const members = [m1, m2, m3, m4];

    await api.configureGame({
      roomCode,
      actorMemberId: m1,
      roles,
      totalCycles: 1,
      settings: {},
    });

    const t0 = 1_700_000_000_000;
    for (const m of members) {
      await api.setReady({ roomCode, memberId: m, isReady: true, nowMs: t0 });
    }

    // Cancel during 0-4s window
    const cancelled = await api.setReady({ roomCode, memberId: m2, isReady: false, nowMs: t0 + 2_000 });
    expect(cancelled.countdown.status).toBe('lobby');

    // Re-confirm all ready
    const t1 = t0 + 3_000;
    for (const m of members) {
      await api.setReady({ roomCode, memberId: m, isReady: true, nowMs: t1 });
    }

    // After 4s lock, cancel and new join must be rejected
    await expect(
      api.setReady({ roomCode, memberId: m2, isReady: false, nowMs: t1 + 4_500 })
    ).rejects.toThrow();
    await expect(
      api.joinRoom({ roomCode, displayName: 'Intruder', nowMs: t1 + 4_500 })
    ).rejects.toThrow();

    // Launch at 8s
    let snap = await api.tickCountdown({ roomCode, nowMs: t1 + 8_000 });
    expect(snap.countdown.status).toBe('in_progress');
    expect(snap.currentRound?.roundNumber).toBe(1);

    // Play all 4 rounds (each player folds once -> 4 complete scoring rounds)
    for (let r = 0; r < 4; r++) {
      const folder = snap.currentRound!.folderMemberId;
      expect(folder).toBe(members[r]);

      await api.performTurnAction({ roomCode, memberId: folder, action: 'fold' });
      await api.performTurnAction({ roomCode, memberId: folder, action: 'shake' });
      await api.performTurnAction({ roomCode, memberId: folder, action: 'drop' });

      let policeId = '';
      let targetId = '';
      for (let i = 0; i < members.length; i++) {
        const picked = await api.pickPaper({ roomCode, memberId: members[i], paperIndex: i });
        if (picked.mySecretRole.isPolice) policeId = members[i];
        else if (!targetId) targetId = members[i];
      }

      await api.advanceInterrogation({ roomCode, memberId: policeId });
      await api.submitPoliceGuess({
        roomCode,
        policeMemberId: policeId,
        guessedMemberId: targetId,
      });

      for (const m of members) {
        snap = await api.revealRole({ roomCode, memberId: m });
      }
      expect(snap.currentRound?.phase).toBe('completed');
      expect(snap.scores.length).toBe((r + 1) * 4);

      snap = await api.advanceRound({ roomCode, actorMemberId: m1 });
    }

    expect(snap.countdown.status).toBe('completed');
    expect(Object.keys(snap.leaderboard).length).toBe(4);
  });
});
