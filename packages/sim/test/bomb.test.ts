import { describe, expect, it } from 'vitest';
import {
  buyItem,
  createBombMatch,
  createWorld,
  emptyInput,
  parseMap,
  spawnPlayer,
  stepWorld,
  type BombMatchState,
  type PlayerInput,
  type PlayerState,
  type ShopItem,
  type SimWorld,
  type WeaponDef,
} from '../src';
import { TEST_PREFABS, TEST_RIFLE } from './fixtures';

const PISTOL: WeaponDef = { ...TEST_RIFLE, id: 'pistol', name: 'Pistol', class: 'pistol', automatic: false, magazine: 12, reserve: 24 };
const SHOTGUN: WeaponDef = {
  ...TEST_RIFLE,
  id: 'shotgun',
  name: 'Shotgun',
  class: 'shotgun',
  pellets: 8,
  damage: { head: 20, body: 10, legs: 10 },
  spread: { ...TEST_RIFLE.spread, base: 1 },
};
const SHOP: ShopItem[] = [
  { id: 'rifle', name: 'Rifle', price: 2900, category: 'rifle', weaponId: TEST_RIFLE.id },
  { id: 'shotgun', name: 'Shotgun', price: 600, category: 'shotgun', weaponId: SHOTGUN.id },
  { id: 'vest', name: 'Vest', price: 400, category: 'armor', armor: 50 },
];
const CONTENT = {
  weapons: new Map([PISTOL, TEST_RIFLE, SHOTGUN].map((w) => [w.id, w])),
  prefabs: TEST_PREFABS,
  shop: new Map(SHOP.map((i) => [i.id, i])),
  defaultSidearm: PISTOL.id,
};

/** Flat floor; attackers spawn south, defenders north, site A west, site B east. */
function bombWorld(roundsToWin = 13): SimWorld {
  const r = parseMap({
    format: 'pixelstrike.map',
    version: 1,
    meta: { id: 'b', name: 'B', modes: ['bomb'] },
    materials: ['m'],
    brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [80, 1, 80], mat: { all: 0 } }],
    markers: [
      { type: 'spawn', id: 'a1', team: 'attack', pos: [0, 0, 20], yaw: 0 },
      { type: 'spawn', id: 'a2', team: 'attack', pos: [2, 0, 20], yaw: 0 },
      { type: 'spawn', id: 'd1', team: 'defend', pos: [0, 0, -20], yaw: 180 },
      { type: 'spawn', id: 'd2', team: 'defend', pos: [2, 0, -20], yaw: 180 },
      { type: 'bombsite', id: 'site_a', label: 'A', pos: [-20, 0, 0], size: [6, 3, 6] },
      { type: 'bombsite', id: 'site_b', label: 'B', pos: [20, 0, 0], size: [6, 3, 6] },
    ],
    environment: { preset: 'x' },
  });
  if (!r.ok) throw new Error(r.errors.join());
  const world = createWorld({ map: r.map, content: CONTENT, seed: 7, rules: { respawn: false }, dummies: false });
  spawnPlayer(world, 'a', PISTOL.id, 'attack');
  spawnPlayer(world, 'd', PISTOL.id, 'defend');
  createBombMatch(world, {
    roundsToWin,
    config: { buySeconds: 1, roundSeconds: 5, fuseSeconds: 2, roundEndSeconds: 1, plantSeconds: 1, defuseSeconds: 2 },
  });
  return world;
}

const match = (w: SimWorld) => w.match as BombMatchState;
const player = (w: SimWorld, id: string) => w.players.find((p) => p.id === id)!;

function run(world: SimWorld, ticks: number, inputs: Record<string, Partial<PlayerInput>> = {}): void {
  for (let i = 0; i < ticks; i++) {
    const map = new Map<string, PlayerInput>();
    for (const p of world.players) map.set(p.id, { ...emptyInput(p.yaw, p.pitch), ...inputs[p.id] });
    stepWorld(world, map);
  }
}

function runUntil(world: SimWorld, pred: () => boolean, inputs: Record<string, Partial<PlayerInput>> = {}, max = 2000): void {
  for (let i = 0; i < max && !pred(); i++) run(world, 1, inputs);
  if (!pred()) throw new Error('condition never reached');
}

