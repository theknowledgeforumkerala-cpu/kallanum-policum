import { describe, it, expect } from 'vitest';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import { evaluateConnectionTick, recordMemberHeartbeat } from '@/lib/game/connectionMonitor';
import type { GameRole, RoomMember } from '@/lib/types/game';

describe('15-Player Stress & Concurrency Verification', () => {
  it('completes a full 15-player 15-round cycle with zero duplicate turns or scores', async () => {
    const transport = new LocalDevTransport();
    const t0 = 1_700_000_000_000;

    const created = await transport.createRoom({
      roomName: '15P Stress Room',
      displayName: 'Host-1',
      maxPlayers: 15,
      nowMs: t0,
    });
    const roomCode = created.roomCode;
    const memberIds = [created.memberId];

    for (let i = 2; i <= 15; i++) {
      const joined = await transport.joinRoom({
        roomCode,
        displayName: `Player-${i}`,
        nowMs: t0 + i * 10,
      });
      memberIds.push(joined.memberId);
    }

    const roles: GameRole[] = [
      { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
      { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
      ...Array.from({ length: 13 }, (_, idx) => ({
        id: `r${idx + 3}`,
        nameMl: `കഥാപാത്രം-${idx + 3}`,
        points: (idx + 1) * 100,
        isPolice: false,
        isThief: false,
        slotIndex: idx + 2,
      })),
    ];

    await transport.configureGame({
      roomCode,
      actorMemberId: memberIds[0],
      roles,
      totalCycles: 1,
      settings: { audioMode: 'voice_only' },
    });

    for (const mId of memberIds) {
      await transport.setReady({ roomCode, memberId: mId, isReady: true, nowMs: t0 + 100 });
    }

    let snap = await transport.tickCountdown({ roomCode, nowMs: t0 + 8_500 });
    expect(snap.currentRound?.roundNumber).toBe(1);
    expect(snap.totalRounds).toBe(15);

    const seenFolders = new Set<string>();

    for (let round = 1; round <= 15; round++) {
      const folderId = snap.currentRound!.folderMemberId;
      expect(seenFolders.has(folderId)).toBe(false);
      seenFolders.add(folderId);

      await transport.performTurnAction({ roomCode, memberId: folderId, action: 'fold' });
      await transport.performTurnAction({ roomCode, memberId: folderId, action: 'shake' });
      snap = await transport.performTurnAction({ roomCode, memberId: folderId, action: 'drop' });
      expect(snap.papers.length).toBe(15);

      let policeId = '';
      let suspectId = '';
      for (let i = 0; i < 15; i++) {
        const pickRes = await transport.pickPaper({
          roomCode,
          memberId: memberIds[i],
          paperIndex: i,
        });
        if (pickRes.mySecretRole.isPolice) policeId = memberIds[i];
        else if (!suspectId) suspectId = memberIds[i];
      }

      await transport.advanceInterrogation({ roomCode, memberId: policeId });
      await transport.submitPoliceGuess({
        roomCode,
        policeMemberId: policeId,
        guessedMemberId: suspectId,
      });

      for (const mId of memberIds) {
        snap = await transport.revealRole({ roomCode, memberId: mId });
      }
      expect(snap.currentRound?.phase).toBe('completed');
      expect(snap.scores.filter((s) => s.roundId === snap.currentRound!.id).length).toBe(15);

      snap = await transport.advanceRound({ roomCode, actorMemberId: memberIds[0] });
    }

    expect(seenFolders.size).toBe(15);
    expect(snap.scores.length).toBe(15 * 15);
    expect(snap.countdown.status).toBe('completed');
  });

  it('keeps Host intact when Host reconnects within grace period and handles simultaneous disconnects', () => {
    const t0 = 1_700_000_000_000;
    const baseMembers: RoomMember[] = Array.from({ length: 4 }, (_, i) => ({
      id: `m-${i + 1}`,
      profileId: `p-${i + 1}`,
      displayName: i === 0 ? 'Host' : `Player-${i + 1}`,
      role: i === 0 ? 'host' : 'player',
      turnOrder: i,
      isReady: true,
      isConnected: true,
      isSpectator: false,
      connectionStatus: 'connected',
      lastHeartbeatAt: new Date(t0).toISOString(),
      missedHeartbeats: 0,
      disconnectedAt: null,
      graceExpiresAt: null,
      removedAt: null,
      removalReason: null,
    }));

    const cfg = { heartbeatTimeoutSec: 12, reconnectGraceSec: 60 };
    const afterDrop = baseMembers.map((m, idx) =>
      idx >= 2 ? recordMemberHeartbeat(m, t0 + 16_000) : evaluateConnectionTick(m, t0 + 16_000, cfg).member
    );

    expect(afterDrop[0].connectionStatus).toBe('disconnected');
    expect(afterDrop[1].connectionStatus).toBe('disconnected');
    expect(afterDrop[0].role).toBe('host');

    // Host reconnects at t0 + 35s (before 60s grace expires); Player-2 stays disconnected
    const hostReconnected = recordMemberHeartbeat(afterDrop[0], t0 + 35_000);
    expect(hostReconnected.connectionStatus).toBe('connected');
    expect(hostReconnected.role).toBe('host');

    // Host sends keep-alive heartbeats and stays connected; Player-2 never reconnects and expires at t0 + 80s
    const hostAlive = recordMemberHeartbeat(hostReconnected, t0 + 75_000);
    const hostTick = evaluateConnectionTick(hostAlive, t0 + 80_000, cfg);
    const p2Tick = evaluateConnectionTick(afterDrop[1], t0 + 80_000, cfg);
    expect(hostTick.member.connectionStatus).toBe('connected');
    expect(p2Tick.transition).toBe('grace_expired');
    expect(p2Tick.member.connectionStatus).toBe('removed_due_to_disconnect');

    // Running tick again on already-removed Player-2 is idempotent (transition: 'none')
    const p2SecondTick = evaluateConnectionTick(p2Tick.member, t0 + 90_000, cfg);
    expect(p2SecondTick.transition).toBe('none');
  });
});
