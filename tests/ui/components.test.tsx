import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HostDashboard, MANDATORY_ROLES } from '@/features/host/HostDashboard';
import { ScoreLedger } from '@/features/ledger/ScoreLedger';
import { CommsPanel } from '@/features/comms/CommsPanel';
import { FamilyHistory } from '@/features/room/FamilyHistory';
import type { RoomMember } from '@/lib/types/game';

const makeMembers = (count: number): RoomMember[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m-${i + 1}`,
    profileId: `p-${i + 1}`,
    displayName: i === count - 1 ? 'Rashid' : `Player ${i + 1}`,
    role: i === 0 ? 'host' : 'player',
    turnOrder: i,
    isReady: true,
    isConnected: true,
    isSpectator: false,
    connectionStatus: i === count - 1 ? 'removed_due_to_disconnect' : 'connected',
    lastHeartbeatAt: '2026-12-17T00:00:00Z',
    missedHeartbeats: 0,
    disconnectedAt: null,
    graceExpiresAt: null,
    removedAt: null,
    removalReason: null,
  }));

describe('Stage 2-5 UI Components', () => {
  it('HostDashboard adds Quick Add roles and Manglish roles', () => {
    const onSave = vi.fn();
    render(
      <HostDashboard
        activePlayerCount={4}
        roles={MANDATORY_ROLES}
        totalCycles={1}
        settings={{
          revealTimerSec: 20,
          policeGuessTimerSec: 30,
          discussionTimerSec: 0,
          autoReveal: true,
          videoMode: 'video_voice',
          heartbeatTimeoutSec: 12,
          reconnectGraceSec: 60,
        }}
        isLocked={false}
        onSaveConfig={onSave}
      />
    );

    fireEvent.click(screen.getByText('രാജാവ് (2000)'));
    fireEvent.click(screen.getByText('രാജ്ഞി (1500)'));
    fireEvent.click(screen.getByText(/Save Game Configuration/));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].roles.length).toBe(4);
  });

  it('ScoreLedger renders Round & Overall views and shows (X) for removed players', () => {
    const members = makeMembers(4);
    render(
      <ScoreLedger
        roundId="rnd-1"
        roundNumber={1}
        members={members}
        scores={[
          {
            roundId: 'rnd-1',
            memberId: 'm-4',
            gameRoleId: 'r-1',
            roleNameMl: 'രാജാവ്',
            basePoints: 2000,
            awardedPoints: 2000,
          },
        ]}
        isHost={true}
        isFinalRound={false}
        onNextRound={vi.fn()}
      />
    );

    expect(screen.getByText('Rashid (X)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('മൊത്തം സ്കോർ'));
    expect(screen.getByText(/2000 pts/)).toBeInTheDocument();
  });

  it('CommsPanel enforces 10-player video vs 11-player voice-only switch', () => {
    const { rerender } = render(
      <CommsPanel members={makeMembers(10)} currentMemberId="m-1" onReconnect={vi.fn()} />
    );
    expect(screen.getByLabelText('Toggle Camera')).toBeInTheDocument();

    rerender(
      <CommsPanel members={makeMembers(11)} currentMemberId="m-1" onReconnect={vi.fn()} />
    );
    expect(screen.queryByLabelText('Toggle Camera')).not.toBeInTheDocument();
    expect(screen.getByText(/Room switched to Voice Only mode/)).toBeInTheDocument();
  });

  it('FamilyHistory renders lifetime leaderboard and police success rate', () => {
    const members = makeMembers(4);
    render(
      <FamilyHistory
        roomName="Family Room"
        members={members}
        leaderboard={{
          'm-1': {
            memberId: 'm-1',
            gamesPlayed: 3,
            wins: 2,
            totalPoints: 5000,
            highestSingleGameScore: 2200,
            policeAttempts: 4,
            policeCorrect: 3,
            currentWinStreak: 2,
            bestWinStreak: 2,
          },
        }}
        recentGames={[{ id: 'g-1', playedAt: '17 Dec', winnerNames: ['Player 1'], highestScore: 2200 }]}
      />
    );

    expect(screen.getByText('5000')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
  });
});
