import type {
  CountdownSnapshot,
  FoldState,
  GameRole,
  GameStatus,
  RoundPaperSlot,
  RoundState,
  TurnAction,
  VideoMode,
} from '@/lib/types/game';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15;
export const VIDEO_PLAYER_LIMIT = 10;
export const COUNTDOWN_LOCK_MS = 4_000;
export const COUNTDOWN_TOTAL_MS = 8_000;

export function resolveVideoMode(playerCount: number): VideoMode {
  return playerCount <= VIDEO_PLAYER_LIMIT ? 'video_voice' : 'voice_only';
}

export function validateGameRoles(
  roles: GameRole[],
  playerCount: number
): { ok: true } | { ok: false; error: string } {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    return { ok: false, error: `Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.` };
  }
  if (roles.length !== playerCount) {
    return { ok: false, error: `Active roles (${roles.length}) must equal player count (${playerCount}).` };
  }

  const policeCount = roles.filter((r) => r.isPolice).length;
  const thiefCount = roles.filter((r) => r.isThief).length;
  if (policeCount !== 1) {
    return { ok: false, error: 'Exactly 1 Police role is required.' };
  }
  if (thiefCount !== 1) {
    return { ok: false, error: 'Exactly 1 Thief role is required.' };
  }

  const uniqueNames = new Set(roles.map((r) => r.nameMl.trim()));
  if (uniqueNames.size !== roles.length) {
    return { ok: false, error: 'Duplicate character roles are not allowed in the same game.' };
  }

  return { ok: true };
}

export function canStartCountdown(
  players: { isReady: boolean; isSpectator?: boolean }[],
  roles: GameRole[]
): { ok: true } | { ok: false; error: string } {
  const active = players.filter((p) => !p.isSpectator);
  if (active.length < MIN_PLAYERS || active.length > MAX_PLAYERS) {
    return { ok: false, error: `Need ${MIN_PLAYERS} to ${MAX_PLAYERS} active players.` };
  }
  if (active.some((p) => !p.isReady)) {
    return { ok: false, error: 'All active players including Host must press START.' };
  }
  return validateGameRoles(roles, active.length);
}

export function computeCountdownState(
  snapshot: CountdownSnapshot,
  serverNowMs: number
): {
  status: GameStatus;
  isJoinLocked: boolean;
  canCancelReady: boolean;
  remainingMs: number;
} {
  if (snapshot.status === 'lobby') {
    return { status: 'lobby', isJoinLocked: false, canCancelReady: true, remainingMs: 0 };
  }

  if (snapshot.status !== 'start_countdown' && snapshot.status !== 'ready_locked') {
    return {
      status: snapshot.status,
      isJoinLocked: snapshot.isJoinLocked,
      canCancelReady: false,
      remainingMs: 0,
    };
  }

  const lockMs = snapshot.countdownLockAt ? Date.parse(snapshot.countdownLockAt) : 0;
  const endsMs = snapshot.countdownEndsAt ? Date.parse(snapshot.countdownEndsAt) : 0;

  if (serverNowMs >= endsMs) {
    return { status: 'in_progress', isJoinLocked: true, canCancelReady: false, remainingMs: 0 };
  }

  if (serverNowMs >= lockMs) {
    return {
      status: 'ready_locked',
      isJoinLocked: true,
      canCancelReady: false,
      remainingMs: Math.max(0, endsMs - serverNowMs),
    };
  }

  return {
    status: 'start_countdown',
    isJoinLocked: false,
    canCancelReady: true,
    remainingMs: Math.max(0, endsMs - serverNowMs),
  };
}

export function canJoinRoomSession(
  snapshot: CountdownSnapshot,
  serverNowMs: number,
  currentActiveCount: number
): { ok: true } | { ok: false; error: string } {
  if (currentActiveCount >= MAX_PLAYERS) {
    return { ok: false, error: 'Room is full (maximum 15 players).' };
  }
  const evaluated = computeCountdownState(snapshot, serverNowMs);
  if (
    evaluated.isJoinLocked ||
    evaluated.status === 'ready_locked' ||
    evaluated.status === 'in_progress' ||
    evaluated.status === 'paused'
  ) {
    return { ok: false, error: 'Room joining is locked for the current game session.' };
  }
  return { ok: true };
}

const FOLD_TRANSITIONS: Record<FoldState, TurnAction | null> = {
  idle: 'fold',
  folded: 'shake',
  shaken: 'drop',
  dropped: null,
};

export function canPerformTurnAction(
  round: RoundState,
  actorMemberId: string,
  action: TurnAction
): boolean {
  if (round.phase !== 'fold_shake_drop') return false;
  if (round.folderMemberId !== actorMemberId) return false;
  return FOLD_TRANSITIONS[round.foldState] === action;
}

export function advanceFoldState(current: FoldState, action: TurnAction): FoldState {
  if (FOLD_TRANSITIONS[current] !== action) {
    throw new Error(`Invalid fold transition: cannot perform '${action}' from '${current}'.`);
  }
  if (action === 'fold') return 'folded';
  if (action === 'shake') return 'shaken';
  return 'dropped';
}

export function canPickPaper(
  round: RoundState,
  papers: RoundPaperSlot[],
  memberId: string,
  paperIndex: number
): boolean {
  if (round.phase !== 'picking') return false;
  if (papers.some((p) => p.pickedByMemberId === memberId)) return false;
  const target = papers.find((p) => p.paperIndex === paperIndex);
  return Boolean(target && target.pickedByMemberId === null);
}

export function canSubmitPoliceGuess(
  round: RoundState,
  policeMemberId: string,
  actorMemberId: string,
  guessedMemberId: string
): boolean {
  if (round.phase !== 'police_guess') return false;
  if (actorMemberId !== policeMemberId) return false;
  if (guessedMemberId === policeMemberId) return false;
  return true;
}

export function createNextRoundPlan(game: {
  activePlayerIds: string[];
  totalCycles: number;
  currentRoundNumber: number;
}): {
  isGameComplete: boolean;
  nextRoundNumber: number;
  nextCycleNumber: number;
  nextFolderMemberId: string | null;
} {
  const playerCount = game.activePlayerIds.length;
  const totalRounds = playerCount * game.totalCycles;
  const nextRoundNumber = game.currentRoundNumber + 1;

  if (nextRoundNumber > totalRounds) {
    return {
      isGameComplete: true,
      nextRoundNumber,
      nextCycleNumber: game.totalCycles,
      nextFolderMemberId: null,
    };
  }

  const zeroIndex = nextRoundNumber - 1;
  const nextCycleNumber = Math.floor(zeroIndex / playerCount) + 1;
  const folderIndex = zeroIndex % playerCount;

  return {
    isGameComplete: false,
    nextRoundNumber,
    nextCycleNumber,
    nextFolderMemberId: game.activePlayerIds[folderIndex] ?? null,
  };
}
