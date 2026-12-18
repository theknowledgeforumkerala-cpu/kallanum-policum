import {
  advanceFoldState,
  canJoinRoomSession,
  canPerformTurnAction,
  canPickPaper,
  canStartCountdown,
  canSubmitPoliceGuess,
  computeCountdownState,
  COUNTDOWN_LOCK_MS,
  COUNTDOWN_TOTAL_MS,
  createNextRoundPlan,
  MIN_PLAYERS,
  resolveAudioMode,
  validateGameRoles,
} from '@/lib/game/stateMachine';
import {
  DEFAULT_HEARTBEAT_TIMEOUT_SEC,
  DEFAULT_RECONNECT_GRACE_SEC,
  evaluateConnectionTick,
  recordMemberHeartbeat,
} from '@/lib/game/connectionMonitor';
import { calculateRoundScores, computeGameWinners, computeLeaderboard } from '@/lib/game/scoring';
import type { GameRole, RoundState, TurnAction } from '@/lib/types/game';
import type { GameTransport, RoomSnapshot } from '@/lib/transport/types';

interface InternalRoomState {
  snapshot: RoomSnapshot;
  paperSecrets: Map<number, GameRole>;
  assignments: Map<string, { role: GameRole; revealedAt: string | null }>;
  suspicions: Map<string, string>;
}

/**
 * Isolated in-memory server-authoritative harness for local development & automated tests.
 * Never used in production builds.
 */
export class LocalDevTransport implements GameTransport {
  private rooms = new Map<string, InternalRoomState>();
  private idCounter = 1;

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private getRoom(roomCode: string): InternalRoomState {
    const state = this.rooms.get(roomCode.toUpperCase());
    if (!state) throw new Error(`Room '${roomCode}' not found.`);
    return state;
  }

  private logEvent(
    state: InternalRoomState,
    eventType: string,
    actorMemberId: string | null,
    payload: Record<string, unknown>,
    nowMs: number
  ) {
    state.snapshot.events.push({
      id: this.nextId('evt'),
      eventType,
      actorMemberId,
      payload,
      createdAt: new Date(nowMs).toISOString(),
    });
  }

  private activeMembers(state: InternalRoomState) {
    return state.snapshot.members.filter(
      (m) => !m.isSpectator && m.connectionStatus !== 'removed_due_to_disconnect'
    );
  }

