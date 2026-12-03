import { describe, expect, it } from 'vitest';
import { damageAtRange, type SimEvent } from '../src';
import { makeWorldWithPlayer, run, TEST_RIFLE } from './fixtures';

const dummyAhead = (z = -10) => ({ type: 'dummy', id: 'd', pos: [0, 0, z], yaw: 180 });

function collect(world: Parameters<typeof run>[0], ticks: number, input: Parameters<typeof run>[2]) {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    run(world, 1, input);
    events.push(...world.events);
  }
  return events;
}

describe('combat', () => {
  it('fires at the weapon fire rate and spends ammo', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    const events = collect(world, 35, { fire: true, pitch: 0.5 });
    const shots = events.filter((e) => e.type === 'shot').length;
    expect(shots).toBe(5); // magazine of 5 empties within half a second at 10 rps
    expect(player.weapon.ammo).toBe(0);
    expect(events.some((e) => e.type === 'reloadStart')).toBe(true);
  });

  it('reloads from reserve after the reload time', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    run(world, 40, { fire: true, pitch: 0.5 });
    run(world, 61);
    expect(player.weapon.ammo).toBe(5);
    expect(player.weapon.reserve).toBe(5);
  });

  it('scores headshots and body shots with the right damage', () => {
    const { world, player } = makeWorldWithPlayer({ markers: [dummyAhead()] });
    run(world, 5);
    const eye = 1.62;
    const pitchTo = (y: number) => Math.atan2(y - eye, 10);
    let events = collect(world, 1, { fire: true, pitch: pitchTo(1.2) });
    const body = events.find((e) => e.type === 'hit');
    expect(body).toMatchObject({ zone: 'body', damage: 40, killed: false });

    run(world, 30);
    events = collect(world, 1, { fire: true, pitch: pitchTo(1.65) });
    const head = events.find((e) => e.type === 'hit');
    expect(head).toMatchObject({ zone: 'head', damage: 150, killed: true });
    expect(world.dummies[0]!.alive).toBe(false);
    expect(player.weapon.shotsFired).toBe(2);
  });

  it('respawns dummies after two seconds', () => {
    const { world } = makeWorldWithPlayer({ markers: [dummyAhead()] });
    run(world, 5);
    run(world, 1, { fire: true, pitch: Math.atan2(1.65 - 1.62, 10) });
    expect(world.dummies[0]!.alive).toBe(false);
    run(world, 121);
    expect(world.dummies[0]!.alive).toBe(true);
    expect(world.dummies[0]!.health).toBe(100);
  });

  it('walls block shots', () => {
    const { world } = makeWorldWithPlayer({
      markers: [dummyAhead()],
      brushes: [{ id: 'wall', shape: 'box', pos: [0, 2, -5], size: [4, 4, 0.5], mat: { all: 0 } }],
    });
    run(world, 5);
    const events = collect(world, 1, { fire: true, pitch: 0 });
    expect(events.some((e) => e.type === 'hit')).toBe(false);
    expect(events.find((e) => e.type === 'shot')).toMatchObject({ hit: 'world' });
  });

  it('applies recoil per shot and recovers after release', () => {
    const { world, player } = makeWorldWithPlayer();
    run(world, 5);
    run(world, 13, { fire: true, pitch: 0.3 });
    expect(player.weapon.recoilPitch).toBeGreaterThan(0.9);
    run(world, 60);
    expect(player.weapon.recoilPitch).toBeLessThan(0.01);
    expect(player.weapon.sprayIndex).toBe(0);
  });

  it('cannot fire while sprinting', () => {
    const { world } = makeWorldWithPlayer();
    run(world, 5);
    const events = collect(world, 20, { fire: true, sprint: true, moveZ: 1, pitch: 0.3 });
    expect(events.some((e) => e.type === 'shot')).toBe(false);
  });

  it('applies damage falloff with distance', () => {
    expect(damageAtRange(TEST_RIFLE, 100, 10)).toBe(100);
    expect(damageAtRange(TEST_RIFLE, 100, 45)).toBe(90);
    expect(damageAtRange(TEST_RIFLE, 100, 100)).toBe(80);
  });
});
