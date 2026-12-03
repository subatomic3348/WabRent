import { describe, expect, it } from 'vitest';
import { createTdm, emptyInput, parseMap, createWorld, spawnPlayer, stepWorld } from '../src';
import { TEST_PREFABS, TEST_RIFLE } from './fixtures';

function duel(friendlyFire = false, sameTeam = false) {
  const r = parseMap({
    format: 'pixelstrike.map',
    version: 1,
    meta: { id: 't', name: 'T', modes: ['tdm'] },
    materials: ['m'],
    brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [40, 1, 40], mat: { all: 0 } }],
    markers: [
      { type: 'spawn', id: 'a', team: 'attack', pos: [0, 0, 5], yaw: 0 },
      { type: 'spawn', id: 'd', team: 'defend', pos: [0, 0, -5], yaw: 180 },
      { type: 'spawn', id: 'a2', team: 'attack', pos: [0, 0, -5], yaw: 180 },
    ],
    environment: { preset: 'x' },
  });
  if (!r.ok) throw new Error(r.errors.join());
  const world = createWorld({
    map: r.map,
    content: { weapons: new Map([[TEST_RIFLE.id, TEST_RIFLE]]), prefabs: TEST_PREFABS },
    rules: { friendlyFire },
  });
  world.match = createTdm({ scoreLimit: 2, timeLimitSeconds: 60 }, 0, 60);
  const a = spawnPlayer(world, 'a', TEST_RIFLE.id, 'attack');
  const b = spawnPlayer(world, 'b', TEST_RIFLE.id, sameTeam ? 'attack' : 'defend');
  b.pos = { x: 0, y: 0, z: -5 };
  return { world, a, b };
}

const headshot = { ...emptyInput(0, Math.atan2(1.65 - 1.62, 10)), fire: true };

describe('team deathmatch', () => {
  it('credits the killer, counts deaths and ends at the score limit', () => {
    const { world, b } = duel();
    stepWorld(world, new Map([['a', headshot]]));
    expect(b.alive).toBe(false);
    const death = world.events.find((e) => e.type === 'death');
    expect(death).toMatchObject({ playerId: 'b', killerId: 'a', headshot: true });
    expect(world.match!.scores.attack).toBe(1);
    expect(world.match!.stats.a).toMatchObject({ kills: 1, headshots: 1 });
    expect(world.match!.stats.b).toMatchObject({ deaths: 1 });

    for (let i = 0; i < 200; i++) stepWorld(world, new Map());
    expect(b.alive).toBe(true);
    b.pos = { x: 0, y: 0, z: -5 };
    stepWorld(world, new Map([['a', headshot]]));
    expect(world.match!.phase).toBe('ended');
    expect(world.match!.winner).toBe('attack');
  });

  it('ignores teammates when friendly fire is off', () => {
    const { world, b } = duel(false, true);
    stepWorld(world, new Map([['a', headshot]]));
    expect(b.health).toBe(100);
  });

  it('ends on the time limit', () => {
    const { world } = duel();
    for (let i = 0; i < 61 * 60; i++) stepWorld(world, new Map());
    expect(world.match!.phase).toBe('ended');
    expect(world.match!.winner).toBe('draw');
  });

  it('respawns players away from enemies', () => {
    const { world, b } = duel();
    stepWorld(world, new Map([['a', headshot]]));
    for (let i = 0; i < 200; i++) stepWorld(world, new Map());
    expect(b.alive).toBe(true);
    expect(b.pos.z).toBe(-5);
  });
});
