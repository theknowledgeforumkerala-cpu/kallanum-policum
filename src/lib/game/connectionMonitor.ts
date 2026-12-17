import type { RoomMember } from '@/lib/types/game';

export const DEFAULT_HEARTBEAT_TIMEOUT_SEC = 12;
export const DEFAULT_RECONNECT_GRACE_SEC = 60;

export type ConnectionTransition =
  | 'none'
  | 'became_unstable'
  | 'became_disconnected'
  | 'grace_expired';

export function evaluateConnectionTick(
  member: RoomMember,
  nowMs: number,
  settings: { heartbeatTimeoutSec: number; reconnectGraceSec: number }
): { member: RoomMember; transition: ConnectionTransition } {
  if (member.connectionStatus === 'removed_due_to_disconnect' || member.isSpectator) {
    return { member, transition: 'none' };
  }

  if (member.connectionStatus === 'disconnected' || member.connectionStatus === 'reconnecting') {
    const graceMs = member.graceExpiresAt ? Date.parse(member.graceExpiresAt) : 0;
    if (graceMs > 0 && nowMs >= graceMs) {
      return {
        member: {
          ...member,
          connectionStatus: 'removed_due_to_disconnect',
          isConnected: false,
          removedAt: new Date(nowMs).toISOString(),
          removalReason: 'grace_period_expired',
        },
        transition: 'grace_expired',
      };
    }
    return { member, transition: 'none' };
  }

  const lastMs = Date.parse(member.lastHeartbeatAt);
  const elapsedMs = Math.max(0, nowMs - lastMs);
  const disconnectMs = settings.heartbeatTimeoutSec * 1000;
  const unstableMs = disconnectMs / 2;

  if (elapsedMs >= disconnectMs) {
    return {
      member: {
        ...member,
        connectionStatus: 'disconnected',
        isConnected: false,
        missedHeartbeats: member.missedHeartbeats + 1,
        disconnectedAt: new Date(nowMs).toISOString(),
        graceExpiresAt: new Date(nowMs + settings.reconnectGraceSec * 1000).toISOString(),
      },
      transition: 'became_disconnected',
    };
  }

  if (elapsedMs >= unstableMs && member.connectionStatus === 'connected') {
    return {
      member: {
        ...member,
        connectionStatus: 'unstable',
        isConnected: true,
        missedHeartbeats: member.missedHeartbeats + 1,
      },
      transition: 'became_unstable',
    };
  }

  return { member, transition: 'none' };
}

export function recordMemberHeartbeat(member: RoomMember, nowMs: number): RoomMember {
  if (member.connectionStatus === 'removed_due_to_disconnect') {
    throw new Error('Player was removed due to disconnect and cannot rejoin the current game.');
  }

  return {
    ...member,
    connectionStatus: 'connected',
    isConnected: true,
    lastHeartbeatAt: new Date(nowMs).toISOString(),
    missedHeartbeats: 0,
    disconnectedAt: null,
    graceExpiresAt: null,
  };
}

export function getRemainingGraceSec(member: RoomMember, nowMs: number): number {
  if (!member.graceExpiresAt) return 0;
  return Math.max(0, Math.ceil((Date.parse(member.graceExpiresAt) - nowMs) / 1000));
}

export function getPlayerConnectionLabel(
  member: RoomMember,
  viewerMemberId: string
): 'Connected' | 'Reconnecting...' | 'Connection Lost' | 'Removed (X)' {
  if (member.connectionStatus === 'removed_due_to_disconnect') {
    return 'Removed (X)';
  }
  if (member.connectionStatus === 'disconnected' || member.connectionStatus === 'reconnecting') {
    return member.id === viewerMemberId ? 'Reconnecting...' : 'Connection Lost';
  }
  if (member.connectionStatus === 'unstable') {
    return member.id === viewerMemberId ? 'Reconnecting...' : 'Connection Lost';
  }
  return 'Connected';
}
