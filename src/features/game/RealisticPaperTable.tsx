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
      className="relative w-full min-h-[320px] sm:min-h-[380px] rounded-2xl overflow-hidden border-2 border-[#C6922C]/50 bg-cover bg-center shadow-2xl flex flex-col items-center justify-center p-4 sm:p-6"
      style={{ backgroundImage: "url('/assets/wooden-table-bg.jpg')" }}
    >
      {/* Woven Mat / Table Surface */}
      <div className="absolute inset-4 sm:inset-6 rounded-3xl border border-[#C6922C]/35 bg-[#3B2414]/75 backdrop-blur-[2px] shadow-[inset_0_0_40px_rgba(0,0,0,0.65)] pointer-events-none" />

      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center justify-center gap-4">
        {/* Fold / Shake / Drop Visual Stage */}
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
                className="w-36 h-36 sm:w-44 sm:h-44 object-cover rounded-xl shadow-[0_14px_30px_rgba(0,0,0,0.65)] border-2 border-[#F6EFE2]/60"
              />
              {foldState === 'shaken' && (
                <span className="absolute -top-2 -right-2 rounded-full bg-[#F3C86A] px-2.5 py-0.5 text-[11px] font-bold text-[#2B1B12] shadow">
                  കുലുക്കുന്നു...
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-[#F3C86A] bg-[#1B100A]/75 px-3 py-1 rounded-full border border-[#C6922C]/30">
              {foldState === 'idle' && 'പേപ്പറുകൾ മടക്കാൻ തയ്യാറാണ്'}
              {foldState === 'folded' && 'പേപ്പറുകൾ മടക്കി — ഇനി കുലുക്കുക'}
              {foldState === 'shaken' && 'കുലുക്കി — ഇനി ടേബിളിൽ ഇടുക'}
            </p>
          </div>
        ) : (
          /* Scattered Real Folded Paper Chits Ready to Pick */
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
                      ? 'bg-[#1B100A]/70 border border-[#C6922C]/30 opacity-75 cursor-default'
                      : isAvailable
                      ? 'bg-[#2B1B12]/80 border-2 border-[#F3C86A] shadow-[0_0_18px_rgba(243,200,106,0.35)] hover:-translate-y-1.5 hover:scale-105 cursor-pointer'
                      : 'bg-[#1B100A]/55 border border-[#C6922C]/25 cursor-default'
                  }`}
                >
                  <img
                    src={pickedBy ? '/assets/paper-peeking.jpg' : '/assets/paper-folded.jpg'}
                    alt={`Paper ${slot.paperIndex + 1}`}
                    className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg shadow-md"
                  />
                  <span className="text-[11px] font-bold text-[#F6EFE2] truncate max-w-full">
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
