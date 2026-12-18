import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import { ConnectionBanner, formatScoreboardPlayerName } from '@/features/comms/ConnectionBanner';
import { getPlayerConnectionLabel } from '@/lib/game/connectionMonitor';
import type { GameRole } from '@/lib/types/game';

const makeRoles = (count: number): GameRole[] => {
  const base: GameRole[] = [
    { id: 'r1', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
    { id: 'r2', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
    { id: 'r3', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
    { id: 'r4', nameMl: 'മന്ത്രി', points: 1000, isPolice: false, isThief: false, slotIndex: 3 },
    { id: 'r5', nameMl: 'സൈനികൻ', points: 500, isPolice: false, isThief: false, slotIndex: 4 },
  ];
  return base.slice(0, count);
};

async function setupFivePlayerGame(api: LocalDevTransport, t0: number) {
  const { roomCode, memberId: m1 } = await api.createRoom({
    roomName: 'Family Room',
    displayName: 'Muhammed',
    nowMs: t0,
  });
  const { memberId: m2 } = await api.joinRoom({ roomCode, displayName: 'Nihal', profileId: 'p2', nowMs: t0 });
  const { memberId: m3 } = await api.joinRoom({ roomCode, displayName: 'Muhammed K', profileId: 'p3', nowMs: t0 });
  const { memberId: m4 } = await api.joinRoom({ roomCode, displayName: 'Ameen', profileId: 'p4', nowMs: t0 });
  const { memberId: m5 } = await api.joinRoom({ roomCode, displayName: 'Rashid', profileId: 'p5', nowMs: t0 });
  const members = [m1, m2, m3, m4, m5];

  await api.configureGame({
    roomCode,
    actorMemberId: m1,
    roles: makeRoles(5),
    totalCycles: 1,
    settings: { heartbeatTimeoutSec: 12, reconnectGraceSec: 60 },
  });

  for (const m of members) {
    await api.setReady({ roomCode, memberId: m, isReady: true, nowMs: t0 });
  }
  return { roomCode, members };
}

describe('Connection Monitoring, Reconnection Grace Period & Auto Removal', () => {
  const t0 = 1_700_000_000_000;

  it('1. Disconnect during locked start countdown starts grace period, blocks cancel, and removes on expiry while still launching with >=4 players', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    const [, m2, m3, m4, m5] = members;

    // Advance to t0 + 5s (inside 4-8s irreversible lock), m5 stops heartbeating
    for (const m of [members[0], m2, m3, m4]) {
      await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t0 + 5_000 });
    }

    // Cannot cancel readiness after 4s lock
    await expect(
      api.setReady({ roomCode, memberId: m5, isReady: false, nowMs: t0 + 5_000 })
    ).rejects.toThrow();

    // At t0 + 13s, m5 heartbeat timed out (>12s) -> disconnected with 60s grace
    let snap = await api.tickConnections({ roomCode, nowMs: t0 + 13_000 });
    const m5State = snap.members.find((m) => m.id === m5)!;
    expect(m5State.connectionStatus).toBe('disconnected');
    expect(getPlayerConnectionLabel(m5State, m5)).toBe('Reconnecting...');
    expect(getPlayerConnectionLabel(m5State, members[0])).toBe('Connection Lost');

    // Keep other 4 alive past grace expiry (t0 + 74s)
    for (let t = t0 + 20_000; t <= t0 + 74_000; t += 8_000) {
      for (const m of [members[0], m2, m3, m4]) {
        await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t });
      }
    }
    snap = await api.tickCountdown({ roomCode, nowMs: t0 + 75_000 });
    expect(snap.members.find((m) => m.id === m5)?.connectionStatus).toBe('removed_due_to_disconnect');
    expect(snap.countdown.status).toBe('in_progress');
    expect(snap.roles.length).toBe(4);
  });

  it('2. Disconnect during another player turn lets remaining players continue while monitored', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    let snap = await api.tickCountdown({ roomCode, nowMs: t0 + 8_000 });

    // Round 1 folder is members[0]; members[4] stops heartbeating
    for (const m of members.slice(0, 4)) {
      await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t0 + 15_000 });
    }
    snap = await api.tickConnections({ roomCode, nowMs: t0 + 21_000 });
    expect(snap.members.find((m) => m.id === members[4])?.connectionStatus).toBe('disconnected');
    expect(snap.currentRound?.isPausedForDisconnect).toBe(false);

    // Folder (members[0]) can still Fold -> Shake -> Drop
    await api.performTurnAction({ roomCode, memberId: members[0], action: 'fold' });
    await api.performTurnAction({ roomCode, memberId: members[0], action: 'shake' });
    snap = await api.performTurnAction({ roomCode, memberId: members[0], action: 'drop' });
    expect(snap.currentRound?.phase).toBe('picking');
  });

  it('3 & 4. Disconnect during own turn pauses turn; reconnecting within grace restores exact state and resumes', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    let snap = await api.tickCountdown({ roomCode, nowMs: t0 + 8_000 });

    // Active folder (members[0]) disconnects
    for (const m of members.slice(1)) {
      await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t0 + 15_000 });
    }
    snap = await api.tickConnections({ roomCode, nowMs: t0 + 21_000 });
    expect(snap.currentRound?.isPausedForDisconnect).toBe(true);
    expect(snap.currentRound?.pausedReason).toBe('folder_disconnected');

    // Reconnect within 60s grace (at t0 + 35s)
    snap = await api.sendHeartbeat({ roomCode, memberId: members[0], nowMs: t0 + 35_000 });
    expect(snap.members.find((m) => m.id === members[0])?.connectionStatus).toBe('connected');
    expect(snap.currentRound?.isPausedForDisconnect).toBe(false);
    expect(snap.events.some((e) => e.eventType === 'player_reconnected')).toBe(true);

    // Folder resumes and completes Fold
    snap = await api.performTurnAction({ roomCode, memberId: members[0], action: 'fold' });
    expect(snap.currentRound?.foldState).toBe('folded');
  });

  it('5 & 7. Grace expiry removes player, marks (X) on scoreboard, keeps earned points, and blocks rejoin', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    let snap = await api.tickCountdown({ roomCode, nowMs: t0 + 8_000 });

    // Complete Round 1 so everyone has earned points
    await api.performTurnAction({ roomCode, memberId: members[0], action: 'fold' });
    await api.performTurnAction({ roomCode, memberId: members[0], action: 'shake' });
    await api.performTurnAction({ roomCode, memberId: members[0], action: 'drop' });

    let policeId = '';
    let targetId = '';
    for (let i = 0; i < members.length; i++) {
      const res = await api.pickPaper({ roomCode, memberId: members[i], paperIndex: i });
      if (res.mySecretRole.isPolice) policeId = members[i];
      else if (!targetId) targetId = members[i];
    }
    await api.advanceInterrogation({ roomCode, memberId: policeId });
    await api.submitPoliceGuess({ roomCode, policeMemberId: policeId, guessedMemberId: targetId });
    for (const m of members) {
      snap = await api.revealRole({ roomCode, memberId: m });
    }
    expect(snap.scores.length).toBe(5);
    await api.advanceRound({ roomCode, actorMemberId: members[0] });

    // In Round 2, members[4] disconnects and grace expires
    for (let t = t0 + 15_000; t <= t0 + 90_000; t += 8_000) {
      for (const m of members.slice(0, 4)) {
        await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t });
      }
      snap = await api.tickConnections({ roomCode, nowMs: t });
    }

    const removed = snap.members.find((m) => m.id === members[4])!;
    expect(removed.connectionStatus).toBe('removed_due_to_disconnect');
    expect(formatScoreboardPlayerName(removed)).toBe('Rashid (X)');
    expect(snap.scores.some((s) => s.memberId === members[4])).toBe(true);

    // Reconnect and room rejoin must both be rejected
    await expect(
      api.sendHeartbeat({ roomCode, memberId: members[4], nowMs: t0 + 91_000 })
    ).rejects.toThrow();
    await expect(
      api.joinRoom({ roomCode, displayName: 'Rashid', profileId: 'p5', nowMs: t0 + 91_000 })
    ).rejects.toThrow();
  });

  it('6. Multiple players disconnecting simultaneously are handled atomically', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    await api.tickCountdown({ roomCode, nowMs: t0 + 8_000 });

    // Keep only m1, m2, m3 alive; m4 and m5 drop together at t0 + 15s
    for (let t = t0 + 15_000; t <= t0 + 80_000; t += 10_000) {
      for (const m of members.slice(0, 3)) {
        await api.sendHeartbeat({ roomCode, memberId: m, nowMs: t });
      }
      await api.tickConnections({ roomCode, nowMs: t });
    }
    const snap = await api.tickConnections({ roomCode, nowMs: t0 + 80_000 });
    expect(snap.members.find((m) => m.id === members[3])?.connectionStatus).toBe('removed_due_to_disconnect');
    expect(snap.members.find((m) => m.id === members[4])?.connectionStatus).toBe('removed_due_to_disconnect');
  });

  it('8. Network instability without complete disconnect marks unstable without false removal', async () => {
    const api = new LocalDevTransport();
    const { roomCode, members } = await setupFivePlayerGame(api, t0);
    await api.tickCountdown({ roomCode, nowMs: t0 + 8_000 });

    // 7s since last heartbeat (> 6s unstable threshold, < 12s disconnect threshold)
    let snap = await api.tickConnections({ roomCode, nowMs: t0 + 7_000 });
    const m2 = snap.members.find((m) => m.id === members[1])!;
    expect(m2.connectionStatus).toBe('unstable');
    expect(m2.graceExpiresAt).toBeNull();

    // Heartbeat arrives at 9s -> recovers cleanly
    snap = await api.sendHeartbeat({ roomCode, memberId: members[1], nowMs: t0 + 9_000 });
    expect(snap.members.find((m) => m.id === members[1])?.connectionStatus).toBe('connected');

    // UI Banner shows Reconnecting... only to affected player
    render(
      createElement(ConnectionBanner, {
        members: [
          {
            ...m2,
            connectionStatus: 'disconnected',
            graceExpiresAt: new Date(t0 + 67_000).toISOString(),
          },
        ],
        currentMemberId: members[1],
        nowMs: t0 + 17_000,
      })
    );
    expect(screen.getByText(/Reconnecting\.\.\./)).toBeInTheDocument();
  });
});
