import type { WeaponDef } from '@pixelstrike/sim';

/** Pike: the free sidearm. Semi-automatic, accurate when you tap, weak at range. */
export const PIKE_PISTOL: WeaponDef = {
  id: 'pike_pistol',
  name: 'Pike',
  class: 'pistol',
  automatic: false,
  fireRate: 6.5,
  magazine: 12,
  reserve: 36,
  reloadTime: 1.5,
  damage: { head: 78, body: 26, legs: 22 },
  falloff: { start: 15, end: 40, minMultiplier: 0.75 },
  range: 200,
  equipTime: 0.45,
  spread: { base: 0.3, moving: 1.6, airborne: 4.5, crouchMultiplier: 0.85, sprayGrowth: 0.35, sprayMax: 2.2 },
  recoil: {
    pattern: [
      [0.9, 0],
      [1.0, 0.1],
      [1.0, -0.15],
      [0.9, 0.2],
    ],
    recoveryPerSec: 18,
    resetDelay: 0.08,
    sprayDecayPerSec: 9,
    randomYawAfterPattern: 0.4,
  },
};

/** Wasp: cheap, fast-firing SMG. Forgiving while moving, falls off hard past mid range. */
export const WASP_SMG: WeaponDef = {
  id: 'wasp_smg',
  name: 'Wasp',
  class: 'smg',
  automatic: true,
  fireRate: 14,
  magazine: 30,
  reserve: 90,
  reloadTime: 2.1,
  damage: { head: 72, body: 26, legs: 22 },
  falloff: { start: 12, end: 30, minMultiplier: 0.7 },
  range: 150,
  equipTime: 0.6,
  spread: { base: 0.35, moving: 1.0, airborne: 4, crouchMultiplier: 0.85, sprayGrowth: 0.08, sprayMax: 1.6 },
  recoil: {
    pattern: [
      [0.3, 0],
      [0.35, 0.05],
      [0.4, -0.05],
      [0.4, 0.1],
      [0.35, 0.15],
      [0.3, 0.05],
      [0.25, -0.15],
      [0.2, -0.25],
      [0.2, -0.1],
      [0.15, 0.15],
      [0.15, 0.25],
      [0.1, 0.1],
    ],
    recoveryPerSec: 16,
    resetDelay: 0.1,
    sprayDecayPerSec: 18,
    randomYawAfterPattern: 0.3,
  },
};

/** Ram: pump shotgun. Eight pellets; brutal up close, useless at range. */
export const RAM_SHOTGUN: WeaponDef = {
  id: 'ram_shotgun',
  name: 'Ram',
  class: 'shotgun',
  automatic: false,
  fireRate: 1.25,
  magazine: 6,
  reserve: 18,
  reloadTime: 2.6,
  damage: { head: 34, body: 17, legs: 14 },
  falloff: { start: 6, end: 18, minMultiplier: 0.3 },
  range: 60,
  equipTime: 0.7,
  pellets: 8,
  spread: { base: 3.4, moving: 0.6, airborne: 2, crouchMultiplier: 0.95, sprayGrowth: 0, sprayMax: 0 },
  recoil: {
    pattern: [[2.6, 0]],
    recoveryPerSec: 10,
    resetDelay: 0.15,
    sprayDecayPerSec: 4,
    randomYawAfterPattern: 0.5,
  },
};

/** Kestrel: bolt-action sniper. Hold aim to scope; body shots kill anyone without armour. */
export const KESTREL_SNIPER: WeaponDef = {
  id: 'kestrel_sniper',
  name: 'Kestrel',
  class: 'sniper',
  automatic: false,
  fireRate: 0.75,
  magazine: 5,
  reserve: 15,
  reloadTime: 3,
  damage: { head: 255, body: 150, legs: 120 },
  falloff: { start: 999, end: 1000, minMultiplier: 1 },
  range: 400,
  equipTime: 1,
  scope: { zoom: 2.5, spread: 0 },
  spread: { base: 4.5, moving: 5, airborne: 9, crouchMultiplier: 0.9, sprayGrowth: 0, sprayMax: 0 },
  recoil: {
    pattern: [[3.2, 0]],
    recoveryPerSec: 6,
    resetDelay: 0.3,
    sprayDecayPerSec: 2,
    randomYawAfterPattern: 0.6,
  },
};
