import { create } from 'zustand';
import type { GameSession } from '../game/session';

interface UiState {
  screen: 'title' | 'game';
  settingsOpen: boolean;
  session: GameSession | null;
  error: string | null;
  setScreen: (screen: UiState['screen']) => void;
  setSettingsOpen: (open: boolean) => void;
  setSession: (session: GameSession | null) => void;
  setError: (error: string | null) => void;
}

export const useUi = create<UiState>()((set) => ({
  screen: 'title',
  settingsOpen: false,
  session: null,
  error: null,
  setScreen: (screen) => set({ screen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setSession: (session) => set({ session }),
  setError: (error) => set({ error }),
}));
