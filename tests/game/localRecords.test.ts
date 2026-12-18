import { beforeEach, describe, expect, it } from 'vitest';
import { localDb } from '@/features/localRecords/localDb';
import {
  extractCompletedMatchRecord,
  processCompletedMatchLocally,
} from '@/features/localRecords/matchProcessor';
import { computeUnreadFromMessages } from '@/features/comms/useRoomChat';
import type { RoomSnapshot } from '@/lib/transport/types';
import type { ChatMessage } from '@/lib/types/game';

function makeCompletedSnapshot(overrides: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    roomId: 'room-1',
    roomCode: 'FAM123',
    roomName: 'Family Room',
    maxPlayers: 15,
    isRoomClosed: false,
    hostMemberId: 'm1',
    gameId: 'game-1',
    gameStatus: 'completed',
    winnerMemberIds: ['m1'],
    totalCycles: 1,
    currentRoundNumber: 4,
    totalRounds: 4,
    countdown: {
      status: 'in_progress',
      countdownStartedAt: null,
      countdownLockAt: null,
      countdownEndsAt: null,
      isJoinLocked: true,
    },
    members: [
      {
        id: 'm1',
        profileId: 'p1',
        displayName: 'Muhammed',
        role: 'host',
        turnOrder: 0,
        isReady: true,
        isConnected: true,
        isSpectator: false,
        connectionStatus: 'connected',
        lastHeartbeatAt: new Date().toISOString(),
        missedHeartbeats: 0,
        disconnectedAt: null,
        graceExpiresAt: null,
        removedAt: null,
        removalReason: null,
      },
      {
        id: 'm2',
        profileId: 'p2',
        displayName: 'Nihal',
        role: 'player',
        turnOrder: 1,
        isReady: true,
        isConnected: true,
        isSpectator: false,
        connectionStatus: 'connected',
        lastHeartbeatAt: new Date().toISOString(),
        missedHeartbeats: 0,
        disconnectedAt: null,
        graceExpiresAt: null,
        removedAt: null,
        removalReason: null,
      },
    ],
    roles: [],
    settings: {
      revealTimerSec: 20,
      policeGuessTimerSec: 30,
      discussionTimerSec: 0,
      autoReveal: true,
      soundEffectsEnabled: true,
      audioMode: 'voice_only',
      heartbeatTimeoutSec: 15,
      reconnectGraceSec: 60,
    },
    currentRound: null,
    papers: [],
    revealedAssignments: [],
    scores: [
      { roundId: 'r1', memberId: 'm1', gameRoleId: 'gr-p', roleNameMl: 'പോലീസ്', basePoints: 100, awardedPoints: 100 },
      { roundId: 'r1', memberId: 'm2', gameRoleId: 'gr-t', roleNameMl: 'കള്ളൻ', basePoints: 0, awardedPoints: 0 },
      { roundId: 'r2', memberId: 'm1', gameRoleId: 'gr-t', roleNameMl: 'കള്ളൻ', basePoints: 0, awardedPoints: 100 },
      { roundId: 'r2', memberId: 'm2', gameRoleId: 'gr-p', roleNameMl: 'പോലീസ്', basePoints: 100, awardedPoints: 0 },
    ],
    leaderboard: {},
    events: [],
    ...overrides,
  };
}

describe('Local Player Experience Features (Modules 1-6)', () => {
  beforeEach(async () => {
    await localDb.clearAllForTests();
  });

  it('never records incomplete games into local match history', () => {
    const snap = makeCompletedSnapshot({ gameStatus: 'in_progress' });
    expect(extractCompletedMatchRecord(snap, 'm1')).toBeNull();
  });

  it('processes each completed match only once and prevents duplicate achievements', async () => {
    const snap = makeCompletedSnapshot();
    const first = await processCompletedMatchLocally(snap, 'm1', 'Muhammed');
    expect(first.alreadyProcessed).toBe(false);
    expect(first.statistics.matchesPlayed).toBe(1);
    expect(first.statistics.matchesWon).toBe(1);
    expect(first.statistics.totalPoints).toBe(200);
    expect(first.statistics.successfulPoliceGuesses).toBe(1);
    expect(first.statistics.successfulThiefEscapes).toBe(1);
    expect(first.newlyUnlocked.map((a) => a.id)).toContain('champion');

    // Second call for the same gameId must be a no-op
    const second = await processCompletedMatchLocally(snap, 'm1', 'Muhammed');
    expect(second.alreadyProcessed).toBe(true);
    expect(second.statistics.matchesPlayed).toBe(1);
    expect(second.newlyUnlocked).toHaveLength(0);
  });

  it('handles tied winners consistently in rankings and statistics', async () => {
    const tied = makeCompletedSnapshot({
      gameId: 'game-tie',
      winnerMemberIds: ['m1', 'm2'],
      scores: [
        { roundId: 'r1', memberId: 'm1', gameRoleId: 'gr-k', roleNameMl: 'രാജാവ്', basePoints: 500, awardedPoints: 500 },
        { roundId: 'r1', memberId: 'm2', gameRoleId: 'gr-q', roleNameMl: 'രാജ്ഞി', basePoints: 500, awardedPoints: 500 },
      ],
    });
    const res = await processCompletedMatchLocally(tied, 'm1', 'Muhammed');
    expect(res.record?.standings.map((s) => s.rank)).toEqual([1, 1]);
    expect(res.record?.localWon).toBe(true);
  });

  it('computes unread chat count excluding own messages and respecting lastReadMessageId', () => {
    const msgs: ChatMessage[] = [
      { id: '1', roomId: 'r1', memberId: 'm2', senderName: 'Nihal', senderAvatar: '', text: 'Hi', createdAt: '2026-12-18T01:00:00Z' },
      { id: '2', roomId: 'r1', memberId: 'm1', senderName: 'Me', senderAvatar: '', text: 'Hey', createdAt: '2026-12-18T01:01:00Z' },
      { id: '3', roomId: 'r1', memberId: 'm2', senderName: 'Nihal', senderAvatar: '', text: 'Ready?', createdAt: '2026-12-18T01:02:00Z' },
    ];
    expect(computeUnreadFromMessages(msgs, 'm1', null, null)).toBe(2);
    expect(computeUnreadFromMessages(msgs, 'm1', '2026-12-18T01:00:00Z', '1')).toBe(1);
    expect(computeUnreadFromMessages(msgs, 'm1', '2026-12-18T01:02:00Z', '3')).toBe(0);
  });

  it('deduplicates activity notifications in local storage', async () => {
    await localDb.saveActivityNotification({
      id: 'FAM123:join:m2',
      roomCode: 'FAM123',
      kind: 'player_joined',
      message: 'Nihal joined the room',
      createdAt: '2026-12-18T01:00:00Z',
      seen: true,
    });
    await localDb.saveActivityNotification({
      id: 'FAM123:join:m2',
      roomCode: 'FAM123',
      kind: 'player_joined',
      message: 'Nihal joined the room',
      createdAt: '2026-12-18T01:00:00Z',
      seen: true,
    });
    const list = await localDb.getActivityNotifications('FAM123');
    expect(list).toHaveLength(1);
  });
});
