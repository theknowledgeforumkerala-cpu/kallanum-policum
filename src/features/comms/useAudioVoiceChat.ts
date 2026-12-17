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
export type MicTransmissionState = 'muted' | 'holding' | 'locked' | 'permission_denied';

interface UseAudioVoiceChatOptions {
  roomId?: string;
  currentMemberId: string;
  enabled?: boolean;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function useAudioVoiceChat({
  roomId,
  currentMemberId,
  enabled = true,
}: UseAudioVoiceChatOptions) {
  // Mic is ALWAYS muted by default (Push-to-Talk)
  const [transmissionState, setTransmissionState] = useState<MicTransmissionState>('muted');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<VoiceConnectionStatus>(
    enabled ? 'connecting' : 'disconnected'
  );
  const [speakingMemberIds, setSpeakingMemberIds] = useState<string[]>([]);
  const [mutedMemberIds, setMutedMemberIds] = useState<string[]>([currentMemberId]);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [activePeerCount, setActivePeerCount] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const sendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const signalChannelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null>(null);

  const speakerOnRef = useRef(speakerOn);
  const transmissionRef = useRef<MicTransmissionState>(transmissionState);

  const isTransmitting = transmissionState === 'holding' || transmissionState === 'locked';

  useEffect(() => {
    transmissionRef.current = transmissionState;
  }, [transmissionState]);

  useEffect(() => {
    speakerOnRef.current = speakerOn;
    audioElsRef.current.forEach((el) => {
      el.muted = !speakerOn;
      if (speakerOn) {
        el.play().catch(() => setAudioBlocked(true));
      }
    });
  }, [speakerOn]);

  const attachRemoteAudioElement = useCallback((peerId: string, el: HTMLAudioElement) => {
    const existing = audioElsRef.current.get(peerId);
    if (existing) {
      existing.srcObject = null;
      existing.remove();
    }
    el.autoplay = true;
    el.setAttribute('playsinline', 'true');
    el.muted = !speakerOnRef.current;
    el.volume = 1;
    el.style.display = 'none';
    document.body.appendChild(el);
    audioElsRef.current.set(peerId, el);
    el.play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, []);

  const syncLiveKitMutedState = useCallback(
    (room: Room) => {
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
      setActivePeerCount(room.remoteParticipants.size);
    },
    [currentMemberId]
  );

  const cleanupAll = useCallback(() => {
    audioElsRef.current.forEach((el) => {
      el.srcObject = null;
      el.remove();
    });
    audioElsRef.current.clear();

    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    sendersRef.current.clear();
    setActivePeerCount(0);

    if (signalChannelRef.current) {
      try {
        getSupabaseClient().removeChannel(signalChannelRef.current);
      } catch {}
      signalChannelRef.current = null;
    }

    if (roomRef.current) {
      roomRef.current.disconnect();
      roomRef.current = null;
    }
  }, []);

  // Acquire or reuse microphone track ONLY when user presses Push-to-Talk
  const ensureMicTrack = useCallback(async (): Promise<MediaStreamTrack | null> => {
    if (localStreamRef.current) {
      const existing = localStreamRef.current.getAudioTracks()[0];
      if (existing && existing.readyState === 'live') {
        return existing;
      }
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setTransmissionState('permission_denied');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;
      return stream.getAudioTracks()[0] ?? null;
    } catch {
      setTransmissionState('permission_denied');
      return null;
    }
  }, []);

  // Apply actual hardware/WebRTC/LiveKit mute or unmute
  const applyTransmit = useCallback(
    async (active: boolean) => {
      // Update LiveKit if connected
      if (roomRef.current) {
        try {
          if (active) {
            await roomRef.current.localParticipant.setMicrophoneEnabled(true, {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            });
          } else {
            await roomRef.current.localParticipant.setMicrophoneEnabled(false);
          }
          syncLiveKitMutedState(roomRef.current);
        } catch {
          setTransmissionState('permission_denied');
        }
        return;
      }

      // Update WebRTC fallback senders
      if (active) {
        const track = await ensureMicTrack();
        if (!track) return;
        track.enabled = true;
        for (const sender of sendersRef.current.values()) {
          await sender.replaceTrack(track).catch(() => {});
        }
      } else if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }

      setMutedMemberIds((prev) =>
        active
          ? prev.filter((id) => id !== currentMemberId)
          : Array.from(new Set([...prev, currentMemberId]))
      );

      if (signalChannelRef.current) {
        void signalChannelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: { from: currentMemberId, kind: 'mic-state', muted: !active },
        });
      }
    },
    [currentMemberId, ensureMicTrack, syncLiveKitMutedState]
  );

  // Fallback: Real-time WebRTC Audio over Supabase Realtime (Presence + Deterministic Offerer)
  const startSupabaseWebRtcFallback = useCallback(async () => {
    if (!roomId || typeof RTCPeerConnection === 'undefined') {
      setConnectionStatus('disconnected');
      return;
    }

    let supabase;
    try {
      supabase = getSupabaseClient();
    } catch {
      setConnectionStatus('disconnected');
      return;
    }

    setConnectionStatus('connecting');

    const createPeer = (remoteId: string) => {
      const existing = peersRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peersRef.current.set(remoteId, pc);

      // Always create a sendrecv audio transceiver so we can receive audio immediately
      // even before local mic permission is requested, and attach mic track later via replaceTrack
      const liveTrack = localStreamRef.current?.getAudioTracks()[0] ?? null;
      const transceiver = pc.addTransceiver('audio', {
        direction: 'sendrecv',
        streams: localStreamRef.current ? [localStreamRef.current] : [],
      });
      if (liveTrack && (transmissionRef.current === 'holding' || transmissionRef.current === 'locked')) {
        liveTrack.enabled = true;
        void transceiver.sender.replaceTrack(liveTrack);
      }
      sendersRef.current.set(remoteId, transceiver.sender);

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        const audioEl = document.createElement('audio');
        audioEl.srcObject = stream;
        attachRemoteAudioElement(remoteId, audioEl);
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && signalChannelRef.current) {
          void signalChannelRef.current.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: {
              from: currentMemberId,
              to: remoteId,
              kind: 'ice',
              candidate: ev.candidate.toJSON(),
            },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peersRef.current.delete(remoteId);
          sendersRef.current.delete(remoteId);
        }
        setActivePeerCount(peersRef.current.size);
      };

      setActivePeerCount(peersRef.current.size);
      return pc;
    };

    const initiateOfferIfLowerId = async (remoteId: string, channel: NonNullable<typeof signalChannelRef.current>) => {
      if (remoteId === currentMemberId) return;
      const pc = createPeer(remoteId);
      if (currentMemberId < remoteId && pc.signalingState === 'stable' && !pc.remoteDescription) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await channel.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: { from: currentMemberId, to: remoteId, kind: 'offer', sdp: offer },
        });
      }
    };

    const channel = supabase.channel(`voice-signal:${roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: currentMemberId },
      },
    });
    signalChannelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        Object.keys(state).forEach((peerId) => {
          if (peerId !== currentMemberId) {
            void initiateOfferIfLowerId(peerId, channel);
          }
        });
      })
      .on('presence', { event: 'join' }, ({ key }) => {
        if (key && key !== currentMemberId) {
          void initiateOfferIfLowerId(key, channel);
        }
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (!key) return;
        const pc = peersRef.current.get(key);
        if (pc) {
          pc.close();
          peersRef.current.delete(key);
          sendersRef.current.delete(key);
        }
        const el = audioElsRef.current.get(key);
        if (el) {
          el.srcObject = null;
          el.remove();
          audioElsRef.current.delete(key);
        }
        setActivePeerCount(peersRef.current.size);
      })
      .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
        if (!payload || (payload.to && payload.to !== currentMemberId)) return;
        const fromId = String(payload.from || '');
        if (!fromId || fromId === currentMemberId) return;

        try {
          if (payload.kind === 'offer') {
            const pc = createPeer(fromId);
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await channel.send({
              type: 'broadcast',
              event: 'webrtc-signal',
              payload: { from: currentMemberId, to: fromId, kind: 'answer', sdp: answer },
            });
          } else if (payload.kind === 'answer') {
            const pc = peersRef.current.get(fromId);
            if (pc && pc.signalingState !== 'stable') {
              await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            }
          } else if (payload.kind === 'ice' && payload.candidate) {
            const pc = peersRef.current.get(fromId);
            if (pc) {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
            }
          } else if (payload.kind === 'mic-state') {
            setMutedMemberIds((prev) =>
              payload.muted
                ? Array.from(new Set([...prev, fromId]))
                : prev.filter((id) => id !== fromId)
            );
            setSpeakingMemberIds((prev) =>
              payload.muted ? prev.filter((id) => id !== fromId) : Array.from(new Set([...prev, fromId]))
            );
          }
        } catch {
          // Ignore transient signaling errors
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          await channel.track({ memberId: currentMemberId, joinedAt: Date.now() });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('reconnecting');
        }
      });
  }, [attachRemoteAudioElement, currentMemberId, roomId]);

  const connectVoice = useCallback(async () => {
    if (!enabled || !roomId) {
      setConnectionStatus('disconnected');
      return;
    }

    cleanupAll();
    const livekitUrl = import.meta.env.VITE_LIVEKIT_URL as string | undefined;
    const hasRealLiveKit = Boolean(livekitUrl && !livekitUrl.includes('your-livekit-server'));

    if (!hasRealLiveKit) {
      await startSupabaseWebRtcFallback();
      return;
    }

    setConnectionStatus('connecting');
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.functions.invoke('livekit-token', {
        body: { roomId, memberId: currentMemberId },
      });
      if (error || !data?.token) {
        await startSupabaseWebRtcFallback();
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

      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        setAudioBlocked(!room.canPlaybackAudio);
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setSpeakingMemberIds(speakers.map((s) => s.identity));
      });

      room.on(RoomEvent.TrackMuted, () => syncLiveKitMutedState(room));
      room.on(RoomEvent.TrackUnmuted, () => syncLiveKitMutedState(room));
      room.on(RoomEvent.ParticipantConnected, () => syncLiveKitMutedState(room));
      room.on(RoomEvent.ParticipantDisconnected, () => syncLiveKitMutedState(room));

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const el = track.attach() as HTMLAudioElement;
        attachRemoteAudioElement(participant.identity, el);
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

      await room.connect(livekitUrl!, data.token);
      await room.startAudio().catch(() => setAudioBlocked(true));
      // Keep mic muted by default on join
      await room.localParticipant.setMicrophoneEnabled(false);

      roomRef.current = room;
      setConnectionStatus('connected');
      setAudioBlocked(!room.canPlaybackAudio);
      syncLiveKitMutedState(room);
    } catch {
      await startSupabaseWebRtcFallback();
    }
  }, [
    attachRemoteAudioElement,
    cleanupAll,
    currentMemberId,
    enabled,
    roomId,
    startSupabaseWebRtcFallback,
    syncLiveKitMutedState,
  ]);

  useEffect(() => {
    void connectVoice();
    return () => {
      cleanupAll();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
  }, [roomId, currentMemberId, enabled]);

  // Safety guard: never leave mic transmitting if tab loses focus or visibility
  useEffect(() => {
    const handleInterrupt = () => {
      if (transmissionRef.current === 'holding') {
        setTransmissionState('muted');
        void applyTransmit(false);
      }
    };
    const handleVisibility = () => {
      if (document.hidden) handleInterrupt();
    };
    window.addEventListener('blur', handleInterrupt);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleInterrupt);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [applyTransmit]);

  // Local microphone audio-level monitor while transmitting
  useEffect(() => {
    if (!enabled || !isTransmitting || !localStreamRef.current) {
      setLocalSpeaking(false);
      return;
    }

    let stopped = false;
    let rafId = 0;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setLocalSpeaking(true);
      return;
    }

    try {
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(localStreamRef.current);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let lastSample = 0;
      const tick = (now: number) => {
        if (stopped) return;
        if (now - lastSample > 120) {
          lastSample = now;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setLocalSpeaking(avg > 10);
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => {
        stopped = true;
        cancelAnimationFrame(rafId);
        void ctx.close().catch(() => {});
      };
    } catch {
      setLocalSpeaking(true);
      return () => {
        stopped = true;
      };
    }
  }, [enabled, isTransmitting]);

  const unlockAudio = useCallback(async () => {
    if (roomRef.current) {
      await roomRef.current.startAudio().catch(() => {});
    }
    const results = await Promise.allSettled(
      Array.from(audioElsRef.current.values()).map((el) => {
        el.muted = !speakerOnRef.current;
        return el.play();
      })
    );
    if (!results.some((r) => r.status === 'rejected')) {
      setAudioBlocked(false);
    }
  }, []);

  // Push-to-Talk: Press & Hold
  const startTalking = useCallback(async () => {
    void unlockAudio();
    if (transmissionRef.current === 'locked') return;
    setTransmissionState('holding');
    await applyTransmit(true);
  }, [applyTransmit, unlockAudio]);

  // Push-to-Talk: Release / Cancel (ignored if Locked)
  const stopTalking = useCallback(async () => {
    if (transmissionRef.current === 'locked') return;
    if (transmissionRef.current === 'permission_denied') return;
    setTransmissionState('muted');
    await applyTransmit(false);
  }, [applyTransmit]);

  // Lock-to-Talk: Keep transmitting after release
  const lockTalking = useCallback(async () => {
    void unlockAudio();
    setTransmissionState('locked');
    await applyTransmit(true);
  }, [applyTransmit, unlockAudio]);

  const unlockTalking = useCallback(async () => {
    setTransmissionState('muted');
    await applyTransmit(false);
  }, [applyTransmit]);

  const toggleSpeaker = useCallback(() => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (next) void unlockAudio();
  }, [speakerOn, unlockAudio]);

  const reconnectVoice = useCallback(() => {
    void unlockAudio();
    void connectVoice();
  }, [connectVoice, unlockAudio]);

  const effectiveSpeakingIds =
    localSpeaking && isTransmitting
      ? Array.from(new Set([...speakingMemberIds, currentMemberId]))
      : speakingMemberIds.filter((id) => id !== currentMemberId);

  const effectiveMutedIds = !isTransmitting
    ? Array.from(new Set([...mutedMemberIds, currentMemberId]))
    : mutedMemberIds.filter((id) => id !== currentMemberId);

  return {
    micOn: isTransmitting,
    transmissionState,
    speakerOn,
    connectionStatus,
    audioBlocked,
    activePeerCount,
    speakingMemberIds: effectiveSpeakingIds,
    mutedMemberIds: effectiveMutedIds,
    isLocalSpeaking: localSpeaking && isTransmitting,
    startTalking,
    stopTalking,
    lockTalking,
    unlockTalking,
    toggleSpeaker,
    reconnectVoice,
    unlockAudio,
  };
}
