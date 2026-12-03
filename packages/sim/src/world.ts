import type { RngState } from './core/rng';
import { createDummy, updateDummy, type DummyState } from './entities/dummy';
import { createPlayer, type PlayerState } from './entities/player';
import type { PrefabCollision } from './map/brush-geometry';
import { buildCollision } from './map/collision-builder';
import type { MapData, SpawnMarker } from './map/schema';
import { DEFAULT_MOVEMENT, type MovementConfig } from './movement/config';
import { stepMovement } from './movement/move';
import type { CollisionWorld } from './physics/collision-world';
import { updateWeapon } from './combat/fire';
import { createWeaponState, type WeaponDef } from './combat/weapons';
import type { DeathCause, SimEvent } from './events';
import { emptyInput, type PlayerInput } from './input';

export const DEFAULT_TICK_RATE = 60;
export const PLAYER_RESPAWN_SECONDS = 3;

export interface SimContent {
  weapons: ReadonlyMap<string, WeaponDef>;
  prefabs: ReadonlyMap<string, PrefabCollision>;
}

/** The whole state of one match. Plain data, so it can be serialised into snapshots later. */
export interface SimWorld extends RngState {
  tick: number;
  tickRate: number;
  dt: number;
  map: MapData;
  collision: CollisionWorld;
  /** Anything below this height has fallen out of the map. */
  killY: number;
  content: SimContent;
  movement: MovementConfig;
  players: PlayerState[];
  dummies: DummyState[];
  /** Events produced by the most recent tick. */
  events: SimEvent[];
}

export interface CreateWorldOptions {
  map: MapData;
  content: SimContent;
  seed?: number;
  tickRate?: number;
  movement?: Partial<MovementConfig>;
}

export function createWorld(opts: CreateWorldOptions): SimWorld {
  const tickRate = opts.tickRate ?? DEFAULT_TICK_RATE;
  const collision = buildCollision(opts.map, opts.content.prefabs);
  const dummies = opts.map.markers.flatMap((m) => (m.type === 'dummy' ? [createDummy(m)] : []));
  return {
    tick: 0,
    tickRate,
    dt: 1 / tickRate,
    rng: opts.seed ?? 1,
    map: opts.map,
    collision,
    killY: collision.bounds.minY - 10,
    content: opts.content,
    movement: { ...DEFAULT_MOVEMENT, ...opts.movement },
    players: [],
    dummies,
    events: [],
  };
}

function pickSpawn(world: SimWorld, index: number): SpawnMarker {
  const spawns = world.map.markers.filter((m): m is SpawnMarker => m.type === 'spawn');
  const s = spawns[index % spawns.length];
  if (!s) throw new Error('map has no spawn markers');
  return s;
}

export function spawnPlayer(world: SimWorld, id: string, weaponId: string): PlayerState {
  const def = world.content.weapons.get(weaponId);
  if (!def) throw new Error(`unknown weapon ${weaponId}`);
  const s = pickSpawn(world, world.players.length);
  const p = createPlayer(id, { x: s.pos[0], y: s.pos[1], z: s.pos[2] }, (s.yaw * Math.PI) / 180, def);
  world.players.push(p);
  return p;
}

function respawnPlayer(world: SimWorld, p: PlayerState): void {
  const s = pickSpawn(world, world.players.indexOf(p));
  const def = world.content.weapons.get(p.weapon.defId)!;
  p.pos = { x: s.pos[0], y: s.pos[1], z: s.pos[2] };
  p.vel = { x: 0, y: 0, z: 0 };
  p.yaw = (s.yaw * Math.PI) / 180;
  p.pitch = 0;
  p.health = p.maxHealth;
  p.alive = true;
  p.crouching = false;
  p.grounded = false;
  p.respawnTimer = 0;
  p.weapon = createWeaponState(def);
  world.events.push({ type: 'respawn', entityId: p.id, kind: 'player' });
}

function kill(world: SimWorld, p: PlayerState, cause: DeathCause): void {
  p.alive = false;
  p.health = 0;
  p.respawnTimer = PLAYER_RESPAWN_SECONDS;
  p.vel = { x: 0, y: 0, z: 0 };
  world.events.push({ type: 'death', playerId: p.id, cause });
}

/**
 * Advances the world by exactly one fixed tick. The same function runs locally in Milestone 1
 * and on the authoritative server from Phase 2.
 */
export function stepWorld(world: SimWorld, inputs: ReadonlyMap<string, PlayerInput>): SimEvent[] {
  world.events = [];
  world.tick += 1;
  const dt = world.dt;

  for (const p of world.players) {
    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 1e-9) respawnPlayer(world, p);
      continue;
    }
    const input = inputs.get(p.id) ?? emptyInput(p.yaw, p.pitch);
    stepMovement(world.collision, p, input, world.movement, dt, world.events);
    if (p.pos.y < world.killY) {
      world.events.push({ type: 'damage', playerId: p.id, amount: p.health, cause: 'out_of_bounds' });
      kill(world, p, 'out_of_bounds');
      continue;
    }
    if (p.health <= 0) {
      kill(world, p, 'fall');
      continue;
    }
    updateWeapon(world, p, input);
  }

  // Players killed by weapons this tick.
  for (const p of world.players) if (p.alive && p.health <= 0) kill(world, p, 'weapon');

  const time = world.tick * dt;
  for (const d of world.dummies) {
    if (updateDummy(d, time, dt)) world.events.push({ type: 'respawn', entityId: d.id, kind: 'dummy' });
  }
  return world.events;
}

