import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, Home, KeyRound, PlusCircle, LogIn, HelpCircle, BookOpen, Globe, LogOut } from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { ML } from '@/lib/i18n/ml';
import { getSupabaseClient } from '@/lib/supabase/client';
import { SupabaseTransport } from '@/lib/transport/supabaseTransport';
import { LocalDevTransport } from '@/lib/transport/localDevTransport';
import type { GameTransport, RoomSnapshot } from '@/lib/transport/types';
import type { GameRole, TurnAction } from '@/lib/types/game';
import { RoomLobby } from '@/features/room/RoomLobby';
import { HostDashboard, MANDATORY_ROLES } from '@/features/host/HostDashboard';
import { GameTableView } from '@/features/game/GameTableView';
import { ScoreLedger } from '@/features/ledger/ScoreLedger';
import { FamilyHistory } from '@/features/room/FamilyHistory';
import { SelfieAvatarStudio } from '@/features/avatar/SelfieAvatarStudio';
import { CommsPanel } from '@/features/comms/CommsPanel';
import { ButtonSpinner, RoomSkeleton } from '@/features/comms/LoadingStates';
import { playNostalgicSound } from '@/features/audio/soundEffects';

function createTransport(): GameTransport {
  if (import.meta.env.VITE_LOCAL_DEV_MODE === 'true') {
    return new LocalDevTransport();
  }
  return new SupabaseTransport();
}

const SESSION_STORAGE_KEY = 'kallanum_active_session';

