export type NetworkHealth = 'healthy' | 'degraded' | 'offline';

export interface DegradedPolicy {
  health: NetworkHealth;
  pauseDecorativeAnimations: boolean;
  pauseReactions: boolean;
  throttleVoice: boolean;
  delayBackgroundTasks: boolean;
}

export function createActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getDegradedPolicy(health: NetworkHealth): DegradedPolicy {
  if (health === 'offline') {
    return {
      health,
      pauseDecorativeAnimations: true,
      pauseReactions: true,
      throttleVoice: true,
      delayBackgroundTasks: true,
    };
  }
  if (health === 'degraded') {
    return {
      health,
      pauseDecorativeAnimations: true,
      pauseReactions: true,
      throttleVoice: true,
      delayBackgroundTasks: true,
    };
  }
  return {
    health: 'healthy',
    pauseDecorativeAnimations: false,
    pauseReactions: false,
    throttleVoice: false,
    delayBackgroundTasks: false,
  };
}

export function isRetryableTransportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  // Never retry authoritative 4xx rejections (stale phase, already picked, unauthorized)
  if (
    msg.includes('unauthorized') ||
    msg.includes('already') ||
    msg.includes('not in ') ||
    msg.includes('invalid') ||
    msg.includes('locked') ||
    msg.includes('full') ||
    msg.includes('closed') ||
    msg.includes('not found') ||
    msg.includes('cannot ')
  ) {
    return false;
  }
  return (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('failed to send') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

export async function executeWithCriticalRetry<T>(
  fn: (actionId: string, attempt: number) => Promise<T>,
  options: {
    actionId?: string;
    maxRetries?: number;
    baseDelayMs?: number;
    onRetry?: (attempt: number, err: unknown) => void;
  } = {}
): Promise<{ result: T; actionId: string; attempts: number }> {
  const actionId = options.actionId ?? createActionId();
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 500;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await fn(actionId, attempt);
      return { result, actionId, attempts: attempt + 1 };
    } catch (err) {
      lastErr = err;
      if (attempt >= maxRetries || !isRetryableTransportError(err)) {
        throw err;
      }
      options.onRetry?.(attempt + 1, err);
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastErr;
}
