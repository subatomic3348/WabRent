import { clamp, DEG } from '../core/math';
import type { PlayerInput } from '../input';
import type { PlayerState } from '../entities/player';
import { MAX_KEY, MIN_KEY, overlaps, type AABB, type Axis, type Solid } from '../physics/aabb';
import type { CollisionWorld } from '../physics/collision-world';
import type { SimEvent } from '../events';
import type { MovementConfig } from './config';

const SKIN = 1e-4;
const MAX_SUBSTEP = 0.2;
export const MAX_PITCH = 89 * DEG;

const scratch: Solid[] = [];

export function playerHeight(p: PlayerState, cfg: MovementConfig): number {
  return p.crouching ? cfg.crouchHeight : cfg.standHeight;
}

export function eyeHeight(p: PlayerState, cfg: MovementConfig): number {
  return p.crouching ? cfg.crouchEye : cfg.standEye;
}

export function playerBox(x: number, y: number, z: number, h: number, r: number): AABB {
  return { minX: x - r, maxX: x + r, minY: y, maxY: y + h, minZ: z - r, maxZ: z + r };
}

/** How far the player can move along one axis before touching a solid (signed, never overshoots). */
function allowedMove(world: CollisionWorld, p: PlayerState, axis: Axis, amount: number, h: number, r: number): number {
  if (amount === 0) return 0;
  const start = playerBox(p.pos.x, p.pos.y, p.pos.z, h, r);
  const swept = { ...start };
  if (amount > 0) swept[MAX_KEY[axis]] += amount;
  else swept[MIN_KEY[axis]] += amount;
  let allowed = amount;
  for (const s of world.overlapping(swept, scratch)) {
    // A solid we already overlap (e.g. after standing up into a ledge) must not trap us.
    if (overlaps(start, s)) continue;
    if (amount > 0) {
      const lim = s[MIN_KEY[axis]] - start[MAX_KEY[axis]] - SKIN;
      if (lim < allowed) allowed = Math.max(0, lim);
    } else {
      const lim = s[MAX_KEY[axis]] - start[MIN_KEY[axis]] + SKIN;
      if (lim > allowed) allowed = Math.min(0, lim);
    }
  }
  return allowed;
}

function moveAxis(world: CollisionWorld, p: PlayerState, axis: Axis, amount: number, h: number, r: number): number {
  const a = allowedMove(world, p, axis, amount, h, r);
  p.pos[axis] += a;
  return a;
}

/** Horizontal move with automatic step-up for stairs, ramps and small ledges. */
function moveHorizontal(
  world: CollisionWorld,
  p: PlayerState,
  dx: number,
  dz: number,
  h: number,
  cfg: MovementConfig,
  canStep: boolean,
): { x: number; z: number } {
  const r = cfg.radius;
  const sx = p.pos.x;
  const sy = p.pos.y;
  const sz = p.pos.z;
  const ax = moveAxis(world, p, 'x', dx, h, r);
  const az = moveAxis(world, p, 'z', dz, h, r);
  const blocked = Math.abs(ax - dx) > 1e-9 || Math.abs(az - dz) > 1e-9;
  if (!blocked || !canStep) return { x: ax, z: az };

  const flat = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
  p.pos.x = sx;
  p.pos.y = sy;
  p.pos.z = sz;
  const up = moveAxis(world, p, 'y', cfg.stepHeight, h, r);
  const sax = moveAxis(world, p, 'x', dx, h, r);
  const saz = moveAxis(world, p, 'z', dz, h, r);
  moveAxis(world, p, 'y', -up, h, r);
  const stepDist = sax * sax + saz * saz;
  const flatDist = ax * ax + az * az;
  if (stepDist > flatDist + 1e-10) return { x: sax, z: saz };
  p.pos.x = flat.x;
  p.pos.y = flat.y;
  p.pos.z = flat.z;
  return { x: ax, z: az };
}

function accelerate(p: PlayerState, wx: number, wz: number, wishSpeed: number, accel: number, dt: number, cap: number): void {
  const current = p.vel.x * wx + p.vel.z * wz;
  const add = cap - current;
  if (add <= 0) return;
  const a = Math.min(accel * wishSpeed * dt, add);
  p.vel.x += wx * a;
  p.vel.z += wz * a;
}

function onGround(world: CollisionWorld, p: PlayerState, h: number, r: number): boolean {
  return world.anyOverlap(playerBox(p.pos.x, p.pos.y - 0.02, p.pos.z, h, r));
}

/**
 * One fixed tick of first-person movement. Pure function of (state, input, world): the client
 * runs it to predict its own player and the server runs it as the authority.
 */
