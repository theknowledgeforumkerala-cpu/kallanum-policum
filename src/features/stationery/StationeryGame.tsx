// @ts-nocheck
import React, { useState, useEffect } from 'react';
import {
  Plus, Minus, Copy, Check, Mic, MicOff,
  Volume2, VolumeX, Shield, Crown, ChevronRight, BookOpen,
  CheckCircle2, XCircle, Clock, RotateCcw, Lock, Share2, QrCode, Trophy,
  Play, ArrowRight, Sparkles
} from 'lucide-react';
import { MobileCommsDock } from '@/features/comms/MobileCommsDock';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';

// ============================================================================
// 1. WEB AUDIO API SOUND SYNTHESIZER (Tactile paper & fountain pen sounds)
// ============================================================================
class StationeryAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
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
    this.burst(0.14, 2100, 0.15);
    setTimeout(() => this.burst(0.11, 1500, 0.11), 150);
  }

  playShake() {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.burst(0.085, 2400 + Math.random() * 700, 0.1), i * 105);
    }
  }

  playDrop() {
    this.burst(0.08, 650, 0.16, 'lowpass');
    setTimeout(() => this.burst(0.06, 950, 0.12, 'lowpass'), 65);
    setTimeout(() => this.burst(0.09, 1300, 0.09, 'bandpass'), 135);
  }

  playPick() {
    this.burst(0.09, 2700, 0.12);
  }

  playPen() {
    this.burst(0.055, 3900, 0.045, 'highpass');
  }

  playChime(ok = true) {
    if (!this.enabled) return;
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
}

const audio = new StationeryAudio();

// ============================================================================
// 2. DATA, ROLES, MANGLISH SUGGESTIONS & INITIAL PLAYERS
// ============================================================================
const ROLE_LIBRARY = [
  { id: 'police', name: 'Police', ml: 'പോലീസ്', points: 100, icon: 'PL', color: '#1F2D3D', mandatory: true },
  { id: 'thief', name: 'Thief', ml: 'കള്ളൻ', points: 0, icon: 'TH', color: '#B84A39', mandatory: true },
  { id: 'king', name: 'King', ml: 'രാജാവ്', points: 1000, icon: 'KG', color: '#C9972C', mandatory: false },
  { id: 'queen', name: 'Queen', ml: 'റാണി', points: 800, icon: 'QN', color: '#B84A39', mandatory: false },
  { id: 'minister', name: 'Minister', ml: 'മന്ത്രി', points: 500, icon: 'MN', color: '#2F6F73', mandatory: false },
  { id: 'soldier', name: 'Soldier', ml: 'പട്ടാളം', points: 300, icon: 'SL', color: '#1F2D3D', mandatory: false },
  { id: 'guard', name: 'Guard', ml: 'കാവൽക്കാരൻ', points: 250, icon: 'GD', color: '#5A6570', mandatory: false },
  { id: 'detective', name: 'Detective', ml: 'ഡിറ്റക്ടീവ്', points: 400, icon: 'DT', color: '#2F6F73', mandatory: false },
  { id: 'teacher', name: 'Teacher', ml: 'മാഷ്', points: 350, icon: 'TC', color: '#2F6F73', mandatory: false },
  { id: 'merchant', name: 'Merchant', ml: 'വ്യാപാരി', points: 200, icon: 'MR', color: '#C9972C', mandatory: false },
  { id: 'farmer', name: 'Farmer', ml: 'കർഷകൻ', points: 150, icon: 'FM', color: '#4A6741', mandatory: false },
  { id: 'prince', name: 'Prince', ml: 'രാജകുമാരൻ', points: 600, icon: 'PR', color: '#C9972C', mandatory: false },
  { id: 'poet', name: 'Poet', ml: 'കവി', points: 180, icon: 'PT', color: '#1F2D3D', mandatory: false },
  { id: 'doctor', name: 'Doctor', ml: 'വൈദ്യൻ', points: 450, icon: 'DR', color: '#2F6F73', mandatory: false },
  { id: 'sage', name: 'Sage', ml: 'മുനി', points: 420, icon: 'SG', color: '#2F6F73', mandatory: false },
  { id: 'baker', name: 'Baker', ml: 'അപ്പക്കാരൻ', points: 120, icon: 'BK', color: '#B84A39', mandatory: false },
];

const MANGLISH_MAP = {
  rajavu: 'രാജാവ്',
  rani: 'റാണി',
  manthri: 'മന്ത്രി',
  kallan: 'കള്ളൻ',
  police: 'പോലീസ്',
  mash: 'മാഷ്',
  pattalam: 'പട്ടാളം',
  vaidyan: 'വൈദ്യൻ',
  kavi: 'കവി',
  muni: 'മുനി',
};

const INITIAL_PLAYERS = [
  { id: 'p1', name: 'Muhammed', avatar: 'MU', isHost: true, isMe: true, mic: true, score: 0 },
  { id: 'p2', name: 'Nihal', avatar: 'NI', isHost: false, isMe: false, mic: true, score: 0 },
  { id: 'p3', name: 'Ameen', avatar: 'AM', isHost: false, isMe: false, mic: false, score: 0 },
  { id: 'p4', name: 'Salman', avatar: 'SA', isHost: false, isMe: false, mic: true, score: 0 },
];

const EXTRA_NAMES = [
  { name: 'Fathima', avatar: 'FA' },
  { name: 'Rashid', avatar: 'RA' },
  { name: 'Zainab', avatar: 'ZA' },
  { name: 'Anas', avatar: 'AN' },
  { name: 'Ayesha', avatar: 'AY' },
  { name: 'Farhan', avatar: 'FH' },
  { name: 'Sana', avatar: 'SN' },
  { name: 'Bilal', avatar: 'BI' },
  { name: 'Hiba', avatar: 'HI' },
  { name: 'Riyan', avatar: 'RI' },
  { name: 'Noora', avatar: 'NO' },
];

