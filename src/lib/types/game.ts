export type MemberRole = 'host' | 'player';

export type ConnectionStatus =
  | 'connected'
  | 'unstable'
  | 'disconnected'
  | 'reconnecting'
  | 'removed_due_to_disconnect';

export type GameStatus =
  | 'lobby'
  | 'start_countdown'
  | 'ready_locked'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'abandoned';

export type RoundPhase =
  | 'fold_shake_drop'
  | 'picking'
  | 'interrogation'
  | 'police_guess'
  | 'public_reveal'
  | 'scoring'
  | 'completed';

export type ReactionKind =
  | 'suspicious'
  | 'shocked'
  | 'laughing'
  | 'innocent'
  | 'applause';

export interface InterrogationResponse {
  memberId: string;
  responseText: string;
  createdAt: string;
}

export interface InterrogationState {
  question: string | null;
  askedByMemberId: string | null;
  askedAt: string | null;
  responses: InterrogationResponse[];
}

export interface SuspicionSummary {
  totalVotes: number;
  correctCount: number;
  thiefMemberId: string | null;
  predictions: Array<{
    voterMemberId: string;
    suspectedMemberId: string;
    isCorrect: boolean;
  }>;
}

export type FoldState = 'idle' | 'folded' | 'shaken' | 'dropped';
export type TurnAction = 'fold' | 'shake' | 'drop';
export type GuessOutcome = 'correct' | 'wrong' | 'no_guess' | null;
export type AudioMode = 'voice_only';

export interface ChatMessage {
  id: string;
  roomId: string;
  memberId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  createdAt: string;
}

export interface GameRole {
  id: string;
  nameMl: string;
  points: number;
  isPolice: boolean;
  isThief: boolean;
  slotIndex: number;
}

export interface RoomMember {
  id: string;
  profileId: string;
  displayName: string;
  role: MemberRole;
  turnOrder: number;
  isReady: boolean;
  isConnected: boolean;
  isSpectator: boolean;
  connectionStatus: ConnectionStatus;
  lastHeartbeatAt: string;
  missedHeartbeats: number;
  disconnectedAt: string | null;
  graceExpiresAt: string | null;
  removedAt: string | null;
  removalReason: string | null;
  isHostMuted?: boolean;
  avatarUrl?: string | null;
}

export interface GameSettings {
  revealTimerSec: number;
  policeGuessTimerSec: number;
  discussionTimerSec: number;
  autoReveal: boolean;
  soundEffectsEnabled?: boolean;
  audioMode: AudioMode;
  heartbeatTimeoutSec: number;
  reconnectGraceSec: number;
}

export interface RoundPaperSlot {
  paperIndex: number;
  pickedByMemberId: string | null;
  pickedAt: string | null;
}

export interface RoundState {
  id: string;
  gameId: string;
  roundNumber: number;
  cycleNumber: number;
  folderMemberId: string;
  phase: RoundPhase;
  foldState: FoldState;
  phaseDeadlineAt: string | null;
  policeMemberId: string | null;
  policeGuessMemberId: string | null;
  guessOutcome: GuessOutcome;
  isPausedForDisconnect: boolean;
  pausedReason: string | null;
  interrogation?: InterrogationState | null;
}

export interface CountdownSnapshot {
  status: GameStatus;
  countdownStartedAt: string | null;
  countdownLockAt: string | null;
  countdownEndsAt: string | null;
  isJoinLocked: boolean;
}

export interface GameEventRecord {
  id: string;
  eventType: string;
  actorMemberId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ScoreRecord {
  roundId: string;
  memberId: string;
  gameRoleId: string;
  roleNameMl: string;
  basePoints: number;
  awardedPoints: number;
  isCorrection?: boolean;
  correctionNote?: string | null;
}

export interface LeaderboardEntry {
  memberId: string;
  gamesPlayed: number;
  wins: number;
  totalPoints: number;
  highestSingleGameScore: number;
  policeAttempts: number;
  policeCorrect: number;
  currentWinStreak: number;
  bestWinStreak: number;
}
