import { describe, expect, it } from 'vitest';
import { makeWorldWithPlayer, run } from './fixtures';

function scriptedRun(): string {
  const { world } = makeWorldWithPlayer({
    markers: [{ type: 'dummy', id: 'd', pos: [2, 0, -12], yaw: 180, motion: 'strafe', strafeWidth: 4 }],
    brushes: [{ id: 'ramp', shape: 'wedge', pos: [4, 0.75, -4], size: [3, 1.5, 4], rotY: 180, mat: { all: 0 } }],
  });
  for (let i = 0; i < 600; i++) {
    run(world, 1, {
      moveZ: i % 200 < 120 ? 1 : -0.5,
      moveX: Math.sin(i / 25),
      yaw: Math.sin(i / 90) * 0.6,
      pitch: 0.05,
      jump: i % 97 === 0,
      crouch: i % 150 > 130,
      fire: i % 40 < 12,
      reload: i === 300,
    });
  }
  return JSON.stringify({ players: world.players, dummies: world.dummies, rng: world.rng, tick: world.tick });
}

describe('determinism', () => {
  it('produces identical state from identical inputs', () => {
    expect(scriptedRun()).toBe(scriptedRun());
  });
});
