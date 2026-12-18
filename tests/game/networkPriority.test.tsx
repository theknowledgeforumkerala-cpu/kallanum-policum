import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  executeWithCriticalRetry,
  getDegradedPolicy,
  isRetryableTransportError,
} from '@/lib/network/networkPriority';
import { FeatureErrorBoundary } from '@/features/comms/FeatureErrorBoundary';

describe('Gameplay-First Network Priority Architecture', () => {
  it('retries lost-ack / 503 errors using the exact same actionId and never retries stale 409/403 rejections', async () => {
    const seenIds: string[] = [];
    let callCount = 0;

    const res = await executeWithCriticalRetry(
      async (actionId) => {
        seenIds.push(actionId);
        callCount += 1;
        if (callCount < 3) throw new Error('503 Service Unavailable');
        return { ok: true };
      },
      { maxRetries: 2, baseDelayMs: 5 }
    );

    expect(res.result).toEqual({ ok: true });
    expect(res.attempts).toBe(3);
    expect(new Set(seenIds).size).toBe(1);

    // Stale 4xx errors must fail immediately without retry
    expect(isRetryableTransportError(new Error('Paper already picked by another player'))).toBe(false);
    expect(isRetryableTransportError(new Error('Unauthorized or invalid turn phase'))).toBe(false);
    expect(isRetryableTransportError(new Error('Failed to send a request to the Edge Function'))).toBe(true);

    const staleFn = vi.fn().mockRejectedValue(new Error('Paper already picked by another player'));
    await expect(
      executeWithCriticalRetry(staleFn, { maxRetries: 2, baseDelayMs: 5 })
    ).rejects.toThrow(/already picked/i);
    expect(staleFn).toHaveBeenCalledTimes(1);
  });

  it('pauses optional Tier 2 features in degraded and offline modes', () => {
    const healthy = getDegradedPolicy('healthy');
    expect(healthy.pauseDecorativeAnimations).toBe(false);
    expect(healthy.pauseReactions).toBe(false);
    expect(healthy.throttleVoice).toBe(false);

    const degraded = getDegradedPolicy('degraded');
    expect(degraded.pauseDecorativeAnimations).toBe(true);
    expect(degraded.pauseReactions).toBe(true);
    expect(degraded.throttleVoice).toBe(true);
    expect(degraded.delayBackgroundTasks).toBe(true);

    const offline = getDegradedPolicy('offline');
    expect(offline.pauseDecorativeAnimations).toBe(true);
    expect(offline.pauseReactions).toBe(true);
  });

  it('isolates crashing optional Tier 2 components without crashing core gameplay', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const BrokenOptionalFeature = () => {
      throw new Error('LiveKit WebRTC crashed');
    };

    render(
      <div>
        <button type="button">CORE GAMEPLAY ACTION</button>
        <FeatureErrorBoundary
          featureName="VoiceAndChat"
          fallback={<span>Voice unavailable — gameplay continues</span>}
        >
          <BrokenOptionalFeature />
        </FeatureErrorBoundary>
      </div>
    );

    expect(screen.getByText('CORE GAMEPLAY ACTION')).toBeInTheDocument();
    expect(screen.getByText('Voice unavailable — gameplay continues')).toBeInTheDocument();
    spy.mockRestore();
  });
});
