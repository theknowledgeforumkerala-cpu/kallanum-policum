import { useState } from 'react';
import { Mic, MicOff, Video, VideoOff, Volume2, VolumeX, RefreshCw, UserPlus } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { resolveVideoMode } from '@/lib/game/stateMachine';
import type { RoomMember } from '@/lib/types/game';

interface CommsPanelProps {
  members: RoomMember[];
  currentMemberId: string;
  onReconnect: () => void;
}

export function CommsPanel({ members, currentMemberId, onReconnect }: CommsPanelProps) {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);

  const activeCount = members.filter((m) => !m.isSpectator).length;
  const videoMode = resolveVideoMode(activeCount);
  const isVideoAllowed = videoMode === 'video_voice';
  const emptySlots = Math.max(0, 6 - members.length);

  return (
    <section className="rounded-2xl border border-[#C6922C]/35 bg-[#2B1B12]/80 backdrop-blur-md p-4 space-y-3 text-[#F6EFE2] shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6922C]/20 pb-2.5">
        <span className="text-sm font-semibold text-[#F6EFE2]">
          {isVideoAllowed ? ML.comms.videoVoiceMode : ML.comms.voiceOnlyMode}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMicOn((v) => !v)}
            className={`p-2 rounded-lg border text-xs font-semibold transition ${
              micOn
                ? 'bg-[#1B100A]/80 border-[#C6922C]/40 text-[#F6EFE2] hover:border-[#F3C86A]'
                : 'bg-[#9B2226] border-[#9B2226] text-white'
            }`}
            aria-label="Toggle Microphone"
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          {isVideoAllowed && (
            <button
              type="button"
              onClick={() => setCamOn((v) => !v)}
              className={`p-2 rounded-lg border text-xs font-semibold transition ${
                camOn
                  ? 'bg-[#1B100A]/80 border-[#C6922C]/40 text-[#F6EFE2] hover:border-[#F3C86A]'
                  : 'bg-[#9B2226] border-[#9B2226] text-white'
              }`}
              aria-label="Toggle Camera"
            >
              {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSpeakerOn((v) => !v)}
            className={`p-2 rounded-lg border text-xs font-semibold transition ${
              speakerOn
                ? 'bg-[#1B100A]/80 border-[#C6922C]/40 text-[#F6EFE2] hover:border-[#F3C86A]'
                : 'bg-[#6E472B]/40 border-[#6E472B] text-[#EDE0C8]/60'
            }`}
            aria-label="Toggle Speaker"
          >
            {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6922C]/45 bg-[#1B100A]/80 px-3 py-1.5 text-xs font-semibold text-[#F6EFE2] hover:border-[#F3C86A]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#F3C86A]" />
            Reconnect
          </button>
        </div>
      </div>

      {!isVideoAllowed && (
        <p className="rounded-lg bg-[#C6922C]/20 border border-[#C6922C]/40 px-3 py-1.5 text-xs font-semibold text-[#F3C86A]">
          {ML.comms.switchedToVoiceOnly}
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
        {members.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl border p-2.5 flex flex-col justify-between min-h-[82px] ${
              m.id === currentMemberId
                ? 'border-[#F3C86A] bg-[#1B100A]/85 shadow-[0_0_12px_rgba(243,200,106,0.2)]'
                : 'border-[#C6922C]/30 bg-[#1B100A]/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F6EFE2] truncate">
                {m.displayName} {m.role === 'host' ? '👑' : ''}
              </span>
              <span className="text-[10px] text-[#F3C86A]">
                {isVideoAllowed ? '🎥' : '🎙️'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#EDE0C8]/70 pt-2">
              <span>{m.role === 'host' ? 'Host' : 'Player'} • Turn #{m.turnOrder + 1}</span>
              <span className={m.isReady ? 'text-emerald-400 font-semibold' : 'text-[#F3C86A]'}>
                {m.isReady ? 'Ready' : 'Waiting'}
              </span>
            </div>
          </div>
        ))}

        {Array.from({ length: emptySlots }).map((_, idx) => (
          <div
            key={`empty-${idx}`}
            className="rounded-xl border border-dashed border-[#C6922C]/25 bg-[#1B100A]/30 min-h-[82px] flex items-center justify-center text-[#EDE0C8]/30"
          >
            <UserPlus className="w-5 h-5" />
          </div>
        ))}
      </div>
    </section>
  );
}
