import { clamp, DEG, viewDir, type Vec3 } from '../core/math';
import { rngNext } from '../core/rng';
import { rayAABB } from '../physics/aabb';
import type { PlayerInput } from '../input';
import { applyDamage, type PlayerState } from '../entities/player';
import type { SimWorld } from '../world';
import { eyeHeight } from '../movement/move';
import { humanoidHitboxes, type HitZone } from './hitboxes';
import { DUMMY_RESPAWN_SECONDS } from '../entities/dummy';
import { damageAtRange, slotOf, type WeaponDef } from './weapons';

const EPS = 1e-9;

export function currentSpread(world: SimWorld, p: PlayerState, def: WeaponDef): number {
  const cfg = world.movement;
  const s = def.spread;
  const hs = Math.hypot(p.vel.x, p.vel.z);
  const moveFactor = clamp((hs - 1) / (cfg.runSpeed - 1), 0, 1.3);
  const base = p.scoped && def.scope ? def.scope.spread : s.base;
  let deg = base + Math.min(s.sprayMax, Math.floor(p.weapon.sprayIndex) * s.sprayGrowth) + s.moving * moveFactor;
  if (!p.grounded) deg += s.airborne;
  if (p.crouching) deg *= s.crouchMultiplier;
  return deg;
}

function startReload(world: SimWorld, p: PlayerState, def: WeaponDef): void {
  p.weapon.reloadTimer = def.reloadTime;
  world.events.push({ type: 'reloadStart', playerId: p.id, duration: def.reloadTime });
}

/** Swaps to the requested slot if the other weapon lives there. Switching cancels a reload. */
export function handleSlot(world: SimWorld, p: PlayerState, input: PlayerInput): void {
  if (!input.slot || !p.holstered) return;
  const want = input.slot === 1 ? 'primary' : 'secondary';
  const cur = world.content.weapons.get(p.weapon.defId);
  const other = world.content.weapons.get(p.holstered.defId);
  if (!cur || !other || slotOf(cur) === want || slotOf(other) !== want) return;
  equip(world, p, p.holstered);
}

/** Makes `state` the weapon in hand (the previous one goes to the holster) and starts the draw delay. */
export function equip(world: SimWorld, p: PlayerState, state: PlayerState['weapon']): void {
  if (state !== p.weapon) {
    const prev = p.weapon;
    p.weapon = state;
    p.holstered = p.holstered === state ? prev : p.holstered;
  }
  const def = world.content.weapons.get(state.defId);
  state.reloadTimer = 0;
  state.cooldown = def?.equipTime ?? 0.5;
  state.triggerHeld = true;
  p.scoped = false;
  world.events.push({ type: 'equip', playerId: p.id, weaponId: state.defId });
}

/** Trigger, cooldown, reload and recoil for one tick. All hit decisions happen here, never on a client. */
export function updateWeapon(world: SimWorld, p: PlayerState, input: PlayerInput): void {
  const w = p.weapon;
  const def = world.content.weapons.get(w.defId);
  if (!def) return;
  const dt = world.dt;

  w.cooldown -= dt;
  p.scoped = !!def.scope && input.aim && p.alive && !p.sprinting && w.reloadTimer === 0;

  if (w.reloadTimer > 0) {
    w.reloadTimer -= dt;
    if (w.reloadTimer <= EPS) {
      const take = Math.min(def.magazine - w.ammo, w.reserve);
      w.ammo += take;
      w.reserve -= take;
      w.reloadTimer = 0;
      world.events.push({ type: 'reloadEnd', playerId: p.id });
    }
  }
  if (input.reload && w.reloadTimer === 0 && w.ammo < def.magazine && w.reserve > 0) startReload(world, p, def);

  const wantFire = input.fire && p.alive;
  const triggerReady = def.automatic || !w.triggerHeld;
  let fired = false;
  if (wantFire && triggerReady && w.reloadTimer === 0 && !p.sprinting && w.cooldown <= EPS) {
    if (w.ammo <= 0) {
      if (w.reserve > 0) startReload(world, p, def);
      else if (!w.triggerHeld) world.events.push({ type: 'dryFire', playerId: p.id });
    } else {
      fireShot(world, p, def);
      fired = true;
      w.cooldown = Math.max(w.cooldown, 0) + 1 / def.fireRate;
    }
  }
  if (w.cooldown < 0 && !fired) w.cooldown = 0;
  w.triggerHeld = wantFire;

  if (fired) {
    w.sinceLastShot = 0;
  } else {
    w.sinceLastShot += dt;
    if (w.sinceLastShot >= def.recoil.resetDelay) {
      const mag = Math.hypot(w.recoilPitch, w.recoilYaw);
      if (mag > 0) {
        const k = Math.max(0, mag - def.recoil.recoveryPerSec * dt) / mag;
        w.recoilPitch *= k;
        w.recoilYaw *= k;
      }
      w.sprayIndex = Math.max(0, w.sprayIndex - def.recoil.sprayDecayPerSec * dt);
    }
  }
}

