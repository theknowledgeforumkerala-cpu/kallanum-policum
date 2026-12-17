import { memo, useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import {
  Mic,
  MicOff,
  MessageSquare,
  Users,
  Send,
  X,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  ArrowDown,
  Crown,
  Lock,
  Unlock,
  AlertCircle,
} from 'lucide-react';
import { useAudioVoiceChat } from '@/features/comms/useAudioVoiceChat';
import { useRoomChat } from '@/features/comms/useRoomChat';

export interface CommsPlayerInfo {
  id: string;
  name: string;
  avatar: string;
  isHost?: boolean;
  isMe?: boolean;
  mic?: boolean;
}

interface MobileCommsDockProps {
  roomId?: string;
  players: CommsPlayerInfo[];
  currentMemberId: string;
  currentMemberName: string;
  currentMemberAvatar: string;
}

export const MobileCommsDock = memo(function MobileCommsDock({
  roomId,
  players,
  currentMemberId,
  currentMemberName,
  currentMemberAvatar,
}: MobileCommsDockProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isAtBottom, setIsAtBottom] = useState(true);

  const listRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);

  const {
    transmissionState,
    speakerOn,
    connectionStatus,
    audioBlocked,
    speakingMemberIds,
    mutedMemberIds,
    isLocalSpeaking,
    startTalking,
    stopTalking,
    lockTalking,
    unlockTalking,
    toggleSpeaker,
    reconnectVoice,
    unlockAudio,
  } = useAudioVoiceChat({ roomId, currentMemberId, enabled: true });

  const { messages, unreadCount, hasNewMessage, sendMessage, markAllRead } = useRoomChat({
    roomId,
    currentMemberId,
    currentMemberName,
    currentMemberAvatar,
    isOpen: chatOpen,
  });

  useEffect(() => {
    if (chatOpen && isAtBottom && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatOpen, isAtBottom, messages.length]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    setIsAtBottom(nearBottom);
    if (nearBottom && hasNewMessage) {
      markAllRead();
    }
  };

  const scrollToBottom = () => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
    setIsAtBottom(true);
    markAllRead();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void sendMessage(draft);
    setDraft('');
    setIsAtBottom(true);
  };

  const handlePttPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (transmissionState === 'locked') {
      void unlockTalking();
      return;
    }
    dragStartYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    void startTalking();
  };

  const handlePttPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (transmissionState !== 'holding' || dragStartYRef.current === null) return;
    if (dragStartYRef.current - e.clientY > 44) {
      dragStartYRef.current = null;
      void lockTalking();
    }
  };

  const handlePttPointerEnd = () => {
    dragStartYRef.current = null;
    if (transmissionState === 'holding') {
      void stopTalking();
    }
  };

  const activeSpeakerNames = players
    .filter((p) => speakingMemberIds.includes(p.id))
    .map((p) => p.name);

  const pttButtonLabel =
    transmissionState === 'holding'
      ? 'TALKING... (SLIDE UP TO LOCK)'
      : transmissionState === 'locked'
        ? 'LOCKED • TAP TO STOP'
        : transmissionState === 'permission_denied'
          ? 'MIC DENIED • TAP TO RETRY'
          : 'HOLD TO TALK';

  return (
    <>
      {/* Persistent Bottom Walkie-Talkie + Text Chat Toolbar */}
      <div className="fixed bottom-0 inset-x-0 z-40 px-3 pb-2 pt-1 pointer-events-none">
        {audioBlocked && (
          <div className="max-w-3xl mx-auto mb-1.5 flex justify-center pointer-events-auto">
            <button
              type="button"
              onClick={() => void unlockAudio()}
              className="px-4 py-1.5 rounded-full bg-[#C9972C] text-white text-xs font-extrabold shadow-lg animate-bounce flex items-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5" /> Tap to Enable Voice Audio
            </button>
          </div>
        )}

        <div className="max-w-3xl mx-auto pointer-events-auto rounded-2xl bg-[#FFFDF7]/95 backdrop-blur-md border-2 border-[#1F2D3D]/20 shadow-xl px-2.5 py-2 flex items-center justify-between gap-2">
          {/* Left: Speaker + Room Connection Status */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleSpeaker}
              aria-label={speakerOn ? 'Mute Speaker' : 'Unmute Speaker'}
              className={`h-11 w-10 rounded-xl border flex items-center justify-center transition ${
                speakerOn
                  ? 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#efe5cd]'
                  : 'bg-[#1F2D3D]/10 border-[#1F2D3D]/10 text-[#1F2D3D]/45'
              }`}
            >
              {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={reconnectVoice}
              title="Voice room connectivity (tap to reconnect)"
              className={`h-11 px-2.5 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 max-w-[115px] sm:max-w-[165px] ${
                connectionStatus === 'connected'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                    ? 'bg-amber-50 border-amber-300 text-amber-800 animate-pulse'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {connectionStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {connectionStatus === 'reconnecting'
                  ? 'RECONNECTING'
                  : connectionStatus === 'connecting'
                    ? 'CONNECTING'
                    : connectionStatus === 'disconnected'
                      ? 'DISCONNECTED'
                      : activeSpeakerNames.length > 0
                        ? activeSpeakerNames[0]
                        : 'CONNECTED'}
              </span>
            </button>
          </div>

          {/* Center: Large Push-to-Talk Walkie-Talkie Button + Lock Control */}
          <div className="flex-1 flex items-center justify-center gap-1.5 min-w-0">
            <button
              type="button"
              onPointerDown={handlePttPointerDown}
              onPointerMove={handlePttPointerMove}
              onPointerUp={handlePttPointerEnd}
              onPointerCancel={handlePttPointerEnd}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Hold to Talk"
              className={`touch-none select-none flex-1 max-w-[260px] h-11 px-3 rounded-xl font-extrabold text-xs tracking-wide flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                transmissionState === 'holding'
                  ? 'bg-emerald-600 text-white shadow-lg ring-2 ring-emerald-300'
                  : transmissionState === 'locked'
                    ? 'bg-[#2F6F73] text-white shadow-lg ring-2 ring-[#2F6F73]/40'
                    : transmissionState === 'permission_denied'
                      ? 'bg-[#B84A39] text-white'
                      : 'bg-[#1F2D3D] text-[#F7F1E1] hover:bg-[#2a3b4f]'
              } ${isLocalSpeaking ? 'animate-pulse' : ''}`}
            >
              {transmissionState === 'permission_denied' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : transmissionState === 'locked' ? (
                <Lock className="w-4 h-4 shrink-0" />
              ) : transmissionState === 'holding' ? (
                <Mic className="w-4 h-4 shrink-0 animate-bounce" />
              ) : (
                <MicOff className="w-4 h-4 shrink-0 opacity-80" />
              )}
              <span className="truncate">{pttButtonLabel}</span>
            </button>

            {transmissionState === 'holding' && (
              <button
                type="button"
                onClick={() => void lockTalking()}
                aria-label="Lock Microphone"
                title="Lock-to-Talk"
                className="h-11 px-2.5 rounded-xl bg-[#C9972C] text-white font-extrabold text-[10px] flex items-center gap-1 shrink-0 shadow"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">LOCK</span>
              </button>
            )}

            {transmissionState === 'locked' && (
              <button
                type="button"
                onClick={() => void unlockTalking()}
                aria-label="Unlock Microphone"
                title="Unlock & Mute"
                className="h-11 px-2.5 rounded-xl bg-[#B84A39] text-white font-extrabold text-[10px] flex items-center gap-1 shrink-0 shadow"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">STOP</span>
              </button>
            )}
          </div>

          {/* Right: Text Chat + Player List */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPlayersOpen(false);
                setChatOpen((o) => !o);
                markAllRead();
              }}
              aria-label="Toggle Text Chat"
              className={`relative h-11 px-2.5 rounded-xl border font-bold text-xs flex items-center gap-1 transition ${
                chatOpen
                  ? 'bg-[#1F2D3D] border-[#1F2D3D] text-[#F7F1E1]'
                  : 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#efe5cd]'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#B84A39] text-white text-[10px] font-extrabold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setChatOpen(false);
                setPlayersOpen((o) => !o);
              }}
              aria-label="Toggle Player List"
              className={`h-11 px-2.5 rounded-xl border font-bold text-xs flex items-center gap-1 transition ${
                playersOpen
                  ? 'bg-[#1F2D3D] border-[#1F2D3D] text-[#F7F1E1]'
                  : 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#efe5cd]'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{players.length}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Text Chat Bottom Sheet / Drawer */}
      {chatOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center sm:justify-end sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FFFDF7] rounded-t-3xl sm:rounded-3xl border-2 border-[#1F2D3D]/20 shadow-2xl flex flex-col max-h-[75vh] sm:h-[520px] overflow-hidden animate-page">
            <div className="px-4 py-3 border-b border-[#1F2D3D]/15 bg-[#F7F1E1] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#2F6F73]" />
                <h3 className="font-bold text-sm text-[#1F2D3D]">Room Text Chat</h3>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close Chat"
                className="p-1.5 rounded-lg hover:bg-[#1F2D3D]/10 text-[#1F2D3D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              ref={listRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto p-3 space-y-2.5 relative"
            >
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#1F2D3D]/45 italic py-10">
                  No messages yet. Say hello to the table!
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.memberId === currentMemberId;
                  const time = new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={m.id}
                      className={`flex items-end gap-2 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                    >
                      <div className="w-7 h-7 rounded-full bg-[#1F2D3D] text-[#F7F1E1] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                        {m.senderAvatar || m.senderName.slice(0, 2).toUpperCase()}
                      </div>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3 py-2 text-xs ${
                          isMine
                            ? 'bg-[#1F2D3D] text-[#F7F1E1] rounded-br-sm'
                            : 'bg-[#F7F1E1] text-[#1F2D3D] border border-[#1F2D3D]/10 rounded-bl-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 mb-0.5">
                          <span className="font-extrabold text-[10px] opacity-80">{m.senderName}</span>
                          <span className="text-[9px] opacity-60">{time}</span>
                        </div>
                        <p className="leading-snug break-words">{m.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {hasNewMessage && !isAtBottom && (
              <button
                type="button"
                onClick={scrollToBottom}
                className="mx-auto mb-1 px-3 py-1 rounded-full bg-[#2F6F73] text-white text-[11px] font-bold flex items-center gap-1 shadow"
              >
                <ArrowDown className="w-3 h-3" /> New message
              </button>
            )}

            <form
              onSubmit={handleSubmit}
              className="p-2.5 border-t border-[#1F2D3D]/15 bg-[#FFFDF7] flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a message..."
                maxLength={500}
                className="flex-1 rounded-xl border border-[#1F2D3D]/20 bg-[#F7F1E1]/60 px-3 py-2 text-xs text-[#1F2D3D] focus:outline-none focus:border-[#2F6F73]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send Message"
                className="h-9 px-3.5 rounded-xl bg-[#2F6F73] text-white font-bold text-xs flex items-center gap-1 disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Player List Drawer / Bottom Sheet */}
      {playersOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center sm:justify-end sm:p-4">
          <div className="w-full sm:max-w-sm bg-[#FFFDF7] rounded-t-3xl sm:rounded-3xl border-2 border-[#1F2D3D]/20 shadow-2xl flex flex-col max-h-[70vh] overflow-hidden animate-page">
            <div className="px-4 py-3 border-b border-[#1F2D3D]/15 bg-[#F7F1E1] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#2F6F73]" />
                <h3 className="font-bold text-sm text-[#1F2D3D]">
                  Voice Players ({players.length}/15)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlayersOpen(false)}
                aria-label="Close Player List"
                className="p-1.5 rounded-lg hover:bg-[#1F2D3D]/10 text-[#1F2D3D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2 overflow-y-auto">
              {players.map((p) => {
                const isSpeaking = speakingMemberIds.includes(p.id);
                const isMuted = mutedMemberIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                      isSpeaking
                        ? 'bg-emerald-50 border-emerald-400'
                        : 'bg-[#F7F1E1]/70 border-[#1F2D3D]/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#1F2D3D] text-[#F7F1E1] text-[11px] font-extrabold flex items-center justify-center shrink-0">
                        {p.avatar}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-[#1F2D3D] truncate">{p.name}</span>
                          {p.isHost && <Crown className="w-3 h-3 text-[#C9972C] shrink-0" />}
                        </div>
                        <span className="text-[10px] text-[#1F2D3D]/60">
                          {isSpeaking ? 'Speaking...' : isMuted ? 'Muted' : 'Transmitting'}
                        </span>
                      </div>
                    </div>
                    {isMuted ? (
                      <MicOff className="w-4 h-4 text-[#B84A39] shrink-0" />
                    ) : (
                      <Mic
                        className={`w-4 h-4 shrink-0 ${
                          isSpeaking ? 'text-emerald-600 animate-pulse' : 'text-[#2F6F73]'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
});
