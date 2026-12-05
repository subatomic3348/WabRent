import type { Vec3 } from '../core/math';
import type { DummyMarker } from '../map/schema';

/** Practice-range target. Shares the humanoid hitbox layout with players. */
export interface DummyState {
  id: string;
  origin: Vec3;
  pos: Vec3;
  /** Facing in radians. */
  yaw: number;
  motion: 'static' | 'strafe';
  strafeWidth: number;
  height: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnTimer: number;
}

export const DUMMY_RESPAWN_SECONDS = 2;
/** Angular speed of the strafe cycle; peak speed is strafeWidth / 2 * this. */
export const DUMMY_STRAFE_RATE = 2;

export function createDummy(m: DummyMarker): DummyState {
  const pos = { x: m.pos[0], y: m.pos[1], z: m.pos[2] };
  return {
    id: m.id,
    origin: { ...pos },
    pos,
    yaw: (m.yaw * Math.PI) / 180,
    motion: m.motion,
    strafeWidth: m.strafeWidth,
    height: 1.8,
    health: 100,
    maxHealth: 100,
    alive: true,
    respawnTimer: 0,
  };
}

export function updateDummy(d: DummyState, time: number, dt: number): boolean {
  if (d.motion === 'strafe') {
    const offset = Math.sin(time * DUMMY_STRAFE_RATE) * (d.strafeWidth / 2);
    // Right vector for this facing (yaw 0 faces -Z, so right is +X).
    d.pos.x = d.origin.x + Math.cos(d.yaw) * offset;
    d.pos.z = d.origin.z - Math.sin(d.yaw) * offset;
  }
  if (!d.alive) {
    d.respawnTimer -= dt;
    if (d.respawnTimer <= 1e-9) {
      d.alive = true;
      d.health = d.maxHealth;
      d.respawnTimer = 0;
      return true;
    }
  }
  return false;
}