function saveRoomSession(roomCode: string, memberId: string, displayName: string) {
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ roomCode, memberId, displayName })
    );
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function loadRoomSession(): { roomCode: string; memberId: string; displayName: string } | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearRoomSession() {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function App() {
  const transport = useMemo(() => createTransport(), []);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [mySecretRole, setMySecretRole] = useState<GameRole | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [roomName, setRoomName] = useState('Family Room');
  const [joinCode, setJoinCode] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState(() => Boolean(loadRoomSession()));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  const applySnapshot = useCallback((next: RoomSnapshot, broadcast = false) => {
    setSnapshot(next);
    if (broadcast && channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'snapshot_sync',
        payload: next,
      });
    }
  }, []);

  // Restore active room session across page refreshes until user explicitly clicks Exit Room
  useEffect(() => {
    const saved = loadRoomSession();
    if (!saved) {
      setRestoringSession(false);
      return;
    }
    setDisplayName(saved.displayName);
    transport
      .joinRoom({ roomCode: saved.roomCode, displayName: saved.displayName })
      .then((res) => {
        setSnapshot(res.snapshot);
        setMemberId(res.memberId);
      })
      .catch(() => {
        clearRoomSession();
      })
      .finally(() => {
        setRestoringSession(false);
      });
  }, [transport]);

  // Dual-layer ultra-fast Realtime sync: instant Broadcast (<50ms) + Postgres Changes fallback
  useEffect(() => {
    if (!snapshot?.roomId || import.meta.env.VITE_LOCAL_DEV_MODE === 'true') return;

    const client = getSupabaseClient();
    const roomId = snapshot.roomId;
    const gameId = snapshot.gameId;
    const roomCode = snapshot.roomCode;

    const scheduleRefresh = () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        transport.getSnapshot({ roomCode }).then((next) => setSnapshot(next)).catch(() => {});
      }, 60);
    };

    const channel = client
      .channel(`room:${roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'snapshot_sync' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          setSnapshot(payload as RoomSnapshot);
        }
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games', filter: `room_id=eq.${roomId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rounds', filter: `game_id=eq.${gameId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'round_papers' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_roles', filter: `game_id=eq.${gameId}` },
        scheduleRefresh
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [snapshot?.roomId, snapshot?.gameId, snapshot?.roomCode, transport]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Only Host triggers server countdown boundary transitions (4s lock & 8s launch), avoiding N-client polling
  useEffect(() => {
    if (!snapshot || !memberId || snapshot.hostMemberId !== memberId) return;
    const status = snapshot.countdown.status;
    if (status !== 'start_countdown' && status !== 'ready_locked') return;

    const lockMs = snapshot.countdown.countdownLockAt ? Date.parse(snapshot.countdown.countdownLockAt) : 0;
    const endsMs = snapshot.countdown.countdownEndsAt ? Date.parse(snapshot.countdown.countdownEndsAt) : 0;
    const now = Date.now();

    const timers: number[] = [];
    if (status === 'start_countdown' && lockMs > now) {
      timers.push(
        window.setTimeout(() => {
          transport
            .tickCountdown({ roomCode: snapshot.roomCode })
            .then((next) => applySnapshot(next, true))
            .catch(() => {});
        }, lockMs - now + 60)
      );
    }
    if (endsMs > now) {
      timers.push(
        window.setTimeout(() => {
          transport
            .tickCountdown({ roomCode: snapshot.roomCode })
            .then((next) => applySnapshot(next, true))
            .catch(() => {});
        }, endsMs - now + 80)
      );
    } else {
      transport
        .tickCountdown({ roomCode: snapshot.roomCode })
        .then((next) => applySnapshot(next, true))
        .catch(() => {});
    }

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [
    snapshot?.roomCode,
    snapshot?.hostMemberId,
    snapshot?.countdown.status,
    snapshot?.countdown.countdownLockAt,
    snapshot?.countdown.countdownEndsAt,
    memberId,
    transport,
    applySnapshot,
  ]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setErrorMsg(null);
    setLoadingAction(key);
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCreateRoom = () => {
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    void runAction('create', async () => {
      const res = await transport.createRoom({ roomName, displayName });
      saveRoomSession(res.roomCode, res.memberId, displayName.trim());
      setSnapshot(res.snapshot);
      setMemberId(res.memberId);
    });
  };

  const handleJoinRoom = () => {
    if (!displayName.trim() || !joinCode.trim()) {
      setErrorMsg('Please enter both your name and the Room Code.');
      return;
    }
    void runAction('join', async () => {
      const code = joinCode.trim().toUpperCase();
      const res = await transport.joinRoom({
        roomCode: code,
        displayName,
      });
      saveRoomSession(code, res.memberId, displayName.trim());
      applySnapshot(res.snapshot, true);
      setMemberId(res.memberId);
    });
  };

  const handleExitRoom = () => {
    clearRoomSession();
    setSnapshot(null);
    setMemberId(null);
    setMySecretRole(null);
    setErrorMsg(null);
  };

  const handleTurnAction = (action: TurnAction) => {
    if (!snapshot || !memberId) return;
    playNostalgicSound(action);
    void runAction(`turn-${action}`, async () => {
      const next = await transport.performTurnAction({
        roomCode: snapshot.roomCode,
        memberId,
        action,
      });
      applySnapshot(next, true);
    });
  };

  const handlePickPaper = (paperIndex: number) => {
    if (!snapshot || !memberId) return;
    playNostalgicSound('reveal');
    void runAction('pick', async () => {
      const res = await transport.pickPaper({
        roomCode: snapshot.roomCode,
        memberId,
        paperIndex,
      });
      applySnapshot(res.snapshot, true);
      setMySecretRole(res.mySecretRole);
    });
  };

  const isHost = Boolean(snapshot && memberId && snapshot.hostMemberId === memberId);

  // Entry Screen (Exact Desktop 2-column & Mobile 1-column Nostalgic Layout)
  if (!snapshot || !memberId) {
    return (
      <div
        className="min-h-screen w-full bg-cover bg-center flex flex-col items-center justify-center p-4 sm:p-6 relative"
        style={{ backgroundImage: "url('/assets/wooden-table-bg.jpg')" }}
      >
        <div className="absolute inset-0 bg-black/45 pointer-events-none" />

        <div className="relative z-10 w-full max-w-4xl flex flex-col items-center pt-10 sm:pt-12 animate-fade-slide">
          {/* Exact BG-Removed Scroll Logo Banner */}
          <div className="-mb-7 sm:-mb-9 z-20 relative inline-flex items-center justify-center">
            <h1 className="sr-only">{ML.appTitle}</h1>
            <img
              src="/assets/logo-banner.png"
              alt="കള്ളനും പോലീസും — THE NOSTALGIA PARTY GAME"
              className="h-24 sm:h-32 w-auto max-w-[92vw] object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,0.6)] select-none hover:scale-[1.02] transition-transform duration-300"
            />
          </div>

          {/* Main Wooden-Framed Old Paper Card */}
          <main className="w-full rounded-2xl border-4 border-[#6E472B] bg-[#2B1B12]/90 backdrop-blur-md px-5 pb-6 pt-12 sm:px-8 sm:pb-8 sm:pt-14 shadow-[0_24px_60px_rgba(0,0,0,0.8)] text-[#F6EFE2]">
            {errorMsg && (
              <div className="mb-4 rounded-xl border border-[#9B2226] bg-[#9B2226]/20 px-4 py-2 text-sm font-semibold text-[#F6EFE2] animate-fade-slide">
                {errorMsg}
              </div>
            )}

            {restoringSession || loadingAction === 'create' || loadingAction === 'join' ? (
              <RoomSkeleton />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {/* Left Column: Old Paper Name Sheet + 3D Face Avatar */}
                <div className="space-y-4 flex flex-col justify-between">
                  <label className="block space-y-1.5 ruled-paper rounded-xl border-2 border-[#C6922C]/50 p-4 pl-11 shadow-md text-[#2B1B12]">
                    <span className="text-xs font-bold text-[#6E472B] flex items-center gap-1.5">
                      <User className="w-4 h-4 text-[#9B2226]" />
                      {ML.lobby.playerName}
                    </span>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#6E472B]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Muhammed"
                        className="w-full rounded-lg border border-[#6E472B]/35 bg-white/80 pl-9 pr-3 py-2 text-sm font-semibold text-[#1D3557] placeholder:text-[#6E472B]/45 focus:outline-none focus:border-[#C6922C] transition-colors"
                      />
                    </div>
                  </label>

                  <SelfieAvatarStudio
                    displayName={displayName}
                    avatarUrl={avatarUrl}
                    onSaveAvatar={setAvatarUrl}
                  />
                </div>

                {/* Right Column: Old Paper Room Cards on Wooden Table */}
                <div className="space-y-4 flex flex-col justify-between">
                  <div className="space-y-2.5 ruled-paper rounded-xl p-4 pl-11 border-2 border-[#C6922C]/50 shadow-md text-[#2B1B12]">
                    <span className="block text-xs font-bold text-[#6E472B]">
                      {ML.lobby.createRoom}
                    </span>
                    <div className="relative">
                      <Home className="w-4 h-4 text-[#6E472B]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={roomName}
                        onChange={(e) => setRoomName(e.target.value)}
                        placeholder="Family Room"
                        className="w-full rounded-lg border border-[#6E472B]/35 bg-white/80 pl-9 pr-3 py-2 text-sm font-semibold text-[#1D3557] focus:outline-none focus:border-[#C6922C] transition-colors"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={loadingAction !== null}
                      onClick={handleCreateRoom}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#4A2E1B] to-[#2B1B12] border border-[#C6922C] py-2.5 text-sm font-bold text-[#F6EFE2] shadow hover:brightness-115 hover:-translate-y-0.5 disabled:opacity-60"
                    >
                      {loadingAction === 'create' ? (
                        <ButtonSpinner label="Creating Room..." />
                      ) : (
                        <>
                          <PlusCircle className="w-4 h-4 text-[#F3C86A]" />
                          {ML.lobby.createRoom}
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2.5 ruled-paper rounded-xl p-4 pl-11 border-2 border-[#C6922C]/50 shadow-md text-[#2B1B12]">
                    <span className="block text-xs font-bold text-[#6E472B]">
                      {ML.lobby.roomCode}
                    </span>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#6E472B]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value)}
                        placeholder="Enter Room Code"
                        className="w-full rounded-lg border border-[#6E472B]/35 bg-white/80 pl-9 pr-3 py-2 text-sm font-bold uppercase text-[#1D3557] placeholder:text-[#6E472B]/45 focus:outline-none focus:border-[#C6922C] transition-colors"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={loadingAction !== null}
                      onClick={handleJoinRoom}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#F3C86A] to-[#C6922C] border border-[#6E472B]/50 py-2.5 text-sm font-bold text-[#2B1B12] shadow-[0_0_16px_rgba(198,146,44,0.45)] hover:brightness-105 hover:-translate-y-0.5 disabled:opacity-60"
                    >
                      {loadingAction === 'join' ? (
                        <ButtonSpinner label="Joining Room..." />
                      ) : (
                        <>
                          <LogIn className="w-4 h-4" />
                          {ML.lobby.joinRoom}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>

          {/* Footer */}
          <footer className="mt-4 text-center text-xs text-[#EDE0C8]/80 space-y-1">
            <div className="flex items-center justify-center gap-4">
              <span className="inline-flex items-center gap-1 hover:text-[#F3C86A] transition-colors cursor-default">
                <HelpCircle className="w-3.5 h-3.5" /> Help
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 hover:text-[#F3C86A] transition-colors cursor-default">
                <BookOpen className="w-3.5 h-3.5" /> Rules
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 hover:text-[#F3C86A] transition-colors cursor-default">
                <Globe className="w-3.5 h-3.5" /> In-Game: Malayalam
              </span>
            </div>
            <p className="text-[11px] text-[#EDE0C8]/60">v1.2.0 • Nostalgia Games</p>
          </footer>
        </div>
      </div>
    );
  }

  const me = snapshot.members.find((m) => m.id === memberId);

  return (
    <div
      className="min-h-screen w-full bg-cover bg-center bg-fixed text-[#F6EFE2] relative"
      style={{ backgroundImage: "url('/assets/wooden-table-bg.jpg')" }}
    >
      <div className="fixed inset-0 bg-black/45 pointer-events-none" />

      <div className="relative z-10 min-h-screen flex flex-col">
        <header className="px-4 pt-3 pb-1">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center">
              <h1 className="sr-only">{ML.appTitle}</h1>
              <img
                src="/assets/logo-banner.png"
                alt="കള്ളനും പോലീസും — THE NOSTALGIA PARTY GAME"
                className="h-14 sm:h-16 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.7)] select-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-3 py-1.5 text-xs font-bold text-[#2B1B12] shadow">
                ROOM CODE: {snapshot.roomCode}
              </span>
              <span className="rounded-lg border border-[#C6922C]/40 bg-[#2B1B12]/85 px-3 py-1.5 text-xs font-semibold text-[#EDE0C8]">
                {isHost ? 'HOST' : 'PLAYER'} • {snapshot.members.length} / 15 Players
              </span>
              {me && (
                <span className="rounded-lg border border-[#C6922C]/40 bg-[#2B1B12]/85 px-3 py-1.5 text-xs font-semibold text-[#F6EFE2]">
                  {me.displayName} {isHost ? '👑' : ''}
                </span>
              )}
              <button
                type="button"
                onClick={handleExitRoom}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#9B2226]/70 bg-[#9B2226]/25 px-3 py-1.5 text-xs font-bold text-[#F6EFE2] hover:bg-[#9B2226]/50"
              >
                <LogOut className="w-3.5 h-3.5" />
                Exit Room
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto p-4 sm:p-5 space-y-5 flex-1 animate-fade-slide">
          {errorMsg && (
            <div className="rounded-xl border border-[#9B2226] bg-[#9B2226]/25 px-4 py-2 text-sm font-semibold text-[#F6EFE2] animate-fade-slide">
              {errorMsg}
            </div>
          )}

          {loadingAction && (
            <div className="rounded-xl border border-[#F3C86A]/40 bg-[#2B1B12]/80 px-4 py-2 text-xs font-semibold text-[#F3C86A] animate-fade-slide">
              <ButtonSpinner label="Syncing with server..." />
            </div>
          )}

          <CommsPanel
            members={snapshot.members}
            currentMemberId={memberId}
            onReconnect={() =>
              void runAction('reconnect', async () => {
                const next = await transport.sendHeartbeat({
                  roomCode: snapshot.roomCode,
                  memberId,
                });
                applySnapshot(next, true);
              })
            }
          />

          {(snapshot.countdown.status === 'lobby' ||
            snapshot.countdown.status === 'start_countdown' ||
            snapshot.countdown.status === 'ready_locked') && (
            <>
              <RoomLobby
                snapshot={snapshot}
                currentMemberId={memberId}
                nowMs={nowMs}
                onToggleReady={(isReady) =>
                  void runAction('ready', async () => {
                    const next = await transport.setReady({
                      roomCode: snapshot.roomCode,
                      memberId,
                      isReady,
                    });
                    applySnapshot(next, true);
                  })
                }
              />

              {isHost && (
                <HostDashboard
                  activePlayerCount={snapshot.members.length}
                  roles={snapshot.roles.length > 0 ? snapshot.roles : MANDATORY_ROLES}
                  totalCycles={snapshot.totalCycles}
                  settings={snapshot.settings}
                  isLocked={snapshot.countdown.isJoinLocked}
                  onSaveConfig={({ roles, totalCycles, settings }) =>
                    void runAction('configure', async () => {
                      const next = await transport.configureGame({
                        roomCode: snapshot.roomCode,
                        actorMemberId: memberId,
                        roles,
                        totalCycles,
                        settings,
                      });
                      applySnapshot(next, true);
                    })
                  }
                />
              )}
            </>
          )}

          {snapshot.countdown.status === 'in_progress' && snapshot.currentRound && (
            <>
              <GameTableView
                snapshot={snapshot}
                currentMemberId={memberId}
                mySecretRole={mySecretRole}
                onTurnAction={handleTurnAction}
                onPickPaper={handlePickPaper}
                onPoliceGuess={(guessedMemberId) =>
                  void runAction('guess', async () => {
                    const next = await transport.submitPoliceGuess({
                      roomCode: snapshot.roomCode,
                      policeMemberId: memberId,
                      guessedMemberId,
                    });
                    applySnapshot(next, true);
                  })
                }
                onRevealRole={() =>
                  void runAction('reveal', async () => {
                    const next = await transport.revealRole({
                      roomCode: snapshot.roomCode,
                      memberId,
                    });
                    playNostalgicSound('reveal');
                    applySnapshot(next, true);
                  })
                }
              />

              {snapshot.currentRound.phase === 'completed' && (
                <ScoreLedger
                  roundId={snapshot.currentRound.id}
                  roundNumber={snapshot.currentRound.roundNumber}
                  members={snapshot.members}
                  scores={snapshot.scores}
                  isHost={isHost}
                  isFinalRound={snapshot.currentRound.roundNumber >= snapshot.totalRounds}
                  onNextRound={() =>
                    void runAction('advance', async () => {
                      setMySecretRole(null);
                      const next = await transport.advanceRound({
                        roomCode: snapshot.roomCode,
                        actorMemberId: memberId,
                      });
                      applySnapshot(next, true);
                    })
                  }
                />
              )}
            </>
          )}

          {snapshot.countdown.status === 'completed' && (
            <FamilyHistory
              roomName={snapshot.roomName}
              members={snapshot.members}
              leaderboard={snapshot.leaderboard}
              recentGames={[]}
            />
          )}
        </main>
      </div>
    </div>
  );
}
