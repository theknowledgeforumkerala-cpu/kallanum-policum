export interface SoundSettingsState {
  voiceVolume: number; // 0..100
  gameSfx: boolean;
  paperSounds: boolean;
  notificationSounds: boolean;
}

const SOUND_SETTINGS_KEY = 'kp_sound_settings_v1';

export const DEFAULT_SOUND_SETTINGS: SoundSettingsState = {
  voiceVolume: 100,
  gameSfx: true,
  paperSounds: true,
  notificationSounds: true,
};

export function loadSoundSettings(): SoundSettingsState {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return DEFAULT_SOUND_SETTINGS;
    }
    const raw = localStorage.getItem(SOUND_SETTINGS_KEY);
    if (!raw) return DEFAULT_SOUND_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SoundSettingsState>;
    return {
      voiceVolume:
        typeof parsed.voiceVolume === 'number'
          ? Math.max(0, Math.min(100, parsed.voiceVolume))
          : DEFAULT_SOUND_SETTINGS.voiceVolume,
      gameSfx: typeof parsed.gameSfx === 'boolean' ? parsed.gameSfx : DEFAULT_SOUND_SETTINGS.gameSfx,
      paperSounds:
        typeof parsed.paperSounds === 'boolean'
          ? parsed.paperSounds
          : DEFAULT_SOUND_SETTINGS.paperSounds,
      notificationSounds:
        typeof parsed.notificationSounds === 'boolean'
          ? parsed.notificationSounds
          : DEFAULT_SOUND_SETTINGS.notificationSounds,
    };
  } catch {
    return DEFAULT_SOUND_SETTINGS;
  }
}

export function saveSoundSettings(next: SoundSettingsState): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}
