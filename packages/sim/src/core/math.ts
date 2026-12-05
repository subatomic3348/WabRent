export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const copyV3 = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const DEG = Math.PI / 180;

/**
 * Unit view direction for a yaw/pitch pair in radians.
 * Yaw 0 looks down -Z and positive yaw turns left (counter-clockwise seen from above),
 * pitch > 0 looks up. This matches a Three.js camera with rotation order 'YXZ'.
 */
export function viewDir(yaw: number, pitch: number, out: Vec3 = v3()): Vec3 {
  const cp = Math.cos(pitch);
  out.x = -Math.sin(yaw) * cp;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * cp;
  return out;
}

/** Rotate a point on the XZ plane around Y. Exact for multiples of 90 degrees. */
export function rotateY(x: number, z: number, deg: number): [number, number] {
  const d = ((deg % 360) + 360) % 360;
  if (d === 0) return [x, z];
  if (d === 90) return [z, -x];
  if (d === 180) return [-x, -z];
  if (d === 270) return [-z, x];
  const r = d * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c + z * s, -x * s + z * c];
}
