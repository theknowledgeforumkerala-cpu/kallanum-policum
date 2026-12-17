import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, Home, KeyRound, PlusCircle, LogIn, HelpCircle, BookOpen, Globe, LogOut, Sparkles } from 'lucide-react';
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
    // Ignore storage errors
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
  const defaultTransport = useMemo(() => createTransport(), []);
  const [demoTransport, setDemoTransport] = useState<LocalDevTransport | null>(null);
  const transport = demoTransport ?? defaultTransport;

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
  const [speakingMemberIds, setSpeakingMemberIds] = useState<string[]>([]);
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

  useEffect(() => {
    const saved = loadRoomSession();
    if (!saved) {
      setRestoringSession(false);
      return;
    }
    setDisplayName(saved.displayName);
    defaultTransport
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
  }, [defaultTransport]);

  useEffect(() => {
    if (!snapshot?.roomId || demoTransport || import.meta.env.VITE_LOCAL_DEV_MODE === 'true') return;

    const client = getSupabaseClient();
    const roomId = snapshot.roomId;
    const gameId = snapshot.gameId;
    const roomCode = snapshot.roomCode;

    const scheduleRefresh = () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        defaultTransport.getSnapshot({ roomCode }).then((next) => setSnapshot(next)).catch(() => {});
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
  }, [snapshot?.roomId, snapshot?.gameId, snapshot?.roomCode, defaultTransport, demoTransport]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Guarantee 8s countdown transitions cleanly into Game Starting / Round 1
  useEffect(() => {
    if (!snapshot || !memberId || snapshot.hostMemberId !== memberId) return;
    const status = snapshot.countdown.status;
    if (status !== 'start_countdown' && status !== 'ready_locked') return;

    const lockMs = snapshot.countdown.countdownLockAt ? Date.parse(snapshot.countdown.countdownLockAt) : 0;
    const endsMs = snapshot.countdown.countdownEndsAt ? Date.parse(snapshot.countdown.countdownEndsAt) : 0;

    if (nowMs >= endsMs && endsMs > 0) {
      transport
        .tickCountdown({ roomCode: snapshot.roomCode })
        .then((next) => applySnapshot(next, true))
        .catch(() => {});
      return;
    }

    if (status === 'start_countdown' && nowMs >= lockMs && lockMs > 0) {
      transport
        .tickCountdown({ roomCode: snapshot.roomCode })
        .then((next) => applySnapshot(next, true))
        .catch(() => {});
    }
  }, [
    nowMs,
    snapshot?.roomCode,
    snapshot?.hostMemberId,
    snapshot?.countdown.status,
    snapshot?.countdown.countdownLockAt,
    snapshot?.countdown.countdownEndsAt,
    memberId,
    transport,
    applySnapshot,
  ]);

  // Demo voice-talking simulation so solo demo shows & speaks active voices
  useEffect(() => {
    if (!demoTransport || !snapshot || !memberId) {
      setSpeakingMemberIds([]);
      return;
    }
    const bots = snapshot.members.filter((m) => m.id !== memberId);
    if (bots.length === 0) return;

    const lines = [
      'നമുക്ക് തുടങ്ങാം!',
      'പേപ്പർ മടക്കൂ!',
      'ആരാ കള്ളൻ?',
      'വേഗം എടുക്കൂ!',
    ];
    let idx = 0;
    const id = window.setInterval(() => {
      const bot = bots[idx % bots.length];
      setSpeakingMemberIds([bot.id]);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          const utter = new SpeechSynthesisUtterance(lines[idx % lines.length]);
          utter.lang = 'ml-IN';
          utter.volume = 0.35;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utter);
        } catch {
          // Ignore speech synthesis restrictions
        }
      }
      window.setTimeout(() => setSpeakingMemberIds([]), 1200);
      idx += 1;
    }, 3500);

    return () => {
      window.clearInterval(id);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [demoTransport, snapshot?.roomCode, snapshot?.members.length, memberId]);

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

  // 1-Click UI Demo Preview with 4 practice players (bots auto-ready & auto-play)
  const handleStartUiDemo = () => {
    void runAction('demo', async () => {
      const local = new LocalDevTransport();
      const { roomCode, memberId: hostId } = await local.createRoom({
        roomName: 'Family Room (Solo Demo)',
        displayName: displayName.trim() || 'Muhammed',
      });
      const { memberId: b1 } = await local.joinRoom({ roomCode, displayName: 'Nihal' });
      const { memberId: b2 } = await local.joinRoom({ roomCode, displayName: 'Muhammed K' });
      const { memberId: b3 } = await local.joinRoom({ roomCode, displayName: 'Ameen' });

      const demoRoles: GameRole[] = [
        { id: 'demo-police', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
        { id: 'demo-thief', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
        { id: 'demo-king', nameMl: 'രാജാവ്', points: 2000, isPolice: false, isThief: false, slotIndex: 2 },
        { id: 'demo-queen', nameMl: 'രാജ്ഞി', points: 1500, isPolice: false, isThief: false, slotIndex: 3 },
      ];
      await local.configureGame({
        roomCode,
        actorMemberId: hostId,
        roles: demoRoles,
        totalCycles: 1,
        settings: {},
      });
      await local.setReady({ roomCode, memberId: b1, isReady: true });
      await local.setReady({ roomCode, memberId: b2, isReady: true });
      const demoSnap = await local.setReady({ roomCode, memberId: b3, isReady: true });

      setDemoTransport(local);
      setSnapshot(demoSnap);
      setMemberId(hostId);
    });
  };

  // Solo Demo Bot Automation: bots automatically fold/shake/drop, pick, guess, and reveal
  useEffect(() => {
    if (!demoTransport || !snapshot || !memberId) return;
    if (snapshot.countdown.status !== 'in_progress' || !snapshot.currentRound) return;

    const round = snapshot.currentRound;
    const bots = snapshot.members.filter((m) => m.id !== memberId && !m.isSpectator);

    if (round.phase === 'fold_shake_drop' && round.folderMemberId !== memberId) {
      const nextAction: TurnAction | null =
        round.foldState === 'idle'
          ? 'fold'
          : round.foldState === 'folded'
          ? 'shake'
          : round.foldState === 'shaken'
          ? 'drop'
          : null;
      if (!nextAction) return;
      const t = window.setTimeout(() => {
        demoTransport
          .performTurnAction({ roomCode: snapshot.roomCode, memberId: round.folderMemberId, action: nextAction })
          .then(setSnapshot)
          .catch(() => {});
      }, 650);
      return () => window.clearTimeout(t);
    }

    if (round.phase === 'picking') {
      const nextBot = bots.find((b) => !snapshot.papers.some((p) => p.pickedByMemberId === b.id));
      const freeSlot = snapshot.papers.find((p) => p.pickedByMemberId === null);
      if (!nextBot || !freeSlot) return;
      const t = window.setTimeout(() => {
        demoTransport
          .pickPaper({ roomCode: snapshot.roomCode, memberId: nextBot.id, paperIndex: freeSlot.paperIndex })
          .then((res) => setSnapshot(res.snapshot))
          .catch(() => {});
      }, 450);
      return () => window.clearTimeout(t);
    }

    if (round.phase === 'police_guess' && round.policeMemberId && round.policeMemberId !== memberId) {
      const suspects = snapshot.members.filter((m) => m.id !== round.policeMemberId);
      const target = suspects[0];
      if (!target) return;
      const t = window.setTimeout(() => {
        demoTransport
          .submitPoliceGuess({
            roomCode: snapshot.roomCode,
            policeMemberId: round.policeMemberId!,
            guessedMemberId: target.id,
          })
          .then(setSnapshot)
          .catch(() => {});
      }, 900);
      return () => window.clearTimeout(t);
    }

    if (round.phase === 'public_reveal') {
      const t = window.setTimeout(async () => {
        let latest = snapshot;
        for (const b of bots) {
          try {
            latest = await demoTransport.revealRole({ roomCode: snapshot.roomCode, memberId: b.id });
          } catch {
            // Already revealed
          }
        }
        setSnapshot(latest);
      }, 500);
      return () => window.clearTimeout(t);
    }
  }, [demoTransport, snapshot, memberId]);

  const handleExitRoom = () => {
    clearRoomSession();
    setDemoTransport(null);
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

  // Entry Screen (Notebook Paper + Ballpoint Ink Aesthetic)
  if (!snapshot || !memberId) {
    return (
      <div className="min-h-screen w-full bg-[#FAF5E8] text-[#1E3A8A] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl flex flex-col items-center space-y-5 animate-fade-slide">
          <div className="inline-flex flex-col items-center text-center">
            <h1 className="sr-only">{ML.appTitle}</h1>
            <img
              src="/assets/logo-banner.png"
              alt="കള്ളനും പോലീസും — THE NOSTALGIA PARTY GAME"
              className="h-24 sm:h-32 w-auto max-w-[92vw] object-contain drop-shadow-md select-none"
            />
          </div>

          <main className="w-full ruled-paper rounded-3xl border border-[#E5DAC2] px-5 py-6 sm:px-8 sm:py-8 pl-12">
            {errorMsg && (
              <div className="mb-4 rounded-xl border border-[#B91C1C] bg-[#FEE2E2] px-4 py-2 text-sm font-bold text-[#B91C1C] animate-fade-slide">
                {errorMsg}
              </div>
            )}

            {restoringSession || loadingAction === 'create' || loadingAction === 'join' || loadingAction === 'demo' ? (
              <RoomSkeleton />
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                  <div className="space-y-4 flex flex-col justify-between">
                    <label className="block space-y-1.5 rounded-2xl border border-[#E5DAC2] bg-[#FAF5E8] p-4">
                      <span className="text-xs font-bold text-[#1E3A8A] flex items-center gap-1.5">
                        <User className="w-4 h-4 text-[#B91C1C]" />
                        {ML.lobby.playerName}
                      </span>
                      <div className="relative">
                        <User className="w-4 h-4 text-[#3B5998] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="e.g. Muhammed"
                          className="w-full rounded-xl border border-[#1E3A8A]/25 bg-white pl-9 pr-3 py-2.5 text-sm font-semibold text-[#1E3A8A] placeholder:text-[#3B5998]/50 focus:outline-none focus:border-[#1E3A8A]"
                        />
                      </div>
                    </label>

                    <SelfieAvatarStudio
                      displayName={displayName}
                      avatarUrl={avatarUrl}
                      onSaveAvatar={setAvatarUrl}
                    />
                  </div>

                  <div className="space-y-4 flex flex-col justify-between">
                    <div className="space-y-2.5 rounded-2xl border border-[#E5DAC2] bg-[#FAF5E8] p-4">
                      <span className="block text-xs font-bold text-[#1E3A8A]">
                        {ML.lobby.createRoom}
                      </span>
                      <div className="relative">
                        <Home className="w-4 h-4 text-[#3B5998] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={roomName}
                          onChange={(e) => setRoomName(e.target.value)}
                          placeholder="Family Room"
                          className="w-full rounded-xl border border-[#1E3A8A]/25 bg-white pl-9 pr-3 py-2 text-sm font-semibold text-[#1E3A8A]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={loadingAction !== null}
                        onClick={handleCreateRoom}
                        className="ink-button w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold disabled:opacity-60"
                      >
                        {loadingAction === 'create' ? (
                          <ButtonSpinner label="Creating Room..." />
                        ) : (
                          <>
                            <PlusCircle className="w-4 h-4" />
                            {ML.lobby.createRoom}
                          </>
                        )}
                      </button>
                    </div>

                    <div className="space-y-2.5 rounded-2xl border border-[#E5DAC2] bg-[#FAF5E8] p-4">
                      <span className="block text-xs font-bold text-[#1E3A8A]">
                        {ML.lobby.roomCode}
                      </span>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[#3B5998] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value)}
                          placeholder="Enter Room Code"
                          className="w-full rounded-xl border border-[#1E3A8A]/25 bg-white pl-9 pr-3 py-2 text-sm font-bold uppercase text-[#1E3A8A]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={loadingAction !== null}
                        onClick={handleJoinRoom}
                        className="marigold-button w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold disabled:opacity-60"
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

                {/* 1-Click UI Preview Button */}
                <div className="pt-2 border-t border-[#1E3A8A]/15 flex justify-center">
                  <button
                    type="button"
                    onClick={handleStartUiDemo}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#1E3A8A]/30 bg-[#FFFDF7] px-5 py-2 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white"
                  >
                    <Sparkles className="w-4 h-4 text-[#CA8A04]" />
                    Preview Full Game UI (4-Player Demo)
                  </button>
                </div>
              </div>
            )}
          </main>

          <footer className="text-center text-xs text-[#3B5998] space-y-1">
            <div className="flex items-center justify-center gap-4">
              <span className="inline-flex items-center gap-1"><HelpCircle className="w-3.5 h-3.5" /> Help</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> Rules</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> In-Game: Malayalam</span>
            </div>
            <p className="text-[11px] opacity-75">v1.2.0 • Nostalgia Games</p>
          </footer>
        </div>
      </div>
    );
  }

  const me = snapshot.members.find((m) => m.id === memberId);

  return (
    <div className="min-h-screen w-full bg-[#FAF5E8] text-[#1E3A8A] flex flex-col">
      <header className="border-b border-[#E5DAC2] bg-[#FFFDF7]/90 backdrop-blur-sm px-4 py-2.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center">
            <h1 className="sr-only">{ML.appTitle}</h1>
            <img
              src="/assets/logo-banner.png"
              alt="കള്ളനും പോലീസും — THE NOSTALGIA PARTY GAME"
              className="h-14 sm:h-16 w-auto object-contain select-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="marigold-button rounded-lg px-3 py-1.5 text-xs font-bold">
              ROOM CODE: {snapshot.roomCode}
            </span>
            <span className="rounded-lg border border-[#E5DAC2] bg-[#FAF5E8] px-3 py-1.5 text-xs font-bold text-[#1E3A8A]">
              {isHost ? 'HOST' : 'PLAYER'} • {snapshot.members.length} / 15 Players
            </span>
            {me && (
              <span className="rounded-lg border border-[#E5DAC2] bg-[#FAF5E8] px-3 py-1.5 text-xs font-bold text-[#1E3A8A]">
                {me.displayName} {isHost ? '👑' : ''}
              </span>
            )}
            <button
              type="button"
              onClick={handleExitRoom}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit Room
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto p-4 sm:p-5 space-y-5 flex-1 animate-fade-slide">
        {errorMsg && (
          <div className="rounded-xl border border-[#B91C1C] bg-[#FEE2E2] px-4 py-2 text-sm font-bold text-[#B91C1C] animate-fade-slide">
            {errorMsg}
          </div>
        )}

        {loadingAction && (
          <div className="rounded-xl border border-[#E5DAC2] bg-[#FFFDF7] px-4 py-2 text-xs font-bold text-[#1E3A8A] animate-fade-slide">
            <ButtonSpinner label="Syncing..." />
          </div>
        )}

        <CommsPanel
          members={snapshot.members}
          currentMemberId={memberId}
          speakingMemberIds={speakingMemberIds}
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
  );
}
