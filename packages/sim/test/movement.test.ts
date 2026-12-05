import { describe, expect, it } from 'vitest';
import { DEFAULT_MOVEMENT, type SimEvent } from '../src';
import { makeWorldWithPlayer, run } from './fixtures';

const speed = (v: { x: number; z: number }) => Math.hypot(v.x, v.z);

describe('movement', () => {
  it('lands on the floor and reports ground', () => {
    const { world, player } = makeWorldWithPlayer();
    player.pos.y = 2;
    run(world, 60);
    expect(player.grounded).toBe(true);
    expect(player.pos.y).toBeCloseTo(0, 3);
  });

  it('accelerates to run, walk, crouch and sprint speeds', () => {
    const cases: [Record<string, boolean>, number][] = [
      [{}, DEFAULT_MOVEMENT.runSpeed],
      [{ walk: true }, DEFAULT_MOVEMENT.walkSpeed],
      [{ crouch: true }, DEFAULT_MOVEMENT.crouchSpeed],
      [{ sprint: true }, DEFAULT_MOVEMENT.sprintSpeed],
    ];
    for (const [flags, expected] of cases) {
      const { world, player } = makeWorldWithPlayer();
      run(world, 5);
      run(world, 60, { moveZ: 1, ...flags });
      expect(speed(player.vel)).toBeCloseTo(expected, 1);
    }
  });

  it('moves forward along -Z at yaw 0 and stops with friction', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    run(world, 30, { moveZ: 1 });
    expect(player.pos.z).toBeLessThan(-1);
    expect(Math.abs(player.pos.x)).toBeLessThan(1e-6);
    run(world, 30);
    expect(speed(player.vel)).toBe(0);
  });

  it('cannot walk through a wall', () => {
    const { world, player } = makeWorldWithPlayer({
      brushes: [{ id: 'wall', shape: 'box', pos: [0, 2, -3], size: [10, 4, 1], mat: { all: 0 } }],
    });
    run(world, 180, { moveZ: 1 });
    expect(player.pos.z).toBeGreaterThan(-2.5 + DEFAULT_MOVEMENT.radius - 0.01);
    expect(player.pos.z).toBeLessThan(-2.1);
  });

  it('jumps about one metre and emits jump and land events', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    const events: SimEvent[] = [];
    let peak = 0;
    for (let i = 0; i < 90; i++) {
      run(world, 1, { jump: i === 0 });
      events.push(...world.events);
      peak = Math.max(peak, player.pos.y);
    }
    expect(peak).toBeGreaterThan(1.0);
    expect(peak).toBeLessThan(1.2);
    expect(events.some((e) => e.type === 'jump')).toBe(true);
    expect(events.some((e) => e.type === 'land')).toBe(true);
    expect(player.grounded).toBe(true);
  });

  it('needs a fresh press to jump again', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    run(world, 120, { jump: true });
    expect(player.grounded).toBe(true);
    expect(player.pos.y).toBeCloseTo(0, 3);
  });

  it('climbs stairs and ramps without jumping', () => {
    for (const shape of ['stairs', 'wedge'] as const) {
      const { world, player } = makeWorldWithPlayer({
        brushes: [
          { id: 'up', shape, steps: 8, pos: [0, 1, -5], size: [3, 2, 4], rotY: 180, mat: { all: 0 } },
          { id: 'top', shape: 'box', pos: [0, 1, -10], size: [6, 2, 6], mat: { all: 0 } },
        ],
      });
      run(world, 150, { moveZ: 1 });
      expect(player.pos.y, shape).toBeCloseTo(2, 2);
      expect(player.pos.z, shape).toBeLessThan(-8);
    }
  });

  it('walks down a ramp without leaving the ground', () => {
    const { world, player } = makeWorldWithPlayer({
      brushes: [
        { id: 'top', shape: 'box', pos: [0, 1, 0], size: [4, 2, 4], mat: { all: 0 } },
        { id: 'down', shape: 'wedge', pos: [0, 1, -4.5], size: [3, 2, 5], rotY: 0, mat: { all: 0 } },
      ],
    });
    player.pos.y = 2;
    run(world, 10);
    let airborneTicks = 0;
    for (let i = 0; i < 90; i++) {
      run(world, 1, { moveZ: 1 });
      if (!player.grounded) airborneTicks++;
    }
    expect(player.pos.y).toBeCloseTo(0, 2);
    expect(airborneTicks).toBe(0);
  });

  it('stays crouched under a low ceiling and stands when clear', () => {
    const { world, player } = makeWorldWithPlayer({
      brushes: [{ id: 'roof', shape: 'box', pos: [0, 2.2, -4], size: [4, 1.6, 4], mat: { all: 0 } }],
    });
    run(world, 5);
    run(world, 25, { moveZ: 1 });
    expect(player.pos.z).toBeGreaterThan(-2 + 0.31 - 0.01);
    run(world, 60, { moveZ: 1, crouch: true });
    expect(player.pos.z).toBeLessThan(-2.5);
    expect(player.pos.z).toBeGreaterThan(-5.5);
    run(world, 1, { crouch: false });
    expect(player.crouching).toBe(true);
    run(world, 120, { moveZ: 1, crouch: true });
    run(world, 2);
    expect(player.crouching).toBe(false);
  });

  it('plays footsteps when running but not when walking', () => {
    const count = (flags: Record<string, boolean>) => {
      const { world } = makeWorldWithPlayer();
      run(world, 5);
      let n = 0;
      for (let i = 0; i < 120; i++) {
        run(world, 1, { moveZ: 1, ...flags });
        n += world.events.filter((e) => e.type === 'footstep').length;
      }
      return n;
    };
    expect(count({})).toBeGreaterThan(3);
    expect(count({ walk: true })).toBe(0);
    expect(count({ crouch: true })).toBe(0);
  });

  it('applies fall damage on long drops and respawns after falling out of the map', () => {
    const { world, player } = makeWorldWithPlayer();
    player.pos.y = 8;
    run(world, 120);
    expect(player.health).toBeLessThan(100);
    expect(player.alive).toBe(true);

    player.pos = { x: 30, y: 0, z: 0 };
    run(world, 120);
    expect(player.alive).toBe(false);
    run(world, 200);
    expect(player.alive).toBe(true);
    expect(player.health).toBe(100);
  });
});
