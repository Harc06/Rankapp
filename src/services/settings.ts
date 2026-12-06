import { create } from 'zustand';
import { db } from '@/storage/db';
import type { ExportSettings } from '@/types/project';
import { DEFAULT_TEMPLATE_ID } from '@/templates/builtin';

export interface AppSettings {
  defaultTemplateId: string;
  defaultExport: Pick<ExportSettings, 'width' | 'height' | 'fps' | 'quality' | 'videoCodec' | 'engine' | 'hardware' | 'audioBitrate'> & { bitrate: number | null };
  keepMediaLocal: boolean;
  previewScale: number;
  autosave: boolean;
  concurrentJobs: number;
  queuePaused: boolean;
  keepExports: boolean;
  safeZone: 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'custom';
  customSafe: { top: number; bottom: number; left: number; right: number };
  showGuides: boolean;
  uiSounds: boolean;
  fileNumberMeaning: 'position' | 'playback';
  /** IA integrada del navegador (opcional, desactivada por defecto). */
  localAi: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultTemplateId: DEFAULT_TEMPLATE_ID,
  defaultExport: { width: 1080, height: 1920, fps: 30, quality: 'high', videoCodec: 'auto', engine: 'auto', hardware: 'no-preference', audioBitrate: 192000, bitrate: null },
  keepMediaLocal: true,
  previewScale: 0.5,
  autosave: true,
  concurrentJobs: 1,
  queuePaused: false,
  keepExports: true,
  safeZone: 'youtube',
  customSafe: { top: 0.08, bottom: 0.2, left: 0.04, right: 0.14 },
  showGuides: false,
  uiSounds: false,
  fileNumberMeaning: 'position',
  localAi: false,
};

/**
 * Zonas seguras ORIENTATIVAS (fracción del lienzo) para evitar que la interfaz de cada plataforma oculte
 * contenido importante. Son aproximaciones editables: las plataformas cambian sus interfaces con frecuencia.
 */
export const SAFE_ZONES: Record<Exclude<AppSettings['safeZone'], 'custom'>, { label: string; top: number; bottom: number; left: number; right: number }> = {
  youtube: { label: 'YouTube Shorts', top: 0.07, bottom: 0.2, left: 0.04, right: 0.14 },
  tiktok: { label: 'TikTok', top: 0.08, bottom: 0.22, left: 0.04, right: 0.16 },
  instagram: { label: 'Instagram Reels', top: 0.07, bottom: 0.2, left: 0.04, right: 0.13 },
  facebook: { label: 'Facebook Reels', top: 0.07, bottom: 0.22, left: 0.04, right: 0.14 },
};

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  reset: () => Promise<void>;
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  load: async () => {
    const row = await db.settings.get('app');
    set({ settings: { ...DEFAULT_SETTINGS, ...((row?.value as Partial<AppSettings>) ?? {}) }, loaded: true });
  },
  update: async (patch) => {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    await db.settings.put({ key: 'app', value: settings });
  },
  reset: async () => {
    set({ settings: DEFAULT_SETTINGS });
    await db.settings.put({ key: 'app', value: DEFAULT_SETTINGS });
  },
}));

export function safeZoneOf(s: AppSettings) {
  return s.safeZone === 'custom' ? s.customSafe : SAFE_ZONES[s.safeZone];
}
