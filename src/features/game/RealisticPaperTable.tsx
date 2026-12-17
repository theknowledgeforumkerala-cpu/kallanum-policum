import type { FoldState, RoomMember, RoundPaperSlot } from '@/lib/types/game';

interface RealisticPaperTableProps {
  members: RoomMember[];
  papers: RoundPaperSlot[];
  foldState: FoldState;
  canPick: boolean;
  onPickPaper: (index: number) => void;
}

export function RealisticPaperTable({
  members,
  papers,
  foldState,
  canPick,
  onPickPaper,
}: RealisticPaperTableProps) {
  const nameById = new Map(members.map((m) => [m.id, m.displayName]));
  const displayPapers =
    papers.length > 0
      ? papers
      : Array.from({ length: Math.max(4, members.length) }, (_, i) => ({
          paperIndex: i,
          pickedByMemberId: null,
          pickedAt: null,
        }));

  return (
    <div
      className="relative w-full min-h-[320px] sm:min-h-[380px] rounded-2xl overflow-hidden border-2 border-[#E5DAC2] bg-cover bg-center shadow-lg flex flex-col items-center justify-center p-4 sm:p-6"
      style={{ backgroundImage: "url('/assets/wooden-table-bg.jpg')" }}
    >
      {/* Woven Mat / Desk Overlay */}
      <div className="absolute inset-3 sm:inset-5 rounded-2xl border border-[#FAF5E8]/30 bg-[#FAF5E8]/20 backdrop-blur-[1px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center justify-center gap-4">
        {foldState !== 'dropped' ? (
          <div className="flex flex-col items-center gap-3 py-6">
            <div
              className={`relative transition-all duration-500 ${
                foldState === 'shaken'
                  ? 'animate-bounce'
                  : foldState === 'folded'
                  ? 'scale-90 rotate-3'
                  : 'scale-100'
              }`}
            >
              <img
                src={foldState === 'idle' ? '/assets/paper-unfolded.jpg' : '/assets/paper-folded.jpg'}
                alt="Paper chit"
                className="w-36 h-36 sm:w-44 sm:h-44 object-cover rounded-xl shadow-[0_14px_30px_rgba(23,37,84,0.35)] border-2 border-[#FFFDF7]"
              />
              {foldState === 'shaken' && (
                <span className="absolute -top-2 -right-2 rounded-full bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-bold text-[#172554] shadow">
                  കുലുക്കുന്നു...
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-[#1E3A8A] bg-[#FFFDF7]/95 px-4 py-1.5 rounded-full border border-[#E5DAC2] shadow-sm">
              {foldState === 'idle' && 'പേപ്പറുകൾ മടക്കാൻ തയ്യാറാണ്'}
              {foldState === 'folded' && 'പേപ്പറുകൾ മടക്കി — ഇനി കുലുക്കുക'}
              {foldState === 'shaken' && 'കുലുക്കി — ഇനി ടേബിളിൽ ഇടുക'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 w-full py-2">
            {displayPapers.map((slot, idx) => {
              const pickedBy = slot.pickedByMemberId
                ? nameById.get(slot.pickedByMemberId) ?? 'Picked'
                : null;
              const isAvailable = canPick && !pickedBy;
              const tilt = idx % 3 === 0 ? '-rotate-3' : idx % 3 === 1 ? 'rotate-2' : '-rotate-1';

              return (
                <button
                  key={slot.paperIndex}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => isAvailable && onPickPaper(slot.paperIndex)}
                  className={`group relative rounded-xl p-2 transition-all duration-200 flex flex-col items-center gap-1.5 ${tilt} ${
                    pickedBy
                      ? 'bg-[#FFFDF7]/85 border border-[#E5DAC2] opacity-80 cursor-default'
                      : isAvailable
                      ? 'bg-[#FFFDF7] border-2 border-[#FACC15] shadow-[0_6px_18px_rgba(250,204,21,0.45)] hover:-translate-y-1.5 hover:scale-105 cursor-pointer'
                      : 'bg-[#FFFDF7]/75 border border-[#E5DAC2] cursor-default'
                  }`}
                >
                  <img
                    src={pickedBy ? '/assets/paper-peeking.jpg' : '/assets/paper-folded.jpg'}
                    alt={`Paper ${slot.paperIndex + 1}`}
                    className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg shadow-sm"
                  />
                  <span className="text-[11px] font-bold text-[#1E3A8A] truncate max-w-full">
                    {pickedBy ? `✓ ${pickedBy}` : `പേപ്പർ #${slot.paperIndex + 1}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
