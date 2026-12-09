import { LocaleId } from '../i18n/texts';

export type SettingsMapId = 'zona1' | 'testes';
export type InventoryLayoutId = 'classic' | 'docked';

export interface GameSettings {
  language: LocaleId;
  /** Map used when starting a new run. Existing saves keep their own mapId. */
  mapId: SettingsMapId;
  inventoryLayout: InventoryLayoutId;
  masterVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  filmGrain: boolean;
  atmosphericParticles: boolean;
  reducedMotion: boolean;
  mouseSensitivity: number;
  showControlHints: boolean;
}

export const SETTINGS_STORAGE_KEY = 'strandkin_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  language: 'pt-BR',
  mapId: 'zona1',
  inventoryLayout: 'classic',
  masterVolume: 75,
  ambientVolume: 65,
  sfxVolume: 80,
  filmGrain: true,
  atmosphericParticles: true,
  reducedMotion: false,
  mouseSensitivity: 1.0,
  showControlHints: true,
};

export function isValidLocale(value: unknown): value is LocaleId {
  return value === 'pt-BR' || value === 'en';
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  const clamped = Math.max(0.4, Math.min(2.0, value));
  return Math.round(clamped * 10) / 10;
}

export function sanitizeSettings(raw: Partial<GameSettings> | null | undefined): GameSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }

  return {
    language: isValidLocale(raw.language) ? raw.language : DEFAULT_SETTINGS.language,
    mapId:
      raw.mapId === 'zona1' || raw.mapId === 'testes'
        ? raw.mapId
        : DEFAULT_SETTINGS.mapId,
    inventoryLayout:
      raw.inventoryLayout === 'classic' || raw.inventoryLayout === 'docked'
        ? raw.inventoryLayout
        : DEFAULT_SETTINGS.inventoryLayout,
    masterVolume:
      typeof raw.masterVolume === 'number'
        ? clampVolume(raw.masterVolume)
        : DEFAULT_SETTINGS.masterVolume,
    ambientVolume:
      typeof raw.ambientVolume === 'number'
        ? clampVolume(raw.ambientVolume)
        : DEFAULT_SETTINGS.ambientVolume,
    sfxVolume:
      typeof raw.sfxVolume === 'number'
        ? clampVolume(raw.sfxVolume)
        : DEFAULT_SETTINGS.sfxVolume,
    filmGrain:
      typeof raw.filmGrain === 'boolean' ? raw.filmGrain : DEFAULT_SETTINGS.filmGrain,
    atmosphericParticles:
      typeof raw.atmosphericParticles === 'boolean'
        ? raw.atmosphericParticles
        : DEFAULT_SETTINGS.atmosphericParticles,
    reducedMotion:
      typeof raw.reducedMotion === 'boolean'
        ? raw.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
    mouseSensitivity:
      typeof raw.mouseSensitivity === 'number'
        ? clampSensitivity(raw.mouseSensitivity)
        : DEFAULT_SETTINGS.mouseSensitivity,
    showControlHints:
      typeof raw.showControlHints === 'boolean'
        ? raw.showControlHints
        : DEFAULT_SETTINGS.showControlHints,
  };
}

export function loadSettings(storage?: Pick<Storage, 'getItem'>): GameSettings {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return { ...DEFAULT_SETTINGS };

  try {
    const serialized = target.getItem(SETTINGS_STORAGE_KEY);
    if (!serialized) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(serialized) as Partial<GameSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: GameSettings,
  storage?: Pick<Storage, 'setItem'>
): GameSettings {
  const clean = sanitizeSettings(settings);
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (target) {
    try {
      target.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota / privacy mode errors cleanly
    }
  }
  return clean;
}
