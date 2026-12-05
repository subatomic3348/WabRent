import type { Vec3 } from '../core/math';
import { rngNext } from '../core/rng';
import { applyDamage, type PlayerState, type TeamId } from '../entities/player';
import type { DeathCause, RoundEndReason } from '../events';
import type { PlayerInput } from '../input';
import type { BombsiteMarker } from '../map/schema';
import type { SimWorld } from '../world';
import { placeAtSpawn, refillWeapons, resetLoadout, teamSpawns } from './spawning';
import { statsFor, type PlayerStats } from './tdm';

/** Timings and economy for bomb mode. Seconds and credits. */
export interface BombConfig {
  buySeconds: number;
  roundSeconds: number;
  fuseSeconds: number;
  roundEndSeconds: number;
  plantSeconds: number;
  defuseSeconds: number;
  startMoney: number;
  maxMoney: number;
  winReward: number;
  /** Loss bonus by consecutive losses (1st, 2nd, 3rd and later). */
  lossRewards: readonly number[];
  killReward: number;
  plantReward: number;
  explosionRadius: number;
  explosionDamage: number;
}

export const BOMB_DEFAULTS: BombConfig = {
  buySeconds: 20,
  roundSeconds: 100,
  fuseSeconds: 40,
  roundEndSeconds: 6,
  plantSeconds: 4,
  defuseSeconds: 7,
  startMoney: 800,
  maxMoney: 9000,
  winReward: 3000,
  lossRewards: [1900, 2400, 2900],
  killReward: 200,
  plantReward: 300,
  explosionRadius: 22,
  explosionDamage: 450,
};

/** Reach for picking up a dropped bomb and for defusing, in metres. */
export const BOMB_PICKUP_RADIUS = 1.3;
export const DEFUSE_RADIUS = 1.6;

export interface BombState {
  state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  carrierId: string | null;
  /** Where it lies (dropped or planted). */
  pos: Vec3 | null;
  siteLabel: string | null;
}

/**
 * Attackers try to plant the bomb on a site; defenders stop them or defuse it. One life per
 * round, credits carry over, sides swap at half time. Plain data, sent in snapshots.
 */
export interface BombMatchState {
  mode: 'bomb';
  phase: 'buy' | 'live' | 'planted' | 'roundEnd' | 'ended';
  round: number;
  /** Tick when the current phase ends (buy, live, planted fuse, round end). */
  phaseEndTick: number;
  roundsToWin: number;
  config: BombConfig;
  scores: Record<TeamId, number>;
  lossStreak: Record<TeamId, number>;
  money: Record<string, number>;
  stats: Record<string, PlayerStats>;
  bomb: BombState;
  lastRound: { winner: TeamId; reason: RoundEndReason } | null;
  winner: TeamId | null;
  endTick: number | null;
}

export interface BombSettings {
  roundsToWin: number;
  config?: Partial<BombConfig>;
}

const other = (t: TeamId): TeamId => (t === 'attack' ? 'defend' : 'attack');
const secs = (world: SimWorld, s: number) => Math.round(s * world.tickRate);

export function bombsites(world: SimWorld): BombsiteMarker[] {
  return world.map.markers.filter((m): m is BombsiteMarker => m.type === 'bombsite');
}

/** Bombsite volumes: `pos` is the centre of the floor area, `size` extends upwards from it. */
export function siteAt(world: SimWorld, pos: Vec3): BombsiteMarker | null {
  for (const s of bombsites(world)) {
    const [w, h, l] = s.size;
    if (
      Math.abs(pos.x - s.pos[0]) <= w / 2 &&
      Math.abs(pos.z - s.pos[2]) <= l / 2 &&
      pos.y >= s.pos[1] - 0.5 &&
      pos.y <= s.pos[1] + h
    ) {
      return s;
    }
  }
  return null;
}

export function createBombMatch(world: SimWorld, settings: BombSettings): BombMatchState {
  const config = { ...BOMB_DEFAULTS, ...settings.config };
  const m: BombMatchState = {
    mode: 'bomb',
    phase: 'buy',
    round: 0,
    phaseEndTick: world.tick,
    roundsToWin: settings.roundsToWin,
    config,
    scores: { attack: 0, defend: 0 },
    lossStreak: { attack: 0, defend: 0 },
    money: {},
    stats: {},
    bomb: { state: 'dropped', carrierId: null, pos: null, siteLabel: null },
    lastRound: null,
    winner: null,
    endTick: null,
  };
  world.match = m;
  for (const p of world.players) m.money[p.id] = config.startMoney;
  startRound(world, m);
  return m;
}

/** Ticks left in the current phase. */
export function phaseTicksLeft(m: BombMatchState, tick: number): number {
  return Math.max(0, m.phaseEndTick - tick);
}

function addMoney(m: BombMatchState, id: string, amount: number): void {
  m.money[id] = Math.min(m.config.maxMoney, Math.max(0, (m.money[id] ?? 0) + amount));
}