function fireShot(world: SimWorld, p: PlayerState, def: WeaponDef): void {
  const w = p.weapon;
  const origin: Vec3 = { x: p.pos.x, y: p.pos.y + eyeHeight(p, world.movement), z: p.pos.z };
  const spread = currentSpread(world, p, def) * DEG;
  const pellets = def.pellets ?? 1;
  for (let i = 0; i < pellets; i++) firePellet(world, p, def, origin, spread);
  applyRecoil(world, p, def);
  w.ammo -= 1;
  w.shotsFired += 1;
}

function firePellet(world: SimWorld, p: PlayerState, def: WeaponDef, origin: Vec3, spread: number): void {
  const w = p.weapon;
  const r = spread * Math.sqrt(rngNext(world));
  const theta = 2 * Math.PI * rngNext(world);
  const yaw = p.yaw - w.recoilYaw * DEG + r * Math.cos(theta);
  const pitch = p.pitch + w.recoilPitch * DEG + r * Math.sin(theta);
  const dir = viewDir(yaw, pitch);

  const wall = world.collision.raycast(origin, dir, def.range);
  let maxT = wall ? wall.t : def.range;

  let target: { id: string; kind: 'dummy' | 'player'; zone: HitZone; t: number } | null = null;
  for (const d of world.dummies) {
    if (!d.alive) continue;
    for (const hb of humanoidHitboxes(d.pos, d.height)) {
      const hit = rayAABB(origin, dir, maxT, hb.box);
      if (hit) {
        maxT = hit.t;
        target = { id: d.id, kind: 'dummy', zone: hb.zone, t: hit.t };
      }
    }
  }
  for (const other of world.players) {
    if (other === p) continue;
    if (!world.rules.friendlyFire && other.team === p.team) continue;
    // On the server, targets are rewound to where the shooter saw them (lag compensation).
    const seen = world.lagCompensation ? world.lagCompensation(p, other) : { pos: other.pos, crouching: other.crouching, alive: other.alive };
    if (!seen || !seen.alive || !other.alive) continue;
    const h = seen.crouching ? world.movement.crouchHeight : world.movement.standHeight;
    for (const hb of humanoidHitboxes(seen.pos, h)) {
      const hit = rayAABB(origin, dir, maxT, hb.box);
      if (hit) {
        maxT = hit.t;
        target = { id: other.id, kind: 'player', zone: hb.zone, t: hit.t };
      }
    }
  }

  const end: Vec3 = { x: origin.x + dir.x * maxT, y: origin.y + dir.y * maxT, z: origin.z + dir.z * maxT };
  if (target) {
    world.events.push({ type: 'shot', shooterId: p.id, origin, end, hit: 'target', normal: null });
    const damage = damageAtRange(def, def.damage[target.zone], target.t);
    let killed = false;
    if (target.kind === 'dummy') {
      const d = world.dummies.find((x) => x.id === target.id)!;
      d.health -= damage;
      if (d.health <= 0 && d.alive) {
        d.health = 0;
        d.alive = false;
        d.respawnTimer = DUMMY_RESPAWN_SECONDS;
        killed = true;
      }
    } else {
      const o = world.players.find((x) => x.id === target.id)!;
      const wasUp = o.health > 0;
      const taken = applyDamage(o, damage);
      if (wasUp) o.lastDamage = { by: p.id, zone: target.zone };
      world.events.push({ type: 'damage', playerId: o.id, amount: taken, cause: 'weapon' });
      killed = wasUp && o.health <= 0;
    }
    world.events.push({
      type: 'hit',
      shooterId: p.id,
      targetId: target.id,
      targetKind: target.kind,
      zone: target.zone,
      damage,
      killed,
    });
  } else {
    world.events.push({
      type: 'shot',
      shooterId: p.id,
      origin,
      end,
      hit: wall ? 'world' : 'none',
      normal: wall ? wall.normal : null,
    });
  }

}

function applyRecoil(world: SimWorld, p: PlayerState, def: WeaponDef): void {
  const w = p.weapon;
  const pattern = def.recoil.pattern;
  const k = Math.floor(w.sprayIndex);
  if (pattern.length > 0 && k < pattern.length) {
    const kick = pattern[k]!;
    w.recoilPitch += kick[0];
    w.recoilYaw += kick[1];
  } else {
    const last = pattern[pattern.length - 1];
    w.recoilPitch += last ? last[0] * 0.5 : 0;
    w.recoilYaw += (rngNext(world) * 2 - 1) * def.recoil.randomYawAfterPattern;
  }
  w.sprayIndex += 1;
}
