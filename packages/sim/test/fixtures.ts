import { createWorld, emptyInput, parseMap, spawnPlayer, stepWorld, type PlayerInput, type SimWorld, type WeaponDef } from '../src';

export const TEST_RIFLE: WeaponDef = {
  id: 'rifle',
  name: 'Test rifle',
  class: 'rifle',
  automatic: true,
  fireRate: 10,
  magazine: 5,
  reserve: 10,
  reloadTime: 1,
  damage: { head: 150, body: 40, legs: 30 },
  falloff: { start: 30, end: 60, minMultiplier: 0.8 },
  range: 200,
  equipTime: 0,
  spread: { base: 0, moving: 0, airborne: 0, crouchMultiplier: 1, sprayGrowth: 0, sprayMax: 0 },
  recoil: { pattern: [[0.5, 0]], recoveryPerSec: 10, resetDelay: 0.1, sprayDecayPerSec: 10, randomYawAfterPattern: 0 },
};

type MapOverrides = { brushes?: unknown[]; props?: unknown[]; markers?: unknown[] };

/** A 40 x 40 m floor with a spawn at the origin facing -Z, plus whatever the test adds. */
export function testMap(extra: MapOverrides = {}): unknown {
  return {
    format: 'pixelstrike.map',
    version: 1,
    meta: { id: 'test', name: 'Test', modes: ['practice'] },
    materials: ['m'],
    brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [40, 1, 40], mat: { all: 0 } }, ...(extra.brushes ?? [])],
    props: extra.props ?? [],
    markers: [{ type: 'spawn', id: 'spawn', pos: [0, 0, 0], yaw: 0 }, ...(extra.markers ?? [])],
    environment: { preset: 'test' },
  };
}

export const TEST_PREFABS = new Map([
  ['crate', { blocksBullets: true, boxes: [{ center: [0, 0.5, 0] as const, size: [1, 1, 1] as const }] }],
]);

export const TEST_CONTENT = {
  weapons: new Map([[TEST_RIFLE.id, TEST_RIFLE]]),
  prefabs: TEST_PREFABS,
  shop: new Map(),
  defaultSidearm: TEST_RIFLE.id,
};

export function makeWorld(extra: MapOverrides = {}): SimWorld {
  const parsed = parseMap(testMap(extra));
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return createWorld({
    map: parsed.map,
    content: TEST_CONTENT,
    seed: 42,
  });
}

export function makeWorldWithPlayer(extra: MapOverrides = {}) {
  const world = makeWorld(extra);
  const player = spawnPlayer(world, 'p1', TEST_RIFLE.id);
  return { world, player };
}

export function run(world: SimWorld, ticks: number, input: Partial<PlayerInput> = {}, id = 'p1'): void {
  for (let i = 0; i < ticks; i++) {
    const p = world.players.find((x) => x.id === id);
    const base = emptyInput(p?.yaw ?? 0, p?.pitch ?? 0);
    stepWorld(world, new Map([[id, { ...base, ...input }]]));
  }
}
