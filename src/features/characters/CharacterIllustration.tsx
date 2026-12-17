import { memo } from 'react';

export type CharacterAssetKey =
  | 'police'
  | 'thief'
  | 'king'
  | 'queen'
  | 'minister'
  | 'prince'
  | 'soldier'
  | 'guard'
  | 'detective'
  | 'teacher'
  | 'farmer'
  | 'merchant'
  | 'sage'
  | 'custom';

const ROLE_KEY_MAP: Record<string, CharacterAssetKey> = {
  police: 'police',
  പോലീസ്: 'police',
  thief: 'thief',
  kallan: 'thief',
  കള്ളൻ: 'thief',
  king: 'king',
  rajavu: 'king',
  raja: 'king',
  രാജാവ്: 'king',
  queen: 'queen',
  rajni: 'queen',
  rani: 'queen',
  രാജ്ഞി: 'queen',
  minister: 'minister',
  manthri: 'minister',
  മന്ത്രി: 'minister',
  prince: 'prince',
  rajakumaran: 'prince',
  രാജകുമാരൻ: 'prince',
  soldier: 'soldier',
  sainikan: 'soldier',
  സൈനികൻ: 'soldier',
  guard: 'guard',
  kavalkkaran: 'guard',
  കാവൽക്കാരൻ: 'guard',
  detective: 'detective',
  jasoos: 'detective',
  ജാസൂസ്: 'detective',
  teacher: 'teacher',
  adhyapakan: 'teacher',
  mash: 'teacher',
  അധ്യാപകൻ: 'teacher',
  farmer: 'farmer',
  karshakan: 'farmer',
  കർഷകൻ: 'farmer',
  merchant: 'merchant',
  vyapari: 'merchant',
  വ്യാപാരി: 'merchant',
  sage: 'sage',
  muni: 'sage',
  rishi: 'sage',
  മുനി: 'sage',
  ഋഷി: 'sage',
  custom: 'custom',
};

export function resolveCharacterAssetKey(roleIdOrName?: string | null): CharacterAssetKey {
  if (!roleIdOrName) return 'custom';
  const normalized = roleIdOrName.trim().toLowerCase();
  if (ROLE_KEY_MAP[normalized]) return ROLE_KEY_MAP[normalized];
  for (const [k, v] of Object.entries(ROLE_KEY_MAP)) {
    if (normalized.includes(k)) return v;
  }
  return 'custom';
}

export function resolveCharacterAssetPath(roleIdOrName?: string | null): string {
  const key = resolveCharacterAssetKey(roleIdOrName);
  return `/assets/characters/${key}.png`;
}

const SIZE_CLASSES = {
  xs: 'w-6 h-7',
  sm: 'w-10 h-12',
  md: 'w-16 h-20',
  lg: 'w-24 h-28',
  xl: 'w-32 h-40 sm:w-36 sm:h-44',
} as const;

interface CharacterIllustrationProps {
  roleId?: string | null;
  roleName?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}

export const CharacterIllustration = memo(function CharacterIllustration({
  roleId,
  roleName,
  size = 'md',
  className = '',
}: CharacterIllustrationProps) {
  const key = resolveCharacterAssetKey(roleId) !== 'custom'
    ? resolveCharacterAssetKey(roleId)
    : resolveCharacterAssetKey(roleName);

  const src = `/assets/characters/${key}.png`;
  const alt = roleName || roleId || 'Character';

  return (
    <img
      src={src}
      alt={alt}
      loading="eager"
      draggable={false}
      className={`object-contain select-none shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    />
  );
});