function aimAt(from: PlayerState, to: PlayerState): Partial<PlayerInput> {
  const dx = to.pos.x - from.pos.x;
  const dz = to.pos.z - from.pos.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(to.pos.y + 1.65 - (from.pos.y + 1.62), Math.hypot(dx, dz)) };
}

describe('bomb mode', () => {
  it('starts in a frozen buy phase with credits and the bomb on an attacker', () => {
    const w = bombWorld();
    const m = match(w);
    expect(m.phase).toBe('buy');
    expect(m.round).toBe(1);
    expect(m.money).toEqual({ a: 800, d: 800 });
    expect(player(w, 'a').hasBomb).toBe(true);
    expect(m.bomb.state).toBe('carried');
    const z = player(w, 'a').pos.z;
    run(w, 30, { a: { moveZ: 1, fire: true } });
    expect(player(w, 'a').pos.z).toBeCloseTo(z, 5);
    expect(player(w, 'a').weapon.ammo).toBe(12);
    runUntil(w, () => m.phase === 'live');
    run(w, 30, { a: { moveZ: 1 } });
    expect(player(w, 'a').pos.z).toBeLessThan(z - 0.5);
  });

  it('only sells during the buy phase and only what you can afford', () => {
    const w = bombWorld();
    const a = player(w, 'a');
    expect(buyItem(w, a, 'rifle')).toBe('Not enough credits');
    expect(buyItem(w, a, 'shotgun')).toBeNull();
    expect(match(w).money.a).toBe(200);
    expect(a.weapon.defId).toBe('shotgun');
    expect(a.holstered?.defId).toBe('pistol');
    expect(buyItem(w, a, 'shotgun')).toBe('Already owned');
    runUntil(w, () => match(w).phase === 'live');
    match(w).money.a = 5000;
    expect(buyItem(w, a, 'vest')).toMatch(/buy phase/);
  });

  it('switches weapons by slot with a draw delay', () => {
    const w = bombWorld();
    const a = player(w, 'a');
    buyItem(w, a, 'shotgun');
    run(w, 1, { a: { slot: 2 } });
    expect(a.weapon.defId).toBe('pistol');
    expect(a.holstered?.defId).toBe('shotgun');
    run(w, 1, { a: { slot: 2 } });
    expect(a.weapon.defId).toBe('pistol');
    run(w, 1, { a: { slot: 1 } });
    expect(a.weapon.defId).toBe('shotgun');
  });

  it('fires every pellet of a shotgun and spends one shell', () => {
    const w = bombWorld();
    const a = player(w, 'a');
    buyItem(w, a, 'shotgun');
    runUntil(w, () => match(w).phase === 'live');
    const events = stepWorld(w, new Map([['a', { ...emptyInput(a.yaw, a.pitch), fire: true }]]));
    expect(events.filter((e) => e.type === 'shot')).toHaveLength(8);
    expect(a.weapon.ammo).toBe(4);
  });

  it('armour takes half of each hit until it runs out', () => {
    const w = bombWorld();
    const a = player(w, 'a');
    const d = player(w, 'd');
    buyItem(w, d, 'vest');
    expect(d.armor).toBe(50);
    runUntil(w, () => match(w).phase === 'live');
    d.pos = { x: 0, y: 0, z: 10 };
    a.pos = { x: 0, y: 0, z: 20 };
    // Body shot: 40 damage, 20 absorbed.
    const aim = aimAt(a, d);
    run(w, 1, { a: { ...aim, pitch: aim.pitch! - 0.03, fire: true } });
    expect(d.armor).toBe(30);
    expect(d.health).toBe(80);
  });

  it('defenders win by elimination; credits follow the result', () => {
    const w = bombWorld();
    const m = match(w);
    const a = player(w, 'a');
    const d = player(w, 'd');
    runUntil(w, () => m.phase === 'live');
    a.pos = { x: 0, y: 0, z: 0 };
    d.pos = { x: 0, y: 0, z: -10 };
    runUntil(w, () => m.phase !== 'live', { d: { ...aimAt(d, a), fire: true } });
    expect(m.phase).toBe('roundEnd');
    expect(m.lastRound).toEqual({ winner: 'defend', reason: 'elimination' });
    expect(m.scores).toEqual({ attack: 0, defend: 1 });
    expect(m.money.d).toBe(800 + 200 + 3000);
    expect(m.money.a).toBe(800 + 1900);
    expect(m.stats.d!.kills).toBe(1);
    // The dropped bomb lies where the carrier fell.
    expect(m.bomb.state).toBe('dropped');
    runUntil(w, () => m.phase === 'buy');
    expect(m.round).toBe(2);
    expect(a.alive).toBe(true);
    expect(a.weapon.defId).toBe('pistol');
  });

  it('the bomb is planted on a site, ticks down and wins the round for attackers', () => {
    const w = bombWorld();
    const m = match(w);
    const a = player(w, 'a');
    runUntil(w, () => m.phase === 'live');
    // Not on a site: holding use does nothing.
    run(w, 90, { a: { use: true } });
    expect(m.phase).toBe('live');
    a.pos = { x: -20, y: 0, z: 0 };
    run(w, 30, { a: { use: true } });
    expect(a.action?.kind).toBe('plant');
    // Movement is locked while planting.
    run(w, 10, { a: { use: true, moveZ: 1 } });
    expect(a.pos.z).toBeCloseTo(0, 5);
    runUntil(w, () => m.phase === 'planted', { a: { use: true } });
    expect(m.bomb).toMatchObject({ state: 'planted', siteLabel: 'A' });
    expect(a.hasBomb).toBe(false);
    expect(m.money.a).toBe(800 + 300);
    runUntil(w, () => m.phase === 'roundEnd');
    expect(m.lastRound).toEqual({ winner: 'attack', reason: 'detonated' });
    expect(a.alive).toBe(false); // standing on the bomb
  });

  it('defusing in time wins the round for defenders; killing attackers after the plant does not', () => {
    const w = bombWorld();
    const m = match(w);
    const a = player(w, 'a');
    const d = player(w, 'd');
    runUntil(w, () => m.phase === 'live');
    a.pos = { x: 20, y: 0, z: 0 };
    m.config.fuseSeconds = 10;
    runUntil(w, () => m.phase === 'planted', { a: { use: true } });
    // Attackers being dead doesn't end a planted round.
    a.pos = { x: 30, y: 0, z: 30 };
    d.pos = { x: 30, y: 0, z: 20 };
    runUntil(w, () => !a.alive, { d: { ...aimAt(d, a), fire: true } });
    expect(m.phase).toBe('planted');
    d.pos = { x: 20.5, y: 0, z: 0 };
    runUntil(w, () => m.phase !== 'planted', { d: { use: true } });
    expect(m.lastRound).toEqual({ winner: 'defend', reason: 'defused' });
  });

  it('runs out the clock for defenders, swaps sides at half time and ends at the win target', () => {
    const w = bombWorld(2);
    const m = match(w);
    runUntil(w, () => m.phase === 'roundEnd');
    expect(m.lastRound).toEqual({ winner: 'defend', reason: 'time' });
    expect(m.scores).toEqual({ attack: 0, defend: 1 });
    // Round 2 is the second half: d now attacks, and its round win comes along.
    runUntil(w, () => m.round === 2);
    expect(player(w, 'd').team).toBe('attack');
    expect(player(w, 'a').team).toBe('defend');
    expect(m.scores).toEqual({ attack: 1, defend: 0 });
    expect(m.money).toEqual({ a: 800, d: 800 });
    expect(player(w, 'd').hasBomb).toBe(true);
    runUntil(w, () => m.phase === 'ended');
    expect(m.winner).toBe('defend');
    // Rounds 2 and 3 run out the clock too, so a (defending in the second half) takes the match.
    expect(m.scores).toEqual({ attack: 1, defend: 2 });
    expect(player(w, 'a').team).toBe('defend');
  });

  it('late joiners wait for the next round, keeping their credits on reconnect', () => {
    const w = bombWorld();
    const m = match(w);
    runUntil(w, () => m.phase === 'live');
    const late = spawnPlayer(w, 'late', PISTOL.id, 'defend');
    expect(late.alive).toBe(false);
    expect(m.money.late).toBe(800);
  });
});
