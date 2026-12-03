import { describe, expect, it } from 'vitest';
import { createWorld, emptyInput, parseMap, spawnPlayer, stepWorld } from '@pixelstrike/sim';
import { SIM_CONTENT, HORNET_AR } from '@pixelstrike/content';
import { LagHistory } from '../src/lag-history';

const MAP = {
  format: 'pixelstrike.map',
  version: 1,
  meta: { id: 'flat', name: 'Flat', modes: ['tdm'] },
  materials: ['m'],
  brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [60, 1, 60], mat: { all: 0 } }],
  markers: [
    { type: 'spawn', id: 'a', team: 'attack', pos: [0, 0, 10], yaw: 0 },
    { type: 'spawn', id: 'd', team: 'defend', pos: [0, 0, -10], yaw: 180 },
  ],
  environment: { preset: 'x' },
};

describe('lag compensation', () => {
  it('hits where the shooter saw the target, not where it is now', () => {
    const r = parseMap(MAP);
    if (!r.ok) throw new Error(r.errors.join());
    const world = createWorld({ map: r.map, content: SIM_CONTENT, dummies: false });
    const shooter = spawnPlayer(world, 'a', HORNET_AR.id, 'attack');
    const target = spawnPlayer(world, 'd', HORNET_AR.id, 'defend');
    const history = new LagHistory();
    const step = (inputs: Map<string, ReturnType<typeof emptyInput>>) => {
      stepWorld(world, inputs);
      history.record(world);
    };
    for (let i = 0; i < 10; i++) step(new Map());
    const seenTick = world.tick;
    // Target strafes 1.5 m sideways over the next 20 ticks.
    for (let i = 0; i < 20; i++) step(new Map([['d', { ...emptyInput(target.yaw), moveX: 1 }]]));
    expect(Math.abs(target.pos.x)).toBeGreaterThan(1);

    const aimAtOld = { ...emptyInput(0, Math.atan2(1.2 - 1.62, 20)), fire: true };
    world.lagCompensation = (_s, t) => history.sample(t.id, seenTick);
    step(new Map([['a', aimAtOld]]));
    expect(world.events.some((e) => e.type === 'hit' && e.targetId === 'd')).toBe(true);

    // Without rewinding, the same shot at the old position misses.
    world.lagCompensation = null;
    for (let i = 0; i < 20; i++) step(new Map());
    step(new Map([['a', aimAtOld]]));
    expect(world.events.some((e) => e.type === 'hit')).toBe(false);
    expect(shooter.alive).toBe(true);
  });

  it('interpolates between recorded ticks', () => {
    const h = new LagHistory();
    const fake = (tick: number, x: number) =>
      ({ tick, players: [{ id: 'p', pos: { x, y: 0, z: 0 }, crouching: false, alive: true }] }) as never;
    h.record(fake(5, 0));
    h.record(fake(6, 2));
    expect(h.sample('p', 5.25)!.pos.x).toBeCloseTo(0.5);
    expect(h.sample('p', 100)).toBeNull();
  });
});