  async createRoom(input: {
    roomName: string;
    displayName: string;
    maxPlayers?: number;
    nowMs?: number;
  }) {
    const nowMs = input.nowMs ?? Date.now();
    const roomCode = `KP${String(1000 + this.idCounter)}`;
    const hostId = this.nextId('member');
    const gameId = this.nextId('game');

    const snapshot: RoomSnapshot = {
      roomId: this.nextId('room'),
      roomCode,
      roomName: input.roomName,
      hostMemberId: hostId,
      gameId,
      totalCycles: 1,
      currentRoundNumber: 0,
      totalRounds: 0,
      countdown: {
        status: 'lobby',
        countdownStartedAt: null,
        countdownLockAt: null,
        countdownEndsAt: null,
        isJoinLocked: false,
      },
      members: [
        {
          id: hostId,
          profileId: this.nextId('profile'),
          displayName: input.displayName,
          role: 'host',
          turnOrder: 0,
          isReady: false,
          isConnected: true,
          isSpectator: false,
          connectionStatus: 'connected',
          lastHeartbeatAt: new Date(nowMs).toISOString(),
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
        audioMode: resolveAudioMode(),
        heartbeatTimeoutSec: DEFAULT_HEARTBEAT_TIMEOUT_SEC,
        reconnectGraceSec: DEFAULT_RECONNECT_GRACE_SEC,
      },
      currentRound: null,
      papers: [],
      scores: [],
      events: [],
      leaderboard: {},
    };

    this.rooms.set(roomCode, {
      snapshot,
      paperSecrets: new Map(),
      assignments: new Map(),
      suspicions: new Map(),
    });

    return { roomCode, memberId: hostId, snapshot: structuredClone(snapshot) };
  }

  async joinRoom(input: {
    roomCode: string;
    displayName: string;
    profileId?: string;
    nowMs?: number;
  }) {
    const state = this.getRoom(input.roomCode);
    const nowMs = input.nowMs ?? Date.now();

    if (state.snapshot.isRoomClosed) {
      throw new Error('This room has been closed by the Host. Please create a new room.');
    }

    if (input.profileId) {
      const existingRemoved = state.snapshot.members.find(
        (m) => m.profileId === input.profileId && m.connectionStatus === 'removed_due_to_disconnect'
      );
      if (existingRemoved) {
        throw new Error('Removed player cannot rejoin the current game.');
      }
    }

    const activeCount = this.activeMembers(state).length;
    const joinCheck = canJoinRoomSession(state.snapshot.countdown, nowMs, activeCount);
    if (!joinCheck.ok) {
      throw new Error(joinCheck.error);
    }

    const memberId = this.nextId('member');
    state.snapshot.members.push({
      id: memberId,
      profileId: input.profileId ?? this.nextId('profile'),
      displayName: input.displayName,
      role: 'player',
      turnOrder: state.snapshot.members.length,
      isReady: false,
      isConnected: true,
      isSpectator: false,
      connectionStatus: 'connected',
      lastHeartbeatAt: new Date(nowMs).toISOString(),
      missedHeartbeats: 0,
      disconnectedAt: null,
      graceExpiresAt: null,
      removedAt: null,
      removalReason: null,
    });

    state.snapshot.settings.audioMode = resolveAudioMode();
    return { memberId, snapshot: structuredClone(state.snapshot) };
  }

  async closeRoom(input: { roomCode: string; actorMemberId: string }) {
    const state = this.getRoom(input.roomCode);
    if (state.snapshot.hostMemberId !== input.actorMemberId) {
      throw new Error('Only the Host can close the room.');
    }
    state.snapshot.isRoomClosed = true;
    const nowIso = new Date().toISOString();
    state.snapshot.members = state.snapshot.members.map((m) => ({
      ...m,
      connectionStatus: 'removed_due_to_disconnect',
      isConnected: false,
      removedAt: nowIso,
      removalReason: 'host_closed_room',
    }));
    return structuredClone(state.snapshot);
  }

  async getSnapshot(input: { roomCode: string }) {
    const state = this.getRoom(input.roomCode);
    return structuredClone(state.snapshot);
  }

  async configureGame(input: {
    roomCode: string;
    actorMemberId: string;
    roles: GameRole[];
    totalCycles: number;
    settings: Partial<RoomSnapshot['settings']>;
  }) {
    const state = this.getRoom(input.roomCode);
    if (input.actorMemberId !== state.snapshot.hostMemberId) {
      throw new Error('Only the Host can configure game settings.');
    }
    const activeCount = this.activeMembers(state).length;
    const roleCheck = validateGameRoles(input.roles, activeCount);
    if (!roleCheck.ok) throw new Error(roleCheck.error);

    state.snapshot.roles = structuredClone(input.roles);
    state.snapshot.totalCycles = Math.max(1, input.totalCycles);
    state.snapshot.totalRounds = activeCount * state.snapshot.totalCycles;
    state.snapshot.settings = { ...state.snapshot.settings, ...input.settings };
    return structuredClone(state.snapshot);
  }

  async setReady(input: { roomCode: string; memberId: string; isReady: boolean; nowMs?: number }) {
    const state = this.getRoom(input.roomCode);
    const nowMs = input.nowMs ?? Date.now();
    const member = state.snapshot.members.find((m) => m.id === input.memberId);
    if (!member) throw new Error('Member not found.');
    if (member.connectionStatus === 'removed_due_to_disconnect') {
      throw new Error('Removed player cannot change readiness.');
    }

    const evalCountdown = computeCountdownState(state.snapshot.countdown, nowMs);

    if (!input.isReady) {
      if (!evalCountdown.canCancelReady) {
        throw new Error('Cannot cancel readiness after the 4-second lock.');
      }
      member.isReady = false;
      state.snapshot.countdown = {
        status: 'lobby',
        countdownStartedAt: null,
        countdownLockAt: null,
        countdownEndsAt: null,
        isJoinLocked: false,
      };
      return structuredClone(state.snapshot);
    }

    member.isReady = true;
    const check = canStartCountdown(this.activeMembers(state), state.snapshot.roles);
    if (check.ok && state.snapshot.countdown.status === 'lobby') {
      state.snapshot.countdown = {
        status: 'start_countdown',
        countdownStartedAt: new Date(nowMs).toISOString(),
        countdownLockAt: new Date(nowMs + COUNTDOWN_LOCK_MS).toISOString(),
        countdownEndsAt: new Date(nowMs + COUNTDOWN_TOTAL_MS).toISOString(),
        isJoinLocked: false,
      };
    }

    return structuredClone(state.snapshot);
  }

  async tickCountdown(input: { roomCode: string; nowMs?: number }) {
    const state = this.getRoom(input.roomCode);
    const nowMs = input.nowMs ?? Date.now();
    await this.tickConnections({ roomCode: input.roomCode, nowMs });

    const evalCountdown = computeCountdownState(state.snapshot.countdown, nowMs);
    state.snapshot.countdown.status = evalCountdown.status;
    state.snapshot.countdown.isJoinLocked = evalCountdown.isJoinLocked;

    if (evalCountdown.status === 'in_progress' && !state.snapshot.currentRound) {
      const activeCount = this.activeMembers(state).length;
      if (activeCount < MIN_PLAYERS) {
        state.snapshot.countdown = {
          status: 'lobby',
          countdownStartedAt: null,
          countdownLockAt: null,
          countdownEndsAt: null,
          isJoinLocked: false,
        };
        this.logEvent(state, 'countdown_aborted_min_players', null, { activeCount }, nowMs);
        return structuredClone(state.snapshot);
      }
      this.spawnRound(state, 1);
    }
    return structuredClone(state.snapshot);
  }

  async sendHeartbeat(input: { roomCode: string; memberId: string; nowMs?: number }) {
    const state = this.getRoom(input.roomCode);
    const nowMs = input.nowMs ?? Date.now();
    const idx = state.snapshot.members.findIndex((m) => m.id === input.memberId);
    if (idx === -1) throw new Error('Member not found.');

    const prev = state.snapshot.members[idx];
    const wasDisconnected =
      prev.connectionStatus === 'disconnected' || prev.connectionStatus === 'reconnecting';

    state.snapshot.members[idx] = recordMemberHeartbeat(prev, nowMs);

    if (wasDisconnected) {
      this.logEvent(state, 'player_reconnected', prev.id, {}, nowMs);
      const round = state.snapshot.currentRound;
      if (round && round.isPausedForDisconnect && round.folderMemberId === prev.id) {
        round.isPausedForDisconnect = false;
        round.pausedReason = null;
      }
    }

    return structuredClone(state.snapshot);
  }

  async tickConnections(input: { roomCode: string; nowMs?: number }) {
    const state = this.getRoom(input.roomCode);
    const nowMs = input.nowMs ?? Date.now();

    for (let i = 0; i < state.snapshot.members.length; i++) {
      const current = state.snapshot.members[i];
      const { member: updated, transition } = evaluateConnectionTick(current, nowMs, {
        heartbeatTimeoutSec: state.snapshot.settings.heartbeatTimeoutSec,
        reconnectGraceSec: state.snapshot.settings.reconnectGraceSec,
      });

      if (transition === 'none') continue;
      state.snapshot.members[i] = updated;

      if (transition === 'became_disconnected') {
        this.logEvent(state, 'player_disconnected', updated.id, {
          graceExpiresAt: updated.graceExpiresAt,
        }, nowMs);

        const round = state.snapshot.currentRound;
        if (round && round.phase === 'fold_shake_drop' && round.folderMemberId === updated.id) {
          round.isPausedForDisconnect = true;
          round.pausedReason = 'folder_disconnected';
        }
      }

      if (transition === 'grace_expired') {
        this.logEvent(state, 'grace_period_expired', updated.id, {}, nowMs);
        this.logEvent(state, 'player_removed', updated.id, { reason: 'removed_due_to_disconnect' }, nowMs);
        this.handleRemovedMember(state, updated.id, nowMs);
      }
    }

    return structuredClone(state.snapshot);
  }

  private handleRemovedMember(state: InternalRoomState, removedMemberId: string, nowMs: number) {
    const active = this.activeMembers(state);
    state.snapshot.settings.audioMode = resolveAudioMode();

    // Trim excess non-mandatory roles if roster shrank before/during game
    if (state.snapshot.roles.length > active.length) {
      const mandatory = state.snapshot.roles.filter((r) => r.isPolice || r.isThief);
      const others = state.snapshot.roles.filter((r) => !r.isPolice && !r.isThief);
      state.snapshot.roles = [...mandatory, ...others].slice(0, active.length);
    }
    state.snapshot.totalRounds = active.length * state.snapshot.totalCycles;

    const countdownStatus = state.snapshot.countdown.status;
    if (countdownStatus === 'start_countdown' || countdownStatus === 'ready_locked') {
      if (active.length < MIN_PLAYERS) {
        state.snapshot.countdown = {
          status: 'lobby',
          countdownStartedAt: null,
          countdownLockAt: null,
          countdownEndsAt: null,
          isJoinLocked: false,
        };
        this.logEvent(state, 'countdown_aborted_min_players', null, { activeCount: active.length }, nowMs);
      }
      return;
    }

    const round = state.snapshot.currentRound;
    if (!round || round.phase === 'completed') return;

    if (round.phase === 'fold_shake_drop' && round.folderMemberId === removedMemberId) {
      round.isPausedForDisconnect = false;
      round.pausedReason = null;
      this.spawnRound(state, state.snapshot.currentRoundNumber + 1);
      return;
    }

    if (round.phase === 'picking') {
      const alreadyPicked = state.snapshot.papers.some((p) => p.pickedByMemberId === removedMemberId);
      if (!alreadyPicked) {
        const unpickedIdx = state.snapshot.papers.findIndex((p) => p.pickedByMemberId === null);
        if (unpickedIdx !== -1) {
          state.snapshot.papers.splice(unpickedIdx, 1);
        }
      }
      const allActivePicked = active.every((m) =>
        state.snapshot.papers.some((p) => p.pickedByMemberId === m.id)
      );
      if (allActivePicked && active.length >= 2) {
        round.phase = 'police_guess';
      }
      return;
    }

    if (round.phase === 'police_guess' && round.policeMemberId === removedMemberId) {
      round.guessOutcome = 'no_guess';
      round.phase = 'public_reveal';
      return;
    }

    if (round.phase === 'public_reveal') {
      const assignment = state.assignments.get(removedMemberId);
      if (assignment && !assignment.revealedAt) {
        assignment.revealedAt = new Date(nowMs).toISOString();
      }
      const allActiveRevealed = active.every(
        (m) => !state.assignments.has(m.id) || state.assignments.get(m.id)?.revealedAt !== null
      );
      if (allActiveRevealed) {
        this.finalizeRoundScoring(state, round);
      }
    }
  }

  private finalizeRoundScoring(state: InternalRoomState, round: RoundState) {
    round.phase = 'scoring';
    const scored = calculateRoundScores(
      Array.from(state.assignments.entries()).map(([memberId, a]) => ({
        memberId,
        role: a.role,
      })),
      round.guessOutcome ?? 'no_guess'
    );
    for (const s of scored) {
      const role = state.assignments.get(s.memberId)!.role;
      state.snapshot.scores.push({
        roundId: round.id,
        memberId: s.memberId,
        gameRoleId: s.gameRoleId,
        roleNameMl: role.nameMl,
        basePoints: s.basePoints,
        awardedPoints: s.awardedPoints,
      });
    }
    round.phase = 'completed';
  }

  private spawnRound(state: InternalRoomState, roundNumber: number) {
    const activeIds = this.activeMembers(state).map((m) => m.id);
    const plan = createNextRoundPlan({
      activePlayerIds: activeIds,
      totalCycles: state.snapshot.totalCycles,
      currentRoundNumber: roundNumber - 1,
    });

    if (plan.isGameComplete || !plan.nextFolderMemberId) {
      state.snapshot.countdown.status = 'completed';
      const totalsMap = new Map<string, number>();
      for (const s of state.snapshot.scores) {
        totalsMap.set(s.memberId, (totalsMap.get(s.memberId) ?? 0) + s.awardedPoints);
      }
      const allMemberIds = state.snapshot.members.filter((m) => !m.isSpectator).map((m) => m.id);
      const totals = allMemberIds.map((id) => ({ memberId: id, totalPoints: totalsMap.get(id) ?? 0 }));
      const winnerMemberIds = computeGameWinners(totals);
      state.snapshot.leaderboard = computeLeaderboard([
        {
          winnerMemberIds,
          scores: totals,
          policeRounds: [],
        },
      ]);
      state.snapshot.currentRound = null;
      return;
    }

    state.snapshot.currentRoundNumber = plan.nextRoundNumber;
    state.paperSecrets.clear();
    state.assignments.clear();
    state.suspicions.clear();
    state.snapshot.papers = [];
    state.snapshot.suspicionSummary = null;

    const round: RoundState = {
      id: this.nextId('round'),
      gameId: state.snapshot.gameId,
      roundNumber: plan.nextRoundNumber,
      cycleNumber: plan.nextCycleNumber,
      folderMemberId: plan.nextFolderMemberId,
      phase: 'fold_shake_drop',
      foldState: 'idle',
      phaseDeadlineAt: null,
      policeMemberId: null,
      policeGuessMemberId: null,
      guessOutcome: null,
      isPausedForDisconnect: false,
      pausedReason: null,
      interrogation: {
        question: null,
        askedByMemberId: null,
        askedAt: null,
        responses: [],
      },
    };
    state.snapshot.currentRound = round;
  }

  async performTurnAction(input: { roomCode: string; memberId: string; action: TurnAction }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round) throw new Error('No active round.');
    if (round.isPausedForDisconnect) {
      throw new Error('Round is paused while active folder reconnects.');
    }
    if (!canPerformTurnAction(round, input.memberId, input.action)) {
      throw new Error('Unauthorized or out-of-order turn action.');
    }

    round.foldState = advanceFoldState(round.foldState, input.action);
    if (round.foldState === 'dropped') {
      const activeCount = this.activeMembers(state).length;
      const rolesForRound = state.snapshot.roles.slice(0, activeCount);
      const shuffled = [...rolesForRound].sort(() => Math.random() - 0.5);
      state.paperSecrets.clear();
      state.snapshot.papers = shuffled.map((role, idx) => {
        state.paperSecrets.set(idx, role);
        return { paperIndex: idx, pickedByMemberId: null, pickedAt: null };
      });
      round.phase = 'picking';
    }
    return structuredClone(state.snapshot);
  }

