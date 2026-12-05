import { create } from 'zustand';
import type { BaseSession } from '../game/base-session';

export type Screen = 'title' | 'practice' | 'online';

interface UiState {
  screen: Screen;
  settingsOpen: boolean;
  scoreboardOpen: boolean;
  session: BaseSession | null;
  error: string | null;
  setScreen: (screen: Screen) => void;
  setSettingsOpen: (open: boolean) => void;
  setSession: (session: BaseSession | null) => void;
  setError: (error: string | null) => void;
}

export const useUi = create<UiState>()((set) => ({
  screen: 'title',
  settingsOpen: false,
  scoreboardOpen: false,
  session: null,
  error: null,
  setScreen: (screen) => set({ screen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setSession: (session) => set({ session }),
  setError: (error) => set({ error }),
}));
