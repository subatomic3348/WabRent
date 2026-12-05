export type WeaponClass = 'pistol' | 'smg' | 'rifle' | 'sniper' | 'shotgun';

/** Static weapon data. Angles are degrees, distances metres, times seconds. */
export interface WeaponDef {
  id: string;
  name: string;
  class: WeaponClass;
  automatic: boolean;
  /** Rounds per second. */
  fireRate: number;
  magazine: number;
  reserve: number;
  reloadTime: number;
  damage: { head: number; body: number; legs: number };
  /** Damage is full up to `start`, then falls linearly to `minMultiplier` at `end`. */
  falloff: { start: number; end: number; minMultiplier: number };
  range: number;
  /** Seconds after switching to this weapon before it can fire. */
  equipTime: number;
  /** Projectiles per shot (shotguns). Damage values are per pellet. Default 1. */
  pellets?: number;
  /** Hold aim (right mouse) to scope: tighter spread, zoomed view, walk speed. */
  scope?: { zoom: number; spread: number };
  spread: {
    /** Cone half-angle when standing still. */
    base: number;
    /** Added at full running speed. */
    moving: number;
    airborne: number;
    crouchMultiplier: number;
    /** Added per shot of a spray, up to sprayMax. */
    sprayGrowth: number;
    sprayMax: number;
  };
  recoil: {
    /** [pitch up, yaw right] kick applied after each shot of a spray. */
    pattern: readonly (readonly [number, number])[];
    /** Degrees per second the aim returns once the trigger is released. */
    recoveryPerSec: number;
    /** Delay after the last shot before recovery starts. */
    resetDelay: number;
    /** How fast the spray index winds back down, in shots per second. */
    sprayDecayPerSec: number;
    /** Random yaw kick once the pattern runs out. */
    randomYawAfterPattern: number;
  };
}

export interface WeaponState {
  defId: string;
  ammo: number;
  reserve: number;
  /** Seconds left on the current reload, 0 when not reloading. */
  reloadTimer: number;
  /** Seconds until the next shot is allowed (can dip below 0 to carry fractional ticks). */
  cooldown: number;
  sprayIndex: number;
  sinceLastShot: number;
  /** Current aim punch in degrees, added to the view when firing. */
  recoilPitch: number;
  recoilYaw: number;
  triggerHeld: boolean;
  shotsFired: number;
}

/** Pistols go in the secondary slot, everything else in the primary slot. */
export type WeaponSlot = 'primary' | 'secondary';
export const slotOf = (def: WeaponDef): WeaponSlot => (def.class === 'pistol' ? 'secondary' : 'primary');

export function createWeaponState(def: WeaponDef): WeaponState {
  return {
    defId: def.id,
    ammo: def.magazine,
    reserve: def.reserve,
    reloadTimer: 0,
    cooldown: 0,
    sprayIndex: 0,
    sinceLastShot: 999,
    recoilPitch: 0,
    recoilYaw: 0,
    triggerHeld: false,
    shotsFired: 0,
  };
}

export function damageAtRange(def: WeaponDef, base: number, distance: number): number {
  const { start, end, minMultiplier } = def.falloff;
  let mult = 1;
  if (distance >= end) mult = minMultiplier;
  else if (distance > start) mult = 1 - ((distance - start) / (end - start)) * (1 - minMultiplier);
  return Math.round(base * mult);
}
