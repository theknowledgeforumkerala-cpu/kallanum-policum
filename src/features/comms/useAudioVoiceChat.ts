import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioPresets,
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import { getSupabaseClient } from '@/lib/supabase/client';

export type VoiceConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'disconnected';

interface UseAudioVoiceChatOptions {
  roomId?: string;
  currentMemberId: string;
  enabled?: boolean;
}

export function useAudioVoiceChat({
  roomId,
  currentMemberId,
  enabled = true,
}: UseAudioVoiceChatOptions) {
  const [micOn, setMicOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<VoiceConnectionStatus>(
    enabled ? 'connected' : 'disconnected'
  );
  const [speakingMemberIds, setSpeakingMemberIds] = useState<string[]>([]);
  const [mutedMemberIds, setMutedMemberIds] = useState<string[]>([]);
  const [localSpeaking, setLocalSpeaking] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const livekitUrl = import.meta.env.VITE_LIVEKIT_URL as string | undefined;

  const syncMutedState = useCallback((room: Room) => {
    const muted: string[] = [];
    if (!room.localParticipant.isMicrophoneEnabled) {
      muted.push(currentMemberId);
    }
    room.remoteParticipants.forEach((p: RemoteParticipant) => {
      if (!p.isMicrophoneEnabled) {
        muted.push(p.identity);
      }
    });
    setMutedMemberIds(muted);
  }, [currentMemberId]);

  const cleanupRoom = useCallback(() => {
    audioElsRef.current.forEach((el) => {
      el.srcObject = null;
      el.remove();
    });
    audioElsRef.current.clear();
    if (roomRef.current) {
      roomRef.current.disconnect();
      roomRef.current = null;
    }
  }, []);

  const connectLiveKit = useCallback(async () => {
    if (!enabled || !roomId || !livekitUrl || livekitUrl.includes('your-livekit-server')) {
      setConnectionStatus('connected');
      return;
    }

    cleanupRoom();
    setConnectionStatus('connecting');

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.functions.invoke('livekit-token', {
        body: { roomId, memberId: currentMemberId },
      });
      if (error || !data?.token) {
        setConnectionStatus('reconnecting');
        return;
      }

      const room = new Room({
        adaptiveStream: false,
        dynacast: false,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        publishDefaults: {
          dtx: true,
          red: true,
          audioPreset: AudioPresets.speech,
        },
      });

      room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        if (state === ConnectionState.Connected) setConnectionStatus('connected');
        else if (state === ConnectionState.Reconnecting) setConnectionStatus('reconnecting');
        else if (state === ConnectionState.Connecting) setConnectionStatus('connecting');
        else setConnectionStatus('disconnected');
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setSpeakingMemberIds(speakers.map((s) => s.identity));
      });

      room.on(RoomEvent.TrackMuted, () => syncMutedState(room));
      room.on(RoomEvent.TrackUnmuted, () => syncMutedState(room));
      room.on(RoomEvent.ParticipantConnected, () => syncMutedState(room));
      room.on(RoomEvent.ParticipantDisconnected, () => syncMutedState(room));

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const el = track.attach() as HTMLAudioElement;
        el.autoplay = true;
        el.muted = !speakerOn;
        el.style.display = 'none';
        document.body.appendChild(el);
        audioElsRef.current.set(participant.identity, el);
      });

      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub, participant) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach();
        const el = audioElsRef.current.get(participant.identity);
        if (el) {
          el.remove();
          audioElsRef.current.delete(participant.identity);
        }
      });

      await room.connect(livekitUrl, data.token);
      await room.localParticipant.setMicrophoneEnabled(micOn, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });

      roomRef.current = room;
      setConnectionStatus('connected');
      syncMutedState(room);
    } catch {
      setConnectionStatus('reconnecting');
    }
  }, [cleanupRoom, currentMemberId, enabled, livekitUrl, micOn, roomId, speakerOn, syncMutedState]);

  useEffect(() => {
    void connectLiveKit();
    return () => cleanupRoom();
  }, [roomId, currentMemberId, enabled]);

  // Local microphone audio-level monitor for immediate speaking feedback
  useEffect(() => {
    if (!enabled || !micOn || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setLocalSpeaking(false);
      return;
    }

    let stopped = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        let lastSample = 0;
        const tick = (now: number) => {
          if (stopped) return;
          // Throttle state updates (~8fps) so voice meter never blocks 3D/paper animations
          if (now - lastSample > 120) {
            lastSample = now;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setLocalSpeaking(avg > 14);
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      })
      .catch(() => setLocalSpeaking(false));

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [enabled, micOn]);

  const toggleMic = useCallback(async () => {
    const next = !micOn;
    setMicOn(next);
    if (roomRef.current) {
      try {
        await roomRef.current.localParticipant.setMicrophoneEnabled(next, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
        syncMutedState(roomRef.current);
      } catch {
        setConnectionStatus('reconnecting');
      }
    }
  }, [micOn, syncMutedState]);

  const toggleSpeaker = useCallback(() => {
    const next = !speakerOn;
    setSpeakerOn(next);
    audioElsRef.current.forEach((el) => {
      el.muted = !next;
    });
  }, [speakerOn]);

  const reconnectVoice = useCallback(() => {
    void connectLiveKit();
  }, [connectLiveKit]);

  const effectiveSpeakingIds = localSpeaking
    ? Array.from(new Set([...speakingMemberIds, currentMemberId]))
    : speakingMemberIds.filter((id) => id !== currentMemberId);

  const effectiveMutedIds = !micOn
    ? Array.from(new Set([...mutedMemberIds, currentMemberId]))
    : mutedMemberIds.filter((id) => id !== currentMemberId);

  return {
    micOn,
    speakerOn,
    connectionStatus,
    speakingMemberIds: effectiveSpeakingIds,
    mutedMemberIds: effectiveMutedIds,
    isLocalSpeaking: localSpeaking && micOn,
    toggleMic,
    toggleSpeaker,
    reconnectVoice,
  };
}
