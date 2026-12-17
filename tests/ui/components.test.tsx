import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HostDashboard, MANDATORY_ROLES } from '@/features/host/HostDashboard';
import { ScoreLedger } from '@/features/ledger/ScoreLedger';
import { CommsPanel } from '@/features/comms/CommsPanel';
import { MobileCommsDock } from '@/features/comms/MobileCommsDock';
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
          audioMode: 'voice_only',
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

  it('CommsPanel enforces permanent audio-only mode with no camera controls', () => {
    const { rerender } = render(
      <CommsPanel members={makeMembers(4)} currentMemberId="m-1" onReconnect={vi.fn()} />
    );
    expect(screen.queryByLabelText('Toggle Camera')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Toggle Microphone')).toBeInTheDocument();
    expect(screen.getByText(/Audio-Only Voice Chat/)).toBeInTheDocument();

    rerender(
      <CommsPanel members={makeMembers(15)} currentMemberId="m-1" onReconnect={vi.fn()} />
    );
    expect(screen.queryByLabelText('Toggle Camera')).not.toBeInTheDocument();
    expect(screen.getByText(/Audio-Only Voice Chat/)).toBeInTheDocument();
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

  it('MobileCommsDock defaults to muted PTT, supports Hold-to-Talk, Lock-to-Talk, chat, and player list', async () => {
    const fakeTrack = { enabled: true, readyState: 'live', stop: vi.fn() };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getAudioTracks: () => [fakeTrack],
          getTracks: () => [fakeTrack],
        }),
      },
    });

    render(
      <MobileCommsDock
        players={[
          { id: 'p1', name: 'Muhammed', avatar: 'MU', isHost: true, isMe: true, mic: true },
          { id: 'p2', name: 'Nihal', avatar: 'NI', isHost: false, isMe: false, mic: true },
        ]}
        currentMemberId="p1"
        currentMemberName="Muhammed"
        currentMemberAvatar="MU"
      />
    );

    // Default state: muted HOLD TO TALK
    const pttBtn = screen.getByLabelText('Hold to Talk');
    expect(screen.getByText('HOLD TO TALK')).toBeInTheDocument();

    // Pointer down starts holding
    fireEvent.pointerDown(pttBtn);
    expect(await screen.findByText(/TALKING/)).toBeInTheDocument();

    // Pointer up returns to muted
    fireEvent.pointerUp(pttBtn);
    expect(await screen.findByText('HOLD TO TALK')).toBeInTheDocument();

    // Hold + Lock enters LOCKED mode, then Unlock returns to muted
    fireEvent.pointerDown(pttBtn);
    fireEvent.click(await screen.findByLabelText('Lock Microphone'));
    expect(await screen.findByText(/LOCKED/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Unlock Microphone'));
    expect(await screen.findByText('HOLD TO TALK')).toBeInTheDocument();

    // Open text chat drawer and send a message
    fireEvent.click(screen.getByLabelText('Toggle Text Chat'));
    expect(screen.getByText('Room Text Chat')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Type a message...');
    fireEvent.change(input, { target: { value: 'Ready to play!' } });
    fireEvent.click(screen.getByLabelText('Send Message'));
    expect(screen.getByText('Ready to play!')).toBeInTheDocument();

    // Open player list drawer
    fireEvent.click(screen.getByLabelText('Toggle Player List'));
    expect(screen.getByText('Voice Players (2/15)')).toBeInTheDocument();
  });
});
