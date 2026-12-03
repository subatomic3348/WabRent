import type { Vec3 } from '../core/math';
import type { AABB } from '../physics/aabb';

export type HitZone = 'head' | 'body' | 'legs';

export interface Hitbox {
  zone: HitZone;
  box: AABB;
}

/**
 * Gameplay hitboxes for a humanoid standing at `feet` with the given height.
 * They are identical for every character and cosmetic: appearance never changes what can be hit.
 * Axis-aligned for now; rotated boxes are a later refinement.
 */
export function humanoidHitboxes(feet: Vec3, height: number): Hitbox[] {
  const k = height / 1.8;
  const box = (half: number, y0: number, y1: number): AABB => ({
    minX: feet.x - half,
    maxX: feet.x + half,
    minZ: feet.z - half,
    maxZ: feet.z + half,
    minY: feet.y + y0 * k,
    maxY: feet.y + y1 * k,
  });
  return [
    { zone: 'head', box: box(0.16, 1.48, 1.8) },
    { zone: 'body', box: box(0.26, 0.86, 1.48) },
    { zone: 'legs', box: box(0.2, 0, 0.86) },
  ];
}
