import { getSupabaseClient } from '@/lib/supabase/client';
import {
  executeWithCriticalRetry,
  type NetworkHealth,
} from '@/lib/network/networkPriority';
import type { GameRole, GameSettings, TurnAction } from '@/lib/types/game';
import type { GameTransport, RoomSnapshot } from '@/lib/transport/types';

let sessionReadyPromise: Promise<void> | null = null;
let currentHealth: NetworkHealth =
  typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'healthy';
let pendingCriticalCount = 0;
const networkListeners = new Set<(status: { health: NetworkHealth; pendingCount: number }) => void>();

function notifyNetworkListeners() {
  const payload = { health: currentHealth, pendingCount: pendingCriticalCount };
  for (const fn of networkListeners) fn(payload);
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => {
    currentHealth = 'offline';
    notifyNetworkListeners();
  });
  window.addEventListener('online', () => {
    currentHealth = 'healthy';
    notifyNetworkListeners();
  });
}

async function ensureAuthSession() {
  const client = getSupabaseClient();
  if (!sessionReadyPromise) {
    sessionReadyPromise = (async () => {
      const { data } = await client.auth.getSession();
      if (!data.session) {
        const { error } = await client.auth.signInAnonymously();
        if (error) {
          sessionReadyPromise = null;
          throw new Error(`Authentication failed: ${error.message}`);
        }
      }
    })();
  }
  await sessionReadyPromise;
  return client;
}

async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const client = await ensureAuthSession();
  const { data, error } = await client.functions.invoke<T>(name, { body });
  if (error) {
    let serverMessage = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        const parsed = await ctx.json();
        if (parsed?.error) serverMessage = String(parsed.error);
      }
    } catch {
      // Keep default error message if response body is not JSON
    }
    throw new Error(serverMessage || `Edge function '${name}' failed.`);
  }
  return data as T;
}

async function invokeCriticalFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    currentHealth = 'offline';
    notifyNetworkListeners();
    throw new Error('Server unreachable. Waiting for internet connection.');
  }

  pendingCriticalCount += 1;
  notifyNetworkListeners();
  const startedAt = Date.now();
  try {
    const { result } = await executeWithCriticalRetry(
      (actionId) => invokeFunction<T>(name, { ...body, actionId }),
      {
        maxRetries: 2,
        baseDelayMs: 550,
        onRetry: () => {
          currentHealth = 'degraded';
          notifyNetworkListeners();
        },
      }
    );
    const rtt = Date.now() - startedAt;
    currentHealth = rtt > 2500 ? 'degraded' : 'healthy';
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('network') || msg.includes('fetch') || msg.includes('failed to send')) {
      currentHealth = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'degraded';
    }
    throw err;
  } finally {
    pendingCriticalCount = Math.max(0, pendingCriticalCount - 1);
    notifyNetworkListeners();
  }
}

export class SupabaseTransport implements GameTransport {
  subscribeNetworkStatus(listener: (status: { health: NetworkHealth; pendingCount: number }) => void) {
    networkListeners.add(listener);
    listener({ health: currentHealth, pendingCount: pendingCriticalCount });
    return () => {
      networkListeners.delete(listener);
    };
  }

  createRoom(input: { roomName: string; displayName: string; avatarUrl?: string | null; maxPlayers?: number }) {
    return invokeFunction<{ roomCode: string; memberId: string; snapshot: RoomSnapshot }>(
      'room-manage',
      { action: 'create', ...input }
    );
  }

  joinRoom(input: { roomCode: string; displayName: string; avatarUrl?: string | null; profileId?: string }) {
    return invokeFunction<{ memberId: string; snapshot: RoomSnapshot }>('room-manage', {
      action: 'join',
      ...input,
    });
  }

  getSnapshot(input: { roomCode: string }) {
    return invokeFunction<RoomSnapshot>('room-manage', {
      action: 'snapshot',
      ...input,
    });
  }

  configureGame(input: {
    roomCode: string;
    actorMemberId: string;
    roles: GameRole[];
    totalCycles: number;
    maxPlayers?: number;
    settings: Partial<GameSettings>;
  }) {
    return invokeFunction<RoomSnapshot>('game-control', { action: 'configure', ...input });
  }

