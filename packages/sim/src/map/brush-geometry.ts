import { rotateY, type Vec3 } from '../core/math';
import type { AABB } from '../physics/aabb';
import type { Brush, Prop } from './schema';

/**
 * Brush local frame: x in [-w/2, w/2], y in [0, h], z in [-L/2, L/2] where size = [w, h, L].
 * Wedges and stairs rise from y = 0 at z = -L/2 to y = h at z = +L/2.
 * The local origin (bottom centre) maps to world (pos.x, pos.y - h/2, pos.z), rotated by rotY.
 */
export interface LocalBox {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/** Height of each collision slice used to approximate a ramp. Small enough that step-up hides it. */
export const RAMP_SLICE_HEIGHT = 0.1;

export function brushLocalToWorld(b: Brush, x: number, y: number, z: number): Vec3 {
  const [rx, rz] = rotateY(x, z, b.rotY);
  return { x: b.pos[0] + rx, y: b.pos[1] - b.size[1] / 2 + y, z: b.pos[2] + rz };
}

/** Step boxes of a stair run or ramp: step i covers its slice of the length, from the floor up. */
export function steppedBoxes(w: number, h: number, l: number, count: number): LocalBox[] {
  const out: LocalBox[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x0: -w / 2,
      x1: w / 2,
      y0: 0,
      y1: (h * (i + 1)) / count,
      z0: -l / 2 + (l * i) / count,
      z1: -l / 2 + (l * (i + 1)) / count,
    });
  }
  return out;
}

/** Local boxes used for collision. Ramps become thin slices that the player steps up smoothly. */
export function brushCollisionBoxes(b: Brush): LocalBox[] {
  const [w, h, l] = b.size;
  switch (b.shape) {
    case 'box':
      return [{ x0: -w / 2, x1: w / 2, y0: 0, y1: h, z0: -l / 2, z1: l / 2 }];
    case 'stairs':
      return steppedBoxes(w, h, l, b.steps);
    case 'wedge':
      return steppedBoxes(w, h, l, Math.max(1, Math.ceil(h / RAMP_SLICE_HEIGHT)));
  }
}

export function localBoxToWorld(b: Brush, lb: LocalBox): AABB {
  const a = brushLocalToWorld(b, lb.x0, lb.y0, lb.z0);
  const c = brushLocalToWorld(b, lb.x1, lb.y1, lb.z1);
  return {
    minX: Math.min(a.x, c.x),
    minY: Math.min(a.y, c.y),
    minZ: Math.min(a.z, c.z),
    maxX: Math.max(a.x, c.x),
    maxY: Math.max(a.y, c.y),
    maxZ: Math.max(a.z, c.z),
  };
}

export function brushBounds(b: Brush): AABB {
  const [w, h, l] = b.size;
  return localBoxToWorld(b, { x0: -w / 2, x1: w / 2, y0: 0, y1: h, z0: -l / 2, z1: l / 2 });
}

/** A collision box of a prefab, in the prefab's local frame (origin at its base centre). */
export interface PrefabCollisionBox {
  center: readonly [number, number, number];
  size: readonly [number, number, number];
}

export interface PrefabCollision {
  boxes: readonly PrefabCollisionBox[];
  blocksBullets: boolean;
}

/** World AABBs of a placed prop. Free rotations use the bounding box of the rotated shape. */
export function propWorldBoxes(p: Prop, prefab: PrefabCollision): AABB[] {
  const out: AABB[] = [];
  const s = p.scale;
  for (const box of prefab.boxes) {
    const hx = (box.size[0] * s) / 2;
    const hz = (box.size[2] * s) / 2;
    const cx = box.center[0] * s;
    const cz = box.center[2] * s;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [dx, dz] of [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ] as const) {
      const [rx, rz] = rotateY(cx + dx, cz + dz, p.rotY);
      minX = Math.min(minX, rx);
      maxX = Math.max(maxX, rx);
      minZ = Math.min(minZ, rz);
      maxZ = Math.max(maxZ, rz);
    }
    const cy = box.center[1] * s;
    const hy = (box.size[1] * s) / 2;
    out.push({
      minX: p.pos[0] + minX,
      maxX: p.pos[0] + maxX,
      minY: p.pos[1] + cy - hy,
      maxY: p.pos[1] + cy + hy,
      minZ: p.pos[2] + minZ,
      maxZ: p.pos[2] + maxZ,
    });
  }
  return out;
}
