import { create } from 'zustand';
import type { BaseSession } from '../game/base-session';

export type Screen = 'title' | 'practice' | 'drill' | 'online';

interface UiState {
  screen: Screen;
  settingsOpen: boolean;
  scoreboardOpen: boolean;
  buyOpen: boolean;
  session: BaseSession | null;
  error: string | null;
  setScreen: (screen: Screen) => void;
  setSettingsOpen: (open: boolean) => void;
  setBuyOpen: (open: boolean) => void;
  setSession: (session: BaseSession | null) => void;
  setError: (error: string | null) => void;
}

export const useUi = create<UiState>()((set) => ({
  screen: 'title',
  settingsOpen: false,
  scoreboardOpen: false,
  buyOpen: false,
  session: null,
  error: null,
  setScreen: (screen) => set({ screen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setBuyOpen: (buyOpen) => set({ buyOpen }),
  setSession: (session) => set({ session }),
  setError: (error) => set({ error }),
}));