// ============================================================================
// 3. GLOBAL VINTAGE STATIONERY STYLES
// ============================================================================
const StationeryStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Noto+Sans+Malayalam:wght@500;700&family=Patrick+Hand&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

    .font-ui { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
    .font-hand { font-family: 'Caveat', 'Patrick Hand', cursive; }
    .font-note { font-family: 'Patrick Hand', 'Caveat', cursive; }
    .font-ml { font-family: 'Noto Sans Malayalam', sans-serif; }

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
      0% { transform: translateY(20px); opacity: 0; }
      100% { transform: translateY(0); opacity: 1; }
    }
    .animate-page { animation: slideUpPage 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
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

// ============================================================================
// 4. MAIN RESPONSIVE APP COMPONENT (PC + MOBILE)
// ============================================================================
export default function App() {
  // Exact 6-Page Flow:
  // 1: 'lobby' | 2: 'gameplay' | 3: 'picking' | 4: 'popup' | 5: 'reveal' | 6: 'ledger'
  const [page, setPage] = useState('home');
  const [soundOn, setSoundOn] = useState(true);
  const [copied, setCopied] = useState(false);

  // Page 1: Room Setup & Lobby
  const roomCode = 'KP-4821';
  const [roomName] = useState('Tharavadu Night');
  const [players, setPlayers] = useState(INITIAL_PLAYERS);
  const [cycles, setCycles] = useState(2);
  const [playAsPoliceDemo, setPlayAsPoliceDemo] = useState(true);
  const [selectedRoles, setSelectedRoles] = useState(['police', 'thief', 'king', 'minister']);
  const [readyMap, setReadyMap] = useState({ p1: false, p2: true, p3: true, p4: true });
  const [countdown, setCountdown] = useState(null);
  const [locked, setLocked] = useState(false);
  const [manglishInput, setManglishInput] = useState('');

  // Round & Turn tracking
  const [roundNumber, setRoundNumber] = useState(1);
  const [turnIndex, setTurnIndex] = useState(0);
  const activeTurnPlayer = players[turnIndex % players.length] || players[0];
  const totalRounds = players.length * cycles;
  const currentCycle = Math.floor((roundNumber - 1) / players.length) + 1;

  // Page 2: Close -> Shake -> Drop
  const [actionStep, setActionStep] = useState('close');
  const [isAnimating, setIsAnimating] = useState(false);

  // Page 3: Slips & Picking
  const [slips, setSlips] = useState([]);
  const [pickedCount, setPickedCount] = useState(0);
  const [iHavePicked, setIHavePicked] = useState(false);

  // Page 4: Main Popup & Police Guess
  const [mySlipOpen, setMySlipOpen] = useState(false);
  const [showGuessSelector, setShowGuessSelector] = useState(false);
  const [suspectedId, setSuspectedId] = useState(null);
  const [confirmedSuspectId, setConfirmedSuspectId] = useState(null);

  // Page 5: Public Reveal
  const [revealedMap, setRevealedMap] = useState({});
  const [allRevealed, setAllRevealed] = useState(false);
  const [revealAutoTimer, setRevealAutoTimer] = useState(null);

  // Page 6: Handwritten Score Ledger & History
  const [roundEntries, setRoundEntries] = useState([]);
  const [roundHistory, setRoundHistory] = useState([]);
  const [penColIdx, setPenColIdx] = useState(0);
  const [autoAdvanceLedger, setAutoAdvanceLedger] = useState(false);
  const [ledgerCountdown, setLedgerCountdown] = useState(6);
  const [mobileLedgerTab, setMobileLedgerTab] = useState('round'); // 'round' | 'leaderboard'

  useEffect(() => {
    audio.enabled = soundOn;
  }, [soundOn]);

  useEffect(() => {
    if (selectedRoles.length < players.length) {
      const extras = ROLE_LIBRARY.map((r) => r.id).filter((id) => !selectedRoles.includes(id));
      setSelectedRoles((prev) => [...prev, ...extras.slice(0, players.length - prev.length)]);
    } else if (selectedRoles.length > players.length) {
      const keep = ['police', 'thief'];
      const others = selectedRoles.filter((id) => !keep.includes(id)).slice(0, Math.max(0, players.length - 2));
      setSelectedRoles([...keep, ...others]);
    }
  }, [players.length]);

  useEffect(() => {
    if (page !== 'lobby' || countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      setRoundHistory([]);
      startFreshRound(1, 0);
      setPage('gameplay');
      return;
    }
    if (countdown === 4 && !locked) {
      setLocked(true);
      audio.playChime(true);
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [page, countdown, locked]);

  useEffect(() => {
    if (page !== 'reveal' || !allRevealed) return;
    if (revealAutoTimer === null) {
      setRevealAutoTimer(3);
      return;
    }
    if (revealAutoTimer <= 0) {
      enterScoreLedger();
      return;
    }
    const t = setTimeout(() => setRevealAutoTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [page, allRevealed, revealAutoTimer]);

  useEffect(() => {
    if (page !== 'ledger' || players.length === 0) return;
    if (penColIdx >= players.length) return;
    const t = setTimeout(() => {
      audio.playPen();
      setPenColIdx((i) => i + 1);
    }, 520);
    return () => clearTimeout(t);
  }, [page, players.length, penColIdx]);

  useEffect(() => {
    if (page !== 'ledger' || !autoAdvanceLedger || penColIdx < players.length) return;
    if (ledgerCountdown <= 0) {
      handleStartNextRound();
      return;
    }
    const t = setTimeout(() => setLedgerCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [page, autoAdvanceLedger, penColIdx, ledgerCountdown, players.length]);

  const startFreshRound = (rNum, tIdx) => {
    setRoundNumber(rNum);
    setTurnIndex(tIdx);
    setActionStep('close');
    setIsAnimating(false);
    setSlips([]);
    setPickedCount(0);
    setIHavePicked(false);
    setMySlipOpen(false);
    setShowGuessSelector(false);
    setSuspectedId(null);
    setConfirmedSuspectId(null);
    setRevealedMap({});
    setAllRevealed(false);
    setRevealAutoTimer(null);
    setRoundEntries([]);
    setPenColIdx(0);
    setLedgerCountdown(6);
  };

  const buildShuffledSlips = () => {
    const activeRoleIds = selectedRoles.slice(0, players.length);
    const shuffled = [...activeRoleIds].sort(() => Math.random() - 0.5);
    const cols = Math.min(4, Math.ceil(Math.sqrt(players.length)));
    const rows = Math.ceil(players.length / cols);
    return shuffled.map((roleId, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        id: `slip-${i}`,
        roleId,
        pickedBy: null,
        x: 18 + (col * 64) / Math.max(1, cols - 1) + (Math.random() * 6 - 3),
        y: 22 + (row * 56) / Math.max(1, rows - 1) + (Math.random() * 6 - 3),
        rot: Math.floor(Math.random() * 44 - 22),
      };
    });
  };

  const addMockPlayer = () => {
    if (locked || players.length >= 15) return;
    const nextIdx = players.length - 4;
    const template = EXTRA_NAMES[nextIdx % EXTRA_NAMES.length];
    const id = `p${players.length + 1}`;
    setPlayers((prev) => [
      ...prev,
      { id, name: template.name, avatar: template.avatar, isHost: false, isMe: false, mic: true, score: 0 },
    ]);
    setReadyMap((prev) => ({ ...prev, [id]: true }));
  };

  const removeMockPlayer = () => {
    if (locked || players.length <= 4) return;
    const removed = players[players.length - 1];
    setPlayers((prev) => prev.slice(0, -1));
    setReadyMap((prev) => {
      const copy = { ...prev };
      delete copy[removed.id];
      return copy;
    });
  };

  const handleCopyCode = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handlePressReady = () => {
    setReadyMap((prev) => ({ ...prev, p1: true }));
    setCountdown(8);
    setLocked(false);
    audio.playChime(true);
  };

  const handlePressNotReady = () => {
    if (locked) return;
    setCountdown(null);
    setReadyMap((prev) => ({ ...prev, p1: false }));
  };

  const handleCloseSlips = () => {
    if (isAnimating) return;
    setIsAnimating(true);
    audio.playClose();
    setTimeout(() => {
      setIsAnimating(false);
      setActionStep('shake');
    }, 850);
  };

  const handleShakeSlips = () => {
    if (isAnimating) return;
    setIsAnimating(true);
    audio.playShake();
    setTimeout(() => {
      setIsAnimating(false);
      setActionStep('drop');
    }, 1000);
  };

  const handleDropSlips = () => {
    if (isAnimating) return;
    setIsAnimating(true);
    audio.playDrop();
    setSlips(buildShuffledSlips());
    setTimeout(() => {
      setIsAnimating(false);
      setPage('picking');
    }, 850);
  };

  const handlePickSlip = (slipId) => {
    if (iHavePicked) return;
    audio.playPick();
    setIHavePicked(true);

    let updated = slips.map((s) => ({ ...s }));
    const chosenIdx = updated.findIndex((s) => s.id === slipId);
    if (playAsPoliceDemo) {
      const policeIdx = updated.findIndex((s) => s.roleId === 'police');
      if (policeIdx !== -1 && policeIdx !== chosenIdx) {
        const tmp = updated[chosenIdx].roleId;
        updated[chosenIdx].roleId = updated[policeIdx].roleId;
        updated[policeIdx].roleId = tmp;
      }
    }
    updated[chosenIdx].pickedBy = 'p1';
    setSlips(updated);
    setPickedCount(1);

    const otherPlayers = players.filter((p) => p.id !== 'p1');
    const availableSlipIndices = updated
      .map((s, idx) => (s.pickedBy ? -1 : idx))
      .filter((idx) => idx !== -1);

    otherPlayers.forEach((op, i) => {
      setTimeout(() => {
        setSlips((prev) => {
          const copy = prev.map((x) => ({ ...x }));
          const targetIdx = availableSlipIndices[i];
          if (targetIdx !== undefined && !copy[targetIdx].pickedBy) {
            copy[targetIdx].pickedBy = op.id;
          }
          return copy;
        });
        audio.playPick();
        setPickedCount(i + 2);
        if (i === otherPlayers.length - 1) {
          setTimeout(() => setPage('popup'), 550);
        }
      }, 360 * (i + 1));
    });
  };

  const mySlip = slips.find((s) => s.pickedBy === 'p1');
  const myRole = ROLE_LIBRARY.find((r) => r.id === mySlip?.roleId);
  const policeSlip = slips.find((s) => s.roleId === 'police');
  const thiefSlip = slips.find((s) => s.roleId === 'thief');
  const isMePolice = myRole?.id === 'police';
  const confirmedSuspectPlayer = players.find((p) => p.id === confirmedSuspectId);
  const isGuessCorrect = confirmedSuspectId && confirmedSuspectId === thiefSlip?.pickedBy;

  const handleConfirmThief = () => {
    if (!suspectedId) return;
    audio.playChime(true);
    setConfirmedSuspectId(suspectedId);
    setShowGuessSelector(false);
    setTimeout(() => setPage('reveal'), 1500);
  };

  const handleSimulatePoliceConfirm = () => {
    const candidates = players.filter((p) => p.id !== policeSlip?.pickedBy);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || players[1];
    audio.playChime(true);
    setConfirmedSuspectId(chosen.id);
    setTimeout(() => setPage('reveal'), 1500);
  };

  const handleRevealMyPaper = () => {
    if (revealedMap.p1) return;
    audio.playPick();
    setRevealedMap((prev) => ({ ...prev, p1: true }));

    const others = players.filter((p) => p.id !== 'p1');
    others.forEach((op, idx) => {
      setTimeout(() => {
        audio.playPick();
        setRevealedMap((prev) => ({ ...prev, [op.id]: true }));
        if (idx === others.length - 1) {
          setAllRevealed(true);
          audio.playChime(confirmedSuspectId === thiefSlip?.pickedBy);
        }
      }, 340 * (idx + 1));
    });
  };

  const enterScoreLedger = () => {
    const correct = confirmedSuspectId === thiefSlip?.pickedBy;
    const entries = players.map((p) => {
      const sl = slips.find((s) => s.pickedBy === p.id);
      const role = ROLE_LIBRARY.find((r) => r.id === sl?.roleId) || { id: 'custom', name: 'Citizen', icon: 'CT', points: 0 };
      let earned = role.points;
      if (role.id === 'police') earned = correct ? 100 : 0;
      if (role.id === 'thief') earned = correct ? 0 : 100;
      return {
        playerId: p.id,
        name: p.name,
        avatar: p.avatar,
        roleName: role.name,
        roleIcon: role.icon,
        earned,
        total: p.score + earned,
      };
    });

    const roundScoresMap = Object.fromEntries(entries.map((e) => [e.playerId, e.earned]));
    setPlayers((prev) =>
      prev.map((p) => {
        const e = entries.find((x) => x.playerId === p.id);
        return e ? { ...p, score: e.total } : p;
      })
    );
    setRoundHistory((prev) => [
      ...prev,
      {
        round: roundNumber,
        cycle: currentCycle,
        verdict: correct ? 'Police Caught Thief' : 'Thief Escaped',
        scores: roundScoresMap,
      },
    ]);
    setRoundEntries(entries);
    setPenColIdx(0);
    setLedgerCountdown(6);
    setPage('ledger');
  };

  const handleStartNextRound = () => {
    const nextRound = roundNumber >= totalRounds ? 1 : roundNumber + 1;
    const nextTurn = (turnIndex + 1) % players.length;
    startFreshRound(nextRound, nextTurn);
    setPage('gameplay');
  };

  const malayalamSuggestion = MANGLISH_MAP[manglishInput.trim().toLowerCase()] || '';
  const leaderboard = [...players].sort((a, b) => b.score - a.score);

  // ============================================================================
  // 5. PAGE RENDERERS (RESPONSIVE: MOBILE PORTRAIT + PC WIDESCREEN)
  // ============================================================================

  // --- PAGE 0: HOME LANDING SCREEN (Matching Vintage Paper Chits Layout) ---
  const renderHome = () => (
    <div className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 lg:py-10 flex flex-col justify-between animate-page">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 shadow-sm">
          <span className="w-7 h-7 rounded-full bg-[#2F6F73] text-white text-xs font-extrabold flex items-center justify-center">
            M
          </span>
          <div className="leading-tight">
            <div className="text-xs font-extrabold text-[#1F2D3D]">Muhammed</div>
            <div className="text-[10px] text-[#1F2D3D]/55 font-semibold">Profile &bull; 12 Wins</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSoundOn((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 text-xs font-bold text-[#1F2D3D] shadow-sm hover:bg-[#F7F1E1] transition"
        >
          {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#B84A39]" />}
          {soundOn ? 'Sound On' : 'Sound Off'}
        </button>
      </div>

      {/* Hero Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-auto">
        <div className="lg:col-span-6 text-center lg:text-left">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C9972C]/15 border border-[#C9972C]/35 text-[10px] font-extrabold tracking-widest uppercase text-[#1F2D3D] mb-4">
            <Sparkles className="w-3 h-3 text-[#C9972C]" /> THE NOSTALGIA PARTY GAME
          </span>
          <h2 className="font-hand text-5xl sm:text-6xl font-bold leading-[0.95] text-[#1F2D3D]">
            Kallanum
            <span className="block text-[#B84A39]">Policum</span>
          </h2>
          <p className="mt-4 text-sm text-[#1F2D3D]/70 max-w-md mx-auto lg:mx-0 leading-relaxed">
            Fold the paper chits, shake them up, drop them on the table, catch the thief, and keep score in the old ruled notebook.
          </p>

          {/* 3 Fanned Illustrated Character Chits */}
          <div className="mt-8 flex items-center justify-center lg:justify-start">
            <div className="relative flex items-center justify-center">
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

        <div className="lg:col-span-6 space-y-3 max-w-md w-full mx-auto">
          <button
            type="button"
            onClick={() => setPage('lobby')}
            className="w-full py-4 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-base tracking-wide shadow-lg hover:bg-[#2a3b4f] active:scale-[0.98] transition flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4 fill-current" /> Create Room
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPage('lobby')}
              className="py-3.5 rounded-2xl bg-[#2F6F73] text-white font-extrabold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition"
            >
              Join Room
            </button>
            <button
              type="button"
              onClick={() => setPage('lobby')}
              className="py-3.5 rounded-2xl bg-[#B84A39] text-white font-extrabold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition"
            >
              Family Room
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPage('lobby')}
            className="w-full text-left rounded-2xl bg-[#FFFDF7] border border-dashed border-[#1F2D3D]/25 p-4 flex items-center justify-between hover:border-[#2F6F73] transition"
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#2F6F73]">
                RECENT ROOM
              </div>
              <div className="font-hand text-xl font-bold text-[#1F2D3D]">
                Family Night &bull; {roomCode}
              </div>
              <div className="text-[11px] text-[#1F2D3D]/60">
                {players.length} players ready &bull; Tap to rejoin
              </div>
            </div>
            <span className="w-9 h-9 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 flex items-center justify-center text-[#1F2D3D]">
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] text-[#1F2D3D]/45 mt-6">
        Designed for one-handed mobile play &amp; widescreen desktop
      </p>
    </div>
  );

  // --- PAGE 1: ROOM SETUP & LOBBY ---
  const renderLobby = () => (
    <div className="flex-1 w-full max-w-6xl mx-auto p-4 lg:p-6 animate-page">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (PC): Room Code, QR, Settings & Manglish Role Helper */}
        <div className="lg:col-span-5 space-y-4">
          {/* Mobile Title Header (hidden on PC since top bar shows it) */}
          <div className="text-center lg:hidden mb-2">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#2F6F73]/12 text-[#2F6F73] text-[10px] font-bold uppercase tracking-widest">
              The Nostalgia Party Game
            </span>
            <h1 className="text-2xl font-extrabold text-[#1F2D3D] tracking-tight mt-1">
              KALLANUM <span className="text-[#B84A39]">POLICUM</span>
            </h1>
          </div>

          {/* Room Code & QR Card */}
          <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="hidden sm:flex w-14 h-14 rounded-xl bg-[#F7F1E1] border border-dashed border-[#1F2D3D]/25 items-center justify-center text-[#1F2D3D]/60 shrink-0">
                <QrCode className="w-8 h-8" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/55">
                  Room Setup • {roomName}
                </div>
                <div className="font-hand text-3xl font-bold tracking-widest text-[#1F2D3D] leading-tight">
                  {roomCode}
                </div>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-1.5">
              <button
                onClick={handleCopyCode}
                className="px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/20 text-xs font-bold text-[#1F2D3D] flex items-center gap-1.5 hover:bg-[#EFE7D3] active:scale-95 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#2F6F73]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button className="hidden sm:flex px-3 py-2 rounded-xl bg-[#2F6F73]/10 border border-[#2F6F73]/25 text-xs font-bold text-[#2F6F73] items-center gap-1.5 hover:bg-[#2F6F73]/20 transition">
                <Share2 className="w-3.5 h-3.5" /> Invite
              </button>
            </div>
          </div>

          {/* Host Controls & Role Validation */}
          <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1F2D3D]">Players (4–15)</span>
              <div className="flex items-center gap-2">
                <button
                  disabled={locked || players.length <= 4}
                  onClick={removeMockPlayer}
                  className="w-8 h-8 rounded-lg bg-[#F7F1E1] border border-[#1F2D3D]/20 flex items-center justify-center hover:bg-[#EFE7D3] disabled:opacity-35"
                >
                  <Minus className="w-3.5 h-3.5 text-[#1F2D3D]" />
                </button>
                <span className="text-sm font-extrabold text-[#B84A39] w-6 text-center">{players.length}</span>
                <button
                  disabled={locked || players.length >= 15}
                  onClick={addMockPlayer}
                  className="w-8 h-8 rounded-lg bg-[#F7F1E1] border border-[#1F2D3D]/20 flex items-center justify-center hover:bg-[#EFE7D3] disabled:opacity-35"
                >
                  <Plus className="w-3.5 h-3.5 text-[#1F2D3D]" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1F2D3D]">Cycles</span>
              <div className="flex gap-1.5">
                {[1, 2, 3].map((c) => (
                  <button
                    key={c}
                    onClick={() => setCycles(c)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                      cycles === c
                        ? 'bg-[#1F2D3D] text-[#F7F1E1] border-[#1F2D3D]'
                        : 'bg-[#F7F1E1] text-[#1F2D3D] border-[#1F2D3D]/15 hover:bg-[#EFE7D3]'
                    }`}
                  >
                    {c} ({c * players.length} rds)
                  </button>
                ))}
              </div>
            </div>

            {/* Character Selection Library Cards */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/55">
                  Character Library ({selectedRoles.length}/{players.length} Active)
                </span>
                <span className="text-[10px] font-semibold text-[#2F6F73]">Tap to swap roles</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[240px] overflow-y-auto pr-1">
                {ROLE_LIBRARY.map((r) => {
                  const isSelected = selectedRoles.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={locked || r.mandatory}
                      onClick={() => {
                        if (locked || r.mandatory) return;
                        setSelectedRoles((prev) => {
                          if (prev.includes(r.id)) return prev;
                          const optionalIdx = prev.findIndex((id) => id !== 'police' && id !== 'thief');
                          if (optionalIdx === -1) return prev;
                          const next = [...prev];
                          next[optionalIdx] = r.id;
                          return next;
                        });
                      }}
                      className={`rounded-2xl border p-2 flex flex-col items-center text-center transition ${
                        isSelected
                          ? 'bg-[#FFFDF7] border-[#2F6F73] ring-2 ring-[#2F6F73]/25 shadow-sm'
                          : 'bg-[#F7F1E1]/55 border-[#1F2D3D]/15 opacity-75 hover:opacity-100'
                      } ${r.mandatory ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <CharacterIllustration roleId={r.id} roleName={r.name} size="md" className="mb-1" />
                      <span className="text-[11px] font-extrabold text-[#1F2D3D] leading-tight truncate w-full">
                        {r.name}
                      </span>
                      <span className="text-[10px] font-bold text-[#B84A39]">
                        {r.id === 'police' || r.id === 'thief' ? '±100 pts' : `${r.points} pts`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Role Chips */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/55 mb-1.5">
                Validated Slips ({selectedRoles.length} unique)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedRoles.map((rid) => {
                  const r = ROLE_LIBRARY.find((x) => x.id === rid);
                  return (
                    <span
                      key={rid}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[#1F2D3D]"
                    >
                      <CharacterIllustration roleId={r?.id} roleName={r?.name} size="xs" /> {r?.name}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Manglish to Malayalam Suggestion Input */}
            <div className="pt-2 border-t border-dashed border-[#1F2D3D]/15">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/55 mb-1">
                Custom Role Helper (Manglish → Malayalam)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manglishInput}
                  onChange={(e) => setManglishInput(e.target.value)}
                  placeholder="Try: rajavu, manthri, mash..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/15 text-xs text-[#1F2D3D] focus:outline-none focus:ring-2 focus:ring-[#2F6F73]/40"
                />
                {malayalamSuggestion && (
                  <span className="font-ml text-xs font-bold px-2.5 py-1.5 rounded-xl bg-[#2F6F73]/12 text-[#2F6F73]">
                    {malayalamSuggestion}
                  </span>
                )}
              </div>
            </div>

            {/* Demo Toggle */}
            <label className="flex items-center justify-between pt-2 border-t border-dashed border-[#1F2D3D]/15 cursor-pointer lg:hidden">
              <span className="text-xs font-bold text-[#2F6F73] flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" /> Play as Police (Demo)
              </span>
              <input
                type="checkbox"
                checked={playAsPoliceDemo}
                onChange={(e) => setPlayAsPoliceDemo(e.target.checked)}
                className="w-4 h-4 accent-[#2F6F73]"
              />
            </label>
          </div>
        </div>

        {/* RIGHT COLUMN (PC): Live Player Grid & Ready Countdown */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#1F2D3D]">
                Joining Area ({players.length} Players)
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#2F6F73]/12 text-[#2F6F73] text-[10px] font-bold">
                Audio-Only Voice (1–15)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-2.5 max-h-[300px] lg:max-h-[380px] overflow-y-auto pr-1">
              {players.map((p) => {
                const isReady = readyMap[p.id];
                return (
                  <div
                    key={p.id}
                    className="bg-[#F7F1E1]/65 border border-[#1F2D3D]/15 rounded-xl p-2.5 flex items-center gap-2.5 relative hover:border-[#2F6F73]/50 transition"
                  >
                    {p.isHost && <Crown className="w-3.5 h-3.5 text-[#C9972C] absolute top-2 right-2" />}
                    <div className="w-10 h-10 rounded-full bg-[#FFFDF7] border border-[#1F2D3D]/15 flex items-center justify-center text-xs font-extrabold shrink-0">
                      {p.avatar}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#1F2D3D] truncate">{p.name}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`text-[9px] font-bold ${isReady ? 'text-[#2F6F73]' : 'text-[#C9972C]'}`}>
                          {isReady ? 'READY' : 'WAITING'}
                        </span>
                        {p.mic ? <Mic className="w-3 h-3 text-[#1F2D3D]/55" /> : <MicOff className="w-3 h-3 text-[#B84A39]" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Countdown & Primary Action */}
          <div>
            {countdown === null ? (
              <button
                onClick={handlePressReady}
                className="w-full py-4 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-base tracking-wide shadow-lg hover:bg-[#2a3b4f] active:scale-[0.98] transition"
              >
                START / READY
              </button>
            ) : (
              <div className="bg-[#FFFDF7] border-2 border-[#1F2D3D]/20 rounded-2xl p-4 text-center paper-card-shadow space-y-2.5">
                <div className="flex items-center justify-center gap-2">
                  {locked ? <Lock className="w-4 h-4 text-[#B84A39]" /> : <Clock className="w-4 h-4 text-[#C9972C]" />}
                  <span className="font-hand text-3xl font-bold text-[#1F2D3D]">
                    Starting in {countdown}s
                  </span>
                </div>
                <div className="w-full h-2.5 bg-[#F7F1E1] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-700 ${locked ? 'bg-[#B84A39]' : 'bg-[#2F6F73]'}`}
                    style={{ width: `${(countdown / 8) * 100}%` }}
                  />
                </div>
                <button
                  disabled={locked}
                  onClick={handlePressNotReady}
                  className={`w-full py-2.5 rounded-xl text-xs font-extrabold tracking-wider border transition ${
                    locked
                      ? 'bg-[#1F2D3D]/10 text-[#1F2D3D]/40 border-transparent cursor-not-allowed'
                      : 'bg-[#FFFDF7] text-[#B84A39] border-[#B84A39] hover:bg-[#B84A39]/5'
                  }`}
                >
                  {locked ? 'LOCKED — NO NEW JOINS ALLOWED' : 'NOT READY (CANCEL COUNTDOWN)'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // --- PAGE 2: MAIN GAMEPLAY — CLOSE -> SHAKE -> DROP ---
  const renderGameplay = () => {
    const stepIdx = actionStep === 'close' ? 0 : actionStep === 'shake' ? 1 : 2;
    return (
      <div className="flex-1 w-full max-w-6xl mx-auto p-4 lg:p-6 flex flex-col lg:grid lg:grid-cols-12 gap-6 items-center animate-page">
        {/* Compact Avatar Strip (Mobile only) */}
        <div className="flex lg:hidden items-center justify-center gap-2 overflow-x-auto w-full pb-1">
          {players.slice(0, 6).map((p, i) => (
            <div
              key={p.id}
              className={`flex flex-col items-center shrink-0 ${i === turnIndex % players.length ? 'scale-105' : 'opacity-70'}`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-lg border-2 ${
                  i === turnIndex % players.length ? 'border-[#C9972C] bg-[#FFFDF7]' : 'border-[#1F2D3D]/15 bg-[#F7F1E1]'
                }`}
              >
                {p.avatar}
              </div>
              <span className="text-[9px] font-bold text-[#1F2D3D] mt-0.5 truncate max-w-[48px]">{p.name}</span>
            </div>
          ))}
        </div>

        {/* Central Oval Virtual Tabletop */}
        <div className="lg:col-span-8 w-full flex flex-col items-center justify-center relative py-2 lg:py-8">
          <div className="relative w-full max-w-[360px] lg:max-w-[580px] h-[340px] lg:h-[430px] rounded-[42px] lg:rounded-full table-surface border-4 border-[#1F2D3D]/15 paper-card-shadow flex flex-col items-center justify-center p-6">
            <div className="absolute inset-3 lg:inset-5 rounded-[34px] lg:rounded-full border border-dashed border-[#1F2D3D]/20 pointer-events-none" />

            {/* Desktop Avatars Arranged Around the Rim */}
            <div className="hidden lg:block absolute inset-0 pointer-events-none">
              {players.slice(0, 8).map((p, i, arr) => {
                const angle = (i / arr.length) * 2 * Math.PI - Math.PI / 2;
                const x = 50 + 49 * Math.cos(angle);
                const y = 50 + 49 * Math.sin(angle);
                const isTurn = p.id === activeTurnPlayer.id;
                return (
                  <div
                    key={p.id}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  >
                    <div
                      className={`w-12 h-12 rounded-full bg-[#FFFDF7] border-2 flex items-center justify-center text-2xl shadow-md ${
                        isTurn ? 'border-[#C9972C] ring-4 ring-[#C9972C]/25 scale-110' : 'border-[#1F2D3D]/20'
                      }`}
                    >
                      {p.avatar}
                    </div>
                    <span className="mt-1 px-2 py-0.5 rounded-full bg-[#FFFDF7]/90 border border-[#1F2D3D]/15 text-[10px] font-bold text-[#1F2D3D] shadow-sm">
                      {p.name}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* STEP 1: CLOSE */}
            {actionStep === 'close' && (
              <div className="relative z-10 flex flex-col items-center">
                <div className="flex flex-wrap justify-center gap-2.5 max-w-[240px] lg:max-w-[300px]">
                  {players.slice(0, 6).map((_, i) => (
                    <div key={i} className={`transition-all duration-700 ${isAnimating ? 'scale-75 rotate-12' : 'scale-100'}`}>
                      <FoldedSlip
                        size={isAnimating ? 'w-11 h-11' : 'w-14 h-16'}
                        closed={isAnimating}
                        label={isAnimating ? '?' : `Slip ${i + 1}`}
                      />
                    </div>
                  ))}
                </div>
                <p className="font-hand text-2xl text-[#1F2D3D]/85 mt-5">
                  {isAnimating ? 'Folding all slips neatly...' : 'All slips are flat on the table'}
                </p>
              </div>
            )}

            {/* STEP 2: SHAKE */}
            {actionStep === 'shake' && (
              <div className="relative z-10 flex flex-col items-center">
                <div
                  className={`flex flex-wrap justify-center gap-2 max-w-[170px] p-5 rounded-full bg-[#C9972C]/12 border-2 border-dashed border-[#C9972C]/40 ${
                    isAnimating ? 'animate-rattle' : ''
                  }`}
                >
                  {players.slice(0, 6).map((_, i) => (
                    <FoldedSlip key={i} size="w-11 h-11" closed={true} label="✦" />
                  ))}
                </div>
                <p className="font-hand text-2xl text-[#1F2D3D]/85 mt-5">
                  {isAnimating ? 'Shuffling in the palms...' : 'Slips are folded & ready to shake'}
                </p>
              </div>
            )}

            {/* STEP 3: DROP */}
            {actionStep === 'drop' && (
              <div className="relative z-10 flex flex-col items-center">
                <div className="flex gap-2.5">
                  <FoldedSlip size="w-14 h-14" closed={true} className="-rotate-12" />
                  <FoldedSlip size="w-14 h-14" closed={true} className="rotate-6" />
                  <FoldedSlip size="w-14 h-14" closed={true} className="-rotate-3" />
                </div>
                <p className="font-hand text-2xl text-[#1F2D3D]/85 mt-5">
                  {isAnimating ? 'Dropping across the table...' : 'Tap DROP to scatter the slips!'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Side Action Rail (PC) / Bottom Action Bar (Mobile) */}
        <div className="lg:col-span-4 w-full bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-2xl p-5 paper-card-shadow space-y-5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#B84A39] mb-2">
              Three-Step Action Flow
            </div>
            <div className="flex items-center justify-between gap-1">
              {['CLOSE', 'SHAKE', 'DROP'].map((lbl, i) => (
                <React.Fragment key={lbl}>
                  <span
                    className={`flex-1 text-center py-1.5 rounded-full text-[11px] font-extrabold tracking-wider transition-all ${
                      i === stepIdx
                        ? 'bg-[#1F2D3D] text-[#F7F1E1] scale-105 shadow-sm'
                        : i < stepIdx
                        ? 'bg-[#2F6F73]/20 text-[#2F6F73]'
                        : 'bg-[#1F2D3D]/10 text-[#1F2D3D]/40'
                    }`}
                  >
                    {lbl}
                  </span>
                  {i < 2 && <ChevronRight className="w-3.5 h-3.5 text-[#1F2D3D]/30 shrink-0" />}
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="text-sm text-[#1F2D3D]/75 font-medium hidden lg:block">
            {actionStep === 'close' && 'Fold every open paper slip so no one can peek at the characters.'}
            {actionStep === 'shake' && 'Shake and mix the folded slips together right in your hands.'}
            {actionStep === 'drop' && 'Scatter all folded slips across the tabletop for picking.'}
          </div>

          {actionStep === 'close' && (
            <button
              disabled={isAnimating}
              onClick={handleCloseSlips}
              className="w-full py-4 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-base tracking-widest shadow-lg hover:bg-[#2a3b4f] active:scale-95 transition"
            >
              {isAnimating ? 'CLOSING...' : 'CLOSE'}
            </button>
          )}
          {actionStep === 'shake' && (
            <button
              disabled={isAnimating}
              onClick={handleShakeSlips}
              className="w-full py-4 rounded-2xl bg-[#C9972C] text-white font-extrabold text-base tracking-widest shadow-lg hover:opacity-95 active:scale-95 transition"
            >
              {isAnimating ? 'SHAKING...' : 'SHAKE'}
            </button>
          )}
          {actionStep === 'drop' && (
            <button
              disabled={isAnimating}
              onClick={handleDropSlips}
              className="w-full py-4 rounded-2xl bg-[#B84A39] text-white font-extrabold text-base tracking-widest shadow-lg hover:opacity-95 active:scale-95 transition"
            >
              {isAnimating ? 'DROPPING...' : 'DROP'}
            </button>
          )}
        </div>
      </div>
    );
  };

  // --- PAGE 3: PAPER PICKING ---
  const renderPicking = () => (
    <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col animate-page">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#1F2D3D]">Pick Your Slip</h2>
          <p className="text-xs text-[#1F2D3D]/65">Click or tap any folded slip scattered across the table</p>
        </div>
        <span className="px-3.5 py-1.5 rounded-full bg-[#2F6F73]/15 text-[#2F6F73] text-xs font-extrabold">
          {pickedCount}/{players.length} picked
        </span>
      </div>

      <div className="relative flex-1 min-h-[380px] lg:min-h-[460px] rounded-[36px] table-surface border-4 border-[#1F2D3D]/15 paper-card-shadow overflow-hidden">
        {slips.map((slip) => {
          const isTaken = !!slip.pickedBy;
          const picker = players.find((p) => p.id === slip.pickedBy);
          return (
            <button
              key={slip.id}
              disabled={isTaken || iHavePicked}
              onClick={() => handlePickSlip(slip.id)}
              style={{
                left: `${slip.x}%`,
                top: `${slip.y}%`,
                '--end-rot': `${slip.rot}deg`,
              }}
              className={`absolute animate-drop transition-all duration-300 ${
                isTaken ? 'opacity-25 scale-75 pointer-events-none' : 'hover:scale-110 active:scale-95 cursor-pointer'
              }`}
            >
              <FoldedSlip size="w-14 h-14 lg:w-16 lg:h-16" closed={true} label={picker ? picker.avatar : '?'} />
            </button>
          );
        })}
      </div>

      <div className="mt-4 bg-[#FFFDF7] border border-[#1F2D3D]/15 rounded-2xl p-3.5 text-center paper-card-shadow">
        <div className="text-xs lg:text-sm font-bold text-[#1F2D3D]">
          {iHavePicked
            ? pickedCount < players.length
              ? `Waiting for others to pick (${pickedCount}/${players.length})...`
              : 'All slips picked! Opening main popup...'
            : 'Choose 1 slip secretly before others grab it!'}
        </div>
      </div>
    </div>
  );

  // --- PAGE 4: MAIN POPUP — PRIVATE SLIP REVEAL & POLICE GUESS ---
  const renderPopup = () => (
    <div className="flex-1 w-full max-w-4xl mx-auto p-4 lg:p-6 flex flex-col relative animate-page">
      <div className="absolute inset-6 rounded-[40px] table-surface border border-[#1F2D3D]/10 opacity-45 blur-[1px] pointer-events-none" />

      {confirmedSuspectPlayer && (
        <div className="relative z-30 mb-4 max-w-md mx-auto w-full bg-[#B84A39] text-white rounded-2xl p-3.5 shadow-lg text-center animate-unfold">
          <div className="text-[10px] font-bold uppercase tracking-widest opacity-85">Announcement to Everyone</div>
          <div className="text-sm font-extrabold mt-0.5">
            Police has confirmed {confirmedSuspectPlayer.name} as the suspected Thief!
          </div>
        </div>
      )}

      <div className="relative z-20 flex-1 flex items-center justify-center">
        <div className="w-full max-w-[400px] bg-[#FFFDF7] border-2 border-[#1F2D3D]/20 rounded-3xl p-6 paper-card-shadow text-center">
          {!mySlipOpen ? (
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
                className="w-full py-3.5 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-sm tracking-wider shadow-md hover:bg-[#2a3b4f] active:scale-95 transition"
              >
                OPEN MY SLIP
              </button>
            </div>
          ) : (
            <div className="animate-unfold">
              <div className="flex justify-center mb-3">
                <CharacterIllustration roleId={myRole?.id} roleName={myRole?.name} size="xl" />
              </div>
              <h2 className="text-2xl font-extrabold text-[#1F2D3D]">{myRole?.name}</h2>
              {myRole?.ml && <div className="font-ml text-xs font-bold text-[#B84A39] mt-0.5">{myRole.ml}</div>}
              <div className="inline-block mt-2 px-3.5 py-1 rounded-full bg-[#C9972C]/15 text-[#1F2D3D] text-xs font-extrabold">
                {myRole?.id === 'police'
                  ? '+100 if guess is right'
                  : myRole?.id === 'thief'
                  ? '+100 if you escape'
                  : `+${myRole?.points} pts`}
              </div>

              {!confirmedSuspectId && (
                <div className="mt-5 pt-4 border-t border-dashed border-[#1F2D3D]/15">
                  {isMePolice ? (
                    !showGuessSelector ? (
                      <button
                        onClick={() => setShowGuessSelector(true)}
                        className="w-full py-3.5 rounded-2xl bg-[#B84A39] text-white font-extrabold text-sm tracking-wider shadow-md hover:opacity-95 active:scale-95 transition flex items-center justify-center gap-2"
                      >
                        <Shield className="w-4 h-4" /> GUESS THIEF
                      </button>
                    ) : (
                      <div className="text-left space-y-2.5">
                        <div className="flex items-center justify-center gap-2 rounded-xl bg-[#B84A39]/10 border border-[#B84A39]/25 px-3 py-1.5">
                          <CharacterIllustration roleId="thief" roleName="Thief" size="xs" />
                          <span className="text-xs font-bold text-[#1F2D3D]">
                            Find the Thief (Select a player):
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 max-h-[190px] overflow-y-auto">
                          {players
                            .filter((p) => p.id !== 'p1')
                            .map((p) => (
                              <button
                                key={p.id}
                                onClick={() => setSuspectedId(p.id)}
                                className={`p-2.5 rounded-xl border flex items-center gap-2 transition ${
                                  suspectedId === p.id
                                    ? 'bg-[#B84A39]/12 border-[#B84A39] ring-2 ring-[#B84A39]/30'
                                    : 'bg-[#F7F1E1] border-[#1F2D3D]/15 hover:border-[#1F2D3D]/35'
                                }`}
                              >
                                <span className="w-7 h-7 rounded-full bg-[#1F2D3D] text-[#F7F1E1] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                                  {p.avatar}
                                </span>
                                <span className="text-xs font-bold text-[#1F2D3D] truncate">{p.name}</span>
                              </button>
                            ))}
                        </div>
                        <button
                          disabled={!suspectedId}
                          onClick={handleConfirmThief}
                          className={`w-full py-3 rounded-xl font-extrabold text-xs tracking-wider transition ${
                            suspectedId
                              ? 'bg-[#1F2D3D] text-white shadow-md hover:bg-[#2a3b4f]'
                              : 'bg-[#1F2D3D]/25 text-white cursor-not-allowed'
                          }`}
                        >
                          CONFIRM THIEF
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#1F2D3D]/70 flex items-center justify-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#C9972C]" /> Waiting for Police to confirm suspect...
                      </div>
                      <button
                        onClick={handleSimulatePoliceConfirm}
                        className="w-full py-2.5 rounded-xl bg-[#2F6F73] text-white text-xs font-bold hover:opacity-95 transition"
                      >
                        Simulate Police Confirmation
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // --- PAGE 5: PUBLIC REVEAL ---
  const renderReveal = () => (
    <div className="flex-1 w-full max-w-5xl mx-auto p-4 lg:p-6 flex flex-col animate-page">
      <div className="bg-[#FFFDF7] border border-[#B84A39]/35 rounded-2xl p-3 text-center mb-4 max-w-md mx-auto w-full">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#B84A39]">Confirmed Police Suspect</div>
        <div className="text-base font-extrabold text-[#1F2D3D]">{confirmedSuspectPlayer?.name || '—'}</div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 flex-1 content-start overflow-y-auto pr-0.5">
        {players.map((p) => {
          const sl = slips.find((s) => s.pickedBy === p.id);
          const role = ROLE_LIBRARY.find((r) => r.id === sl?.roleId);
          const isOpen = !!revealedMap[p.id];
          const isSuspect = p.id === confirmedSuspectId;
          return (
            <div
              key={p.id}
              className={`bg-[#FFFDF7] border-2 rounded-2xl p-3.5 text-center paper-card-shadow transition-all ${
                isSuspect ? 'border-[#B84A39]' : isOpen ? 'border-[#2F6F73]/50' : 'border-[#1F2D3D]/15'
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 mb-2">
                <span className="text-xl">{p.avatar}</span>
                <span className="text-xs font-bold text-[#1F2D3D] truncate">{p.name}</span>
              </div>
              {isOpen ? (
                <div className="animate-unfold py-1">
                  <div className="flex justify-center mb-1.5">
                    <CharacterIllustration roleId={role?.id} roleName={role?.name} size="lg" />
                  </div>
                  <div className="text-sm font-extrabold text-[#1F2D3D]">{role?.name}</div>
                  <div className="text-[11px] font-bold text-[#2F6F73] mt-0.5">
                    {role?.id === 'police'
                      ? isGuessCorrect
                        ? '+100'
                        : '0'
                      : role?.id === 'thief'
                      ? isGuessCorrect
                        ? '0'
                        : '+100'
                      : `+${role?.points}`}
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
        {!allRevealed ? (
          <button
            onClick={handleRevealMyPaper}
            disabled={!!revealedMap.p1}
            className="w-full py-4 rounded-2xl bg-[#B84A39] text-white font-extrabold text-base tracking-wider shadow-lg hover:opacity-95 active:scale-95 transition disabled:opacity-60"
          >
            {revealedMap.p1 ? 'REVEALING OTHERS...' : 'REVEAL MY ROLE'}
          </button>
        ) : (
          <div
            className={`rounded-2xl p-4 text-center text-white shadow-lg animate-unfold ${
              isGuessCorrect ? 'bg-[#2F6F73]' : 'bg-[#B84A39]'
            }`}
          >
            <div className="flex items-center justify-center gap-2 font-extrabold text-base">
              {isGuessCorrect ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
              {isGuessCorrect ? 'POLICE WAS CORRECT!' : 'POLICE WAS WRONG!'}
            </div>
            <div className="text-xs opacity-90 mt-0.5">
              {isGuessCorrect ? 'Police +100 • Thief 0' : 'Police 0 • Thief +100'}
            </div>
            <div className="text-[11px] font-semibold mt-2 opacity-90">
              Opening Score Ledger in {revealAutoTimer ?? 3}s...
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // --- PAGE 6: HANDWRITTEN SCORE LEDGER (Horizontal Scorebook + Open Book Spread) ---
  const renderLedger = () => {
    const formatCellScore = (val) => (val === 0 ? '000' : String(val));

    const getVisibleCumulativeTotal = (playerId, colIdx) => {
      return roundHistory.reduce((sum, h, rowIdx) => {
        const isLatestRow = rowIdx === roundHistory.length - 1;
        if (isLatestRow && colIdx >= penColIdx) return sum;
        return sum + (h.scores?.[playerId] ?? 0);
      }, 0);
    };

    return (
      <div className="flex-1 w-full max-w-6xl mx-auto p-4 lg:p-6 flex flex-col animate-page">
        {/* Mobile Tab Switcher */}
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

        {/* Open Notebook Spread */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
          {/* LEFT / MAIN PAGE: Traditional Horizontal Scorebook */}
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
                    Scorebook &middot; Round {String(roundNumber).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] font-bold text-[#B84A39] uppercase tracking-wider mt-0.5">
                    {isGuessCorrect ? 'Police caught Thief (+100)' : 'Thief escaped (+100)'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {players.length > 5 && (
                  <span className="text-[10px] font-semibold text-[#1F2D3D]/55 hidden sm:inline">
                    Scroll horizontally &rarr;
                  </span>
                )}
                <BookOpen className="w-5 h-5 text-[#2F6F73] shrink-0" />
              </div>
            </div>

            {/* Horizontal Scorebook Table */}
            <div className="pl-9 pr-2 flex-1 overflow-x-auto overflow-y-auto relative">
              <table className="w-full border-collapse text-left min-w-max">
                <thead>
                  <tr className="border-b-2 border-[#1F2D3D]/25 h-[40px]">
                    <th className="sticky left-0 z-20 bg-[#FFFDF7] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1F2D3D]/65 border-r border-[#B84A39]/35 shadow-[2px_0_4px_-2px_rgba(31,45,61,0.12)] whitespace-nowrap">
                      Round
                    </th>
                    {players.map((p) => (
                      <th
                        key={p.id}
                        className="px-3 py-1.5 text-center font-hand text-lg font-bold text-[#1F2D3D] whitespace-nowrap min-w-[78px] border-r border-[#1F2D3D]/10 last:border-r-0"
                      >
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roundHistory.map((h, rowIdx) => {
                    const isLatestRow = rowIdx === roundHistory.length - 1;
                    return (
                      <tr
                        key={`${h.round}-${rowIdx}`}
                        className="h-[34px] border-b border-[#1F2D3D]/10 hover:bg-[#F7F1E1]/35 transition-colors"
                      >
                        <td className="sticky left-0 z-10 bg-[#FFFDF7] px-3 font-hand text-lg font-bold text-[#1F2D3D]/80 border-r border-[#B84A39]/35 shadow-[2px_0_4px_-2px_rgba(31,45,61,0.12)] whitespace-nowrap">
                          {String(h.round).padStart(2, '0')}
                        </td>
                        {players.map((p, colIdx) => {
                          const scoreVal = h.scores?.[p.id] ?? 0;
                          const isWritten = !isLatestRow || colIdx < penColIdx;
                          const isPenHere = isLatestRow && colIdx === penColIdx && penColIdx < players.length;

                          return (
                            <td
                              key={p.id}
                              className="px-3 text-center font-hand text-xl font-bold border-r border-[#1F2D3D]/10 last:border-r-0 whitespace-nowrap"
                            >
                              {isPenHere ? (
                                <span className="inline-flex items-center justify-center animate-pen pointer-events-none">
                                  <InkPenIcon />
                                </span>
                              ) : isWritten ? (
                                <span
                                  className={`inline-block transition-opacity duration-200 ${
                                    scoreVal > 0 ? 'text-[#2F6F73]' : 'text-[#B84A39]/80'
                                  }`}
                                >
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
                    {players.map((p, colIdx) => (
                      <td
                        key={p.id}
                        className="px-3 text-center font-hand text-xl font-bold text-[#C9972C] border-r border-[#1F2D3D]/10 last:border-r-0 whitespace-nowrap"
                      >
                        {formatCellScore(getVisibleCumulativeTotal(p.id, colIdx))}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="pl-11 pr-4 py-2.5 border-t border-dashed border-[#1F2D3D]/15 flex items-center justify-between text-[11px] font-semibold text-[#1F2D3D]/70">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAdvanceLedger}
                  onChange={(e) => {
                    setAutoAdvanceLedger(e.target.checked);
                    setLedgerCountdown(6);
                  }}
                  className="accent-[#2F6F73]"
                />
                Auto-next {autoAdvanceLedger ? `(${ledgerCountdown}s)` : ''}
              </label>
              <span>Next: {players[(turnIndex + 1) % players.length]?.name}</span>
            </div>
          </div>

          {/* RIGHT PAGE: Overall Leaderboard & Game History */}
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
                Cycle {currentCycle}/{cycles}
              </span>
            </div>

            <div className="space-y-2 flex-1 overflow-y-auto max-h-[240px] pr-1">
              {leaderboard.map((p, idx) => (
                <div
                  key={p.id}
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
                      {p.avatar}
                    </span>
                    <span className="text-xs font-bold text-[#1F2D3D]">{p.name}</span>
                  </div>
                  <span className="font-hand text-xl font-bold text-[#2F6F73]">{p.score} pts</span>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-dashed border-[#1F2D3D]/15">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#1F2D3D]/55 mb-2">
                Recent Rounds
              </div>
              <div className="space-y-1.5">
                {roundHistory.length === 0 ? (
                  <div className="text-xs text-[#1F2D3D]/45 italic">Round results will appear here.</div>
                ) : (
                  [...roundHistory]
                    .reverse()
                    .slice(0, 3)
                    .map((h, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px] text-[#1F2D3D]/75">
                        <span className="font-bold flex items-center gap-1.5">
                          <CharacterIllustration
                            roleId={h.verdict.includes('Police') ? 'police' : 'thief'}
                            roleName={h.verdict}
                            size="xs"
                          />
                          Round {String(h.round).padStart(2, '0')}
                        </span>
                        <span>{h.verdict}</span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={handleStartNextRound}
          className="mt-4 max-w-md mx-auto w-full py-4 rounded-2xl bg-[#1F2D3D] text-[#F7F1E1] font-extrabold text-base tracking-wider shadow-lg hover:bg-[#2a3b4f] active:scale-95 transition flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" /> START NEXT ROUND
        </button>
      </div>
    );
  };

  // ============================================================================
  // 6. ROOT RESPONSIVE SHELL (Mobile 360–430px & Desktop >= 1024px)
  // ============================================================================
  return (
    <div className="min-h-screen w-full cream-paper flex flex-col font-ui text-[#1F2D3D]">
      <StationeryStyles />

      {/* Desktop Header Bar (always shown on lg+) / Compact Game Bar (shown on Pages 2–6 on mobile) */}
      <header
        className={`sticky top-0 z-40 w-full bg-[#FFFDF7]/92 backdrop-blur border-b border-[#1F2D3D]/12 px-4 lg:px-8 py-2.5 ${
          page === 'home' ? 'hidden' : page === 'lobby' ? 'hidden lg:block' : 'block'
        }`}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="hidden lg:block text-lg font-extrabold tracking-tight text-[#1F2D3D]">
              KALLANUM <span className="text-[#B84A39]">POLICUM</span>
            </h1>
            <span className="hidden lg:inline-block px-2.5 py-0.5 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[11px] font-bold tracking-wider">
              {roomCode}
            </span>
            {page !== 'lobby' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-[#B84A39]/12 text-[#B84A39] font-extrabold">
                  C{currentCycle}/{cycles} • R{roundNumber}/{totalRounds}
                </span>
                <span className="font-bold text-[#1F2D3D] truncate max-w-[140px]">
                  {activeTurnPlayer.name}'s Turn
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Desktop Play as Police Demo Toggle */}
            <label className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#2F6F73]/10 border border-[#2F6F73]/25 text-xs font-bold text-[#2F6F73] cursor-pointer">
              <Shield className="w-3.5 h-3.5" />
              <span>Play as Police (Demo)</span>
              <input
                type="checkbox"
                checked={playAsPoliceDemo}
                onChange={(e) => setPlayAsPoliceDemo(e.target.checked)}
                className="accent-[#2F6F73]"
              />
            </label>

            <span className="px-2.5 py-1 rounded-full bg-[#1F2D3D]/10 text-[#1F2D3D] text-[11px] font-bold">
              {players.length}P
            </span>

            <button
              onClick={() => setSoundOn((s) => !s)}
              className="p-2 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#EFE7D3] transition"
              title={soundOn ? 'Mute Sound' : 'Unmute Sound'}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#B84A39]" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Content Area (pb-20 keeps main actions clear of persistent bottom comms bar) */}
      <main className="flex-1 flex flex-col w-full pb-20">
        {page === 'home' && renderHome()}
        {page === 'lobby' && renderLobby()}
        {page === 'gameplay' && renderGameplay()}
        {page === 'picking' && renderPicking()}
        {page === 'popup' && renderPopup()}
        {page === 'reveal' && renderReveal()}
        {page === 'ledger' && renderLedger()}
      </main>

      {page !== 'home' && (
        <MobileCommsDock
          players={players}
          currentMemberId={(players.find((p) => p.isMe) || players[0]).id}
          currentMemberName={(players.find((p) => p.isMe) || players[0]).name}
          currentMemberAvatar={(players.find((p) => p.isMe) || players[0]).avatar}
        />
      )}
    </div>
  );
}