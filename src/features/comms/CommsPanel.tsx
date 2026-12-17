import { Mic, MicOff, Volume2, VolumeX, RefreshCw, UserPlus, Wifi, WifiOff, Lock } from 'lucide-react';
import { ML } from '@/lib/i18n/ml';
import { useAudioVoiceChat } from '@/features/comms/useAudioVoiceChat';
import type { RoomMember } from '@/lib/types/game';

interface CommsPanelProps {
  roomId?: string;
  members: RoomMember[];
  currentMemberId: string;
  speakingMemberIds?: string[];
  onReconnect: () => void;
}

export function CommsPanel({
  roomId,
  members,
  currentMemberId,
  speakingMemberIds: externalSpeakingIds = [],
  onReconnect,
}: CommsPanelProps) {
  const {
    transmissionState,
    speakerOn,
    connectionStatus,
    speakingMemberIds,
    mutedMemberIds,
    startTalking,
    stopTalking,
    lockTalking,
    unlockTalking,
    toggleSpeaker,
    reconnectVoice,
  } = useAudioVoiceChat({ roomId, currentMemberId, enabled: true });

  const allSpeakingIds = new Set([...externalSpeakingIds, ...speakingMemberIds]);
  const emptySlots = Math.max(0, 6 - members.length);

  return (
    <section className="ruled-paper rounded-2xl border border-[#E5DAC2] p-4 pl-11 space-y-3 text-[#1E3A8A]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A8A]/15 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-[#1E3A8A]">{ML.comms.voiceOnlyMode}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              connectionStatus === 'connected'
                ? 'bg-emerald-100 text-emerald-800'
                : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                  ? 'bg-amber-100 text-amber-800 animate-pulse'
                  : 'bg-rose-100 text-rose-800'
            }`}
          >
            {connectionStatus === 'connected' ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            {connectionStatus === 'connected'
              ? 'CONNECTED'
              : connectionStatus === 'reconnecting'
                ? 'RECONNECTING'
                : connectionStatus === 'connecting'
                  ? 'CONNECTING'
                  : 'DISCONNECTED'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={() => {
              if (transmissionState === 'locked') void unlockTalking();
              else void startTalking();
            }}
            onPointerUp={() => void stopTalking()}
            onPointerCancel={() => void stopTalking()}
            className={`touch-none select-none px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition ${
              transmissionState === 'holding'
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : transmissionState === 'locked'
                  ? 'bg-[#2F6F73] border-[#2F6F73] text-white'
                  : 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
            }`}
            aria-label="Toggle Microphone"
          >
            {transmissionState === 'locked' ? (
              <Lock className="w-3.5 h-3.5" />
            ) : transmissionState === 'holding' ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
            <span>
              {transmissionState === 'holding'
                ? 'TALKING'
                : transmissionState === 'locked'
                  ? 'LOCKED'
                  : 'HOLD TO TALK'}
            </span>
          </button>

          {transmissionState === 'holding' && (
            <button
              type="button"
              onClick={() => void lockTalking()}
              className="px-2.5 py-1.5 rounded-lg bg-[#CA8A04] text-white text-xs font-bold"
            >
              Lock
            </button>
          )}

          <button
            type="button"
            onClick={toggleSpeaker}
            className={`p-2 rounded-lg border text-xs font-semibold transition ${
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
            onClick={() => {
              reconnectVoice();
              onReconnect();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A8A]/30 bg-[#FFFDF7] px-3 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reconnect
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
        {members.map((m) => {
          const isSpeaking = allSpeakingIds.has(m.id);
          const isMuted = mutedMemberIds.includes(m.id);
          return (
            <div
              key={m.id}
              className={`rounded-xl border p-2.5 flex flex-col justify-between min-h-[78px] transition-all ${
                isSpeaking
                  ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/40'
                  : 'border-[#E5DAC2] bg-[#FAF5E8]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="w-7 h-7 rounded-full bg-[#1E3A8A] text-white text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden">
                  {m.avatarUrl ? (
                    <img src={m.avatarUrl} alt={m.displayName} className="w-full h-full object-cover" />
                  ) : (
                    m.displayName.slice(0, 2).toUpperCase()
                  )}
                </div>
                {isMuted ? (
                  <MicOff className="w-3.5 h-3.5 text-[#B91C1C]" aria-label="Muted" />
                ) : (
                  <Mic
                    className={`w-3.5 h-3.5 ${isSpeaking ? 'text-emerald-600 animate-pulse' : 'text-[#1E3A8A]/60'}`}
                    aria-label="Unmuted"
                  />
                )}
              </div>
              <div className="mt-2">
                <p className="text-xs font-bold truncate text-[#1E3A8A]">{m.displayName}</p>
                <p className="text-[10px] text-[#3B5998]">
                  {isSpeaking ? 'Speaking...' : isMuted ? 'Muted' : 'Transmitting'}
                </p>
              </div>
            </div>
          );
        })}

        {Array.from({ length: emptySlots }).map((_, i) => (
          <div
            key={`empty-${i}`}
            className="rounded-xl border border-dashed border-[#E5DAC2] bg-[#FFFDF7]/60 p-2.5 flex flex-col items-center justify-center min-h-[78px] text-[#3B5998]/45"
          >
            <UserPlus className="w-4 h-4" />
            <span className="text-[10px] mt-1">Empty Slot</span>
          </div>
        ))}
      </div>
    </section>
  );
}
