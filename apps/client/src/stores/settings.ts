import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CrosshairSettings {
  color: string;
  size: number;
  gap: number;
  thickness: number;
  dot: boolean;
  outline: boolean;
}

export interface Settings {
  /** Degrees of turn per mouse count are sensitivity * 0.022 (the classic FPS scale). */
  sensitivity: number;
  invertY: boolean;
  /** Horizontal field of view in degrees. */
  fov: number;
  /** Screen pixels per rendered pixel. Higher is chunkier and faster. */
  pixelSize: number;
  volume: number;
  showFps: boolean;
  atmosphere: string;
  playerName: string;
  crosshair: CrosshairSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 2,
  invertY: false,
  fov: 100,
  pixelSize: 3,
  volume: 0.7,
  showFps: true,
  atmosphere: 'map',
  playerName: '',
  crosshair: { color: '#3ee6c4', size: 6, gap: 3, thickness: 2, dot: false, outline: true },
};

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  setCrosshair: (patch: Partial<CrosshairSettings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      setCrosshair: (patch) => set((s) => ({ crosshair: { ...s.crosshair, ...patch } })),
      reset: () => set((s) => ({ ...DEFAULT_SETTINGS, playerName: s.playerName })),
    }),
    { name: 'pixelstrike.settings', version: 1 },
  ),
);
