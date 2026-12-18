import type {
  CountdownSnapshot,
  GameEventRecord,
  GameRole,
  GameSettings,
  GameStatus,
  LeaderboardEntry,
  RoomMember,
  RoundPaperSlot,
  RoundState,
  ScoreRecord,
  TurnAction,
} from '@/lib/types/game';

export interface RoomSnapshot {
  roomId: string;
  roomCode: string;
  roomName: string;
  maxPlayers?: number;
  isRoomClosed?: boolean;
  hostMemberId: string;
  gameId: string;
  gameStatus?: GameStatus;
  winnerMemberIds?: string[];
  totalCycles: number;
  currentRoundNumber: number;
  totalRounds: number;
  countdown: CountdownSnapshot;
  members: RoomMember[];
  roles: GameRole[];
  settings: GameSettings;
  currentRound: RoundState | null;
  papers: RoundPaperSlot[];
  scores: ScoreRecord[];
  revealedAssignments?: Array<{
    memberId: string;
    roleNameMl: string;
    points: number;
    isPolice: boolean;
    isThief: boolean;
  }>;
  events: GameEventRecord[];
  leaderboard: Record<string, LeaderboardEntry>;
}

export interface GameTransport {
  createRoom(input: { roomName: string; displayName: string; avatarUrl?: string | null; maxPlayers?: number; nowMs?: number }): Promise<{
    roomCode: string;
    memberId: string;
    snapshot: RoomSnapshot;
  }>;
  joinRoom(input: { roomCode: string; displayName: string; avatarUrl?: string | null; profileId?: string; nowMs?: number }): Promise<{
    memberId: string;
    snapshot: RoomSnapshot;
  }>;
  getSnapshot(input: { roomCode: string }): Promise<RoomSnapshot>;
  configureGame(input: {
    roomCode: string;
    actorMemberId: string;
    roles: GameRole[];
    totalCycles: number;
    maxPlayers?: number;
    settings: Partial<GameSettings>;
  }): Promise<RoomSnapshot>;
  setReady(input: {
    roomCode: string;
    memberId: string;
    isReady: boolean;
    nowMs?: number;
  }): Promise<RoomSnapshot>;
  tickCountdown(input: { roomCode: string; nowMs?: number }): Promise<RoomSnapshot>;
  sendHeartbeat(input: {
    roomCode: string;
    memberId: string;
    isBackgrounded?: boolean;
    nowMs?: number;
  }): Promise<RoomSnapshot>;
  notifyDisconnect?(input: { roomCode: string; memberId: string }): Promise<void>;
  tickConnections(input: { roomCode: string; nowMs?: number }): Promise<RoomSnapshot>;
  performTurnAction(input: {
    roomCode: string;
    memberId: string;
    action: TurnAction;
  }): Promise<RoomSnapshot>;
  pickPaper(input: {
    roomCode: string;
    memberId: string;
    paperIndex: number;
  }): Promise<{ snapshot: RoomSnapshot; mySecretRole: GameRole }>;
  submitPoliceGuess(input: {
    roomCode: string;
    policeMemberId: string;
    guessedMemberId: string;
  }): Promise<RoomSnapshot>;
  revealRole(input: { roomCode: string; memberId: string }): Promise<RoomSnapshot>;
  advanceRound(input: { roomCode: string; actorMemberId: string }): Promise<RoomSnapshot>;
  muteMember?(input: { roomCode: string; actorMemberId: string; targetMemberId: string; muted: boolean }): Promise<RoomSnapshot>;
  kickMember?(input: { roomCode: string; actorMemberId: string; targetMemberId: string; reason: string }): Promise<RoomSnapshot>;
  closeRoom?(input: { roomCode: string; actorMemberId: string }): Promise<RoomSnapshot>;
  leaveRoom?(input: { roomCode: string; memberId: string }): Promise<RoomSnapshot>;
  transferHost?(input: { roomCode: string; actorMemberId: string; targetMemberId: string }): Promise<RoomSnapshot>;
  playAgain?(input: { roomCode: string; actorMemberId: string }): Promise<RoomSnapshot>;
}
