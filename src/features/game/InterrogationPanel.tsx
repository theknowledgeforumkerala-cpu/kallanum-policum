import { useState } from 'react';
import { Clock, MessageSquare, Send, Shield, Eye } from 'lucide-react';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';
import type { GameRole, RoomMember, RoundState } from '@/lib/types/game';

const QUICK_RESPONSES = [
  "I didn't see anything.",
  'I suspect someone.',
  "I'm innocent!",
  'I have information.',
  'No comment.',
];

interface InterrogationPanelProps {
  round: RoundState;
  me: RoomMember;
  activeMembers: RoomMember[];
  mySecretRole: GameRole | null;
  mySlipOpen: boolean;
  onOpenSlip: () => void;
  mySuspicionId: string | null;
  secondsRemaining: number | null;
  loadingAction: string | null;
  onAskQuestion: (question: string) => void;
  onRespond: (responseText: string) => void;
  onSubmitSuspicion: (suspectedMemberId: string) => void;
  onProceedToGuess: () => void;
}

export function InterrogationPanel({
  round,
  me,
  activeMembers,
  mySecretRole,
  mySlipOpen,
  onOpenSlip,
  mySuspicionId,
  secondsRemaining,
  loadingAction,
  onAskQuestion,
  onRespond,
  onSubmitSuspicion,
  onProceedToGuess,
}: InterrogationPanelProps) {
  const [questionInput, setQuestionInput] = useState('');
  const [replyInput, setReplyInput] = useState('');

  const isMePolice = round.policeMemberId === me.id || Boolean(mySecretRole?.isPolice);
  const interrogation = round.interrogation;
  const responses = interrogation?.responses ?? [];
  const myResponse = responses.find((r) => r.memberId === me.id);
  const eligibleSuspects = activeMembers.filter((m) => m.id !== me.id);

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto p-3 sm:p-5 flex flex-col gap-3 animate-page">
      {/* Header Banner + Timer */}
      <div className="bg-[#FFFDF7] border-2 border-[#1F2D3D]/15 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 paper-card-shadow">
        <div className="flex items-center gap-2.5">
          <CharacterIllustration roleId="police" roleName="Police" size="xs" />
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#B84A39]">
              Police Interrogation
            </div>
            <div className="text-sm font-extrabold text-[#1F2D3D]">
              {isMePolice ? 'Ask the table before making your guess' : 'Answer the Police & note your suspicion'}
            </div>
          </div>
        </div>

        {secondsRemaining !== null && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C9972C]/15 border border-[#C9972C]/40 text-xs font-extrabold text-[#1F2D3D]">
            <Clock className="w-3.5 h-3.5 text-[#B84A39]" />
            {secondsRemaining}s
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left: Secret Role Card (Compact) */}
        <div className="lg:col-span-4 bg-[#FFFDF7] border-2 border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow text-center">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#C9972C] mb-2">
            Your Private Role
          </div>
          {!mySlipOpen && mySecretRole ? (
            <button
              type="button"
              onClick={onOpenSlip}
              className="w-full py-2.5 rounded-xl bg-[#1F2D3D] text-[#F7F1E1] text-xs font-extrabold tracking-wider"
            >
              OPEN MY SLIP
            </button>
          ) : mySecretRole ? (
            <div className="flex items-center justify-center gap-3 text-left">
              <CharacterIllustration roleName={mySecretRole.nameMl} size="sm" />
              <div>
                <div className="text-lg font-extrabold text-[#1F2D3D] font-ml">{mySecretRole.nameMl}</div>
                <div className="text-[11px] font-bold text-[#2F6F73]">
                  {mySecretRole.isPolice
                    ? '+100 if guess is right'
                    : mySecretRole.isThief
                      ? '+100 if you escape'
                      : `+${mySecretRole.points} pts`}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#7A828C]">Role assigned privately</div>
          )}
        </div>

        {/* Center/Right: Interrogation Q&A + Suspicion Board */}
        <div className="lg:col-span-8 space-y-3">
          {/* Question Card */}
          <div className="bg-[#FFFDF7] border-2 border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow space-y-3">
            {interrogation?.question ? (
              <div className="rounded-xl bg-[#F7F1E1] border border-[#C9972C]/45 p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#B84A39] flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" /> Police Asks the Table
                </div>
                <div className="font-hand text-xl font-bold text-[#1F2D3D] mt-0.5">
                  &ldquo;{interrogation.question}&rdquo;
                </div>
              </div>
            ) : isMePolice ? (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-[#1F2D3D]">Ask the Table (1 question)</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Where were you when the lights went out?"
                    maxLength={120}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/20 text-xs text-[#1F2D3D]"
                  />
                  <button
                    type="button"
                    disabled={!questionInput.trim() || loadingAction === 'interrogation_ask'}
                    onClick={() => {
                      onAskQuestion(questionInput.trim());
                      setQuestionInput('');
                    }}
                    className="px-4 py-2 rounded-xl bg-[#1F2D3D] text-white text-xs font-extrabold disabled:opacity-45 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" /> Ask
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-xs font-semibold text-[#7A828C] py-1">
                Waiting for the Police to ask a question...
              </div>
            )}

            {/* Responses Feed */}
            {responses.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {responses.map((r) => {
                  const sender = activeMembers.find((m) => m.id === r.memberId);
                  return (
                    <div
                      key={r.memberId}
                      className="flex items-start justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FAF5E8] border border-[#1F2D3D]/10 text-xs"
                    >
                      <div>
                        <span className="font-extrabold text-[#2F6F73]">{sender?.displayName ?? 'Player'}: </span>
                        <span className="text-[#1F2D3D]">{r.responseText}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Non-Police Response Controls */}
            {!isMePolice && !myResponse && (
              <div className="space-y-2 pt-1 border-t border-dashed border-[#1F2D3D]/15">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_RESPONSES.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      disabled={loadingAction === 'interrogation_respond'}
                      onClick={() => onRespond(qr)}
                      className="px-2.5 py-1 rounded-full bg-[#F7F1E1] border border-[#1F2D3D]/15 text-[11px] font-bold text-[#1F2D3D] hover:bg-[#EFE7D3] transition"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder="Or write a short reply..."
                    maxLength={120}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-[#F7F1E1] border border-[#1F2D3D]/20 text-xs text-[#1F2D3D]"
                  />
                  <button
                    type="button"
                    disabled={!replyInput.trim() || loadingAction === 'interrogation_respond'}
                    onClick={() => {
                      onRespond(replyInput.trim());
                      setReplyInput('');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#2F6F73] text-white text-xs font-extrabold disabled:opacity-45 shrink-0"
                  >
                    Reply
                  </button>
                </div>
              </div>
            )}

            {!isMePolice && myResponse && (
              <div className="text-[11px] font-bold text-[#2F6F73]">
                Response submitted: &ldquo;{myResponse.responseText}&rdquo;
              </div>
            )}

            {isMePolice && (
              <button
                type="button"
                disabled={loadingAction === 'interrogation_advance'}
                onClick={onProceedToGuess}
                className="w-full py-2.5 rounded-xl bg-[#B84A39] text-white text-xs font-extrabold tracking-wider inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Shield className="w-4 h-4" /> PROCEED TO FORMAL GUESS
              </button>
            )}
          </div>

          {/* Private Suspicion Board (Non-Police Players) */}
          {!isMePolice && (
            <div className="bg-[#FFFDF7] border-2 border-[#1F2D3D]/15 rounded-2xl p-4 paper-card-shadow">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#1F2D3D]">
                  <Eye className="w-3.5 h-3.5 text-[#C9972C]" />
                  Private Suspicion Board
                </div>
                <span className="text-[10px] font-bold text-[#7A828C]">
                  Hidden until Public Reveal
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {eligibleSuspects.map((s) => {
                  const selected = mySuspicionId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={loadingAction === 'suspicion'}
                      onClick={() => onSubmitSuspicion(s.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                        selected
                          ? 'bg-[#C9972C]/20 border-[#C9972C] text-[#1F2D3D] ring-1 ring-[#C9972C]'
                          : 'bg-[#F7F1E1] border-[#1F2D3D]/15 text-[#1F2D3D] hover:bg-[#EFE7D3]'
                      }`}
                    >
                      {s.displayName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
