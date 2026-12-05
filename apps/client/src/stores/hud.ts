import { create } from 'zustand';
import type { PlayerStats, TeamId } from '@pixelstrike/sim';

export type Side = 'self' | 'ally' | 'enemy';

export interface KillFeedEntry {
  id: number;
  killer: string;
  killerSide: Side;
  victim: string;
  victimSide: Side;
  weapon: string;
  headshot: boolean;
}

export interface HudState {
  health: number;
  maxHealth: number;
  alive: boolean;
  deathCause: string | null;
  respawnAt: number;
  weaponName: string;
  ammo: number;
  magazine: number;
  reserve: number;
  /** performance.now() timestamps of the current reload, or null. */
  reload: { start: number; duration: number } | null;
  sprinting: boolean;
  hitMarker: { seq: number; kind: 'hit' | 'head' | 'kill' };
  damageFlash: number;
  killFeed: KillFeedEntry[];
  fps: number;
  pointerLocked: boolean;
  /** Online match status; null in practice. */
  match: MatchHud | null;
}

export interface MatchHud {
  myTeam: TeamId;
  scores: Record<TeamId, number>;
  scoreLimit: number;
  secondsLeft: number;
  phase: 'live' | 'ended';
  winner: TeamId | 'draw' | null;
  stats: Record<string, PlayerStats>;
}

/**
 * Bridge between the game loop and React. The game writes only when a value changes, so HUD
 * components re-render a handful of times per second at most, never once per frame.
 */
export const useHud = create<HudState>()(() => ({
  health: 100,
  maxHealth: 100,
  alive: true,
  deathCause: null,
  respawnAt: 0,
  weaponName: '',
  ammo: 0,
  magazine: 0,
  reserve: 0,
  reload: null,
  sprinting: false,
  hitMarker: { seq: 0, kind: 'hit' },
  damageFlash: 0,
  killFeed: [],
  fps: 0,
  pointerLocked: false,
  match: null,
}));

/** Shallow patch that skips the store update entirely when nothing changed. */
export function patchHud(patch: Partial<HudState>): void {
  const cur = useHud.getState();
  for (const k in patch) {
    if (cur[k as keyof HudState] !== patch[k as keyof HudState]) {
      useHud.setState(patch);
      return;
    }
  }
}

let feedId = 0;
export function pushKill(entry: Omit<KillFeedEntry, 'id'>): void {
  const killFeed = [...useHud.getState().killFeed, { ...entry, id: ++feedId }].slice(-5);
  useHud.setState({ killFeed });
}

export function removeKill(id: number): void {
  useHud.setState((s) => ({ killFeed: s.killFeed.filter((k) => k.id !== id) }));
}
