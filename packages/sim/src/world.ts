import { DEG, type Vec3 } from './core/math';
import type { RngState } from './core/rng';
import { createDummy, updateDummy, type DummyState } from './entities/dummy';
import { createPlayer, type PlayerState, type TeamId } from './entities/player';
import type { PrefabCollision } from './map/brush-geometry';
import { buildCollision } from './map/collision-builder';
import type { MapData } from './map/schema';
import { DEFAULT_MOVEMENT, type MovementConfig } from './movement/config';
import { stepMovement } from './movement/move';
import type { CollisionWorld } from './physics/collision-world';
import { handleSlot, updateWeapon } from './combat/fire';
import { createWeaponState, type WeaponDef } from './combat/weapons';
import type { DeathCause, SimEvent } from './events';
import { emptyInput, type PlayerInput } from './input';
import { recordDeath, updateMatchClock } from './match/tdm';
import { actionLocks, bombJoin, bombLeave, bombOnDeath, updateBombAction, updateBombMatch } from './match/bomb';
import type { MatchState } from './match/match';
import type { ShopItem } from './match/shop';
import { pickSpawn, placeAtSpawn } from './match/spawning';

export { pickSpawn } from './match/spawning';

export const DEFAULT_TICK_RATE = 60;
export const PLAYER_RESPAWN_SECONDS = 3;

export interface SimContent {
  weapons: ReadonlyMap<string, WeaponDef>;
  prefabs: ReadonlyMap<string, PrefabCollision>;
  shop: ReadonlyMap<string, ShopItem>;
  /** Weapon everyone starts a bomb-mode round with. */
  defaultSidearm: string;
}

export interface SimRules {
  friendlyFire: boolean;
  /** False in round-based modes: the dead wait for the next round. */
  respawn: boolean;
  respawnSeconds: number;
}

/** What a shooter saw of a target at the moment they fired. */
export interface SeenTarget {
  pos: Vec3;
  crouching: boolean;
  alive: boolean;
}

/** The whole state of one match. Plain data, so it can be serialised into snapshots. */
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
  rules: SimRules;
  players: PlayerState[];
  dummies: DummyState[];
  match: MatchState | null;
  /**
   * Optional hook for server-side lag compensation: returns where `target` was when `shooter`
   * fired, as the shooter saw it. Without it, hits test current positions.
   */
  lagCompensation: ((shooter: PlayerState, target: PlayerState) => SeenTarget | null) | null;
  /** Events produced by the most recent tick. */
  events: SimEvent[];
}

export interface CreateWorldOptions {
  map: MapData;
  content: SimContent;
  seed?: number;
  tickRate?: number;
  movement?: Partial<MovementConfig>;
  rules?: Partial<SimRules>;
  /** Spawn practice targets from the map's dummy markers (default true). */
  dummies?: boolean;
}

export function createWorld(opts: CreateWorldOptions): SimWorld {
  const tickRate = opts.tickRate ?? DEFAULT_TICK_RATE;
  const collision = buildCollision(opts.map, opts.content.prefabs);
  const dummies =
    opts.dummies === false ? [] : opts.map.markers.flatMap((m) => (m.type === 'dummy' ? [createDummy(m)] : []));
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
    rules: { friendlyFire: false, respawn: true, respawnSeconds: PLAYER_RESPAWN_SECONDS, ...opts.rules },
    players: [],
    dummies,
    match: null,
    lagCompensation: null,
    events: [],
  };
}

export function spawnPlayer(world: SimWorld, id: string, weaponId: string, team: TeamId = 'attack'): PlayerState {
  const def = world.content.weapons.get(weaponId);
  if (!def) throw new Error(`unknown weapon ${weaponId}`);
  const s = pickSpawn(world, team);
  const p = createPlayer(id, { x: s.pos[0], y: s.pos[1], z: s.pos[2] }, s.yaw * DEG, def, team);
  world.players.push(p);
  if (world.match?.mode === 'bomb') bombJoin(world, world.match, p);
  return p;
}

export function removePlayer(world: SimWorld, id: string): void {
  const p = world.players.find((x) => x.id === id);
  if (p && world.match?.mode === 'bomb') bombLeave(world, world.match, p);
  world.players = world.players.filter((x) => x.id !== id);
}

