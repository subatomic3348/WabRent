import type { Vec3 } from '../core/math';
import { overlaps, rayAABB, type AABB, type RayHit, type Solid } from './aabb';

export interface WorldRayHit extends RayHit {
  solid: Solid;
}

/**
 * Static collision geometry for one map.
 * Milestone 1 uses a brute-force scan; maps have a few hundred solids at most.
 * A uniform grid broadphase can be added behind this same interface when maps grow.
 */
export class CollisionWorld {
  readonly solids: readonly Solid[];
  readonly bounds: AABB;

  constructor(solids: Solid[]) {
    this.solids = solids;
    const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (const s of solids) {
      b.minX = Math.min(b.minX, s.minX);
      b.minY = Math.min(b.minY, s.minY);
      b.minZ = Math.min(b.minZ, s.minZ);
      b.maxX = Math.max(b.maxX, s.maxX);
      b.maxY = Math.max(b.maxY, s.maxY);
      b.maxZ = Math.max(b.maxZ, s.maxZ);
    }
    if (solids.length === 0) Object.assign(b, { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 });
    this.bounds = b;
  }

  /** Movement-blocking solids that overlap `box`. */
  overlapping(box: AABB, out: Solid[] = []): Solid[] {
    out.length = 0;
    for (const s of this.solids) if (s.blocksMovement && overlaps(box, s)) out.push(s);
    return out;
  }

  anyOverlap(box: AABB): boolean {
    for (const s of this.solids) if (s.blocksMovement && overlaps(box, s)) return true;
    return false;
  }

  /** Nearest bullet-blocking solid along a normalised ray. */
  raycast(o: Vec3, d: Vec3, maxT: number): WorldRayHit | null {
    let best: WorldRayHit | null = null;
    let limit = maxT;
    for (const s of this.solids) {
      if (!s.blocksBullets) continue;
      const hit = rayAABB(o, d, limit, s);
      if (hit && hit.t <= limit) {
        limit = hit.t;
        best = { ...hit, solid: s };
      }
    }
    return best;
  }
}
