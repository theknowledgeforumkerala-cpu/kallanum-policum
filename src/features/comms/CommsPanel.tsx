import { useEffect, useState } from 'react';
import { Mic, MicOff, Video, VideoOff, Volume2, VolumeX, RefreshCw, UserPlus } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { resolveVideoMode } from '@/lib/game/stateMachine';
import type { RoomMember } from '@/lib/types/game';

interface CommsPanelProps {
  members: RoomMember[];
  currentMemberId: string;
  speakingMemberIds?: string[];
  onReconnect: () => void;
}

export function CommsPanel({
  members,
  currentMemberId,
  speakingMemberIds = [],
  onReconnect,
}: CommsPanelProps) {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micActiveLevel, setMicActiveLevel] = useState(false);

  const activeCount = members.filter((m) => !m.isSpectator).length;
  const videoMode = resolveVideoMode(activeCount);
  const isVideoAllowed = videoMode === 'video_voice';
  const emptySlots = Math.max(0, 6 - members.length);

  // Live microphone audio monitor so user's own voice highlights their tile when speaking
  useEffect(() => {
    if (!micOn || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicActiveLevel(false);
      return;
    }
    let stopped = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (stopped) return;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setMicActiveLevel(avg > 12);
          rafId = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => {
        setMicActiveLevel(false);
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [micOn]);

  return (
    <section className="ruled-paper rounded-2xl border border-[#E5DAC2] p-4 pl-11 space-y-3 text-[#1E3A8A]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A8A]/15 pb-2.5">
        <span className="text-sm font-bold text-[#1E3A8A]">
          {isVideoAllowed ? ML.comms.videoVoiceMode : ML.comms.voiceOnlyMode}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMicOn((v) => !v)}
            className={`p-2 rounded-lg border text-xs font-semibold ${
              micOn
                ? 'bg-[#FFFDF7] border-[#1E3A8A]/30 text-[#1E3A8A] hover:bg-[#FAF5E8]'
                : 'bg-[#B91C1C] border-[#B91C1C] text-white'
            }`}
            aria-label="Toggle Microphone"
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          {isVideoAllowed && (
            <button
              type="button"
              onClick={() => setCamOn((v) => !v)}
              className={`p-2 rounded-lg border text-xs font-semibold ${
                camOn
                  ? 'bg-[#FFFDF7] border-[#1E3A8A]/30 text-[#1E3A8A] hover:bg-[#FAF5E8]'
                  : 'bg-[#B91C1C] border-[#B91C1C] text-white'
              }`}
              aria-label="Toggle Camera"
            >
              {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSpeakerOn((v) => !v)}
            className={`p-2 rounded-lg border text-xs font-semibold ${
              speakerOn
                ? 'bg-[#FFFDF7] border-[#1E3A8A]/30 text-[#1E3A8A] hover:bg-[#FAF5E8]'
                : 'bg-[#E5DAC2] border-[#E5DAC2] text-[#3B5998]'
            }`}
            aria-label="Toggle Speaker"
          >
            {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A8A]/30 bg-[#FFFDF7] px-3 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reconnect
          </button>
        </div>
      </div>

      {!isVideoAllowed && (
        <p className="rounded-lg bg-[#FEF08A] border border-[#CA8A04]/40 px-3 py-1.5 text-xs font-bold text-[#172554]">
          {ML.comms.switchedToVoiceOnly}
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
        {members.map((m) => {
          const isSpeaking =
            speakingMemberIds.includes(m.id) || (m.id === currentMemberId && micActiveLevel);
          return (
            <div
              key={m.id}
              className={`rounded-xl border p-2.5 flex flex-col justify-between min-h-[78px] transition-all ${
                isSpeaking
                  ? 'border-2 border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-400/50'
                  : m.id === currentMemberId
                  ? 'border-2 border-[#1E3A8A] bg-[#FAF5E8] shadow-sm'
                  : 'border-[#E5DAC2] bg-[#FFFDF7]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1E3A8A] truncate">
                  {m.displayName} {m.role === 'host' ? '👑' : ''}
                </span>
                <span className="text-[10px]">
                  {isSpeaking ? '🔊' : isVideoAllowed ? '🎥' : '🎙️'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#3B5998] pt-2">
                <span>{m.role === 'host' ? 'Host' : 'Player'} • #{m.turnOrder + 1}</span>
                <span className={isSpeaking ? 'text-emerald-700 font-bold' : m.isReady ? 'text-emerald-700 font-bold' : 'text-[#B91C1C]'}>
                  {isSpeaking ? 'Speaking' : m.isReady ? 'Ready' : 'Waiting'}
                </span>
              </div>
            </div>
          );
        })}

        {Array.from({ length: emptySlots }).map((_, idx) => (
          <div
            key={`empty-${idx}`}
            className="rounded-xl border border-dashed border-[#1E3A8A]/20 bg-[#FAF5E8]/50 min-h-[78px] flex items-center justify-center text-[#1E3A8A]/25"
          >
            <UserPlus className="w-5 h-5" />
          </div>
        ))}
      </div>
    </section>
  );
}