  setReady(input: { roomCode: string; memberId: string; isReady: boolean }) {
    return invokeFunction<RoomSnapshot>('game-control', { action: 'set_ready', ...input });
  }

  tickCountdown(input: { roomCode: string }) {
    return invokeFunction<RoomSnapshot>('game-control', { action: 'tick_countdown', ...input });
  }

  sendHeartbeat(input: { roomCode: string; memberId: string; isBackgrounded?: boolean }) {
    return invokeFunction<RoomSnapshot>('connection-heartbeat', { action: 'heartbeat', ...input });
  }

  async notifyDisconnect(input: { roomCode: string; memberId: string }) {
    try {
      const client = await ensureAuthSession();
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
      if (!token || !supabaseUrl || !anonKey) return;

      void fetch(`${supabaseUrl}/functions/v1/connection-heartbeat`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({
          action: 'disconnect',
          roomCode: input.roomCode,
          memberId: input.memberId,
        }),
      });
    } catch {
      // Best-effort keepalive on pagehide
    }
  }

  tickConnections(input: { roomCode: string }) {
    return invokeFunction<RoomSnapshot>('connection-heartbeat', { action: 'tick', ...input });
  }

  performTurnAction(input: { roomCode: string; memberId: string; action: TurnAction }) {
    return invokeCriticalFunction<RoomSnapshot>('turn-action', input);
  }

  pickPaper(input: { roomCode: string; memberId: string; paperIndex: number }) {
    return invokeCriticalFunction<{ snapshot: RoomSnapshot; mySecretRole: GameRole }>('pick-paper', input);
  }

  submitPoliceGuess(input: {
    roomCode: string;
    policeMemberId: string;
    guessedMemberId: string;
  }) {
    return invokeCriticalFunction<RoomSnapshot>('police-guess', input);
  }

  revealRole(input: { roomCode: string; memberId: string }) {
    return invokeCriticalFunction<RoomSnapshot>('reveal-role', input);
  }

  advanceRound(input: { roomCode: string; actorMemberId: string }) {
    return invokeCriticalFunction<RoomSnapshot>('advance-round', input);
  }

  askInterrogation(input: { roomCode: string; memberId: string; question: string }) {
    return invokeCriticalFunction<RoomSnapshot>('round-interrogation', { action: 'ask', ...input });
  }

  respondInterrogation(input: { roomCode: string; memberId: string; responseText: string }) {
    return invokeCriticalFunction<RoomSnapshot>('round-interrogation', { action: 'respond', ...input });
  }

  advanceInterrogation(input: { roomCode: string; memberId: string }) {
    return invokeCriticalFunction<RoomSnapshot>('round-interrogation', { action: 'advance', ...input });
  }

  submitSuspicion(input: { roomCode: string; memberId: string; suspectedMemberId: string }) {
    return invokeFunction<{ suspectedMemberId: string }>('round-suspicion', { action: 'submit', ...input });
  }

  getMySuspicion(input: { roomCode: string; memberId: string }) {
    return invokeFunction<{ suspectedMemberId: string | null }>('round-suspicion', { action: 'get', ...input });
  }

  muteMember(input: { roomCode: string; actorMemberId: string; targetMemberId: string; muted: boolean }) {
    return invokeFunction<RoomSnapshot>('room-manage', { action: 'mute_member', ...input });
  }

  kickMember(input: { roomCode: string; actorMemberId: string; targetMemberId: string; reason: string }) {
    return invokeFunction<RoomSnapshot>('room-manage', { action: 'kick_member', ...input });
  }

  closeRoom(input: { roomCode: string; actorMemberId: string }) {
    return invokeFunction<RoomSnapshot>('room-manage', { action: 'close_room', ...input });
  }

  leaveRoom(input: { roomCode: string; memberId: string }) {
    return invokeFunction<RoomSnapshot>('room-manage', { action: 'leave_room', ...input });
  }

  transferHost(input: { roomCode: string; actorMemberId: string; targetMemberId: string }) {
    return invokeFunction<RoomSnapshot>('room-manage', { action: 'transfer_host', ...input });
  }

  playAgain(input: { roomCode: string; actorMemberId: string }) {
    return invokeFunction<RoomSnapshot>('game-control', { action: 'play_again', ...input });
  }
}
