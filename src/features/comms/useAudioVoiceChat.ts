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
  isHostMuted?: boolean;
  voiceVolume?: number; // 0..100
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function useAudioVoiceChat({
  roomId,
  currentMemberId,
  enabled = true,
  isHostMuted = false,
  voiceVolume = 100,
}: UseAudioVoiceChatOptions) {
  const [micOn, setMicOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<VoiceConnectionStatus>(
    enabled ? 'connecting' : 'disconnected'
  );
  const [speakingMemberIds, setSpeakingMemberIds] = useState<string[]>([]);
  const [mutedMemberIds, setMutedMemberIds] = useState<string[]>([]);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const signalChannelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null>(null);
  const speakerOnRef = useRef(speakerOn);
  const micOnRef = useRef(micOn && !isHostMuted);
  const volumeRef = useRef(Math.max(0, Math.min(1, voiceVolume / 100)));

  useEffect(() => {
    volumeRef.current = Math.max(0, Math.min(1, voiceVolume / 100));
    audioElsRef.current.forEach((el) => {
      el.volume = volumeRef.current;
    });
  }, [voiceVolume]);

  useEffect(() => {
    speakerOnRef.current = speakerOn;
    audioElsRef.current.forEach((el) => {
      el.muted = !speakerOn;
      el.volume = volumeRef.current;
      if (speakerOn) {
        el.play().catch(() => setAudioBlocked(true));
      }
    });
  }, [speakerOn]);

  useEffect(() => {
    const effective = micOn && !isHostMuted;
    micOnRef.current = effective;
    if (roomRef.current) {
      void roomRef.current.localParticipant
        .setMicrophoneEnabled(effective, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        })
        .catch(() => {});
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = effective;
      });
    }
  }, [isHostMuted, micOn]);

  const attachRemoteAudioElement = useCallback((peerId: string, el: HTMLAudioElement) => {
    const existing = audioElsRef.current.get(peerId);
    if (existing) {
      existing.srcObject = null;
      existing.remove();
    }
    el.autoplay = true;
    el.setAttribute('playsinline', 'true');
    el.muted = !speakerOnRef.current;
    el.volume = volumeRef.current;
    el.style.display = 'none';
    document.body.appendChild(el);
    audioElsRef.current.set(peerId, el);
    el.play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, []);

  const syncMutedState = useCallback(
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

  // Fallback: Real-time WebRTC Audio over Supabase Realtime Signaling when LiveKit is not configured
  const startSupabaseWebRtcFallback = useCallback(async () => {
    if (!roomId || typeof RTCPeerConnection === 'undefined') {
      setConnectionStatus('connected');
      return;
    }

    let supabase;
    try {
      supabase = getSupabaseClient();
    } catch {
      setConnectionStatus('connected');
      return;
    }

    setConnectionStatus('connecting');

    // Ensure local mic stream is available if permission granted
    if (!localStreamRef.current && navigator.mediaDevices?.getUserMedia) {
      try {
        localStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = micOnRef.current;
        });
      } catch {
        // Still allow listening even if mic permission is denied
      }
    }

    const createPeer = (remoteId: string) => {
      const existing = peersRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peersRef.current.set(remoteId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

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
        }
      };

      return pc;
    };

    const channel = supabase.channel(`voice-signal:${roomId}`, {
      config: { broadcast: { self: false } },
    });
    signalChannelRef.current = channel;

    channel
      .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
        if (!payload || (payload.to && payload.to !== currentMemberId)) return;
        const fromId = String(payload.from || '');
        if (!fromId || fromId === currentMemberId) return;

        try {
          if (payload.kind === 'join') {
            const pc = createPeer(fromId);
            // Deterministic offerer to avoid glare
            if (currentMemberId < fromId) {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              await channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { from: currentMemberId, to: fromId, kind: 'offer', sdp: offer },
              });
            }
          } else if (payload.kind === 'offer') {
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
          }
        } catch {
          // Ignore transient signaling errors
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          void channel.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: { from: currentMemberId, kind: 'join' },
          });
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

      room.on(RoomEvent.TrackMuted, () => syncMutedState(room));
      room.on(RoomEvent.TrackUnmuted, () => syncMutedState(room));
      room.on(RoomEvent.ParticipantConnected, () => syncMutedState(room));
      room.on(RoomEvent.ParticipantDisconnected, () => syncMutedState(room));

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
      await room.localParticipant.setMicrophoneEnabled(micOnRef.current, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });

      roomRef.current = room;
      setConnectionStatus('connected');
      setAudioBlocked(!room.canPlaybackAudio);
      syncMutedState(room);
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
    syncMutedState,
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

  // Local microphone audio-level monitor for speaking indicator
  useEffect(() => {
    if (!enabled || !micOn || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setLocalSpeaking(false);
      return;
    }

    let stopped = false;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let audioCtx: AudioContext | null = null;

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
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(s);
        const analyser = audioCtx.createAnalyser();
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
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [enabled, micOn]);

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
    const anyRejected = results.some((r) => r.status === 'rejected');
    if (!anyRejected) {
      setAudioBlocked(false);
    }
  }, []);

  // Recover audio output on tab resume and handle Bluetooth/headphone device switching
  useEffect(() => {
    if (!enabled) return;

    const handleVisibility = () => {
      if (!document.hidden && speakerOnRef.current) {
        void unlockAudio();
      }
    };

    const handleDeviceChange = () => {
      if (roomRef.current && micOnRef.current) {
        void roomRef.current.localParticipant
          .setMicrophoneEnabled(true, {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          })
          .catch(() => {});
      }
      if (speakerOnRef.current) {
        void unlockAudio();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
    };
  }, [enabled, unlockAudio]);

  const toggleMic = useCallback(async () => {
    if (isHostMuted) return; // Server-enforced host mute cannot be bypassed locally
    const next = !micOn;
    setMicOn(next);
    void unlockAudio();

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
      return;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    if (signalChannelRef.current) {
      void signalChannelRef.current.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { from: currentMemberId, kind: 'mic-state', muted: !next },
      });
    }
  }, [currentMemberId, isHostMuted, micOn, syncMutedState, unlockAudio]);

  const toggleSpeaker = useCallback(() => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (next) void unlockAudio();
  }, [speakerOn, unlockAudio]);

  const reconnectVoice = useCallback(() => {
    void unlockAudio();
    void connectVoice();
  }, [connectVoice, unlockAudio]);

  const effectiveMicOn = micOn && !isHostMuted;

  const effectiveSpeakingIds =
    localSpeaking && effectiveMicOn
      ? Array.from(new Set([...speakingMemberIds, currentMemberId]))
      : speakingMemberIds.filter((id) => id !== currentMemberId);

  const effectiveMutedIds = !effectiveMicOn
    ? Array.from(new Set([...mutedMemberIds, currentMemberId]))
    : mutedMemberIds.filter((id) => id !== currentMemberId);

  return {
    micOn: effectiveMicOn,
    speakerOn,
    connectionStatus,
    audioBlocked,
    speakingMemberIds: effectiveSpeakingIds,
    mutedMemberIds: effectiveMutedIds,
    isLocalSpeaking: localSpeaking && effectiveMicOn,
    toggleMic,
    toggleSpeaker,
    reconnectVoice,
    unlockAudio,
  };
}
