import { describe, expect, it } from 'vitest';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import { COUNTDOWN_TOTAL_MS } from '@/lib/game/stateMachine';

describe('Seamless Gameplay Enhancements (Interrogation, Suspicion, Reactions, Score Reveal)', () => {
  it('runs full 4-player round with Interrogation, Private Suspicion Board, Police Guess, and Public Reveal summary', async () => {
    const api = new LocalDevTransport();
    const t0 = 1_000_000;

    const c = await api.createRoom({ roomName: 'Family', displayName: 'Muhammed', nowMs: t0 });
    const roomCode = c.roomCode;
    const m1 = c.memberId;
    const m2 = (await api.joinRoom({ roomCode, displayName: 'Nihal', nowMs: t0 })).memberId;
    const m3 = (await api.joinRoom({ roomCode, displayName: 'Salman', nowMs: t0 })).memberId;
    const m4 = (await api.joinRoom({ roomCode, displayName: 'Ameen', nowMs: t0 })).memberId;
    const members = [m1, m2, m3, m4];

    await api.configureGame({
      roomCode,
      actorMemberId: m1,
      totalCycles: 1,
      roles: [
        { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
        { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
        { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
        { id: 'r4', nameMl: 'രാജ്ഞി', points: 1500, isPolice: false, isThief: false, slotIndex: 3 },
      ],
      settings: {},
    });

    for (const m of members) {
      await api.setReady({ roomCode, memberId: m, isReady: true, nowMs: t0 });
    }
    await api.tickCountdown({ roomCode, nowMs: t0 + COUNTDOWN_TOTAL_MS + 100 });

    await api.performTurnAction({ roomCode, memberId: m1, action: 'fold' });
    await api.performTurnAction({ roomCode, memberId: m1, action: 'shake' });
    await api.performTurnAction({ roomCode, memberId: m1, action: 'drop' });

    let policeId = '';
    let thiefId = '';
    const others: string[] = [];
    for (let i = 0; i < members.length; i++) {
      const res = await api.pickPaper({ roomCode, memberId: members[i], paperIndex: i });
      if (res.mySecretRole.isPolice) policeId = members[i];
      else if (res.mySecretRole.isThief) thiefId = members[i];
      else others.push(members[i]);
    }

    // 1. After all papers are picked, round enters interrogation
    let snap = await api.getSnapshot({ roomCode });
    expect(snap.currentRound?.phase).toBe('interrogation');
    expect(snap.suspicionSummary).toBeNull();

    // Only Police can ask; 1 question max
    await expect(
      api.askInterrogation({ roomCode, memberId: others[0], question: 'Who is it?' })
    ).rejects.toThrow(/Police/i);

    snap = await api.askInterrogation({
      roomCode,
      memberId: policeId,
      question: 'Where were you when the lights went out?',
    });
    expect(snap.currentRound?.interrogation?.question).toBe('Where were you when the lights went out?');

    await expect(
      api.askInterrogation({ roomCode, memberId: policeId, question: 'Second question?' })
    ).rejects.toThrow(/already/i);

    // Non-police players can respond once; Police cannot respond
    await expect(
      api.respondInterrogation({ roomCode, memberId: policeId, responseText: 'Me?' })
    ).rejects.toThrow(/Police/i);

    snap = await api.respondInterrogation({
      roomCode,
      memberId: others[0],
      responseText: "I didn't see anything.",
    });
    expect(snap.currentRound?.interrogation?.responses).toHaveLength(1);

    await expect(
      api.respondInterrogation({ roomCode, memberId: others[0], responseText: 'Changed mind' })
    ).rejects.toThrow(/Already/i);

    // 2. Private Suspicion Board: players submit & can update before lock; hidden from snapshot
    await api.submitSuspicion({ roomCode, memberId: others[0], suspectedMemberId: others[1] });
    await api.submitSuspicion({ roomCode, memberId: others[0], suspectedMemberId: thiefId });
    await api.submitSuspicion({ roomCode, memberId: others[1], suspectedMemberId: others[0] });

    const mySusp = await api.getMySuspicion({ roomCode, memberId: others[0] });
    expect(mySusp.suspectedMemberId).toBe(thiefId);

    snap = await api.getSnapshot({ roomCode });
    expect(snap.suspicionSummary).toBeNull();

    // 3. Police proceeds to guess (or timer expires) -> police_guess
    snap = await api.advanceInterrogation({ roomCode, memberId: policeId });
    expect(snap.currentRound?.phase).toBe('police_guess');

    // Suspicion board is locked after interrogation ends
    await expect(
      api.submitSuspicion({ roomCode, memberId: others[1], suspectedMemberId: thiefId })
    ).rejects.toThrow(/locked/i);

    // 4. Police makes correct guess -> public_reveal exposes suspicionSummary
    snap = await api.submitPoliceGuess({
      roomCode,
      policeMemberId: policeId,
      guessedMemberId: thiefId,
    });
    expect(snap.currentRound?.phase).toBe('public_reveal');
    expect(snap.currentRound?.guessOutcome).toBe('correct');
    expect(snap.suspicionSummary?.totalVotes).toBe(2);
    expect(snap.suspicionSummary?.correctCount).toBe(1);

    // 5. All players reveal -> scoring completes once with original scoring rules
    for (const m of members) {
      snap = await api.revealRole({ roomCode, memberId: m });
    }
    expect(snap.currentRound?.phase).toBe('completed');
    const policeScore = snap.scores.find((s) => s.memberId === policeId)?.awardedPoints;
    const thiefScore = snap.scores.find((s) => s.memberId === thiefId)?.awardedPoints;
    expect(policeScore).toBe(100);
    expect(thiefScore).toBe(0);
  });

  it('allows non-police to advance interrogation once server deadline expires', async () => {
    const api = new LocalDevTransport();
    const t0 = 2_000_000;
    const c = await api.createRoom({ roomName: 'Timer Test', displayName: 'Host', nowMs: t0 });
    const roomCode = c.roomCode;
    const m1 = c.memberId;
    const m2 = (await api.joinRoom({ roomCode, displayName: 'P2', nowMs: t0 })).memberId;
    const m3 = (await api.joinRoom({ roomCode, displayName: 'P3', nowMs: t0 })).memberId;
    const m4 = (await api.joinRoom({ roomCode, displayName: 'P4', nowMs: t0 })).memberId;
    const members = [m1, m2, m3, m4];

    await api.configureGame({
      roomCode,
      actorMemberId: m1,
      totalCycles: 1,
      roles: [
        { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
        { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
        { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
        { id: 'r4', nameMl: 'രാജ്ഞി', points: 1500, isPolice: false, isThief: false, slotIndex: 3 },
      ],
      settings: {},
    });
    for (const m of members) await api.setReady({ roomCode, memberId: m, isReady: true, nowMs: t0 });
    await api.tickCountdown({ roomCode, nowMs: t0 + COUNTDOWN_TOTAL_MS + 100 });
    await api.performTurnAction({ roomCode, memberId: m1, action: 'fold' });
    await api.performTurnAction({ roomCode, memberId: m1, action: 'shake' });
    await api.performTurnAction({ roomCode, memberId: m1, action: 'drop' });

    let nonPoliceId = '';
    for (let i = 0; i < members.length; i++) {
      const res = await api.pickPaper({ roomCode, memberId: members[i], paperIndex: i });
      if (!res.mySecretRole.isPolice && !nonPoliceId) nonPoliceId = members[i];
    }

    // Cannot advance early as non-police
    await expect(
      api.advanceInterrogation({ roomCode, memberId: nonPoliceId, nowMs: Date.now() })
    ).rejects.toThrow(/Police/i);

    // Can advance once deadline passes
    const snap = await api.advanceInterrogation({
      roomCode,
      memberId: nonPoliceId,
      nowMs: Date.now() + 30_000,
    });
    expect(snap.currentRound?.phase).toBe('police_guess');
  });
});
