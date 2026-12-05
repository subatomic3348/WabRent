import { DEG } from '../core/math';
import { createWeaponState } from '../combat/weapons';
import type { PlayerState, TeamId } from '../entities/player';
import type { SpawnMarker } from '../map/schema';
import type { SimWorld } from '../world';

/** Spawn markers for a team: its own, else neutral ones, else any. */
export function teamSpawns(world: SimWorld, team: TeamId): SpawnMarker[] {
  const all = world.map.markers.filter((m): m is SpawnMarker => m.type === 'spawn');
  let candidates = all.filter((s) => s.team === team);
  if (candidates.length === 0) candidates = all.filter((s) => s.team === 'any');
  if (candidates.length === 0) candidates = all;
  if (candidates.length === 0) throw new Error('map has no spawn markers');
  return candidates;
}

/**
 * Chooses a spawn for a team: its own spawns (or neutral ones), preferring the one farthest
 * from living enemies. Deterministic for a given world state.
 */
export function pickSpawn(world: SimWorld, team: TeamId, exclude?: PlayerState): SpawnMarker {
  const candidates = teamSpawns(world, team);
  const enemies = world.players.filter((p) => p.alive && p.team !== team && p !== exclude);
  const friends = world.players.filter((p) => p.alive && p !== exclude);
  let best = candidates[world.tick % candidates.length]!;
  let bestScore = -Infinity;
  for (const s of candidates) {
    const d2 = (p: PlayerState) => (p.pos.x - s.pos[0]) ** 2 + (p.pos.z - s.pos[2]) ** 2;
    const enemyDist = enemies.length ? Math.min(...enemies.map(d2)) : 1e6;
    const crowded = friends.some((p) => d2(p) < 1);
    const score = enemyDist - (crowded ? 1e7 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Puts a player back on their feet at a spawn, full health. Keeps whatever they carry. */
export function placeAtSpawn(p: PlayerState, s: SpawnMarker): void {
  p.pos = { x: s.pos[0], y: s.pos[1], z: s.pos[2] };
  p.vel = { x: 0, y: 0, z: 0 };
  p.yaw = s.yaw * DEG;
  p.pitch = 0;
  p.health = p.maxHealth;
  p.alive = true;
  p.crouching = false;
  p.sprinting = false;
  p.grounded = false;
  p.respawnTimer = 0;
  p.lastDamage = null;
  p.scoped = false;
  p.action = null;
}

/** Fresh magazines for everything the player carries. */
export function refillWeapons(world: SimWorld, p: PlayerState): void {
  const def = world.content.weapons.get(p.weapon.defId);
  if (def) p.weapon = createWeaponState(def);
  const hol = p.holstered ? world.content.weapons.get(p.holstered.defId) : undefined;
  if (hol) p.holstered = createWeaponState(hol);
}

/** Back to the starting kit: the default sidearm and no armour. */
export function resetLoadout(world: SimWorld, p: PlayerState): void {
  const def = world.content.weapons.get(world.content.defaultSidearm);
  if (!def) throw new Error(`unknown default sidearm ${world.content.defaultSidearm}`);
  p.weapon = createWeaponState(def);
  p.holstered = null;
  p.armor = 0;
}
