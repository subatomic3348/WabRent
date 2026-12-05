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
  weapon: WeaponState;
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
    weapon: createWeaponState(weapon),
    lastDamage: null,
  };
}