export function stepMovement(
  world: CollisionWorld,
  p: PlayerState,
  input: PlayerInput,
  cfg: MovementConfig,
  dt: number,
  events: SimEvent[],
): void {
  const r = cfg.radius;
  p.yaw = input.yaw;
  p.pitch = clamp(input.pitch, -MAX_PITCH, MAX_PITCH);

  // Crouch is instant down; standing up waits until there is headroom.
  if (input.crouch && !p.crouching) p.crouching = true;
  else if (!input.crouch && p.crouching) {
    if (!world.anyOverlap(playerBox(p.pos.x, p.pos.y, p.pos.z, cfg.standHeight, r))) p.crouching = false;
  }
  const h = playerHeight(p, cfg);

  // Wish direction from yaw. Forward is (-sin, -cos), right is (cos, -sin).
  let mx = clamp(input.moveX, -1, 1);
  let mz = clamp(input.moveZ, -1, 1);
  const ml = Math.hypot(mx, mz);
  if (ml > 1) {
    mx /= ml;
    mz /= ml;
  }
  const sy = Math.sin(p.yaw);
  const cy = Math.cos(p.yaw);
  let wx = -sy * mz + cy * mx;
  let wz = -cy * mz - sy * mx;
  const wl = Math.hypot(wx, wz);
  const moving = wl > 1e-6;
  if (moving) {
    wx /= wl;
    wz /= wl;
  }

  p.sprinting = moving && input.sprint && mz > 0.1 && !p.crouching && !input.walk;
  const wishSpeed = !moving
    ? 0
    : (p.crouching ? cfg.crouchSpeed : input.walk ? cfg.walkSpeed : p.sprinting ? cfg.sprintSpeed : cfg.runSpeed) *
      Math.min(1, ml);

  if (p.grounded) {
    const speed = Math.hypot(p.vel.x, p.vel.z);
    if (speed > 0) {
      const drop = Math.max(speed, cfg.stopSpeed) * cfg.friction * dt;
      const k = Math.max(0, speed - drop) / speed;
      p.vel.x *= k;
      p.vel.z *= k;
    }
    if (moving) accelerate(p, wx, wz, wishSpeed, cfg.groundAccel, dt, wishSpeed);
  } else if (moving) {
    accelerate(p, wx, wz, wishSpeed, cfg.airAccel, dt, Math.min(wishSpeed, cfg.airWishCap));
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (hs > cfg.maxAirSpeed) {
      p.vel.x *= cfg.maxAirSpeed / hs;
      p.vel.z *= cfg.maxAirSpeed / hs;
    }
  }

  let jumped = false;
  if (input.jump && !p.jumpHeld && p.grounded) {
    p.vel.y = cfg.jumpVelocity;
    p.grounded = false;
    jumped = true;
    events.push({ type: 'jump', playerId: p.id });
  }
  p.jumpHeld = input.jump;

  if (!p.grounded) p.vel.y = Math.max(p.vel.y - cfg.gravity * dt, -cfg.maxFallSpeed);
  else p.vel.y = 0;

  const wasGrounded = p.grounded;
  const fallSpeed = -p.vel.y;
  const dx = p.vel.x * dt;
  const dz = p.vel.z * dt;
  const dy = p.vel.y * dt;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / MAX_SUBSTEP));
  const hx = dx / n;
  const hz = dz / n;
  let vy = dy / n;
  let movedX = 0;
  let movedZ = 0;
  for (let i = 0; i < n; i++) {
    if (vy !== 0) {
      const a = moveAxis(world, p, 'y', vy, h, r);
      if (Math.abs(a - vy) > 1e-9) {
        vy = 0;
        p.vel.y = 0;
      }
    }
    const m = moveHorizontal(world, p, hx, hz, h, cfg, wasGrounded && !jumped);
    movedX += m.x;
    movedZ += m.z;
  }
  // Stop pushing into whatever blocked us.
  if (Math.abs(movedX - dx) > 1e-6) p.vel.x = 0;
  if (Math.abs(movedZ - dz) > 1e-6) p.vel.z = 0;

  let grounded = onGround(world, p, h, r);
  if (!grounded && wasGrounded && !jumped) {
    // Stick to the floor when walking down stairs and ramps instead of hopping off each step.
    const a = allowedMove(world, p, 'y', -cfg.stepHeight, h, r);
    if (a > -cfg.stepHeight + 1e-6) {
      p.pos.y += a;
      grounded = true;
    }
  }
  if (grounded && !wasGrounded && !jumped) {
    events.push({ type: 'land', playerId: p.id, speed: fallSpeed });
    if (fallSpeed > cfg.fallDamageSpeed && p.alive) {
      const amount = Math.round((fallSpeed - cfg.fallDamageSpeed) * cfg.fallDamagePerSpeed);
      if (amount > 0) {
        p.health -= amount;
        events.push({ type: 'damage', playerId: p.id, amount, cause: 'fall' });
      }
    }
  }
  p.grounded = grounded;
  if (grounded) p.vel.y = 0;

  const hs = Math.hypot(p.vel.x, p.vel.z);
  if (p.grounded && !p.crouching && hs > cfg.walkSpeed + 0.4) {
    p.stepAccum += hs * dt;
    if (p.stepAccum >= cfg.stepLength) {
      p.stepAccum -= cfg.stepLength;
      events.push({ type: 'footstep', playerId: p.id, pos: { ...p.pos } });
    }
  }
}
