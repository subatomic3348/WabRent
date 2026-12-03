import type { Vec3 } from '../core/math';

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface Solid extends AABB {
  blocksMovement: boolean;
  blocksBullets: boolean;
  /** Id of the brush or prop this solid came from (useful for debugging and editor picking). */
  sourceId: string;
}

export type Axis = 'x' | 'y' | 'z';
export const MIN_KEY = { x: 'minX', y: 'minY', z: 'minZ' } as const;
export const MAX_KEY = { x: 'maxX', y: 'maxY', z: 'maxZ' } as const;

export const aabb = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): AABB => ({
  minX,
  minY,
  minZ,
  maxX,
  maxY,
  maxZ,
});

/** Strict overlap test; boxes that only touch do not overlap. */
export function overlaps(a: AABB, b: AABB, eps = 1e-6): boolean {
  return (
    a.minX < b.maxX - eps &&
    a.maxX > b.minX + eps &&
    a.minY < b.maxY - eps &&
    a.maxY > b.minY + eps &&
    a.minZ < b.maxZ - eps &&
    a.maxZ > b.minZ + eps
  );
}

export interface RayHit {
  t: number;
  normal: Vec3;
}

/** Slab-method ray test. `d` must be normalised; returns the entry distance and face normal. */
export function rayAABB(o: Vec3, d: Vec3, maxT: number, b: AABB): RayHit | null {
  let tmin = 0;
  let tmax = maxT;
  let axis = -1;
  let sign = 0;
  const os = [o.x, o.y, o.z];
  const ds = [d.x, d.y, d.z];
  const mins = [b.minX, b.minY, b.minZ];
  const maxs = [b.maxX, b.maxY, b.maxZ];
  for (let a = 0; a < 3; a++) {
    const oa = os[a]!;
    const da = ds[a]!;
    const mn = mins[a]!;
    const mx = maxs[a]!;
    if (Math.abs(da) < 1e-12) {
      if (oa < mn || oa > mx) return null;
      continue;
    }
    const inv = 1 / da;
    let t1 = (mn - oa) * inv;
    let t2 = (mx - oa) * inv;
    let s = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      axis = a;
      sign = s;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  const normal = { x: 0, y: 0, z: 0 };
  if (axis === 0) normal.x = sign;
  else if (axis === 1) normal.y = sign;
  else if (axis === 2) normal.z = sign;
  return { t: tmin, normal };
}