function startRound(world: SimWorld, m: BombMatchState): void {
  m.round += 1;
  // Half time: after roundsToWin - 1 rounds, teams swap sides and the economy restarts.
  const halftime = m.round > 1 && m.round === m.roundsToWin;
  if (halftime) {
    for (const p of world.players) {
      p.team = other(p.team);
      resetLoadout(world, p);
      p.alive = false; // everyone starts the new half fresh
    }
    m.scores = { attack: m.scores.defend, defend: m.scores.attack };
    m.lossStreak = { attack: 0, defend: 0 };
    for (const id of Object.keys(m.money)) m.money[id] = m.config.startMoney;
    world.events.push({ type: 'sidesSwapped' });
  }

  // Deterministic spawn assignment: players sorted by id take the team's spawns in order.
  for (const team of ['attack', 'defend'] as const) {
    const spawns = teamSpawns(world, team);
    const members = world.players.filter((p) => p.team === team).sort((a, b) => (a.id < b.id ? -1 : 1));
    members.forEach((p, i) => {
      if (p.alive) refillWeapons(world, p);
      else resetLoadout(world, p);
      placeAtSpawn(p, spawns[i % spawns.length]!);
      p.hasBomb = false;
    });
  }

  const attackers = world.players.filter((p) => p.team === 'attack');
  if (attackers.length > 0) {
    const sorted = [...attackers].sort((a, b) => (a.id < b.id ? -1 : 1));
    const carrier = sorted[Math.floor(rngNext(world) * sorted.length)]!;
    carrier.hasBomb = true;
    m.bomb = { state: 'carried', carrierId: carrier.id, pos: null, siteLabel: null };
  } else {
    const s = teamSpawns(world, 'attack')[0]!;
    m.bomb = { state: 'dropped', carrierId: null, pos: { x: s.pos[0], y: s.pos[1], z: s.pos[2] }, siteLabel: null };
  }
  m.phase = 'buy';
  m.phaseEndTick = world.tick + secs(world, m.config.buySeconds);
  world.events.push({ type: 'roundStart', round: m.round });
}

function endRound(world: SimWorld, m: BombMatchState, winner: TeamId, reason: RoundEndReason): void {
  const loser = other(winner);
  m.scores[winner] += 1;
  m.lastRound = { winner, reason };
  m.lossStreak[winner] = 0;
  m.lossStreak[loser] += 1;
  const lossReward = m.config.lossRewards[Math.min(m.lossStreak[loser], m.config.lossRewards.length) - 1] ?? 0;
  for (const p of world.players) addMoney(m, p.id, p.team === winner ? m.config.winReward : lossReward);
  for (const p of world.players) p.action = null;
  world.events.push({ type: 'roundEnd', round: m.round, winner, reason });
  if (m.scores[winner] >= m.roundsToWin) {
    m.phase = 'ended';
    m.winner = winner;
    m.endTick = world.tick;
    return;
  }
  m.phase = 'roundEnd';
  m.phaseEndTick = world.tick + secs(world, m.config.roundEndSeconds);
}

/** A player joining mid-match: credits on first join; anyone arriving after the buy phase waits for the next round. */
export function bombJoin(world: SimWorld, m: BombMatchState, p: PlayerState): void {
  if (m.money[p.id] === undefined) m.money[p.id] = m.config.startMoney;
  statsFor(m, p.id);
  resetLoadout(world, p);
  if (m.phase !== 'buy') {
    p.alive = false;
    p.health = 0;
  }
}

function dropBomb(world: SimWorld, m: BombMatchState, p: PlayerState): void {
  if (!p.hasBomb) return;
  p.hasBomb = false;
  let pos = { ...p.pos };
  if (pos.y < world.killY + 5) {
    const s = teamSpawns(world, 'attack')[0]!;
    pos = { x: s.pos[0], y: s.pos[1], z: s.pos[2] };
  }
  m.bomb = { state: 'dropped', carrierId: null, pos, siteLabel: null };
  world.events.push({ type: 'bombDrop', playerId: p.id, pos });
}

/** Called when a player leaves the world (disconnect): the bomb stays in the round. */
export function bombLeave(world: SimWorld, m: BombMatchState, p: PlayerState): void {
  dropBomb(world, m, p);
}

export function bombOnDeath(world: SimWorld, m: BombMatchState, victim: PlayerState, killer: PlayerState | null, headshot: boolean): void {
  victim.action = null;
  victim.scoped = false;
  dropBomb(world, m, victim);
  if (m.phase === 'ended') return;
  statsFor(m, victim.id).deaths += 1;
  if (killer && killer.id !== victim.id) {
    const s = statsFor(m, killer.id);
    if (killer.team !== victim.team) {
      s.kills += 1;
      if (headshot) s.headshots += 1;
      if (m.phase === 'live' || m.phase === 'planted') addMoney(m, killer.id, m.config.killReward);
    }
  }
}

