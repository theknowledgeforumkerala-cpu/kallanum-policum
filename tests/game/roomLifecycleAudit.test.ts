import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOBBY_BACKGROUND_TIMEOUT_SEC,
  EMPTY_ROOM_EXPIRE_MS,
  WAITING_ROOM_EXPIRE_MS,
  evaluateConnectionTick,
  evaluateRoomExpiration,
} from '@/lib/game/connectionMonitor';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import type { RoomMember } from '@/lib/types/game';

function makeMember(overrides: Partial<RoomMember> = {}): RoomMember {
  return {
    id: 'm1',
    profileId: 'p1',
    displayName: 'Host',
    role: 'host',
    turnOrder: 0,
    isReady: false,
    isConnected: true,
    isSpectator: false,
    connectionStatus: 'connected',
    lastHeartbeatAt: new Date(1_000_000).toISOString(),
    missedHeartbeats: 0,
    disconnectedAt: null,
    graceExpiresAt: null,
    removedAt: null,
    removalReason: null,
    ...overrides,
  };
}

describe('Room Lifecycle & Edge-Case Audit', () => {
  it('keeps Host active when switching to another app for 2 minutes in lobby, then starts grace at 10 minutes', () => {
    const t0 = 1_000_000;
    const host = makeMember({ lastHeartbeatAt: new Date(t0).toISOString() });

    // 2 minutes later while backgrounded in lobby -> stays connected
    const at2Min = evaluateConnectionTick(host, t0 + 2 * 60 * 1000, {
      heartbeatTimeoutSec: 15,
      reconnectGraceSec: 60,
      isLobby: true,
      isBackgrounded: true,
      lobbyBackgroundTimeoutSec: DEFAULT_LOBBY_BACKGROUND_TIMEOUT_SEC,
    });
    expect(at2Min.transition).toBe('none');
    expect(at2Min.member.connectionStatus).toBe('connected');

    // 10 minutes later while backgrounded in lobby -> detects connection loss & starts 60s grace
    const at10Min = evaluateConnectionTick(host, t0 + 10 * 60 * 1000, {
      heartbeatTimeoutSec: 15,
      reconnectGraceSec: 60,
      isLobby: true,
      isBackgrounded: true,
      lobbyBackgroundTimeoutSec: DEFAULT_LOBBY_BACKGROUND_TIMEOUT_SEC,
    });
    expect(at10Min.transition).toBe('became_disconnected');
    expect(at10Min.member.connectionStatus).toBe('disconnected');
    expect(Date.parse(at10Min.member.graceExpiresAt!)).toBe(t0 + 10 * 60 * 1000 + 60 * 1000);
  });

  it('expires empty room after 10 min, solo-host unjoined room after 10 min, and inactive waiting room after 15 min', () => {
    const t0 = 1_000_000;

    // 1. Everyone left -> empty for 10 min
    expect(
      evaluateRoomExpiration({
        isClosed: false,
        isLobby: true,
        completedGamesCount: 1,
        activeMembersCount: 0,
        connectedMembersCount: 0,
        createdAtMs: t0,
        emptySinceMs: t0 + 1000,
        lastActivityAtMs: t0 + 1000,
        nowMs: t0 + 1000 + EMPTY_ROOM_EXPIRE_MS,
      })
    ).toBe('expired_empty');

    // 2. Host creates room and nobody joins for 10 min
    expect(
      evaluateRoomExpiration({
        isClosed: false,
        isLobby: true,
        completedGamesCount: 0,
        activeMembersCount: 1,
        connectedMembersCount: 1,
        createdAtMs: t0,
        emptySinceMs: null,
        lastActivityAtMs: t0,
        nowMs: t0 + EMPTY_ROOM_EXPIRE_MS,
      })
    ).toBe('expired_no_players_joined');

    // 3. Waiting room with 0 connected players for 15 min
    expect(
      evaluateRoomExpiration({
        isClosed: false,
        isLobby: true,
        completedGamesCount: 1,
        activeMembersCount: 3,
        connectedMembersCount: 0,
        createdAtMs: t0,
        emptySinceMs: null,
        lastActivityAtMs: t0,
        nowMs: t0 + WAITING_ROOM_EXPIRE_MS,
      })
    ).toBe('expired_inactive');

    // Active game with 0 connected players does NOT auto-expire as waiting room
    expect(
      evaluateRoomExpiration({
        isClosed: false,
        isLobby: false,
        completedGamesCount: 0,
        activeMembersCount: 4,
        connectedMembersCount: 0,
        createdAtMs: t0,
        emptySinceMs: null,
        lastActivityAtMs: t0,
        nowMs: t0 + WAITING_ROOM_EXPIRE_MS,
      })
    ).toBeNull();
  });

  it('enforces max capacity (15 players) and blocks joining a closed room', async () => {
    const transport = new LocalDevTransport();
    const created = await transport.createRoom({
      roomName: 'Audit Room',
      displayName: 'Host',
      maxPlayers: 15,
    });
    const roomCode = created.roomCode;

    for (let i = 2; i <= 15; i++) {
      await transport.joinRoom({ roomCode, displayName: `P${i}` });
    }

    await expect(transport.joinRoom({ roomCode, displayName: 'P16' })).rejects.toThrow(/full/i);

    await transport.closeRoom({ roomCode, actorMemberId: created.memberId });
    await expect(transport.joinRoom({ roomCode, displayName: 'LateJoiner' })).rejects.toThrow(/closed/i);
  });
});
