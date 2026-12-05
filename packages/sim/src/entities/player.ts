import type { Vec3 } from '../core/math';
import { createWeaponState, type WeaponDef, type WeaponState } from '../combat/weapons';

export type TeamId = 'attack' | 'defend';

export interface PlayerState {
  id: string;
  team: TeamId;
  /** Position of the feet (bottom centre of the collision box). */
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  jumpHeld: boolean;
  stepAccum: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnTimer: number;
  /** Armour points. Each hit takes half its damage from armour until it runs out. */
  armor: number;
  /** The weapon in hand. */
  weapon: WeaponState;
  /** The other slot (primary or secondary), if any. */
  holstered: WeaponState | null;
  /** True while holding aim with a scoped weapon. */
  scoped: boolean;
  /** Bomb mode: this player carries the bomb. */
  hasBomb: boolean;
  /** Bomb mode: planting or defusing in progress (movement is locked). */
  action: { kind: 'plant' | 'defuse'; timer: number; duration: number } | null;
  /** Who last damaged this player and where, for kill credit. Cleared on respawn. */
  lastDamage: { by: string; zone: 'head' | 'body' | 'legs' } | null;
}

export function createPlayer(id: string, pos: Vec3, yaw: number, weapon: WeaponDef, team: TeamId = 'attack'): PlayerState {
  return {
    id,
    team,
    pos: { ...pos },
    vel: { x: 0, y: 0, z: 0 },
    yaw,
    pitch: 0,
    grounded: false,
    crouching: false,
    sprinting: false,
    jumpHeld: false,
    stepAccum: 0,
    health: 100,
    maxHealth: 100,
    alive: true,
    respawnTimer: 0,
    armor: 0,
    weapon: createWeaponState(weapon),
    holstered: null,
    scoped: false,
    hasBomb: false,
    action: null,
    lastDamage: null,
  };
}

/** Armour soaks up half of each hit until it runs out. Returns the health actually lost. */
export function applyDamage(p: PlayerState, amount: number): number {
  const absorbed = Math.min(p.armor, Math.floor(amount / 2));
  p.armor -= absorbed;
  const taken = amount - absorbed;
  p.health -= taken;
  return taken;
}