/** Movement lock while planting or defusing. */
export function actionLocks(p: PlayerState): boolean {
  return p.action !== null;
}

/** Plant/defuse progress and bomb pickup for one player for one tick. Server-side only. */
export function updateBombAction(world: SimWorld, m: BombMatchState, p: PlayerState, input: PlayerInput): void {
  if (!p.alive) return;
  const dt = world.dt;
  const b = m.bomb;

  if (b.state === 'dropped' && b.pos && p.team === 'attack' && (m.phase === 'buy' || m.phase === 'live')) {
    const d = Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
    if (d < BOMB_PICKUP_RADIUS && Math.abs(p.pos.y - b.pos.y) < 1.5) {
      p.hasBomb = true;
      m.bomb = { state: 'carried', carrierId: p.id, pos: null, siteLabel: null };
      world.events.push({ type: 'bombPickup', playerId: p.id });
    }
  }

  let can: 'plant' | 'defuse' | null = null;
  if (input.use && p.grounded) {
    if (m.phase === 'live' && p.hasBomb && siteAt(world, p.pos)) can = 'plant';
    if (m.phase === 'planted' && p.team === 'defend' && b.pos) {
      const d = Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
      if (d < DEFUSE_RADIUS && Math.abs(p.pos.y - b.pos.y) < 1.5) can = 'defuse';
    }
  }

  if (!can) {
    if (p.action) world.events.push({ type: 'actionCancel', playerId: p.id });
    p.action = null;
    return;
  }
  if (!p.action || p.action.kind !== can) {
    const duration = can === 'plant' ? m.config.plantSeconds : m.config.defuseSeconds;
    p.action = { kind: can, timer: 0, duration };
    world.events.push({ type: 'actionStart', playerId: p.id, kind: can });
  }
  p.action.timer += dt;
  if (p.action.timer + 1e-9 < p.action.duration) return;
  p.action = null;

  if (can === 'plant') {
    const site = siteAt(world, p.pos)!;
    p.hasBomb = false;
    const pos = { ...p.pos };
    m.bomb = { state: 'planted', carrierId: null, pos, siteLabel: site.label };
    m.phase = 'planted';
    m.phaseEndTick = world.tick + secs(world, m.config.fuseSeconds);
    addMoney(m, p.id, m.config.plantReward);
    world.events.push({ type: 'bombPlanted', playerId: p.id, pos, siteLabel: site.label });
  } else {
    m.bomb = { ...b, state: 'defused' };
    world.events.push({ type: 'bombDefused', playerId: p.id });
    endRound(world, m, 'defend', 'defused');
  }
}

/** Round clock and win conditions. Runs once per tick after all players have moved and fired. */
export function updateBombMatch(world: SimWorld, m: BombMatchState, kill: (p: PlayerState, cause: DeathCause) => void): void {
  const tick = world.tick;
  const alive = (team: TeamId) => world.players.filter((p) => p.team === team && p.alive).length;
  const present = (team: TeamId) => world.players.some((p) => p.team === team);

  switch (m.phase) {
    case 'buy':
      if (tick >= m.phaseEndTick) {
        m.phase = 'live';
        m.phaseEndTick = tick + secs(world, m.config.roundSeconds);
        world.events.push({ type: 'buyEnd', round: m.round });
      }
      break;
    case 'live':
      if (present('attack') && alive('attack') === 0) endRound(world, m, 'defend', 'elimination');
      else if (present('defend') && alive('defend') === 0) endRound(world, m, 'attack', 'elimination');
      else if (tick >= m.phaseEndTick) endRound(world, m, 'defend', 'time');
      break;
    case 'planted':
      if (tick >= m.phaseEndTick) {
        explode(world, m, kill);
        endRound(world, m, 'attack', 'detonated');
      } else if (present('defend') && alive('defend') === 0) {
        endRound(world, m, 'attack', 'elimination');
      }
      break;
    case 'roundEnd':
      if (tick >= m.phaseEndTick) startRound(world, m);
      break;
    case 'ended':
      break;
  }
}

function explode(world: SimWorld, m: BombMatchState, kill: (p: PlayerState, cause: DeathCause) => void): void {
  const pos = m.bomb.pos;
  m.bomb = { ...m.bomb, state: 'exploded' };
  if (!pos) return;
  world.events.push({ type: 'bombExploded', pos });
  const r = m.config.explosionRadius;
  for (const p of world.players) {
    if (!p.alive) continue;
    const d = Math.hypot(p.pos.x - pos.x, p.pos.y - pos.y, p.pos.z - pos.z);
    if (d >= r) continue;
    const amount = Math.round(m.config.explosionDamage * (1 - d / r));
    const taken = applyDamage(p, amount);
    world.events.push({ type: 'damage', playerId: p.id, amount: taken, cause: 'bomb' });
    if (p.health <= 0) {
      p.lastDamage = null;
      kill(p, 'bomb');
    }
  }
}
