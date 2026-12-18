interface AchievementArtworkProps {
  achievementId: string;
  unlocked?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function AchievementArtwork({
  achievementId,
  unlocked = true,
  size = 'md',
}: AchievementArtworkProps) {
  const dim = size === 'sm' ? 'w-11 h-11' : size === 'lg' ? 'w-20 h-20' : 'w-14 h-14';
  const ink = unlocked ? '#1B3668' : '#7A828C';
  const gold = unlocked ? '#C9972C' : '#B5B9BF';
  const ribbon = unlocked ? '#B84A39' : '#9AA0A6';
  const fillBg = unlocked ? '#FFFDF7' : '#EFECE3';

  return (
    <div
      className={`${dim} shrink-0 relative inline-flex items-center justify-center ${
        unlocked ? '' : 'opacity-65 grayscale'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-sm">
        {/* Vintage scalloped seal */}
        <circle cx="40" cy="36" r="28" fill={fillBg} stroke={gold} strokeWidth="3" />
        <circle cx="40" cy="36" r="23" fill="none" stroke={ink} strokeWidth="1.2" strokeDasharray="3 2" />

        {/* Ribbons at bottom */}
        <path d="M26 58 L20 75 L30 70 L36 76 L38 61 Z" fill={ribbon} stroke={ink} strokeWidth="1.2" />
        <path d="M54 58 L60 75 L50 70 L44 76 L42 61 Z" fill={ribbon} stroke={ink} strokeWidth="1.2" />

        {achievementId === 'champion' && (
          <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M28 24 H52 V34 C52 42 46 47 40 47 C34 47 28 42 28 34 Z" fill={gold} fillOpacity="0.35" />
            <path d="M28 27 H22 C22 33 24 37 28 37" fill="none" />
            <path d="M52 27 H58 C58 33 56 37 52 37" fill="none" />
            <path d="M40 47 V54 M33 54 H47" />
            <path d="M37 33 L40 28 L43 33 L40 36 Z" fill={gold} />
          </g>
        )}

        {achievementId === 'sharpest_police' && (
          <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="37" cy="33" r="10" fill={gold} fillOpacity="0.22" />
            <path d="M44 40 L53 49" strokeWidth="3" />
            <path d="M33 33 L36 36 L42 29" fill="none" stroke={ribbon} strokeWidth="2.2" />
          </g>
        )}

        {achievementId === 'master_of_disguise' && (
          <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 32 C27 25 35 26 40 30 C45 26 53 25 57 32 C55 41 47 43 40 38 C33 43 25 41 23 32 Z" fill={ink} fillOpacity="0.16" />
            <ellipse cx="32" cy="33" rx="3.2" ry="2" fill={fillBg} />
            <ellipse cx="48" cy="33" rx="3.2" ry="2" fill={fillBg} />
            <path d="M29 22 H51 L48 17 H32 Z" fill={gold} fillOpacity="0.4" />
          </g>
        )}

        {achievementId === 'unlucky_detective' && (
          <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M28 28 C28 22 52 22 52 28 L55 34 H25 Z" fill={ink} fillOpacity="0.14" />
            <circle cx="35" cy="40" r="3" fill="none" />
            <circle cx="45" cy="40" r="3" fill="none" />
            <path d="M35 48 Q40 44 45 48" fill="none" />
          </g>
        )}

        {achievementId === 'veteran' && (
          <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <polygon
              points="40,21 44,30 54,31 46,38 48,48 40,43 32,48 34,38 26,31 36,30"
              fill={gold}
              fillOpacity="0.4"
            />
            <circle cx="40" cy="36" r="4" fill={fillBg} />
          </g>
        )}
      </svg>
    </div>
  );
}