function respawnPlayer(world: SimWorld, p: PlayerState): void {
  placeAtSpawn(p, pickSpawn(world, p.team, p));
  // Deathmatch keeps the chosen loadout, with fresh magazines.
  p.weapon = createWeaponState(world.content.weapons.get(p.weapon.defId)!);
  const hol = p.holstered ? world.content.weapons.get(p.holstered.defId) : undefined;
  p.holstered = hol ? createWeaponState(hol) : null;
  p.armor = 0;
  world.events.push({ type: 'respawn', entityId: p.id, kind: 'player' });
}

function kill(world: SimWorld, p: PlayerState, cause: DeathCause): void {
  const killerId = cause === 'weapon' ? (p.lastDamage?.by ?? null) : null;
  const headshot = cause === 'weapon' && p.lastDamage?.zone === 'head';
  p.alive = false;
  p.health = 0;
  p.respawnTimer = world.rules.respawnSeconds;
  p.vel = { x: 0, y: 0, z: 0 };
  world.events.push({ type: 'death', playerId: p.id, cause, killerId, headshot });
  const killer = killerId ? (world.players.find((x) => x.id === killerId) ?? null) : null;
  if (world.match?.mode === 'tdm') {
    recordDeath(world.match, p.id, killer ? { id: killer.id, team: killer.team } : null, headshot, world.tick);
  } else if (world.match?.mode === 'bomb') {
    bombOnDeath(world, world.match, p, killer, headshot);
  }
}

/**
 * What the rules let a player do this tick: frozen during the buy phase, locked while planting
 * or defusing, walking while scoped. Shared by the server and client prediction.
 */
export function filterInput(world: SimWorld, p: PlayerState, input: PlayerInput): PlayerInput {
  const m = world.match;
  const frozen = (m?.mode === 'bomb' && m.phase === 'buy') || m?.phase === 'ended';
  if (frozen || actionLocks(p)) {
    return {
      ...emptyInput(input.yaw, input.pitch),
      crouch: input.crouch,
      use: input.use,
      slot: frozen && m?.phase !== 'ended' ? input.slot : 0,
      reload: frozen ? input.reload : false,
    };
  }
  if (p.scoped) return { ...input, walk: true, sprint: false };
  return input;
}

/**
 * Movement and weapon for one living player for one tick. The server calls it through
 * stepWorld; the client calls it directly to predict its own player.
 */
export function stepPlayer(world: SimWorld, p: PlayerState, raw: PlayerInput): void {
  const input = filterInput(world, p, raw);
  handleSlot(world, p, input);
  stepMovement(world.collision, p, input, world.movement, world.dt, world.events);
  if (p.pos.y < world.killY || p.health <= 0) return;
  updateWeapon(world, p, input);
}

/**
 * Advances the world by exactly one fixed tick. The same function runs locally for practice
 * and on the authoritative server for online matches.
 */
export function stepWorld(world: SimWorld, inputs: ReadonlyMap<string, PlayerInput>): SimEvent[] {
  world.events = [];
  world.tick += 1;
  const dt = world.dt;

  const match = world.match;
  for (const p of world.players) {
    if (!p.alive) {
      if (!world.rules.respawn) continue;
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 1e-9) respawnPlayer(world, p);
      continue;
    }
    const input = inputs.get(p.id) ?? emptyInput(p.yaw, p.pitch);
    if (match?.mode === 'bomb') updateBombAction(world, match, p, input);
    stepPlayer(world, p, input);
    if (p.pos.y < world.killY) {
      world.events.push({ type: 'damage', playerId: p.id, amount: p.health, cause: 'out_of_bounds' });
      kill(world, p, 'out_of_bounds');
    } else if (p.health <= 0 && !p.lastDamage) {
      kill(world, p, 'fall');
    }
  }

  // Players killed by weapons this tick (after everyone has fired, so trades are possible).
  for (const p of world.players) if (p.alive && p.health <= 0) kill(world, p, 'weapon');

  const time = world.tick * dt;
  for (const d of world.dummies) {
    if (updateDummy(d, time, dt)) world.events.push({ type: 'respawn', entityId: d.id, kind: 'dummy' });
  }
  if (match?.mode === 'tdm') updateMatchClock(match, world.tick);
  if (match?.mode === 'bomb') updateBombMatch(world, match, (p, cause) => kill(world, p, cause));
  return world.events;
}
