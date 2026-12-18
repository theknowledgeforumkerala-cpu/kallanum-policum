// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Minus, Copy, Check, Mic, MicOff,
  Volume2, VolumeX, Shield, Crown, ChevronRight, BookOpen,
  CheckCircle2, XCircle, Clock, RotateCcw, Lock, Share2, Trophy,
  Play, ArrowRight, Sparkles, LogOut, Loader2, AlertTriangle,
  Sliders, UserX, ArrowRightLeft, X, MoreVertical, Settings,
  Pencil, ArrowLeft, Layers, Users, Camera, Trash2
} from 'lucide-react';
import { MobileCommsDock } from '@/features/comms/MobileCommsDock';
import { FeatureErrorBoundary } from '@/features/comms/FeatureErrorBoundary';
import { getDegradedPolicy, type NetworkHealth } from '@/lib/network/networkPriority';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';
import { ConnectionBanner } from '@/features/comms/ConnectionBanner';
import { VictoryScreen } from '@/features/game/VictoryScreen';
import { InterrogationPanel } from '@/features/game/InterrogationPanel';
import { useLiveReactions } from '@/features/game/useLiveReactions';
import { ReactionBar } from '@/features/game/ReactionBar';
import { useActivityNotifications } from '@/features/localRecords/useActivityNotifications';
import { ActivityNotificationsBar } from '@/features/localRecords/ActivityNotificationsBar';
import { MyRecordsModal } from '@/features/localRecords/MyRecordsModal';
import { AchievementArtwork } from '@/features/localRecords/AchievementArtwork';
import { processCompletedMatchLocally } from '@/features/localRecords/matchProcessor';
import type { UnlockedAchievement } from '@/features/localRecords/localDb';
import { loadSoundSettings, saveSoundSettings, type SoundSettingsState } from '@/features/audio/soundSettings';
import { SupabaseTransport } from '@/lib/transport/supabaseTransport';
import { getSupabaseClient } from '@/lib/supabase/client';
import { computeCountdownState, MIN_PLAYERS } from '@/lib/game/stateMachine';
import { convertManglishToMalayalam } from '@/lib/i18n/manglish';
import type { RoomSnapshot } from '@/lib/transport/types';
import type { GameRole } from '@/lib/types/game';

const transport = new SupabaseTransport();
const SESSION_KEY = 'kp_active_session_v1';
const NAME_KEY = 'kp_display_name_v1';

// ============================================================================
// 1. WEB AUDIO API SOUND SYNTHESIZER (Tactile paper & fountain pen sounds)
// ============================================================================
class StationeryAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.hostEnabled = true;
    this.paperEnabled = true;
    this.sfxEnabled = true;
    this.notifEnabled = true;
  }

  canPlay(kind: 'paper' | 'sfx' | 'notif' = 'sfx') {
    if (!this.enabled || !this.hostEnabled) return false;
    if (kind === 'paper') return this.paperEnabled;
    if (kind === 'notif') return this.notifEnabled;
    return this.sfxEnabled;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  burst(duration = 0.12, freq = 1800, peak = 0.12, type = 'bandpass') {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * duration);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.38));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = 1.25;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      gain.gain.linearRampToValueAtTime(peak, this.ctx.currentTime + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
    } catch (_) {}
  }

  playClose() {
    if (!this.canPlay('paper')) return;
    this.burst(0.14, 2100, 0.15);
    setTimeout(() => this.burst(0.11, 1500, 0.11), 150);
  }

  playShake() {
    if (!this.canPlay('paper')) return;
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.burst(0.085, 2400 + Math.random() * 700, 0.1), i * 105);
    }
  }

  playDrop() {
    if (!this.canPlay('paper')) return;
    this.burst(0.08, 650, 0.16, 'lowpass');
    setTimeout(() => this.burst(0.06, 950, 0.12, 'lowpass'), 65);
    setTimeout(() => this.burst(0.09, 1300, 0.09, 'bandpass'), 135);
  }

  playPick() {
    if (!this.canPlay('paper')) return;
    this.burst(0.09, 2700, 0.12);
  }

  playPen() {
    if (!this.canPlay('paper')) return;
    this.burst(0.055, 3900, 0.045, 'highpass');
  }

  playTap() {
    if (!this.canPlay('sfx')) return;
    this.burst(0.032, 2600, 0.045, 'bandpass');
  }

  playTick() {
    if (!this.canPlay('sfx')) return;
    this.burst(0.04, 1400, 0.06, 'sine');
  }

  playLock() {
    if (!this.canPlay('sfx')) return;
    this.playChime(true);
  }

  playUnfold() {
    if (!this.canPlay('paper')) return;
    this.burst(0.11, 1950, 0.11, 'bandpass');
  }

  playChime(ok = true) {
    if (!this.canPlay('sfx')) return;
    try {
      this.init();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = ok ? [523.25, 659.25, 783.99] : [349.23, 277.18];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.09);
        g.gain.setValueAtTime(0.001, now + idx * 0.09);
        g.gain.linearRampToValueAtTime(0.085, now + idx * 0.09 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.38);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.4);
      });
    } catch (_) {}
  }

  playVictory() {
    if (!this.canPlay('sfx')) return;
    try {
      this.init();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.11);
        g.gain.setValueAtTime(0.001, now + idx * 0.11);
        g.gain.linearRampToValueAtTime(0.11, now + idx * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.55);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.58);
      });
    } catch (_) {}
  }

  playNotification() {
    if (!this.canPlay('notif')) return;
    this.burst(0.09, 1600, 0.09, 'sine');
  }
}

const audio = new StationeryAudio();

// ============================================================================
// 2. ROLE LIBRARY
// ============================================================================
const ROLE_LIBRARY = [
  { id: 'police', name: 'Police', ml: 'പോലീസ്', points: 100, mandatory: true },
  { id: 'thief', name: 'Thief', ml: 'കള്ളൻ', points: 0, mandatory: true },
  { id: 'king', name: 'King', ml: 'രാജാവ്', points: 2000, mandatory: false },
  { id: 'queen', name: 'Queen', ml: 'രാജ്ഞി', points: 1500, mandatory: false },
  { id: 'minister', name: 'Minister', ml: 'മന്ത്രി', points: 1000, mandatory: false },
  { id: 'prince', name: 'Prince', ml: 'രാജകുമാരൻ', points: 800, mandatory: false },
  { id: 'soldier', name: 'Soldier', ml: 'സൈനികൻ', points: 500, mandatory: false },
  { id: 'guard', name: 'Guard', ml: 'കാവൽക്കാരൻ', points: 400, mandatory: false },
  { id: 'detective', name: 'Detective', ml: 'ജാസൂസ്', points: 600, mandatory: false },
  { id: 'teacher', name: 'Teacher', ml: 'അധ്യാപകൻ', points: 350, mandatory: false },
  { id: 'merchant', name: 'Merchant', ml: 'വ്യാപാരി', points: 300, mandatory: false },
  { id: 'farmer', name: 'Farmer', ml: 'കർഷകൻ', points: 250, mandatory: false },
  { id: 'sage', name: 'Sage', ml: 'മുനി', points: 450, mandatory: false },
];

