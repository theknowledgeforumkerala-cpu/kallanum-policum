import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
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
  UserX,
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
  isHostMuted?: boolean;
}

interface MobileCommsDockProps {
  roomId?: string;
  players: CommsPlayerInfo[];
  currentMemberId: string;
  currentMemberName: string;
  currentMemberAvatar: string;
  isHost?: boolean;
  isHostMuted?: boolean;
  voiceVolume?: number;
  onHostMuteToggle?: (memberId: string, muted: boolean) => void;
  onHostKickClick?: (memberId: string, name: string) => void;
}

export const MobileCommsDock = memo(function MobileCommsDock({
  roomId,
  players,
  currentMemberId,
  currentMemberName,
  currentMemberAvatar,
  isHost = false,
  isHostMuted = false,
  voiceVolume = 100,
  onHostMuteToggle,
  onHostKickClick,
}: MobileCommsDockProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isAtBottom, setIsAtBottom] = useState(true);

  const listRef = useRef<HTMLDivElement | null>(null);

  const {
    micOn,
    speakerOn,
    connectionStatus,
    audioBlocked,
    speakingMemberIds,
    mutedMemberIds,
    isLocalSpeaking,
    toggleMic,
    toggleSpeaker,
    reconnectVoice,
    unlockAudio,
  } = useAudioVoiceChat({
    roomId,
    currentMemberId,
    enabled: true,
    isHostMuted,
    voiceVolume,
  });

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

  const activeSpeakerNames = players
    .filter((p) => speakingMemberIds.includes(p.id))
    .map((p) => p.name);

  return (
    <>
      {/* Persistent Bottom Communication Toolbar (Audio-Only + Text Chat) */}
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
          {/* Left: Mic Toggle + Speaker + Voice Status */}
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              disabled={isHostMuted}
              onClick={() => void toggleMic()}
              aria-label={isHostMuted ? 'Muted by Host' : micOn ? 'Mute Microphone' : 'Unmute Microphone'}
              className={`relative h-10 px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 transition active:scale-95 ${
                isHostMuted
                  ? 'bg-[#B84A39]/80 text-white cursor-not-allowed'
                  : micOn
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-[#B84A39] text-white hover:bg-[#9f3b2c]'
              } ${isLocalSpeaking ? 'ring-2 ring-emerald-300 ring-offset-1' : ''}`}
            >
              {micOn ? <Mic className="w-4 h-4 shrink-0" /> : <MicOff className="w-4 h-4 shrink-0" />}
              <span className="hidden sm:inline">
                {isHostMuted ? 'Host Muted' : micOn ? 'Mic On' : 'Muted'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleSpeaker}
              aria-label={speakerOn ? 'Mute Speaker' : 'Unmute Speaker'}
              className={`h-10 w-10 rounded-xl border flex items-center justify-center transition ${
                speakerOn
                  ? 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#efe5cd]'
                  : 'bg-[#1F2D3D]/10 border-[#1F2D3D]/10 text-[#1F2D3D]/45'
              }`}
            >
              {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Voice Connection + Speaking Indicator */}
            <button
              type="button"
              onClick={reconnectVoice}
              title="Voice connection status (tap to reconnect)"
              className={`h-10 px-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 truncate max-w-[155px] sm:max-w-[220px] ${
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
                  ? 'Reconnecting...'
                  : connectionStatus === 'connecting'
                    ? 'Connecting...'
                    : activeSpeakerNames.length > 0
                      ? `Speaking: ${activeSpeakerNames[0]}`
                      : 'Audio Ready'}
              </span>
            </button>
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
              className={`relative h-10 px-3 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition ${
                chatOpen
                  ? 'bg-[#1F2D3D] border-[#1F2D3D] text-[#F7F1E1]'
                  : 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#efe5cd]'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden sm:inline">Chat</span>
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
              className={`h-10 px-3 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition ${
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
          <div className="w-full sm:max-w-md bg-[#FFFDF7] rounded-t-3xl sm:rounded-3xl border-2 border-[#1F2D3D]/20 shadow-2xl flex flex-col max-h-[70dvh] sm:h-[520px] overflow-hidden animate-page">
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
                const isMuted = p.isHostMuted || mutedMemberIds.includes(p.id) || p.mic === false;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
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
                          {p.isHostMuted
                            ? 'Muted by Host'
                            : isSpeaking
                              ? 'Speaking...'
                              : isMuted
                                ? 'Muted'
                                : 'Listening'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isHost && p.id !== currentMemberId && (
                        <>
                          {onHostMuteToggle && (
                            <button
                              type="button"
                              onClick={() => onHostMuteToggle(p.id, !p.isHostMuted)}
                              title={p.isHostMuted ? 'Unmute Player' : 'Mute Player for Everyone'}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                                p.isHostMuted
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-[#1F2D3D] border-[#1F2D3D]/20 hover:bg-[#F7F1E1]'
                              }`}
                            >
                              {p.isHostMuted ? 'Unmute' : 'Mute'}
                            </button>
                          )}
                          {onHostKickClick && (
                            <button
                              type="button"
                              onClick={() => {
                                setPlayersOpen(false);
                                onHostKickClick(p.id, p.name);
                              }}
                              title="Kick Player"
                              className="p-1.5 rounded-lg bg-[#B84A39]/10 text-[#B84A39] hover:bg-[#B84A39]/20"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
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
