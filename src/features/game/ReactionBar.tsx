import { useEffect, useState } from 'react';
import type { ReactionKind } from '@/lib/types/game';
import type { ActiveReaction } from '@/features/game/useLiveReactions';

export const REACTION_OPTIONS: Array<{ kind: ReactionKind; label: string }> = [
  { kind: 'suspicious', label: 'Suspicious' },
  { kind: 'shocked', label: 'Shocked' },
  { kind: 'laughing', label: 'Laughing' },
  { kind: 'innocent', label: 'Innocent' },
  { kind: 'applause', label: 'Applause' },
];

export function ReactionInkIcon({ kind, className = 'w-4 h-4' }: { kind: ReactionKind; className?: string }) {
  const stroke = '#1B3668';
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {kind === 'suspicious' && (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16 L20.5 20.5" />
          <path d="M8.5 10.5 Q11 9 13.5 10.5" />
        </>
      )}
      {kind === 'shocked' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9" cy="10" r="1" fill={stroke} />
          <circle cx="15" cy="10" r="1" fill={stroke} />
          <ellipse cx="12" cy="15.5" rx="2" ry="2.4" />
        </>
      )}
      {kind === 'laughing' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 10 Q9.5 8.5 11 10" />
          <path d="M13 10 Q14.5 8.5 16 10" />
          <path d="M8.5 14 Q12 18 15.5 14 Z" fill="#C9972C" fillOpacity="0.35" />
        </>
      )}
      {kind === 'innocent' && (
        <>
          <ellipse cx="12" cy="5.5" rx="5.5" ry="1.8" stroke="#C9972C" />
          <circle cx="12" cy="13.5" r="7" />
          <path d="M9.5 14.5 Q12 16.5 14.5 14.5" />
        </>
      )}
      {kind === 'applause' && (
        <>
          <path d="M7 14 L10.5 7.5 C11.2 6.2 13 6.8 12.6 8.3 L11.5 11.5 L15 9 C16.2 8.2 17.5 9.4 16.5 10.7 L13.5 14.5 C12.2 16.2 9.5 16.8 7 14 Z" fill="#C9972C" fillOpacity="0.25" />
          <path d="M15 4.5 L16 6 M19 8 L17.5 8.5 M11 4 L11 5.5" stroke="#B84A39" />
        </>
      )}
    </svg>
  );
}

interface ReactionBarProps {
  reactions: ActiveReaction[];
  memberNames: Map<string, string>;
  cooldownUntil: number;
  onReact: (kind: ReactionKind) => void;
}

export function ReactionBar({ reactions, memberNames, cooldownUntil, onReact }: ReactionBarProps) {
  const [now, setNow] = useState(() => Date.now());
  const isCoolingDown = now < cooldownUntil;

  useEffect(() => {
    if (!isCoolingDown) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [isCoolingDown]);

  return (
    <div className="w-full max-w-2xl mx-auto px-3 pt-1 pb-1.5 flex flex-col items-center gap-1.5">
      {reactions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5" aria-live="polite">
          {reactions.map((r) => {
            const label = REACTION_OPTIONS.find((o) => o.kind === r.kind)?.label ?? r.kind;
            const who = memberNames.get(r.memberId) ?? 'Player';
            return (
              <div
                key={r.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFFDF7] border border-[#C9972C]/55 shadow-sm text-[11px] font-bold text-[#1F2D3D] animate-page"
              >
                <ReactionInkIcon kind={r.kind} className="w-3.5 h-3.5" />
                <span>{who}:</span>
                <span className="text-[#2F6F73]">{label}</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="inline-flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-full bg-[#FFFDF7]/90 border border-[#1F2D3D]/12 shadow-sm">
        {REACTION_OPTIONS.map((opt) => (
          <button
            key={opt.kind}
            type="button"
            disabled={isCoolingDown}
            onClick={() => onReact(opt.kind)}
            title={opt.label}
            aria-label={`React ${opt.label}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold text-[#1F2D3D] hover:bg-[#F7F1E1] active:scale-95 transition disabled:opacity-45"
          >
            <ReactionInkIcon kind={opt.kind} className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