  async pickPaper(input: { roomCode: string; memberId: string; paperIndex: number }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round) throw new Error('No active round.');
    if (!canPickPaper(round, state.snapshot.papers, input.memberId, input.paperIndex)) {
      throw new Error('Cannot pick this paper.');
    }

    const slot = state.snapshot.papers.find((p) => p.paperIndex === input.paperIndex)!;
    slot.pickedByMemberId = input.memberId;
    slot.pickedAt = new Date().toISOString();

    const secretRole = state.paperSecrets.get(input.paperIndex)!;
    state.assignments.set(input.memberId, { role: secretRole, revealedAt: null });
    if (secretRole.isPolice) {
      round.policeMemberId = input.memberId;
    }

    const active = this.activeMembers(state);
    const allPicked = active.every((m) =>
      state.snapshot.papers.some((p) => p.pickedByMemberId === m.id)
    );
    if (allPicked) {
      round.phase = 'interrogation';
      round.phaseDeadlineAt = new Date(Date.now() + 25_000).toISOString();
      round.interrogation = {
        question: null,
        askedByMemberId: null,
        askedAt: null,
        responses: [],
      };
    }

    return { snapshot: structuredClone(state.snapshot), mySecretRole: structuredClone(secretRole) };
  }

  async askInterrogation(input: { roomCode: string; memberId: string; question: string }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round || round.phase !== 'interrogation') throw new Error('Not in interrogation phase.');
    if (round.policeMemberId !== input.memberId) throw new Error('Only Police can ask.');
    if (round.interrogation?.question) throw new Error('Question already submitted.');
    const q = input.question.trim().slice(0, 120);
    if (!q) throw new Error('Question cannot be empty.');
    round.interrogation = {
      question: q,
      askedByMemberId: input.memberId,
      askedAt: new Date().toISOString(),
      responses: round.interrogation?.responses ?? [],
    };
    return structuredClone(state.snapshot);
  }

  async respondInterrogation(input: { roomCode: string; memberId: string; responseText: string }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round || round.phase !== 'interrogation') throw new Error('Not in interrogation phase.');
    if (round.policeMemberId === input.memberId) throw new Error('Police cannot respond.');
    const existing = round.interrogation?.responses ?? [];
    if (existing.some((r) => r.memberId === input.memberId)) throw new Error('Already responded.');
    const text = input.responseText.trim().slice(0, 120);
    if (!text) throw new Error('Response cannot be empty.');
    round.interrogation = {
      question: round.interrogation?.question ?? null,
      askedByMemberId: round.interrogation?.askedByMemberId ?? null,
      askedAt: round.interrogation?.askedAt ?? null,
      responses: [...existing, { memberId: input.memberId, responseText: text, createdAt: new Date().toISOString() }],
    };
    return structuredClone(state.snapshot);
  }

  async advanceInterrogation(input: { roomCode: string; memberId: string; nowMs?: number }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round) throw new Error('No active round.');
    if (round.phase !== 'interrogation') return structuredClone(state.snapshot);
    const nowMs = input.nowMs ?? Date.now();
    const expired = round.phaseDeadlineAt ? nowMs >= Date.parse(round.phaseDeadlineAt) : false;
    if (round.policeMemberId !== input.memberId && !expired) {
      throw new Error('Only Police can proceed early.');
    }
    round.phase = 'police_guess';
    round.phaseDeadlineAt = new Date(nowMs + state.snapshot.settings.policeGuessTimerSec * 1000).toISOString();
    return structuredClone(state.snapshot);
  }

  async submitSuspicion(input: { roomCode: string; memberId: string; suspectedMemberId: string }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round || round.phase !== 'interrogation') throw new Error('Suspicion board is locked.');
    if (round.policeMemberId === input.memberId) throw new Error('Police cannot submit suspicion.');
    if (!input.suspectedMemberId || input.suspectedMemberId === input.memberId) {
      throw new Error('Select another player.');
    }
    state.suspicions.set(input.memberId, input.suspectedMemberId);
    return { suspectedMemberId: input.suspectedMemberId };
  }

  async getMySuspicion(input: { roomCode: string; memberId: string }) {
    const state = this.getRoom(input.roomCode);
    return { suspectedMemberId: state.suspicions.get(input.memberId) ?? null };
  }

  async submitPoliceGuess(input: {
    roomCode: string;
    policeMemberId: string;
    guessedMemberId: string;
  }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round || !round.policeMemberId) throw new Error('Not in police_guess phase.');
    if (!canSubmitPoliceGuess(round, round.policeMemberId, input.policeMemberId, input.guessedMemberId)) {
      throw new Error('Invalid police guess.');
    }

    const guessedAssignment = state.assignments.get(input.guessedMemberId);
    round.policeGuessMemberId = input.guessedMemberId;
    round.guessOutcome = guessedAssignment?.role.isThief ? 'correct' : 'wrong';
    round.phase = 'public_reveal';

    let thiefMemberId: string | null = null;
    for (const [mId, a] of state.assignments.entries()) {
      if (a.role.isThief) {
        thiefMemberId = mId;
        break;
      }
    }
    const predictions = Array.from(state.suspicions.entries()).map(([voterMemberId, suspectedMemberId]) => ({
      voterMemberId,
      suspectedMemberId,
      isCorrect: Boolean(thiefMemberId && suspectedMemberId === thiefMemberId),
    }));
    state.snapshot.suspicionSummary = {
      totalVotes: predictions.length,
      correctCount: predictions.filter((p) => p.isCorrect).length,
      thiefMemberId,
      predictions,
    };

    return structuredClone(state.snapshot);
  }

  async revealRole(input: { roomCode: string; memberId: string }) {
    const state = this.getRoom(input.roomCode);
    const round = state.snapshot.currentRound;
    if (!round || round.phase !== 'public_reveal') throw new Error('Not in public_reveal phase.');

    const assignment = state.assignments.get(input.memberId);
    if (!assignment) throw new Error('Assignment not found.');
    assignment.revealedAt = new Date().toISOString();

    const active = this.activeMembers(state);
    const allRevealed = active.every(
      (m) => !state.assignments.has(m.id) || state.assignments.get(m.id)?.revealedAt !== null
    );
    if (allRevealed) {
      this.finalizeRoundScoring(state, round);
    }
    return structuredClone(state.snapshot);
  }

  async advanceRound(input: { roomCode: string; actorMemberId: string }) {
    const state = this.getRoom(input.roomCode);
    if (input.actorMemberId !== state.snapshot.hostMemberId) {
      throw new Error('Only Host can advance to next round.');
    }
    const nextNum = state.snapshot.currentRoundNumber + 1;
    this.spawnRound(state, nextNum);
    return structuredClone(state.snapshot);
  }
}