// ============================================================================
// 3. GLOBAL STYLES & PAPER / PEN COMPONENTS
// ============================================================================
const StationeryStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Noto+Sans+Malayalam:wght@500;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap');

    .font-ui { font-family: 'Plus Jakarta Sans', 'Noto Sans Malayalam', sans-serif; }
    .font-ml { font-family: 'Noto Sans Malayalam', 'Plus Jakarta Sans', sans-serif; }
    .font-hand { font-family: 'Caveat', cursive; }

    @media (min-width: 1024px) {
      html { font-size: 18.5px; }
    }

    .cream-paper {
      background-color: #F7F1E1;
      background-image:
        radial-gradient(rgba(31, 45, 61, 0.035) 1px, transparent 0),
        linear-gradient(to bottom, transparent 27px, rgba(31, 45, 61, 0.045) 28px);
      background-size: 22px 22px, 100% 28px;
    }

    .table-surface {
      background-color: #EFE7D3;
      background-image:
        radial-gradient(circle at 50% 45%, rgba(255,255,255,0.5), transparent 70%),
        repeating-linear-gradient(45deg, rgba(47,111,115,0.035) 0, rgba(47,111,115,0.035) 1px, transparent 0, transparent 12px);
    }

    .ruled-ledger {
      background-color: #FFFDF7;
      background-image:
        linear-gradient(90deg, transparent 36px, rgba(184, 74, 57, 0.45) 37px, transparent 38px),
        linear-gradient(to bottom, transparent 33px, rgba(31, 45, 61, 0.14) 34px);
      background-size: 100% 100%, 100% 34px;
    }

    .paper-card-shadow {
      box-shadow: 0 2px 6px rgba(31, 45, 61, 0.08), 0 10px 24px rgba(31, 45, 61, 0.06);
    }

    .slip-shadow {
      box-shadow: 1px 4px 8px rgba(31, 45, 61, 0.18), inset 0 0 12px rgba(201, 151, 44, 0.09);
    }

    @keyframes rattleShake {
      0%, 100% { transform: translate(0, 0) rotate(0deg); }
      15% { transform: translate(-10px, -12px) rotate(-14deg); }
      30% { transform: translate(11px, -7px) rotate(13deg); }
      45% { transform: translate(-8px, 9px) rotate(-9deg); }
      60% { transform: translate(12px, 5px) rotate(16deg); }
      75% { transform: translate(-5px, -13px) rotate(-11deg); }
      90% { transform: translate(7px, 7px) rotate(9deg); }
    }
    .animate-rattle { animation: rattleShake 0.44s ease-in-out infinite; }

    @keyframes slipDropIn {
      0% { transform: translate(-50%, -180%) rotate(-35deg) scale(1.15); opacity: 0; }
      70% { transform: translate(-50%, -44%) rotate(var(--end-rot)) scale(0.96); opacity: 1; }
      100% { transform: translate(-50%, -50%) rotate(var(--end-rot)) scale(1); opacity: 1; }
    }
    .animate-drop { animation: slipDropIn 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; }

    @keyframes unfoldModal {
      0% { transform: scale(0.68) rotateX(60deg) rotate(-5deg); opacity: 0; }
      65% { transform: scale(1.03) rotateX(-6deg) rotate(1deg); opacity: 1; }
      100% { transform: scale(1) rotateX(0deg) rotate(0deg); opacity: 1; }
    }
    .animate-unfold { animation: unfoldModal 0.52s cubic-bezier(0.22, 1, 0.36, 1) forwards; }

    @keyframes penGlide {
      0%, 100% { transform: translate(0, 0) rotate(-22deg); }
      50% { transform: translate(16px, -3px) rotate(-15deg); }
    }
    .animate-pen { animation: penGlide 0.4s ease-in-out infinite; }

    @keyframes slideUpPage {
      0% { transform: translateY(16px) scale(0.985); opacity: 0; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
    .animate-page { animation: slideUpPage 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards; }

    @keyframes floatSlow {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-6px); }
    }
    .animate-float-slow { animation: floatSlow 3.6s ease-in-out infinite; }

    @keyframes countdownPulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.08); }
    }
    .animate-countdown-pulse { animation: countdownPulse 0.9s ease-in-out infinite; }

    .btn-tactile {
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, opacity 180ms ease;
    }
    .btn-tactile:hover:not(:disabled) { transform: translateY(-1px); }
    .btn-tactile:active:not(:disabled) { transform: scale(0.97); }
  `}</style>
);

const FoldedSlip = ({ size = 'w-14 h-14', label = '?', closed = true, className = '' }) => (
  <div
    className={`relative bg-[#FFFDF7] border border-[#1F2D3D]/25 rounded-[4px] flex items-center justify-center overflow-hidden select-none transition-all duration-500 ${
      closed ? 'slip-shadow' : 'paper-card-shadow'
    } ${size} ${className}`}
  >
    {closed && (
      <>
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(239,231,211,0.75) 49%, rgba(31,45,61,0.12) 50%, rgba(255,253,247,0.96) 51%, rgba(232,223,198,0.65) 100%)',
          }}
        />
        <div
          className="absolute top-0 right-0 w-3.5 h-3.5 bg-[#E6DCC3] border-l border-b border-[#1F2D3D]/20"
          style={{ clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }}
        />
      </>
    )}
    <span className={`relative z-10 font-hand font-bold ${closed ? 'text-[#1F2D3D]/55 text-lg' : 'text-[#1F2D3D] text-sm'}`}>
      {label}
    </span>
  </div>
);

const InkPenIcon = () => (
  <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-md" fill="none">
    <path d="M9 55L22 46L18 42L9 55Z" fill="#C9972C" stroke="#1F2D3D" strokeWidth="1.5" />
    <path d="M18 42L48 12C50 10 53.5 10 55.5 12C57.5 14 57.5 17.5 55.5 19.5L25.5 49.5L18 42Z" fill="#1F2D3D" />
    <path d="M22 46L51 17" stroke="#C9972C" strokeWidth="1.5" strokeOpacity="0.65" />
    <circle cx="15" cy="49" r="1.2" fill="#1F2D3D" />
  </svg>
);

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

// ============================================================================
// 4. PRODUCTION SERVER-AUTHORITATIVE GAME COMPONENT
// ============================================================================
const safeStorage = {
  get: (k: string) => {
    try {
      return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
        ? localStorage.getItem(k)
        : null;
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem(k, v);
      }
    } catch {}
  },
  remove: (k: string) => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
        localStorage.removeItem(k);
      }
    } catch {}
  },
};

export default function StationeryGame() {
  // Home & Auth Session State
  const [displayName, setDisplayName] = useState(() => safeStorage.get(NAME_KEY) || '');
  const [roomNameInput, setRoomNameInput] = useState('Family Room');
  const [joinCodeInput, setJoinCodeInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  });

  const [savedSession, setSavedSession] = useState<{
    roomCode: string;
    memberId: string;
    displayName: string;
    roomName?: string;
  } | null>(() => {
    try {
      const raw = safeStorage.get(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [mySecretRole, setMySecretRole] = useState<GameRole | null>(null);

  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [soundSettings, setSoundSettings] = useState<SoundSettingsState>(() => loadSoundSettings());
  const [showSoundModal, setShowSoundModal] = useState(false);
  const [showConfigureModal, setShowConfigureModal] = useState(false);
  const [showRoomMenu, setShowRoomMenu] = useState(false);
  const [showCloseRoomModal, setShowCloseRoomModal] = useState(false);
  const [showTransferHostModal, setShowTransferHostModal] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [kickTarget, setKickTarget] = useState<{ id: string; name: string } | null>(null);
  const [kickReason, setKickReason] = useState('AFK / Inactive');
  const [copiedCode, setCopiedCode] = useState(false);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);
  const [pendingEntry, setPendingEntry] = useState<{ kind: 'create' | 'join'; code?: string } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const inviteCode = (params.get('room') || '').trim().toUpperCase();
    if (!inviteCode) return null;
    try {
      const raw = safeStorage.get(SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.roomCode === inviteCode) return null;
    } catch {
      // ignore
    }
    return { kind: 'join', code: inviteCode };
  });
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [achievementToast, setAchievementToast] = useState<UnlockedAchievement | null>(null);
  const [networkStatus, setNetworkStatus] = useState<{ health: NetworkHealth; pendingCount: number }>({
    health: 'healthy',
    pendingCount: 0,
  });
  const degradedPolicy = useMemo(() => getDegradedPolicy(networkStatus.health), [networkStatus.health]);
  const processedMatchIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return transport.subscribeNetworkStatus((st) => setNetworkStatus(st));
  }, []);

  // Host setup state
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(['police', 'thief', 'king', 'queen']);
  const [cycles, setCycles] = useState(1);
  const [maxPlayersInput, setMaxPlayersInput] = useState(15);
  const [revealTimerSec, setRevealTimerSec] = useState(20);
  const [policeGuessTimerSec, setPoliceGuessTimerSec] = useState(30);
  const [autoReveal, setAutoReveal] = useState(true);
  const [hostSoundEffects, setHostSoundEffects] = useState(true);
  const [manglishInput, setManglishInput] = useState('');
  const [customPoints, setCustomPoints] = useState(500);
  const [customRoles, setCustomRoles] = useState<Array<{ id: string; name: string; ml: string; points: number }>>([]);

  // Gameplay UI state
  const [suspectedId, setSuspectedId] = useState<string | null>(null);
  const [mySuspicionId, setMySuspicionId] = useState<string | null>(null);
  const [showGuessSelector, setShowGuessSelector] = useState(false);
  const [mySlipOpen, setMySlipOpen] = useState(false);
  const [penColIdx, setPenColIdx] = useState(0);
  const [mobileLedgerTab, setMobileLedgerTab] = useState<'round' | 'leaderboard'>('round');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastRoundIdRef = useRef<string | null>(null);
  const prevFoldStateRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevHostMutedRef = useRef<boolean>(false);
  const prevGameStatusRef = useRef<string | null>(null);
  const refreshTimerRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef<boolean>(false);
  const actionLockRef = useRef<boolean>(false);

  useEffect(() => {
    audio.paperEnabled = soundSettings.paperSounds;
    audio.sfxEnabled = soundSettings.gameSfx;
    audio.notifEnabled = soundSettings.notificationSounds;
    audio.enabled = soundSettings.gameSfx || soundSettings.paperSounds || soundSettings.notificationSounds;
    audio.hostEnabled = snapshot?.settings?.soundEffectsEnabled ?? hostSoundEffects;
    saveSoundSettings(soundSettings);
  }, [hostSoundEffects, snapshot?.settings?.soundEffectsEnabled, soundSettings]);

  // Synchronized sound effects across all players on phase & fold transitions
  useEffect(() => {
    const fold = snapshot?.currentRound?.foldState ?? null;
    const phase = snapshot?.currentRound?.phase ?? null;
    if (fold && fold !== prevFoldStateRef.current) {
      if (fold === 'folded') audio.playClose();
      else if (fold === 'shaken') audio.playShake();
      else if (fold === 'dropped') audio.playDrop();
    }
    if (phase && phase !== prevPhaseRef.current) {
      if (phase === 'public_reveal') audio.playUnfold();
      else if (phase === 'police_guess') audio.playChime(true);
    }
    prevFoldStateRef.current = fold;
    prevPhaseRef.current = phase;
  }, [snapshot?.currentRound?.foldState, snapshot?.currentRound?.phase]);

  // Auto-restore room session on page refresh so players stay in their room
  useEffect(() => {
    if (!savedSession || snapshot) return;
    let cancelled = false;
    setLoadingAction('restore');
    transport
      .getSnapshot({ roomCode: savedSession.roomCode })
      .then((snap) => {
        if (cancelled) return;
        const stillMember = snap.members.some(
          (m) => m.id === savedSession.memberId && m.connectionStatus !== 'removed_due_to_disconnect'
        );
        if (stillMember) {
          setSnapshot(snap);
          setMemberId(savedSession.memberId);
        } else {
          safeStorage.remove(SESSION_KEY);
          setSavedSession(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('closed') || msg.toLowerCase().includes('not found')) {
          safeStorage.remove(SESSION_KEY);
          setSavedSession(null);
          setNoticeMsg('Your previous room was closed or no longer exists. Create a new room to play.');
        } else {
          setNoticeMsg('Could not restore room automatically. Tap your recent room below to rejoin.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAction(null);
      });
    return () => {
      cancelled = true;
    };
  }, [savedSession, snapshot]);

  // Keep selectedRoleIds matched to active member count
  const activeMembers = useMemo(
    () => (snapshot ? snapshot.members.filter((m) => m.connectionStatus !== 'removed_due_to_disconnect' && !m.isSpectator) : []),
    [snapshot]
  );

  useEffect(() => {
    if (!snapshot) return;
    const targetCount = Math.max(MIN_PLAYERS, activeMembers.length);
    setSelectedRoleIds((prev) => {
      if (prev.length === targetCount) return prev;
      if (prev.length < targetCount) {
        const pool = [...ROLE_LIBRARY, ...customRoles].map((r) => r.id).filter((id) => !prev.includes(id));
        return [...prev, ...pool.slice(0, targetCount - prev.length)];
      }
      const mandatory = ['police', 'thief'];
      const optional = prev.filter((id) => !mandatory.includes(id)).slice(0, Math.max(0, targetCount - 2));
      return [...mandatory, ...optional];
    });
  }, [activeMembers.length, customRoles, snapshot]);

  // Reset per-round local UI state when round changes
  useEffect(() => {
    const roundId = snapshot?.currentRound?.id ?? null;
    if (roundId !== lastRoundIdRef.current) {
      lastRoundIdRef.current = roundId;
      setMySecretRole(null);
      setMySlipOpen(false);
      setSuspectedId(null);
      setShowGuessSelector(false);
      setPenColIdx(0);
    }
  }, [snapshot?.currentRound?.id]);

  // Live Supabase Realtime subscription + debounced fallback sync (no event flooding)
  const refreshSnapshot = useCallback(async (code: string) => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try {
      const snap = await transport.getSnapshot({ roomCode: code });
      setSnapshot((prev) => {
        if (!prev) return snap;
        const prevAvatars = new Map(prev.members.map((m) => [m.id, m.avatarUrl]));
        return {
          ...snap,
          members: snap.members.map((m) => ({
            ...m,
            avatarUrl: m.avatarUrl ?? prevAvatars.get(m.id) ?? null,
          })),
        };
      });
    } catch {
      // Transient network error handled by connection monitor
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  const scheduleRefresh = useCallback(
    (code: string) => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void refreshSnapshot(code);
      }, 120);
    },
    [refreshSnapshot]
  );

  useEffect(() => {
    if (!snapshot?.roomId || !snapshot?.roomCode) return;
    let client;
    try {
      client = getSupabaseClient();
    } catch {
      return;
    }

    const code = snapshot.roomCode;
    const channel = client
      .channel(`room:${snapshot.roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `room_id=eq.${snapshot.roomId}` }, () => {
        scheduleRefresh(code);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${snapshot.roomId}` }, () => {
        scheduleRefresh(code);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rounds', filter: `game_id=eq.${snapshot.gameId}` }, () => {
        scheduleRefresh(code);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'score_history', filter: `game_id=eq.${snapshot.gameId}` }, () => {
        scheduleRefresh(code);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_papers' }, () => {
        scheduleRefresh(code);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_interrogation_responses' }, () => {
        scheduleRefresh(code);
      })
      .subscribe();

    const pollId = window.setInterval(() => {
      void refreshSnapshot(code);
    }, 10000);

    return () => {
      window.clearInterval(pollId);
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      client.removeChannel(channel);
    };
  }, [refreshSnapshot, scheduleRefresh, snapshot?.gameId, snapshot?.roomCode, snapshot?.roomId]);

  // Server-authoritative heartbeat, background visibility, pagehide disconnect, & connection tick
  useEffect(() => {
    if (!snapshot?.roomCode || !memberId) return;
    const roomCode = snapshot.roomCode;
    const isHost = memberId === snapshot.hostMemberId;
    const applySnap = (snap: RoomSnapshot) => {
      setSnapshot((prev) => {
        if (!prev) return snap;
        const prevAvatars = new Map(prev.members.map((m) => [m.id, m.avatarUrl]));
        return {
          ...snap,
          members: snap.members.map((m) => ({
            ...m,
            avatarUrl: m.avatarUrl ?? prevAvatars.get(m.id) ?? null,
          })),
        };
      });
    };

    let tickCounter = 0;
    const id = window.setInterval(() => {
      tickCounter += 1;
      const isBackgrounded = typeof document !== 'undefined' ? document.hidden : false;
      transport.sendHeartbeat({ roomCode, memberId, isBackgrounded }).then(applySnap).catch(() => {});
      // Host ticks every 5s; non-host members tick every 10s so Host disconnect is still detected & promoted
      if (isHost || tickCounter % 2 === 0) {
        transport.tickConnections({ roomCode }).then(applySnap).catch(() => {});
      }
    }, 5000);

    const handleVisibility = () => {
      const hidden = document.hidden;
      transport.sendHeartbeat({ roomCode, memberId, isBackgrounded: hidden }).then(applySnap).catch(() => {});
      if (!hidden) {
        void refreshSnapshot(roomCode);
      }
    };

    const handleOnline = () => {
      transport.sendHeartbeat({ roomCode, memberId, isBackgrounded: false }).then(applySnap).catch(() => {});
      void refreshSnapshot(roomCode);
    };

    const handlePageHide = (e: PageTransitionEvent) => {
      if (e.persisted) return;
      void transport.notifyDisconnect?.({ roomCode, memberId });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [memberId, refreshSnapshot, snapshot?.hostMemberId, snapshot?.roomCode]);

  // Server-authoritative countdown ticker
  useEffect(() => {
    if (!snapshot) return;
    const status = snapshot.countdown.status;
    if (status !== 'start_countdown' && status !== 'ready_locked') return;
    const tickUi = window.setInterval(() => setNowMs(Date.now()), 250);
    const tickServer = window.setInterval(() => {
      transport.tickCountdown({ roomCode: snapshot.roomCode }).then(setSnapshot).catch(() => {});
    }, 1000);
    return () => {
      window.clearInterval(tickUi);
      window.clearInterval(tickServer);
    };
  }, [snapshot?.countdown.status, snapshot?.roomCode]);

  const {
    toasts: activityToasts,
    history: activityHistory,
    dismissToast: dismissActivityToast,
  } = useActivityNotifications(snapshot, memberId);

  // Persist completed match locally into IndexedDB (idempotent per gameId)
  useEffect(() => {
    if (!snapshot || !memberId || snapshot.gameStatus !== 'completed' || !snapshot.gameId) return;
    if (processedMatchIdsRef.current.has(snapshot.gameId)) return;
    processedMatchIdsRef.current.add(snapshot.gameId);

    void processCompletedMatchLocally(snapshot, memberId, displayName).then((res) => {
      if (!res.alreadyProcessed && res.newlyUnlocked.length > 0) {
        setAchievementToast(res.newlyUnlocked[0]);
        window.setTimeout(() => setAchievementToast(null), 5500);
      }
    });
  }, [displayName, memberId, snapshot]);

  // Determine current page from server snapshot
  const currentRound = snapshot?.currentRound ?? null;
  const page = useMemo(() => {
    if (!snapshot || !memberId) return 'home';
    if (snapshot.gameStatus === 'completed') return 'victory';
    if (!currentRound) return 'lobby';
    switch (currentRound.phase) {
      case 'fold_shake_drop':
        return 'gameplay';
      case 'picking':
        return 'picking';
      case 'interrogation':
        return 'interrogation';
      case 'police_guess':
        return 'popup';
      case 'public_reveal':
        return 'reveal';
      case 'scoring':
      case 'completed':
        return 'ledger';
      default:
        return 'lobby';
    }
  }, [currentRound, memberId, snapshot]);

  // Horizontal pen-writing animation on Score Ledger (respects reduced-motion)
  useEffect(() => {
    if (page !== 'ledger' || activeMembers.length === 0) return;
    if (penColIdx >= activeMembers.length) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || degradedPolicy.pauseDecorativeAnimations) {
      setPenColIdx(activeMembers.length);
      return;
    }
    const t = setTimeout(() => {
      audio.playPen();
      setPenColIdx((i) => i + 1);
    }, 480);
    return () => clearTimeout(t);
  }, [activeMembers.length, page, penColIdx]);

  // Restore private suspicion on reconnect during interrogation, and clear on new round
  const activeRoundId = currentRound?.id ?? null;
  const activeRoundPhase = currentRound?.phase ?? null;
  useEffect(() => {
    setMySuspicionId(null);
  }, [activeRoundId]);

  useEffect(() => {
    if (!snapshot?.roomCode || !memberId || activeRoundPhase !== 'interrogation') return;
    transport
      .getMySuspicion?.({ roomCode: snapshot.roomCode, memberId })
      .then((res) => {
        if (res?.suspectedMemberId) setMySuspicionId(res.suspectedMemberId);
      })
      .catch(() => {});
  }, [activeRoundId, activeRoundPhase, memberId, snapshot?.roomCode]);

  // Live Reactions hook
  const {
    reactions: liveReactions,
    sendReaction: sendLiveReaction,
    cooldownUntil: reactionCooldownUntil,
  } = useLiveReactions(snapshot?.roomId, memberId);

  const memberNameMap = useMemo(
    () => new Map((snapshot?.members ?? []).map((m) => [m.id, m.displayName])),
    [snapshot?.members]
  );

  // Interrogation / Phase deadline countdown tick (every 1s during interrogation)
  useEffect(() => {
    if (activeRoundPhase !== 'interrogation') return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activeRoundPhase]);

  // Derived helpers
  const me = useMemo(() => snapshot?.members.find((m) => m.id === memberId) ?? null, [memberId, snapshot?.members]);
  const isHost = Boolean(snapshot && memberId && snapshot.hostMemberId === memberId);
  const countdownState = snapshot ? computeCountdownState(snapshot.countdown, nowMs) : null;
  const isCountdownLocked = countdownState?.isJoinLocked ?? false;
  const malayalamSuggestion = useMemo(() => convertManglishToMalayalam(manglishInput), [manglishInput]);

  // Synchronized room-closed, kick, host-mute, and victory notifications
  useEffect(() => {
    if (!snapshot || !me) return;

    if (snapshot.isRoomClosed) {
      audio.playNotification();
      safeStorage.remove(SESSION_KEY);
      setSavedSession(null);
      setSnapshot(null);
      setMemberId(null);
      setMySecretRole(null);
      setNoticeMsg('The Host has closed the room.');
      return;
    }

    if (me.connectionStatus === 'removed_due_to_disconnect') {
      const reason = me.removalReason || '';
      audio.playNotification();
      safeStorage.remove(SESSION_KEY);
      setSavedSession(null);
      setSnapshot(null);
      setMemberId(null);
      setMySecretRole(null);
      if (reason.startsWith('kicked:')) {
        setNoticeMsg(`You were removed by the Host: ${reason.slice(7)}`);
      } else if (reason === 'host_closed_room') {
        setNoticeMsg('The Host has closed the room.');
      } else if (reason !== 'player_left' && reason !== 'host_transferred_and_left') {
        setNoticeMsg('You were disconnected from the room.');
      }
      return;
    }

    const mutedNow = Boolean(me.isHostMuted);
    if (mutedNow && !prevHostMutedRef.current) {
      audio.playNotification();
      setNoticeMsg('The Host has muted your microphone for the room.');
    }
    prevHostMutedRef.current = mutedNow;

    if (snapshot.gameStatus === 'completed' && prevGameStatusRef.current !== 'completed') {
      audio.playVictory();
    }
    prevGameStatusRef.current = snapshot.gameStatus ?? null;
  }, [me, snapshot]);

  // Actions
  const persistSession = (roomCode: string, mId: string, name: string, rName: string) => {
    const sess = { roomCode, memberId: mId, displayName: name, roomName: rName };
    safeStorage.set(SESSION_KEY, JSON.stringify(sess));
    safeStorage.set(NAME_KEY, name);
    setSavedSession(sess);
  };

  const compressSelfieFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        setSelfieDataUrl(compressed);
        if (pendingEntry) {
          if (!displayName.trim()) {
            setErrorMsg('Please enter your name first.');
            return;
          }
          if (pendingEntry.kind === 'create') {
            void handleCreateRoom('private', compressed);
          } else {
            void handleJoinRoom(pendingEntry.code, compressed);
          }
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const requestCreateRoom = () => {
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    setErrorMsg(null);
    setPendingEntry({ kind: 'create' });
  };

  const requestJoinRoom = (codeOverride?: string) => {
    const code = (codeOverride ?? joinCodeInput).trim().toUpperCase();
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    if (!code) {
      setErrorMsg('Please enter a room code.');
      return;
    }
    setErrorMsg(null);
    setPendingEntry({ kind: 'join', code });
  };

  const handleCreateRoom = async (privacy: 'private' | 'family' = 'private', avatarOverride?: string | null) => {
    const name = displayName.trim();
    if (!name) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    setErrorMsg(null);
    setLoadingAction('create');
    try {
      const res = await transport.createRoom({
        roomName: roomNameInput.trim() || (privacy === 'family' ? 'Family Room' : 'Kallanum Policum'),
        displayName: name,
        avatarUrl: avatarOverride ?? selfieDataUrl,
        maxPlayers: 15,
      });
      setSnapshot(res.snapshot);
      setMemberId(res.memberId);
      persistSession(res.roomCode, res.memberId, name, res.snapshot.roomName);
      setPendingEntry(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleJoinRoom = async (codeOverride?: string, avatarOverride?: string | null) => {
    const name = displayName.trim();
    const code = (codeOverride ?? joinCodeInput).trim().toUpperCase();
    if (!name) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    if (!code) {
      setErrorMsg('Please enter a room code.');
      return;
    }
    setErrorMsg(null);
    setLoadingAction('join');
    try {
      const res = await transport.joinRoom({
        roomCode: code,
        displayName: name,
        avatarUrl: avatarOverride ?? selfieDataUrl,
      });
      setSnapshot(res.snapshot);
      setMemberId(res.memberId);
      persistSession(res.snapshot.roomCode, res.memberId, name, res.snapshot.roomName);
      setPendingEntry(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to join room.';
      if (msg.toLowerCase().includes('closed')) {
        setErrorMsg('This room is closed. Please create a new room or join another active room.');
        safeStorage.remove(SESSION_KEY);
        setSavedSession(null);
      } else if (msg.toLowerCase().includes('not found')) {
        setErrorMsg('No room found with that code. Please check the code or create a new room.');
      } else {
        setErrorMsg(msg);
      }
      setPendingEntry(null);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleExitRoom = () => {
    safeStorage.remove(SESSION_KEY);
    setSavedSession(null);
    setSnapshot(null);
    setMemberId(null);
    setMySecretRole(null);
    setErrorMsg(null);
  };

  const handleCloseRoom = async () => {
    if (!snapshot || !memberId || !isHost) return;
    setLoadingAction('close_room');
    try {
      await transport.closeRoom({ roomCode: snapshot.roomCode, actorMemberId: memberId });
      setShowCloseRoomModal(false);
      handleExitRoom();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to close room.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleLeaveRoom = async () => {
    if (!snapshot || !memberId) return;
    setLoadingAction('leave_room');
    try {
      await transport.leaveRoom({ roomCode: snapshot.roomCode, memberId });
      handleExitRoom();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to leave room.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTransferHost = async () => {
    if (!snapshot || !memberId || !isHost || !transferTargetId) return;
    setLoadingAction('transfer_host');
    try {
      await transport.transferHost({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
        targetMemberId: transferTargetId,
      });
      setShowTransferHostModal(false);
      handleExitRoom();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to transfer host.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleHostMuteToggle = async (targetMemberId: string, muted: boolean) => {
    if (!snapshot || !memberId || !isHost) return;
    try {
      const updated = await transport.muteMember({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
        targetMemberId,
        muted,
      });
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update mute status.');
    }
  };

  const handleConfirmKick = async () => {
    if (!snapshot || !memberId || !isHost || !kickTarget || !kickReason.trim()) return;
    setLoadingAction('kick_member');
    try {
      const updated = await transport.kickMember({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
        targetMemberId: kickTarget.id,
        reason: kickReason.trim(),
      });
      setSnapshot(updated);
      setKickTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to kick player.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handlePlayAgain = async () => {
    if (!snapshot || !memberId || !isHost) return;
    setLoadingAction('play_again');
    try {
      const updated = await transport.playAgain({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
      });
      setSnapshot(updated);
      setMySecretRole(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start new game.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCopyCode = () => {
    if (!snapshot) return;
    const shareUrl = `${window.location.origin}/?room=${snapshot.roomCode}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const buildRolesPayload = (roleIds: string[]): GameRole[] => {
    const allRoles = [...ROLE_LIBRARY, ...customRoles];
    return roleIds.map((id, idx) => {
      const found = allRoles.find((r) => r.id === id) ?? { id, name: id, ml: id, points: 500 };
      return {
        id: found.id,
        nameMl: found.ml || found.name,
        points: found.points,
        isPolice: found.id === 'police',
        isThief: found.id === 'thief',
        slotIndex: idx,
      };
    });
  };

  const handleSaveHostConfig = async (
    nextRoleIds = selectedRoleIds,
    nextCycles = cycles,
    nextMaxPlayers = maxPlayersInput,
    nextHostSound = hostSoundEffects
  ) => {
    if (!snapshot || !memberId || !isHost) return;
    setErrorMsg(null);
    setLoadingAction('config');
    try {
      const updated = await transport.configureGame({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
        roles: buildRolesPayload(nextRoleIds),
        totalCycles: nextCycles,
        maxPlayers: nextMaxPlayers,
        settings: {
          audioMode: 'voice_only',
          revealTimerSec,
          policeGuessTimerSec,
          autoReveal,
          soundEffectsEnabled: nextHostSound,
        },
      });
      setSnapshot(updated);
      setShowConfigureModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update configuration.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleToggleReady = async () => {
    if (!snapshot || !memberId || !me) return;
    if (isCountdownLocked) return;
    setErrorMsg(null);
    setLoadingAction('ready');
    try {
      if (isHost && !me.isReady) {
        // Ensure latest host roles/cycles are saved on server before marking ready
        await transport.configureGame({
          roomCode: snapshot.roomCode,
          actorMemberId: memberId,
          roles: buildRolesPayload(selectedRoleIds),
          totalCycles: cycles,
          settings: { audioMode: 'voice_only' },
        });
      }
      const updated = await transport.setReady({
        roomCode: snapshot.roomCode,
        memberId,
        isReady: !me.isReady,
      });
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update ready state.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTurnAction = async (action: 'fold' | 'shake' | 'drop') => {
    if (!snapshot || !memberId || actionLockRef.current) return;
    actionLockRef.current = true;
    if (action === 'fold') audio.playClose();
    if (action === 'shake') audio.playShake();
    if (action === 'drop') audio.playDrop();
    setLoadingAction(action);
    try {
      const updated = await transport.performTurnAction({
        roomCode: snapshot.roomCode,
        memberId,
        action,
      });
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Turn action failed.');
    } finally {
      actionLockRef.current = false;
      setLoadingAction(null);
    }
  };

  const handleAskInterrogation = async (question: string) => {
    if (!snapshot || !memberId || !transport.askInterrogation) return;
    setLoadingAction('interrogation_ask');
    try {
      const updated = await transport.askInterrogation({ roomCode: snapshot.roomCode, memberId, question });
      audio.playPaper();
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit question.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRespondInterrogation = async (responseText: string) => {
    if (!snapshot || !memberId || !transport.respondInterrogation) return;
    setLoadingAction('interrogation_respond');
    try {
      const updated = await transport.respondInterrogation({ roomCode: snapshot.roomCode, memberId, responseText });
      audio.playTap();
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit response.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleAdvanceInterrogation = async () => {
    if (!snapshot || !memberId || !transport.advanceInterrogation) return;
    setLoadingAction('interrogation_advance');
    try {
      const updated = await transport.advanceInterrogation({ roomCode: snapshot.roomCode, memberId });
      audio.playPaper();
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not proceed to guess.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSubmitSuspicion = async (suspectedMemberId: string) => {
    if (!snapshot || !memberId || !transport.submitSuspicion) return;
    setLoadingAction('suspicion');
    try {
      const res = await transport.submitSuspicion({ roomCode: snapshot.roomCode, memberId, suspectedMemberId });
      audio.playTap();
      setMySuspicionId(res.suspectedMemberId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save suspicion.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handlePickPaper = async (paperIndex: number) => {
    if (!snapshot || !memberId || actionLockRef.current) return;
    actionLockRef.current = true;
    audio.playPick();
    setLoadingAction(`pick-${paperIndex}`);
    try {
      const res = await transport.pickPaper({
        roomCode: snapshot.roomCode,
        memberId,
        paperIndex,
      });
      setSnapshot(res.snapshot);
      setMySecretRole(res.mySecretRole);
      setMySlipOpen(true);
      audio.playChime(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not pick paper.');
    } finally {
      actionLockRef.current = false;
      setLoadingAction(null);
    }
  };

  const handleConfirmThief = async () => {
    if (!snapshot || !memberId || !suspectedId) return;
    setLoadingAction('guess');
    try {
      const updated = await transport.submitPoliceGuess({
        roomCode: snapshot.roomCode,
        policeMemberId: memberId,
        guessedMemberId: suspectedId,
      });
      setSnapshot(updated);
      audio.playChime(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit guess.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRevealMyRole = async () => {
    if (!snapshot || !memberId) return;
    setLoadingAction('reveal');
    try {
      const updated = await transport.revealRole({
        roomCode: snapshot.roomCode,
        memberId,
      });
      setSnapshot(updated);
      audio.playChime(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reveal role.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleAdvanceRound = async () => {
    if (!snapshot || !memberId || !isHost) return;
    setLoadingAction('advance');
    try {
      const updated = await transport.advanceRound({
        roomCode: snapshot.roomCode,
        actorMemberId: memberId,
      });
      setSnapshot(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start next round.');
    } finally {
      setLoadingAction(null);
    }
  };

  // ============================================================================
  // 5. PAGE RENDERERS
  // ============================================================================
  const renderHome = () => (
    <div className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 py-2.5 sm:py-4 lg:py-6 flex flex-col justify-between animate-page">
      <div className="flex items-center justify-between gap-2 mb-2 sm:mb-5">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 shadow-sm min-w-0">
          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#2F6F73] text-white text-[10px] sm:text-xs font-extrabold flex items-center justify-center shrink-0">
            {getInitials(displayName)}
          </span>
          <div className="leading-tight truncate">
            <div className="text-[11px] sm:text-xs font-extrabold text-[#1F2D3D] truncate">{displayName.trim() || 'Guest Player'}</div>
            <div className="hidden sm:block text-[10px] text-[#1F2D3D]/55 font-semibold">Audio-Only Multiplayer</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setRecordsOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#FFFDF7] border border-[#C9972C]/50 text-[11px] sm:text-xs font-bold text-[#1F2D3D] shadow-sm hover:bg-[#F7F1E1] transition"
          >
            <Trophy className="w-3.5 h-3.5 text-[#C9972C]" />
            My Records
          </button>
          <button
            type="button"
            onClick={() => setShowSoundModal(true)}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 text-[11px] sm:text-xs font-bold text-[#1F2D3D] shadow-sm hover:bg-[#F7F1E1] transition"
            aria-label="Sound Settings"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sound Settings</span>
          </button>
        </div>
      </div>

      {noticeMsg && (
        <div className="mb-2 sm:mb-4 rounded-xl bg-[#C9972C]/15 border border-[#C9972C]/45 px-3 py-2 text-xs font-bold text-[#1F2D3D] flex items-center justify-between gap-2">
          <span>{noticeMsg}</span>
          <button type="button" onClick={() => setNoticeMsg(null)} className="text-[#1F2D3D]/60 hover:text-[#1F2D3D]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-6 lg:gap-8 items-center my-auto">
        <div className="lg:col-span-6 text-center lg:text-left">
          <div className="flex justify-center lg:justify-start mb-1 sm:mb-3">
            <img
              src="/assets/logo.png"
              alt="Kallanum Policum — The Nostalgia Party Game"
              className="w-28 sm:w-44 lg:w-52 h-auto object-contain rounded-2xl mix-blend-multiply"
            />
          </div>
          <p className="mt-1 text-xs sm:text-sm text-[#1F2D3D]/70 max-w-md mx-auto lg:mx-0 leading-snug sm:leading-relaxed">
            Fold the paper chits, shake them up, drop them on the table, catch the thief, and keep score in the old ruled notebook.
          </p>

          <div className="hidden sm:flex mt-6 lg:mt-8 items-center justify-center lg:justify-start">
            <div className="relative flex items-center justify-center animate-float-slow">
              <div className="w-24 sm:w-28 bg-[#FFFDF7] rounded-2xl border border-[#1F2D3D]/15 p-2.5 paper-card-shadow -rotate-6 -mr-3 flex flex-col items-center">
                <CharacterIllustration roleId="police" roleName="Police" size="md" />
                <span className="font-hand text-base font-bold text-[#2F6F73] mt-1">Police</span>
              </div>

              <div className="relative z-10 w-28 sm:w-32 bg-[#FBF4E4] rounded-2xl border-2 border-[#C9972C]/45 p-3 paper-card-shadow flex flex-col items-center">
                <span className="absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#B84A39] text-white text-xs font-extrabold flex items-center justify-center shadow">
                  ?
                </span>
                <CharacterIllustration roleId="king" roleName="Royal Chit" size="md" />
                <span className="font-hand text-lg font-bold text-[#1F2D3D] mt-1">Royal Chit</span>
              </div>

              <div className="w-24 sm:w-28 bg-[#FFFDF7] rounded-2xl border border-[#1F2D3D]/15 p-2.5 paper-card-shadow rotate-6 -ml-3 flex flex-col items-center">
                <CharacterIllustration roleId="thief" roleName="Kallan" size="md" />
                <span className="font-hand text-base font-bold text-[#B84A39] mt-1">Kallan</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-2.5 sm:space-y-3.5 max-w-md w-full mx-auto">
          {errorMsg && (
            <div className="rounded-xl bg-[#B84A39]/12 border border-[#B84A39]/35 px-3.5 py-2.5 text-xs font-bold text-[#B84A39] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {(errorMsg.toLowerCase().includes('closed') || errorMsg.toLowerCase().includes('no room found')) && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    requestCreateRoom();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#1F2D3D] text-[#F7F1E1] text-[10px] font-extrabold shrink-0 hover:bg-[#2a3b4f]"
                >
                  Create New Room
                </button>
              )}
            </div>
          )}

          <div className="bg-[#FFFDF7] rounded-2xl border border-[#1F2D3D]/15 p-3 sm:p-4 paper-card-shadow space-y-2.5">
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/60 mb-1">
                Your Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name"
                maxLength={24}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-sm font-semibold text-[#1F2D3D] focus:outline-none focus:ring-2 focus:ring-[#2F6F73]/40"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/60 mb-1">
                Room Name (for New Room)
              </label>
              <input
                type="text"
                value={roomNameInput}
                onChange={(e) => setRoomNameInput(e.target.value)}
                placeholder="Family Room"
                maxLength={32}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-sm text-[#1F2D3D] focus:outline-none focus:ring-2 focus:ring-[#2F6F73]/40"
              />
            </div>

            <button
              type="button"
              disabled={loadingAction !== null}
              onClick={requestCreateRoom}
              className="w-full py-2.5 sm:py-3.5 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-sm tracking-wide shadow-lg hover:bg-[#2a3b4f] active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loadingAction === 'create' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
              Create Room
            </button>
          </div>

          <div className="bg-[#FFFDF7] rounded-2xl border border-[#1F2D3D]/15 p-3 sm:p-4 paper-card-shadow space-y-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/60">
              Join Existing Room
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                maxLength={10}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-sm font-bold tracking-widest uppercase text-[#1F2D3D] focus:outline-none focus:ring-2 focus:ring-[#2F6F73]/40"
              />
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => requestJoinRoom()}
                className="px-5 py-2.5 rounded-xl bg-[#2F6F73] text-white font-extrabold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition disabled:opacity-60 flex items-center gap-1.5"
              >
                {loadingAction === 'join' && <Loader2 className="w-4 h-4 animate-spin" />}
                Join
              </button>
            </div>
          </div>

          {savedSession && (
            <button
              type="button"
              disabled={loadingAction !== null}
              onClick={() => void handleJoinRoom(savedSession.roomCode)}
              className="w-full text-left rounded-2xl bg-[#FFFDF7] border border-dashed border-[#1F2D3D]/25 p-4 flex items-center justify-between hover:border-[#2F6F73] transition"
            >
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#2F6F73]">
                  RECENT ROOM
                </div>
                <div className="font-hand text-xl font-bold text-[#1F2D3D]">
                  {savedSession.roomName || 'Family Room'} &bull; {savedSession.roomCode}
                </div>
                <div className="text-[11px] text-[#1F2D3D]/60">Tap to rejoin</div>
              </div>
              <span className="w-9 h-9 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 flex items-center justify-center text-[#1F2D3D]">
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          )}
        </div>
      </div>

      <p className="text-center text-[11px] text-[#1F2D3D]/45 mt-6">
        Audio-only voice &amp; real-time text chat &bull; 4&ndash;15 players
      </p>
    </div>
  );

  const renderLobby = () => {
    if (!snapshot || !me) return null;
    const allReady = activeMembers.length >= MIN_PLAYERS && activeMembers.every((m) => m.isReady);
    const activeRolesList = snapshot.roles.length > 0 ? snapshot.roles : buildRolesPayload(selectedRoleIds);
    const effectiveCycles = isHost ? cycles : snapshot.totalCycles;
    const effectiveRounds = effectiveCycles * Math.max(MIN_PLAYERS, activeMembers.length);
    const roomMaxPlayers = snapshot.maxPlayers ?? 15;

    return (
      <div className="flex-1 w-full max-w-2xl mx-auto p-4 lg:p-6 space-y-4 animate-page">
        <ConnectionBanner members={snapshot.members} currentMemberId={me.id} />

        {errorMsg && (
          <div className="rounded-xl bg-[#B84A39]/12 border border-[#B84A39]/35 px-3.5 py-2 text-xs font-bold text-[#B84A39]">
            {errorMsg}
          </div>
        )}

        {/* Top Lobby Bar: Back, Logo + Title, 3-dot Menu */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (isHost ? setShowCloseRoomModal(true) : void handleLeaveRoom())}
            title={isHost ? 'Close Room & Exit' : 'Leave Room'}
            className="p-2 rounded-xl hover:bg-[#1F2D3D]/10 text-[#1F2D3D] transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2">
            <img
              src="/favicon.png"
              alt="Kallanum Policum"
              className="w-7 h-7 object-contain"
            />
            <span className="font-hand text-2xl font-bold text-[#1F2D3D]">Kallanum Policum</span>
          </div>

          <div className="flex items-center gap-1.5 relative">
            <ActivityNotificationsBar
              toasts={activityToasts}
              history={activityHistory}
              onDismissToast={dismissActivityToast}
            />
            <button
              type="button"
              onClick={() => setShowRoomMenu((o) => !o)}
              aria-label="Room Menu"
              className="p-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#EFE7D3] transition"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {showRoomMenu && (
              <div className="absolute right-0 mt-2 w-52 rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 shadow-xl py-1.5 z-50 animate-page">
                <button
                  type="button"
                  onClick={() => {
                    setShowRoomMenu(false);
                    setMaxPlayersInput(roomMaxPlayers);
                    setShowConfigureModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#1F2D3D] hover:bg-[#F7F1E1] flex items-center gap-2.5"
                >
                  <Settings className="w-4 h-4 text-[#1F2D3D]/70" /> Room Settings
                </button>

                {isHost && activeMembers.some((m) => m.id !== me.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRoomMenu(false);
                      const firstOther = activeMembers.find((m) => m.id !== me.id);
                      setTransferTargetId(firstOther?.id ?? '');
                      setShowTransferHostModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#1F2D3D] hover:bg-[#F7F1E1] flex items-center gap-2.5 border-t border-[#1F2D3D]/10"
                  >
                    <ArrowRightLeft className="w-4 h-4 text-[#2F6F73]" /> Transfer Host
                  </button>
                )}

                {isHost ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRoomMenu(false);
                      setShowCloseRoomModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#B84A39] hover:bg-[#B84A39]/10 flex items-center gap-2.5 border-t border-[#1F2D3D]/10"
                  >
                    <LogOut className="w-4 h-4" /> Close Room &amp; Exit
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRoomMenu(false);
                      void handleLeaveRoom();
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#B84A39] hover:bg-[#B84A39]/10 flex items-center gap-2.5 border-t border-[#1F2D3D]/10"
                  >
                    <LogOut className="w-4 h-4" /> Leave Room
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Room Identity Card (Matching Reference Layout) */}
        <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-3xl p-4 sm:p-5 paper-card-shadow flex items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1F2D3D]/70">
              <Users className="w-3.5 h-3.5 text-[#2F6F73]" />
              <span className="truncate">{snapshot.roomName}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-extrabold tracking-widest text-[#1F2D3D]">
                {snapshot.roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                title="Copy Invite Link"
                className="p-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#EFE7D3] transition"
              >
                {copiedCode ? <Check className="w-4 h-4 text-[#2F6F73]" /> : <Copy className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleCopyCode}
                className="px-3.5 py-1.5 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/20 text-xs font-bold text-[#1F2D3D] flex items-center gap-1.5 hover:bg-[#F7F1E1] transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                {copiedCode ? 'Copied' : 'Invite'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2F6F73]">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Room Open
            </div>
          </div>

          <CharacterIllustration roleId="detective" roleName="Detective" size="lg" className="shrink-0" />
        </div>

        {/* Players Card */}
        <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-3xl p-4 sm:p-5 paper-card-shadow space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#1F2D3D]">
              <Users className="w-4 h-4 text-[#1F2D3D]/70" />
              <span>Players ({activeMembers.length} / {roomMaxPlayers})</span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[10px] font-bold text-[#1F2D3D]/75">
              Min 4 to start
            </span>
          </div>

          <div className="flex flex-wrap gap-3 sm:gap-4 justify-start">
            {activeMembers.map((m) => {
              const memberIsHost = m.id === snapshot.hostMemberId;
              return (
                <div key={m.id} className="flex flex-col items-center w-[62px] relative">
                  <div className="relative">
                    <div
                      className={`w-12 h-12 rounded-full border-2 flex items-center justify-center text-xs font-extrabold overflow-hidden ${
                        m.isReady
                          ? 'bg-[#FFFDF7] border-[#2F6F73] text-[#1F2D3D]'
                          : 'bg-[#F7F1E1] border-[#1F2D3D]/20 text-[#1F2D3D]'
                      }`}
                    >
                      {m.avatarUrl ? (
                        <img src={m.avatarUrl} alt={m.displayName} className="w-full h-full object-cover" />
                      ) : (
                        getInitials(m.displayName)
                      )}
                    </div>
                    {memberIsHost && (
                      <Crown className="w-4 h-4 text-[#C9972C] fill-[#C9972C] absolute -top-1.5 -right-1" />
                    )}
                    {m.isHostMuted && (
                      <span className="w-4 h-4 rounded-full bg-[#B84A39] text-white flex items-center justify-center absolute -bottom-0.5 -right-0.5">
                        <MicOff className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[#1F2D3D] truncate w-full text-center mt-1">
                    {m.displayName}
                  </span>
                  {memberIsHost ? (
                    <span className="px-1.5 py-0.5 rounded bg-[#C9972C]/20 text-[9px] font-extrabold text-[#1F2D3D]">
                      Host
                    </span>
                  ) : (
                    <span
                      className={`w-2 h-2 rounded-full mt-1 ${
                        m.isReady ? 'bg-emerald-500' : 'bg-[#C9972C]'
                      }`}
                      title={m.isReady ? 'Ready' : 'Waiting'}
                    />
                  )}
                  {isHost && m.id !== me.id && (
                    <div className="flex items-center gap-1 mt-1">
                      <button
                        type="button"
                        onClick={() => void handleHostMuteToggle(m.id, !m.isHostMuted)}
                        title={m.isHostMuted ? 'Unmute Player' : 'Mute Player'}
                        className="p-0.5 rounded bg-[#F7F1E1] border border-[#1F2D3D]/15"
                      >
                        {m.isHostMuted ? <Mic className="w-2.5 h-2.5 text-emerald-700" /> : <MicOff className="w-2.5 h-2.5 text-[#B84A39]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setKickTarget({ id: m.id, name: m.displayName });
                          setKickReason('AFK / Inactive');
                        }}
                        title="Kick Player"
                        className="p-0.5 rounded bg-[#F7F1E1] border border-[#B84A39]/25 text-[#B84A39]"
                      >
                        <UserX className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Game Setup Summary Card (All details live inside Configure Settings) */}
        <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-3xl p-4 sm:p-5 paper-card-shadow space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#1F2D3D]">
              <Settings className="w-4 h-4 text-[#1F2D3D]/70" />
              <span>Game Setup</span>
            </div>
            {isHost && (
              <button
                type="button"
                disabled={isCountdownLocked}
                onClick={() => {
                  setMaxPlayersInput(roomMaxPlayers);
                  setShowConfigureModal(true);
                }}
                className="px-3 py-1 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs font-bold text-[#1F2D3D] flex items-center gap-1.5 hover:bg-[#EFE7D3] transition disabled:opacity-50"
              >
                <Pencil className="w-3 h-3" /> Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#1F2D3D]/10 text-center pt-1">
            <div className="px-2">
              <RotateCcw className="w-4 h-4 mx-auto text-[#1F2D3D]/65 mb-1" />
              <div className="text-xs sm:text-sm font-extrabold text-[#1F2D3D]">
                {effectiveCycles} {effectiveCycles === 1 ? 'Cycle' : 'Cycles'}
              </div>
            </div>
            <div className="px-2">
              <Layers className="w-4 h-4 mx-auto text-[#1F2D3D]/65 mb-1" />
              <div className="text-xs sm:text-sm font-extrabold text-[#1F2D3D]">{effectiveRounds} Rounds</div>
              <div className="text-[10px] text-[#1F2D3D]/55">({Math.max(MIN_PLAYERS, activeMembers.length)} per cycle)</div>
            </div>
            <div className="px-2">
              <Users className="w-4 h-4 mx-auto text-[#1F2D3D]/65 mb-1" />
              <div className="text-xs sm:text-sm font-extrabold text-[#1F2D3D]">
                {activeRolesList.length} Characters
              </div>
            </div>
          </div>
        </div>

        {/* Ready Status Pill */}
        {activeMembers.length < MIN_PLAYERS ? (
          <div className="rounded-2xl bg-[#C9972C]/15 border border-[#C9972C]/35 px-4 py-2.5 text-xs font-bold text-[#1F2D3D] text-center">
            Waiting for {MIN_PLAYERS - activeMembers.length} more player(s) to join (minimum 4).
          </div>
        ) : (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>All set! Ready to start.</span>
          </div>
        )}

        {/* Start Countdown or Primary CTA */}
        {countdownState && (countdownState.status === 'start_countdown' || countdownState.status === 'ready_locked') ? (
          <div className="bg-[#FFFDF7] border-2 border-[#C9972C] rounded-2xl p-4 paper-card-shadow flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#B84A39]">
                {countdownState.isCancelAllowed ? <Clock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                {countdownState.isCancelAllowed ? 'Starting Soon — Cancel Window' : 'Room Locked — Launching Game'}
              </div>
              <div className="text-[11px] text-[#1F2D3D]/65 mt-0.5">
                {countdownState.isCancelAllowed
                  ? 'Anyone can press NOT READY within 4s'
                  : 'Irreversible lock active. Starting Round 1...'}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-hand text-4xl font-bold text-[#1F2D3D]">
                {countdownState.remainingSec}s
              </span>
              {countdownState.isCancelAllowed && (
                <button
                  onClick={() => void handleToggleReady()}
                  className="px-3.5 py-2 rounded-xl bg-[#B84A39] text-white text-xs font-extrabold"
                >
                  NOT READY
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              disabled={activeMembers.length < MIN_PLAYERS || loadingAction === 'ready'}
              onClick={() => void handleToggleReady()}
              className={`w-full py-4 rounded-full font-extrabold text-base tracking-wide shadow-lg transition flex items-center justify-center gap-2 ${
                me.isReady
                  ? 'bg-[#2F6F73] text-white hover:opacity-95'
                  : 'bg-[#1F2D3D] text-[#F7F1E1] hover:bg-[#2a3b4f]'
              } disabled:opacity-50`}
            >
              {loadingAction === 'ready' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              {me.isReady
                ? allReady
                  ? 'ALL READY — STARTING...'
                  : 'READY (TAP TO CANCEL)'
                : isHost
                  ? 'Start Game'
                  : 'Ready to Play'}
            </button>
            <p className="text-center text-[11px] text-[#1F2D3D]/55">
              8-second countdown after everyone is ready
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderGameplay = () => {
    if (!snapshot || !currentRound || !me) return null;
    const folder = snapshot.members.find((m) => m.id === currentRound.folderMemberId);
    const isMyTurn = currentRound.folderMemberId === me.id;
    const foldState = currentRound.foldState;

    return (
      <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col justify-between gap-4 animate-page">
        <ConnectionBanner members={snapshot.members} currentMemberId={me.id} />

        <div className="flex-1 table-surface rounded-3xl border-2 border-[#1F2D3D]/15 paper-card-shadow relative min-h-[340px] flex flex-col items-center justify-center p-6 overflow-hidden">
          <div className="text-center mb-4">
            <span className="px-3 py-1 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 text-[11px] font-extrabold text-[#1F2D3D]">
              {isMyTurn ? "Your Turn to Fold, Shake & Drop" : `${folder?.displayName ?? 'Player'}'s Turn`}
            </span>
          </div>

          {foldState === 'idle' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-sm">
              {activeMembers.map((m, idx) => (
                <div
                  key={m.id}
                  className="bg-[#FFFDF7] border border-[#1F2D3D]/20 rounded-xl px-3 py-2 text-center paper-card-shadow"
                >
                  <span className="font-hand text-base font-bold text-[#1F2D3D]">Slip #{idx + 1}</span>
                </div>
              ))}
            </div>
          )}

          {foldState === 'folded' && (
            <div className="flex flex-wrap justify-center gap-3 animate-unfold">
              {activeMembers.map((m, i) => (
                <FoldedSlip key={m.id} size="w-16 h-16" closed={true} label={`${i + 1}`} />
              ))}
            </div>
          )}

          {foldState === 'shaken' && (
            <div className="flex flex-wrap justify-center gap-3 animate-rattle">
              {activeMembers.map((m, i) => (
                <FoldedSlip key={m.id} size="w-16 h-16" closed={true} label={`${i + 1}`} />
              ))}
            </div>
          )}

          {foldState === 'dropped' && (
            <div className="text-sm font-bold text-[#2F6F73]">Papers dropped! Moving to picking...</div>
          )}
        </div>

        {isMyTurn ? (
          <div className="grid grid-cols-3 gap-3 max-w-xl mx-auto w-full">
            <button
              disabled={foldState !== 'idle' || loadingAction !== null}
              onClick={() => void handleTurnAction('fold')}
              className="py-3.5 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-sm shadow-md disabled:opacity-40"
            >
              FOLD
            </button>
            <button
              disabled={foldState !== 'folded' || loadingAction !== null}
              onClick={() => void handleTurnAction('shake')}
              className="py-3.5 rounded-2xl bg-[#C9972C] text-white font-extrabold text-sm shadow-md disabled:opacity-40"
            >
              SHAKE
            </button>
            <button
              disabled={foldState !== 'shaken' || loadingAction !== null}
              onClick={() => void handleTurnAction('drop')}
              className="py-3.5 rounded-2xl bg-[#2F6F73] text-white font-extrabold text-sm shadow-md disabled:opacity-40"
            >
              DROP
            </button>
          </div>
        ) : (
          <div className="text-center text-xs font-bold text-[#1F2D3D]/65 py-2">
            Waiting for {folder?.displayName ?? 'active player'} to complete Fold &rarr; Shake &rarr; Drop...
          </div>
        )}
      </div>
    );
  };

  const renderPicking = () => {
    if (!snapshot || !currentRound || !me) return null;
    const iPicked = snapshot.papers.some((p) => p.pickedByMemberId === me.id);
    const pickedCount = snapshot.papers.filter((p) => p.pickedByMemberId !== null).length;

    return (
      <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col gap-4 animate-page">
        <div className="text-center">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#2F6F73]">
            {iPicked ? 'Slip Picked — Waiting for others' : 'Tap any folded paper slip to pick'}
          </div>
          <div className="text-[11px] text-[#1F2D3D]/60 mt-0.5">
            {pickedCount} / {snapshot.papers.length} papers picked
          </div>
        </div>

        <div className="flex-1 table-surface rounded-3xl border-2 border-[#1F2D3D]/15 paper-card-shadow p-6 flex flex-wrap items-center justify-center gap-4 min-h-[320px]">
          {snapshot.papers.map((slot) => {
            const owner = slot.pickedByMemberId
              ? snapshot.members.find((m) => m.id === slot.pickedByMemberId)
              : null;
            const disabled = Boolean(owner) || iPicked || loadingAction !== null;
            return (
              <button
                key={slot.paperIndex}
                type="button"
                disabled={disabled}
                onClick={() => void handlePickPaper(slot.paperIndex)}
                className={`flex flex-col items-center gap-1.5 transition ${
                  owner ? 'opacity-65 scale-95' : iPicked ? 'opacity-70' : 'hover:scale-105 active:scale-95'
                }`}
              >
                <FoldedSlip
                  size="w-20 h-20"
                  closed={true}
                  label={owner ? getInitials(owner.displayName) : `#${slot.paperIndex + 1}`}
                />
                <span className="text-[10px] font-bold text-[#1F2D3D]/75">
                  {owner ? owner.displayName : 'Available'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderPopup = () => {
    if (!snapshot || !currentRound || !me) return null;
    const isMePolice = currentRound.policeMemberId === me.id || mySecretRole?.isPolice;
    const suspects = activeMembers.filter((m) => m.id !== me.id);

    return (
      <div className="flex-1 w-full max-w-4xl mx-auto p-4 lg:p-6 flex flex-col justify-center items-center animate-page">
        <div className="w-full max-w-[400px] bg-[#FFFDF7] border-2 border-[#1F2D3D]/20 rounded-3xl p-6 paper-card-shadow text-center">
          {!mySlipOpen && mySecretRole ? (
            <div className="py-5">
              <div className="text-[11px] font-bold uppercase tracking-widest text-[#C9972C] mb-3">
                Your Secret Slip
              </div>
              <div className="flex justify-center mb-6">
                <FoldedSlip size="w-32 h-32" closed={true} label="OPEN" className="rotate-3" />
              </div>
              <button
                onClick={() => {
                  audio.playChime(true);
                  setMySlipOpen(true);
                }}
                className="w-full py-3.5 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-sm tracking-wider shadow-md"
              >
                OPEN MY SLIP
              </button>
            </div>
          ) : (
            <div className="animate-unfold">
              {mySecretRole ? (
                <>
                  <div className="flex justify-center mb-3">
                    <CharacterIllustration roleName={mySecretRole.nameMl} size="xl" />
                  </div>
                  <h2 className="text-2xl font-extrabold text-[#1F2D3D] font-ml">{mySecretRole.nameMl}</h2>
                  <div className="inline-block mt-2 px-3.5 py-1 rounded-full bg-[#C9972C]/15 text-[#1F2D3D] text-xs font-extrabold">
                    {mySecretRole.isPolice
                      ? '+100 if guess is right'
                      : mySecretRole.isThief
                        ? '+100 if you escape'
                        : `+${mySecretRole.points} pts`}
                  </div>
                </>
              ) : (
                <div className="py-6 text-xs font-bold text-[#1F2D3D]/65">
                  Police Investigation in progress...
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-dashed border-[#1F2D3D]/15">
                {isMePolice ? (
                  !showGuessSelector ? (
                    <button
                      onClick={() => setShowGuessSelector(true)}
                      className="w-full py-3.5 rounded-2xl bg-[#B84A39] text-white font-extrabold text-sm tracking-wider shadow-md flex items-center justify-center gap-2"
                    >
                      <Shield className="w-4 h-4" /> GUESS THIEF
                    </button>
                  ) : (
                    <div className="text-left space-y-2.5">
                      <div className="flex items-center justify-center gap-2 rounded-xl bg-[#B84A39]/10 border border-[#B84A39]/25 px-3 py-1.5">
                        <CharacterIllustration roleId="thief" roleName="Thief" size="xs" />
                        <span className="text-xs font-bold text-[#1F2D3D]">Find the Thief (Select a player):</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 max-h-[190px] overflow-y-auto">
                        {suspects.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => setSuspectedId(s.id)}
                            className={`p-2.5 rounded-xl border flex items-center gap-2 transition ${
                              suspectedId === s.id
                                ? 'bg-[#B84A39]/12 border-[#B84A39] ring-2 ring-[#B84A39]/30'
                                : 'bg-[#F7F1E1] border-[#1F2D3D]/15'
                            }`}
                          >
                            <span className="w-7 h-7 rounded-full bg-[#1F2D3D] text-[#F7F1E1] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                              {getInitials(s.displayName)}
                            </span>
                            <span className="text-xs font-bold text-[#1F2D3D] truncate">{s.displayName}</span>
                          </button>
                        ))}
                      </div>
                      <button
                        disabled={!suspectedId || loadingAction === 'guess'}
                        onClick={() => void handleConfirmThief()}
                        className="w-full py-3 rounded-xl font-extrabold text-xs tracking-wider bg-[#1F2D3D] text-white shadow-md disabled:opacity-40"
                      >
                        CONFIRM THIEF
                      </button>
                    </div>
                  )
                ) : (
                  <div className="text-xs font-semibold text-[#1F2D3D]/70 flex items-center justify-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#C9972C]" /> Waiting for Police to confirm suspect...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderReveal = () => {
    if (!snapshot || !currentRound || !me) return null;
    const suspectMember = snapshot.members.find((m) => m.id === currentRound.policeGuessMemberId);
    const revealedList = snapshot.revealedAssignments ?? [];
    const iRevealed = revealedList.some((r) => r.memberId === me.id);

    return (
      <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col animate-page">
        <div className="bg-[#FFFDF7] border border-[#B84A39]/35 rounded-2xl p-3 text-center mb-4 max-w-md mx-auto w-full">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#B84A39]">Confirmed Police Suspect</div>
          <div className="text-base font-extrabold text-[#1F2D3D]">{suspectMember?.displayName || 'No Guess'}</div>
          {snapshot.suspicionSummary &&
            snapshot.suspicionSummary.totalVotes > 0 &&
            revealedList.some((r) => r.isThief) && (
              <div className="mt-1.5 pt-1.5 border-t border-dashed border-[#1F2D3D]/15 text-[11px] font-bold text-[#2F6F73]">
                Suspicion Board: {snapshot.suspicionSummary.correctCount} of {snapshot.suspicionSummary.totalVotes} players spotted the Thief
              </div>
            )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 flex-1 content-start overflow-y-auto pr-0.5">
          {activeMembers.map((m) => {
            const rev = revealedList.find((r) => r.memberId === m.id);
            const isSuspect = m.id === currentRound.policeGuessMemberId;
            return (
              <div
                key={m.id}
                className={`bg-[#FFFDF7] border-2 rounded-2xl p-3.5 text-center paper-card-shadow transition-all ${
                  isSuspect ? 'border-[#B84A39]' : rev ? 'border-[#2F6F73]/50' : 'border-[#1F2D3D]/15'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 mb-2">
                  <span className="w-6 h-6 rounded-full bg-[#1F2D3D] text-[#F7F1E1] text-[10px] font-extrabold flex items-center justify-center">
                    {getInitials(m.displayName)}
                  </span>
                  <span className="text-xs font-bold text-[#1F2D3D] truncate">{m.displayName}</span>
                </div>
                {rev ? (
                  <div className="animate-unfold py-1">
                    <div className="flex justify-center mb-1.5">
                      <CharacterIllustration roleName={rev.roleNameMl} size="lg" />
                    </div>
                    <div className="text-sm font-extrabold text-[#1F2D3D] font-ml">{rev.roleNameMl}</div>
                    <div className="text-[11px] font-bold text-[#2F6F73] mt-0.5">
                      {rev.isPolice
                        ? currentRound.guessOutcome === 'correct'
                          ? '+100'
                          : '0'
                        : rev.isThief
                          ? currentRound.guessOutcome === 'correct'
                            ? '0'
                            : '+100'
                          : `+${rev.points}`}
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-center py-3">
                    <FoldedSlip size="w-12 h-12" closed={true} label="?" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 max-w-md mx-auto w-full">
          <button
            onClick={() => void handleRevealMyRole()}
            disabled={iRevealed || loadingAction === 'reveal'}
            className="w-full py-4 rounded-2xl bg-[#B84A39] text-white font-extrabold text-base tracking-wider shadow-lg hover:opacity-95 transition disabled:opacity-60"
          >
            {iRevealed ? 'WAITING FOR OTHERS TO REVEAL...' : 'REVEAL MY ROLE'}
          </button>
        </div>
      </div>
    );
  };

  const renderLedger = () => {
    if (!snapshot || !currentRound) return null;
    const isGuessCorrect = currentRound.guessOutcome === 'correct';
    const roundIds = Array.from(new Set(snapshot.scores.map((s) => s.roundId)));
    const orderedMembers = snapshot.members.filter((m) => !m.isSpectator);

    const formatCellScore = (val: number) => (val === 0 ? '000' : String(val));

    const getCumulativeTotal = (mId: string, colIdx: number) => {
      return roundIds.reduce((sum, rId, rIdx) => {
        const isLatestRow = rIdx === roundIds.length - 1;
        if (isLatestRow && colIdx >= penColIdx) return sum;
        const rec = snapshot.scores.find((s) => s.roundId === rId && s.memberId === mId);
        return sum + (rec?.awardedPoints ?? 0);
      }, 0);
    };

    const leaderboard = orderedMembers
      .map((m) => ({
        member: m,
        total: snapshot.scores.filter((s) => s.memberId === m.id).reduce((a, s) => a + s.awardedPoints, 0),
      }))
      .sort((a, b) => b.total - a.total);

    return (
      <div className="flex-1 w-full max-w-6xl mx-auto p-4 lg:p-6 flex flex-col animate-page">
        <div className="flex lg:hidden bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-xl p-1 mb-3">
          <button
            onClick={() => setMobileLedgerTab('round')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-extrabold transition ${
              mobileLedgerTab === 'round' ? 'bg-[#1F2D3D] text-[#F7F1E1]' : 'text-[#1F2D3D]/60'
            }`}
          >
            Scorebook
          </button>
          <button
            onClick={() => setMobileLedgerTab('leaderboard')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-extrabold transition ${
              mobileLedgerTab === 'leaderboard' ? 'bg-[#1F2D3D] text-[#F7F1E1]' : 'text-[#1F2D3D]/60'
            }`}
          >
            Standings
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
          <div
            className={`lg:col-span-8 ruled-ledger rounded-3xl border-2 border-[#1F2D3D]/25 paper-card-shadow flex flex-col overflow-hidden relative min-h-[380px] ${
              mobileLedgerTab === 'leaderboard' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="pl-11 pr-4 pt-3.5 pb-2 border-b border-[#1F2D3D]/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CharacterIllustration
                  roleId={isGuessCorrect ? 'police' : 'thief'}
                  roleName={isGuessCorrect ? 'Police' : 'Thief'}
                  size="sm"
                />
                <div>
                  <div className="font-hand text-2xl font-bold text-[#1F2D3D] leading-none">
                    Scorebook &middot; Round {String(currentRound.roundNumber).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] font-bold text-[#B84A39] uppercase tracking-wider mt-0.5">
                    {isGuessCorrect ? 'Police caught Thief (+100)' : 'Thief escaped (+100)'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {penColIdx < orderedMembers.length && (
                  <button
                    type="button"
                    onClick={() => {
                      audio.playPaper();
                      setPenColIdx(orderedMembers.length);
                    }}
                    className="px-2.5 py-1 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/20 text-[10px] font-extrabold text-[#1F2D3D] hover:bg-[#EFE7D3] transition"
                  >
                    Skip Animation
                  </button>
                )}
                <BookOpen className="w-5 h-5 text-[#2F6F73] shrink-0" />
              </div>
            </div>

            {snapshot.suspicionSummary && snapshot.suspicionSummary.totalVotes > 0 && (
              <div className="pl-11 pr-4 py-1.5 bg-[#FAF5E8]/80 border-b border-[#1F2D3D]/10 text-[11px] font-bold text-[#2F6F73] flex flex-wrap items-center gap-2">
                <span>
                  Suspicion Board: {snapshot.suspicionSummary.correctCount} / {snapshot.suspicionSummary.totalVotes} spotted the Thief
                </span>
                {snapshot.suspicionSummary.correctCount > 0 && (
                  <span className="text-[#1F2D3D]/70 font-semibold">
                    ({snapshot.suspicionSummary.predictions
                      .filter((p) => p.isCorrect)
                      .map((p) => memberNameMap.get(p.voterMemberId) ?? 'Player')
                      .join(', ')})
                  </span>
                )}
              </div>
            )}

            <div className="pl-9 pr-2 flex-1 overflow-x-auto overflow-y-auto relative">
              <table className="w-full border-collapse text-left min-w-max">
                <thead>
                  <tr className="border-b-2 border-[#1F2D3D]/25 h-[40px]">
                    <th className="sticky left-0 z-20 bg-[#FFFDF7] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/65 border-r border-[#B84A39]/35 shadow-[2px_0_4px_-2px_rgba(31,45,61,0.12)] whitespace-nowrap">
                      Round
                    </th>
                    {orderedMembers.map((m) => (
                      <th
                        key={m.id}
                        className="px-3 py-1.5 text-center font-hand text-lg font-bold text-[#1F2D3D] whitespace-nowrap min-w-[78px] border-r border-[#1F2D3D]/10 last:border-r-0"
                      >
                        {m.displayName}
                        {m.connectionStatus === 'removed_due_to_disconnect' ? ' (X)' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roundIds.map((rId, rowIdx) => {
                    const isLatestRow = rowIdx === roundIds.length - 1;
                    return (
                      <tr key={rId} className="h-[34px] border-b border-[#1F2D3D]/10">
                        <td className="sticky left-0 z-10 bg-[#FFFDF7] px-3 font-hand text-lg font-bold text-[#1F2D3D]/80 border-r border-[#B84A39]/35 shadow-[2px_0_4px_-2px_rgba(31,45,61,0.12)] whitespace-nowrap">
                          {String(rowIdx + 1).padStart(2, '0')}
                        </td>
                        {orderedMembers.map((m, colIdx) => {
                          const rec = snapshot.scores.find((s) => s.roundId === rId && s.memberId === m.id);
                          const scoreVal = rec?.awardedPoints ?? 0;
                          const isWritten = !isLatestRow || colIdx < penColIdx;
                          const isPenHere = isLatestRow && colIdx === penColIdx && penColIdx < orderedMembers.length;
                          return (
                            <td
                              key={m.id}
                              className="px-3 text-center font-hand text-xl font-bold border-r border-[#1F2D3D]/10 last:border-r-0 whitespace-nowrap"
                            >
                              {isPenHere ? (
                                <span className="inline-flex items-center justify-center animate-pen pointer-events-none">
                                  <InkPenIcon />
                                </span>
                              ) : isWritten ? (
                                <span className={scoreVal > 0 ? 'text-[#2F6F73]' : 'text-[#B84A39]/80'}>
                                  {formatCellScore(scoreVal)}
                                </span>
                              ) : (
                                <span className="text-transparent select-none">000</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="h-[38px] border-t-2 border-[#1F2D3D]/30 bg-[#F7F1E1]/60">
                    <td className="sticky left-0 z-10 bg-[#F7F1E1] px-3 text-[11px] font-extrabold uppercase tracking-wider text-[#1F2D3D] border-r border-[#B84A39]/35 shadow-[2px_0_4px_-2px_rgba(31,45,61,0.12)] whitespace-nowrap">
                      TOTAL
                    </td>
                    {orderedMembers.map((m, colIdx) => (
                      <td
                        key={m.id}
                        className="px-3 text-center font-hand text-xl font-bold text-[#C9972C] border-r border-[#1F2D3D]/10 last:border-r-0 whitespace-nowrap"
                      >
                        {formatCellScore(getCumulativeTotal(m.id, colIdx))}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div
            className={`lg:col-span-4 bg-[#FFFDF7] rounded-3xl border-2 border-[#1F2D3D]/20 paper-card-shadow flex-col p-5 ${
              mobileLedgerTab === 'round' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-dashed border-[#1F2D3D]/15 mb-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#C9972C]" />
                <span className="font-hand text-2xl font-bold text-[#1F2D3D]">Overall Standings</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/50">
                Cycle {currentRound.cycleNumber}/{snapshot.totalCycles}
              </span>
            </div>

            <div className="space-y-2 flex-1 overflow-y-auto max-h-[280px] pr-1">
              {leaderboard.map(({ member, total }, idx) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F7F1E1]/75 border border-[#1F2D3D]/10"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
                        idx === 0 ? 'bg-[#C9972C] text-white' : 'bg-[#1F2D3D]/10 text-[#1F2D3D]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="w-7 h-7 rounded-full bg-[#1F2D3D]/10 text-[#1F2D3D] flex items-center justify-center text-[10px] font-extrabold">
                      {getInitials(member.displayName)}
                    </span>
                    <span className="text-xs font-bold text-[#1F2D3D]">{member.displayName}</span>
                  </div>
                  <span className="font-hand text-xl font-bold text-[#2F6F73]">{total} pts</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {isHost ? (
          <button
            disabled={loadingAction === 'advance'}
            onClick={() => void handleAdvanceRound()}
            className="mt-4 max-w-md mx-auto w-full py-4 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-base tracking-wider shadow-lg hover:bg-[#2a3b4f] transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loadingAction === 'advance' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
            START NEXT ROUND
          </button>
        ) : (
          <div className="mt-4 text-center text-xs font-bold text-[#1F2D3D]/65">
            Waiting for Host to start the next round...
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // 6. ROOT RESPONSIVE SHELL
  // ============================================================================
  const dockPlayers = activeMembers.map((m) => ({
    id: m.id,
    name: m.displayName,
    avatar: getInitials(m.displayName),
    isHost: m.id === snapshot?.hostMemberId,
    isMe: m.id === memberId,
    mic: !m.isHostMuted,
    isHostMuted: Boolean(m.isHostMuted),
  }));

  return (
    <div className="min-h-screen w-full cream-paper flex flex-col font-ui text-[#1F2D3D]">
      <StationeryStyles />

      <header
        className={`sticky top-0 z-40 w-full bg-[#FFFDF7]/92 backdrop-blur border-b border-[#1F2D3D]/12 px-4 lg:px-8 py-2.5 ${
          page === 'home' || page === 'lobby' ? 'hidden' : 'block'
        }`}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="Kallanum Policum" className="w-7 h-7 object-contain" />
            <h1 className="hidden lg:block text-lg font-extrabold tracking-tight text-[#1F2D3D]">
              KALLANUM <span className="text-[#B84A39]">POLICUM</span>
            </h1>
            {snapshot && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[11px] font-bold tracking-wider">
                {snapshot.roomCode}
              </span>
            )}
            {currentRound && snapshot && page !== 'victory' && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#B84A39]/12 text-[#B84A39] text-xs font-extrabold">
                C{currentRound.cycleNumber}/{snapshot.totalCycles} &bull; R{currentRound.roundNumber}/{snapshot.totalRounds}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isHost && snapshot && (
              <button
                type="button"
                onClick={() => {
                  const nextVal = !(snapshot.settings?.soundEffectsEnabled ?? hostSoundEffects);
                  setHostSoundEffects(nextVal);
                  audio.hostEnabled = nextVal;
                  if (nextVal) audio.playTap();
                  void handleSaveHostConfig(selectedRoleIds, cycles, maxPlayersInput, nextVal);
                }}
                className={`px-2.5 py-1 rounded-full border text-[10px] font-extrabold flex items-center gap-1 btn-tactile ${
                  (snapshot.settings?.soundEffectsEnabled ?? hostSoundEffects)
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-[#B84A39]/10 border-[#B84A39]/25 text-[#B84A39]'
                }`}
                title="Host Control: Enable/Disable Room Sound Effects"
              >
                {(snapshot.settings?.soundEffectsEnabled ?? hostSoundEffects) ? (
                  <Volume2 className="w-3 h-3" />
                ) : (
                  <VolumeX className="w-3 h-3" />
                )}
                <span className="hidden sm:inline">
                  {(snapshot.settings?.soundEffectsEnabled ?? hostSoundEffects) ? 'Room SFX On' : 'Room SFX Off'}
                </span>
              </button>
            )}
            <span className="px-2.5 py-1 rounded-full bg-[#1F2D3D]/10 text-[#1F2D3D] text-[11px] font-bold">
              {activeMembers.length}P
            </span>
            <ActivityNotificationsBar
              toasts={activityToasts}
              history={activityHistory}
              onDismissToast={dismissActivityToast}
            />
            <button
              type="button"
              onClick={() => {
                audio.playTap();
                setRecordsOpen(true);
              }}
              className="p-2 rounded-full bg-[#F7F1E1] border border-[#C9972C]/40 text-[#1F2D3D] hover:bg-[#EFE7D3] btn-tactile"
              title="My Records"
              aria-label="My Records"
            >
              <Trophy className="w-4 h-4 text-[#C9972C]" />
            </button>
            <button
              type="button"
              onClick={() => {
                audio.playTap();
                setShowSoundModal(true);
              }}
              className="p-2 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#EFE7D3] btn-tactile"
              title="Sound Settings"
              aria-label="Sound Settings"
            >
              <Sliders className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {noticeMsg && page !== 'home' && (
        <div className="max-w-4xl mx-auto w-full px-4 pt-3">
          <div className="rounded-xl bg-[#C9972C]/15 border border-[#C9972C]/45 px-4 py-2 text-xs font-bold text-[#1F2D3D] flex items-center justify-between gap-2">
            <span>{noticeMsg}</span>
            <button type="button" onClick={() => setNoticeMsg(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className={`flex-1 flex flex-col w-full ${page === 'home' ? 'pb-2' : 'pb-20'}`}>
        {page !== 'home' && (networkStatus.health !== 'healthy' || networkStatus.pendingCount > 0) && (
          <div className="max-w-4xl mx-auto w-full px-4 pt-2">
            <div
              className={`rounded-xl px-3.5 py-2 text-xs font-bold flex items-center justify-between gap-2 border ${
                networkStatus.health === 'offline'
                  ? 'bg-[#B84A39]/12 border-[#B84A39]/40 text-[#B84A39]'
                  : 'bg-[#C9972C]/15 border-[#C9972C]/45 text-[#1F2D3D]'
              }`}
              role="status"
            >
              <span>
                {networkStatus.health === 'offline'
                  ? 'Waiting for server connection — actions are not simulated offline.'
                  : networkStatus.pendingCount > 0
                    ? 'Confirming critical action with server...'
                    : 'Gameplay connection unstable — optional effects paused.'}
              </span>
            </div>
          </div>
        )}
        {page === 'home' && renderHome()}
        {page === 'lobby' && renderLobby()}
        {page === 'gameplay' && renderGameplay()}
        {page === 'picking' && renderPicking()}
        {page === 'interrogation' && snapshot && currentRound && me && (
          <InterrogationPanel
            round={currentRound}
            me={me}
            activeMembers={activeMembers}
            mySecretRole={mySecretRole}
            mySlipOpen={mySlipOpen}
            onOpenSlip={() => {
              audio.playChime(true);
              setMySlipOpen(true);
            }}
            mySuspicionId={mySuspicionId}
            secondsRemaining={
              currentRound.phaseDeadlineAt
                ? Math.max(0, Math.ceil((Date.parse(currentRound.phaseDeadlineAt) - nowMs) / 1000))
                : null
            }
            loadingAction={loadingAction}
            onAskQuestion={(q) => void handleAskInterrogation(q)}
            onRespond={(r) => void handleRespondInterrogation(r)}
            onSubmitSuspicion={(id) => void handleSubmitSuspicion(id)}
            onProceedToGuess={() => void handleAdvanceInterrogation()}
          />
        )}
        {page === 'popup' && renderPopup()}
        {page === 'reveal' && renderReveal()}
        {page === 'ledger' && renderLedger()}
        {page === 'victory' && snapshot && me && (
          <VictoryScreen
            snapshot={snapshot}
            currentMemberId={me.id}
            isHost={isHost}
            loadingAction={loadingAction}
            onPlayAgain={() => void handlePlayAgain()}
            onStopAndExitHost={() => setShowCloseRoomModal(true)}
            onLeavePlayer={() => void handleLeaveRoom()}
          />
        )}
        {['gameplay', 'picking', 'interrogation', 'popup', 'reveal', 'ledger'].includes(page) && snapshot && me && (
          <FeatureErrorBoundary featureName="LiveReactions">
            {degradedPolicy.pauseReactions ? (
              <div className="text-center text-[10px] font-bold text-[#7A828C] py-1">
                Reactions paused on weak network
              </div>
            ) : (
              <ReactionBar
                reactions={liveReactions}
                memberNames={memberNameMap}
                cooldownUntil={reactionCooldownUntil}
                onReact={(kind) => {
                  if (sendLiveReaction(kind)) audio.playTap();
                }}
              />
            )}
          </FeatureErrorBoundary>
        )}
      </main>

      {page !== 'home' && snapshot && me && (
        <FeatureErrorBoundary
          featureName="VoiceAndChat"
          fallback={
            <div className="fixed bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 text-[11px] font-bold text-[#7A828C]">
              Voice/Chat unavailable — gameplay continues
            </div>
          }
        >
          <MobileCommsDock
            roomId={snapshot.roomId}
            players={dockPlayers}
            currentMemberId={me.id}
            currentMemberName={me.displayName}
            currentMemberAvatar={getInitials(me.displayName)}
            isHost={isHost}
            isHostMuted={Boolean(me.isHostMuted)}
            voiceVolume={soundSettings.voiceVolume}
            onHostMuteToggle={(targetId, muted) => void handleHostMuteToggle(targetId, muted)}
            onHostKickClick={(targetId, name) => {
              setKickTarget({ id: targetId, name });
              setKickReason('AFK / Inactive');
            }}
          />
        </FeatureErrorBoundary>
      )}

      {/* Optional Selfie Modal before Creating or Joining a Room (Upload or Skip only) */}
      {pendingEntry && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF7] rounded-3xl border-2 border-[#1F2D3D]/20 p-5 shadow-2xl space-y-4 text-center animate-page">
            <div className="flex items-center justify-between border-b border-[#1F2D3D]/15 pb-2.5">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#2F6F73]" />
                <h3 className="font-bold text-sm text-[#1F2D3D]">
                  {pendingEntry.kind === 'join' && pendingEntry.code
                    ? `Upload Selfie • Room ${pendingEntry.code}`
                    : 'Upload Selfie (Optional)'}
                </h3>
              </div>
              <button type="button" onClick={() => setPendingEntry(null)} aria-label="Close selfie prompt">
                <X className="w-4 h-4 text-[#1F2D3D]" />
              </button>
            </div>

            {pendingEntry.kind === 'join' && (
              <div className="text-left">
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/60 mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  maxLength={24}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-sm font-semibold text-[#1F2D3D] focus:outline-none focus:ring-2 focus:ring-[#2F6F73]/40"
                />
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-[#B84A39]/12 border border-[#B84A39]/35 px-3 py-2 text-xs font-bold text-[#B84A39]">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col items-center gap-3">
              <div className="w-24 h-24 rounded-full border-2 border-[#2F6F73] bg-[#F7F1E1] overflow-hidden flex items-center justify-center text-xl font-extrabold text-[#1F2D3D] shadow-inner">
                {selfieDataUrl ? (
                  <img src={selfieDataUrl} alt="Selfie preview" className="w-full h-full object-cover" />
                ) : (
                  getInitials(displayName)
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="px-5 py-2.5 rounded-xl bg-[#1F2D3D] text-[#F7F1E1] text-xs font-extrabold cursor-pointer hover:bg-[#2a3b4f] inline-flex items-center gap-2 shadow-md">
                  {loadingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  {loadingAction ? 'Entering Room...' : 'Upload Selfie'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    disabled={loadingAction !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) compressSelfieFile(f);
                    }}
                  />
                </label>
                {selfieDataUrl && (
                  <button
                    type="button"
                    onClick={() => setSelfieDataUrl(null)}
                    className="p-2 rounded-xl bg-[#B84A39]/10 text-[#B84A39]"
                    title="Remove Selfie"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#1F2D3D]/60">
                Upload a selfie to enter immediately, or tap Skip below.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => {
                  if (pendingEntry.kind === 'create') {
                    void handleCreateRoom('private', null);
                  } else {
                    void handleJoinRoom(pendingEntry.code, null);
                  }
                }}
                className="w-full py-3 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs font-extrabold text-[#1F2D3D] hover:bg-[#EFE7D3] disabled:opacity-50"
              >
                {loadingAction ? 'Entering Room...' : 'Skip'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Configure Room Settings Modal (Player Limit + Cycles + Characters + Timers) */}
      {showConfigureModal && snapshot && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-[#FFFDF7] rounded-t-3xl sm:rounded-3xl border-2 border-[#1F2D3D]/20 p-5 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto animate-page">
            <div className="flex items-center justify-between border-b border-[#1F2D3D]/15 pb-3">
              <div className="flex items-center gap-2">
                <img src="/favicon.png" alt="Logo" className="w-6 h-6 object-contain" />
                <h3 className="font-bold text-base text-[#1F2D3D]">Configure Room Settings</h3>
              </div>
              <button type="button" onClick={() => setShowConfigureModal(false)}>
                <X className="w-4 h-4 text-[#1F2D3D]" />
              </button>
            </div>

            {/* Player Limit Setting (4-15) */}
            <div className="rounded-2xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#1F2D3D]">
                <span>Player Limit</span>
                <span className="text-[#2F6F73]">{maxPlayersInput} Players max</span>
              </div>
              <input
                type="range"
                min={Math.max(4, activeMembers.length)}
                max={15}
                disabled={!isHost || isCountdownLocked}
                value={maxPlayersInput}
                onChange={(e) => setMaxPlayersInput(Number(e.target.value))}
                className="w-full accent-[#2F6F73]"
              />
              <div className="flex justify-between text-[10px] text-[#1F2D3D]/55 font-semibold">
                <span>Min: {Math.max(4, activeMembers.length)}</span>
                <span>Max: 15 Players</span>
              </div>
            </div>

            {/* Cycles */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1F2D3D]">Game Cycles</span>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={!isHost || isCountdownLocked}
                    onClick={() => setCycles(c)}
                    className={`w-9 h-9 rounded-xl text-xs font-extrabold transition ${
                      cycles === c
                        ? 'bg-[#1F2D3D] text-[#F7F1E1]'
                        : 'bg-[#F7F1E1] text-[#1F2D3D] border border-[#1F2D3D]/15'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Timers */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#1F2D3D]/60 mb-1">
                  Reveal Timer (sec)
                </label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  disabled={!isHost || isCountdownLocked}
                  value={revealTimerSec}
                  onChange={(e) => setRevealTimerSec(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#1F2D3D]/60 mb-1">
                  Police Guess (sec)
                </label>
                <input
                  type="number"
                  min={10}
                  max={120}
                  disabled={!isHost || isCountdownLocked}
                  value={policeGuessTimerSec}
                  onChange={(e) => setPoliceGuessTimerSec(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs font-bold"
                />
              </div>
            </div>

            <label className="flex items-center justify-between text-xs font-bold text-[#1F2D3D] cursor-pointer">
              <span>Auto-Reveal after timer</span>
              <input
                type="checkbox"
                disabled={!isHost || isCountdownLocked}
                checked={autoReveal}
                onChange={(e) => setAutoReveal(e.target.checked)}
                className="accent-[#2F6F73] w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between text-xs font-bold text-[#1F2D3D] cursor-pointer rounded-xl bg-[#F7F1E1]/80 border border-[#1F2D3D]/10 px-3 py-2">
              <span>Room Sound Effects (Host Control)</span>
              <input
                type="checkbox"
                disabled={!isHost || isCountdownLocked}
                checked={hostSoundEffects}
                onChange={(e) => {
                  const val = e.target.checked;
                  setHostSoundEffects(val);
                  audio.hostEnabled = val;
                  if (val) audio.playTap();
                }}
                className="accent-[#2F6F73] w-4 h-4"
              />
            </label>

            {/* Character Selection Library */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/60">
                  Characters ({selectedRoleIds.length}/{Math.max(MIN_PLAYERS, activeMembers.length)} Active)
                </span>
                <span className="text-[10px] font-semibold text-[#2F6F73]">Tap to swap</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[210px] overflow-y-auto pr-1">
                {[...ROLE_LIBRARY, ...customRoles].map((r) => {
                  const isSelected = selectedRoleIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={!isHost || isCountdownLocked || r.mandatory}
                      onClick={() => {
                        if (!isHost || isCountdownLocked || r.mandatory) return;
                        const optionalIdx = selectedRoleIds.findIndex((id) => id !== 'police' && id !== 'thief');
                        if (isSelected || optionalIdx === -1) return;
                        const next = [...selectedRoleIds];
                        next[optionalIdx] = r.id;
                        setSelectedRoleIds(next);
                      }}
                      className={`rounded-2xl border p-2 flex flex-col items-center text-center transition ${
                        isSelected
                          ? 'bg-[#FFFDF7] border-[#2F6F73] ring-2 ring-[#2F6F73]/25 shadow-sm'
                          : 'bg-[#F7F1E1]/55 border-[#1F2D3D]/15 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <CharacterIllustration roleId={r.id} roleName={r.name} size="sm" className="mb-1" />
                      <span className="text-[11px] font-extrabold text-[#1F2D3D] leading-tight truncate w-full">
                        {r.name}
                      </span>
                      <span className="text-[10px] font-bold text-[#B84A39]">
                        {r.id === 'police' || r.id === 'thief' ? '±100' : `${r.points}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Role Helper (Manglish -> Malayalam) */}
            {isHost && (
              <div className="pt-2 border-t border-dashed border-[#1F2D3D]/15 space-y-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/60">
                  Add Custom Character (Manglish &rarr; Malayalam)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manglishInput}
                    disabled={isCountdownLocked}
                    onChange={(e) => setManglishInput(e.target.value)}
                    placeholder="e.g. rajavu, manthri..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs text-[#1F2D3D]"
                  />
                  <input
                    type="number"
                    min={0}
                    step={50}
                    disabled={isCountdownLocked}
                    value={customPoints}
                    onChange={(e) => setCustomPoints(Number(e.target.value))}
                    className="w-20 px-2.5 py-1.5 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs text-[#1F2D3D]"
                  />
                  <button
                    type="button"
                    disabled={!manglishInput.trim() || isCountdownLocked}
                    onClick={() => {
                      const ml = malayalamSuggestion || manglishInput.trim();
                      const id = `custom-${Date.now()}`;
                      const nextCustom = { id, name: ml, ml, points: customPoints };
                      setCustomRoles((prev) => [...prev, nextCustom]);
                      const optionalIdx = selectedRoleIds.findIndex((rid) => rid !== 'police' && rid !== 'thief');
                      if (optionalIdx !== -1) {
                        const next = [...selectedRoleIds];
                        next[optionalIdx] = id;
                        setSelectedRoleIds(next);
                      }
                      setManglishInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#2F6F73] text-white text-xs font-bold disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2 justify-end pt-2 border-t border-[#1F2D3D]/10">
              <button
                type="button"
                onClick={() => setShowConfigureModal(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F7F1E1] text-xs font-bold text-[#1F2D3D]"
              >
                Close
              </button>
              {isHost && (
                <button
                  type="button"
                  disabled={loadingAction === 'config' || isCountdownLocked}
                  onClick={() => void handleSaveHostConfig(selectedRoleIds, cycles, maxPlayersInput)}
                  className="px-5 py-2.5 rounded-xl bg-[#1F2D3D] text-[#F7F1E1] text-xs font-extrabold disabled:opacity-50"
                >
                  {loadingAction === 'config' ? 'Saving...' : 'Save Settings'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Independent Sound Settings Modal */}
      {showSoundModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF7] rounded-3xl border-2 border-[#1F2D3D]/20 p-5 shadow-2xl space-y-4 animate-page">
            <div className="flex items-center justify-between border-b border-[#1F2D3D]/15 pb-2.5">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#2F6F73]" />
                <h3 className="font-bold text-sm text-[#1F2D3D]">Sound Settings</h3>
              </div>
              <button type="button" onClick={() => setShowSoundModal(false)}>
                <X className="w-4 h-4 text-[#1F2D3D]" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between font-bold text-[#1F2D3D] mb-1">
                  <span>Voice Volume</span>
                  <span>{soundSettings.voiceVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={soundSettings.voiceVolume}
                  onChange={(e) =>
                    setSoundSettings((prev) => ({ ...prev, voiceVolume: Number(e.target.value) }))
                  }
                  className="w-full accent-[#2F6F73]"
                />
              </div>

              <label className="flex items-center justify-between py-1 font-bold text-[#1F2D3D] cursor-pointer">
                <span>Game Sound Effects</span>
                <input
                  type="checkbox"
                  checked={soundSettings.gameSfx}
                  onChange={(e) =>
                    setSoundSettings((prev) => ({ ...prev, gameSfx: e.target.checked }))
                  }
                  className="accent-[#2F6F73] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between py-1 font-bold text-[#1F2D3D] cursor-pointer">
                <span>Paper Sounds</span>
                <input
                  type="checkbox"
                  checked={soundSettings.paperSounds}
                  onChange={(e) =>
                    setSoundSettings((prev) => ({ ...prev, paperSounds: e.target.checked }))
                  }
                  className="accent-[#2F6F73] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between py-1 font-bold text-[#1F2D3D] cursor-pointer">
                <span>Notification Sounds</span>
                <input
                  type="checkbox"
                  checked={soundSettings.notificationSounds}
                  onChange={(e) =>
                    setSoundSettings((prev) => ({ ...prev, notificationSounds: e.target.checked }))
                  }
                  className="accent-[#2F6F73] w-4 h-4"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Close Room & Exit Confirmation Modal */}
      {showCloseRoomModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF7] rounded-3xl border-2 border-[#B84A39]/40 p-5 shadow-2xl space-y-4 animate-page">
            <h3 className="font-bold text-base text-[#B84A39]">Close Room &amp; Exit?</h3>
            <p className="text-xs text-[#1F2D3D]/75 leading-relaxed">
              This will permanently close the room, disconnect voice chat, and remove all players to the Home page. Nobody will be able to rejoin this room.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCloseRoomModal(false)}
                className="px-4 py-2 rounded-xl bg-[#F7F1E1] text-xs font-bold text-[#1F2D3D]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loadingAction === 'close_room'}
                onClick={() => void handleCloseRoom()}
                className="px-4 py-2 rounded-xl bg-[#B84A39] text-white text-xs font-extrabold disabled:opacity-50"
              >
                {loadingAction === 'close_room' ? 'Closing...' : 'Confirm Close Room'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Host & Leave Modal */}
      {showTransferHostModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF7] rounded-3xl border-2 border-[#2F6F73]/40 p-5 shadow-2xl space-y-4 animate-page">
            <h3 className="font-bold text-base text-[#1F2D3D]">Transfer Host &amp; Leave</h3>
            <p className="text-xs text-[#1F2D3D]/70">
              Select a player to receive Host privileges. The room will stay open for everyone else.
            </p>
            <select
              value={transferTargetId}
              onChange={(e) => setTransferTargetId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/20 text-xs font-bold text-[#1F2D3D]"
            >
              {activeMembers
                .filter((m) => m.id !== me?.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
            </select>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowTransferHostModal(false)}
                className="px-4 py-2 rounded-xl bg-[#F7F1E1] text-xs font-bold text-[#1F2D3D]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!transferTargetId || loadingAction === 'transfer_host'}
                onClick={() => void handleTransferHost()}
                className="px-4 py-2 rounded-xl bg-[#2F6F73] text-white text-xs font-extrabold disabled:opacity-50"
              >
                {loadingAction === 'transfer_host' ? 'Transferring...' : 'Transfer & Leave'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kick Player with Reason Modal */}
      {kickTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF7] rounded-3xl border-2 border-[#B84A39]/40 p-5 shadow-2xl space-y-3.5 animate-page">
            <h3 className="font-bold text-base text-[#B84A39]">Kick {kickTarget.name}?</h3>
            <p className="text-xs text-[#1F2D3D]/70">
              Provide a reason. Their previously earned scores and history will be preserved.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {['AFK / Inactive', 'Disruptive behavior', 'Wrong room', 'Requested by player'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setKickReason(preset)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                    kickReason === preset
                      ? 'bg-[#1F2D3D] text-white border-[#1F2D3D]'
                      : 'bg-[#F7F1E1] text-[#1F2D3D] border-[#1F2D3D]/15'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={kickReason}
              onChange={(e) => setKickReason(e.target.value)}
              placeholder="Custom reason..."
              maxLength={120}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/20 text-xs text-[#1F2D3D]"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setKickTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#F7F1E1] text-xs font-bold text-[#1F2D3D]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!kickReason.trim() || loadingAction === 'kick_member'}
                onClick={() => void handleConfirmKick()}
                className="px-4 py-2 rounded-xl bg-[#B84A39] text-white text-xs font-extrabold disabled:opacity-50"
              >
                {loadingAction === 'kick_member' ? 'Removing...' : 'Confirm Kick'}
              </button>
            </div>
          </div>
        </div>
      )}

      {achievementToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-sm rounded-2xl bg-[#FFFDF7] border-2 border-[#C9972C] shadow-2xl p-3.5 flex items-center gap-3 animate-page">
          <AchievementArtwork achievementId={achievementToast.id} unlocked size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#B84A39]">
              Achievement Unlocked
            </div>
            <div className="text-sm font-extrabold text-[#1F2D3D] truncate">
              {achievementToast.name}
            </div>
            <div className="text-xs text-[#7A828C] truncate">{achievementToast.description}</div>
          </div>
          <button
            type="button"
            onClick={() => setAchievementToast(null)}
            className="text-[#7A828C] hover:text-[#1F2D3D]"
            aria-label="Dismiss achievement notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <MyRecordsModal open={recordsOpen} onClose={() => setRecordsOpen(false)} />
    </div>
  );
}
