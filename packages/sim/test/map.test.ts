import { describe, expect, it } from 'vitest';
import { brushBounds, buildCollision, parseMap, type Brush } from '../src';
import { TEST_PREFABS, testMap } from './fixtures';

describe('map format', () => {
  it('accepts a valid map and fills defaults', () => {
    const r = parseMap(testMap());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.map.meta.gridSize).toBe(0.25);
      expect(r.map.brushes[0]!.rotY).toBe(0);
      expect(r.map.brushes[0]!.collides).toBe(true);
    }
  });

  it('rejects a map with no spawn', () => {
    const raw = testMap() as { markers: unknown[] };
    raw.markers = [];
    const r = parseMap(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/spawn/);
  });

  it('rejects duplicate ids, bad material indices and unknown prefabs', () => {
    const r = parseMap(
      testMap({
        brushes: [{ id: 'floor', shape: 'box', pos: [0, 1, 0], size: [1, 1, 1], mat: { all: 3 } }],
        props: [{ id: 'p', prefab: 'nope', pos: [0, 0, 0] }],
      }),
      { knownPrefabs: new Set(['crate']) },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const all = r.errors.join('\n');
      expect(all).toMatch(/duplicate/);
      expect(all).toMatch(/material/);
      expect(all).toMatch(/unknown prefab/);
    }
  });

  it('rejects malformed geometry with a readable path', () => {
    const r = parseMap(testMap({ brushes: [{ id: 'b', shape: 'box', pos: [0, 0, 0], size: [1, -2, 1], mat: { all: 0 } }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/^brushes\.1\.size/);
  });

  it('requires bomb sites and both team spawns for bomb mode', () => {
    const raw = testMap() as { meta: { modes: string[] } };
    raw.meta.modes = ['bomb'];
    const r = parseMap(raw);
    expect(r.ok).toBe(false);
  });

  it('rotates wedges so they rise towards the rotated +Z', () => {
    const r = parseMap(testMap({ brushes: [{ id: 'ramp', shape: 'wedge', pos: [0, 1, 0], size: [2, 2, 4], rotY: 90, mat: { all: 0 } }] }));
    if (!r.ok) throw new Error(r.errors.join());
    const ramp = r.map.brushes[1] as Brush;
    const b = brushBounds(ramp);
    expect([b.minX, b.maxX, b.minZ, b.maxZ]).toEqual([-2, 2, -1, 1]);
    const solids = buildCollision(r.map, TEST_PREFABS).solids.filter((s) => s.sourceId === 'ramp');
    expect(solids.length).toBe(20);
    const low = solids.reduce((a, s) => (s.maxY < a.maxY ? s : a));
    const high = solids.reduce((a, s) => (s.maxY > a.maxY ? s : a));
    expect(low.minX).toBeCloseTo(-2);
    expect(high.maxX).toBeCloseTo(2);
    expect(high.maxY).toBeCloseTo(2);
  });

  it('builds prop collision from prefabs', () => {
    const r = parseMap(testMap({ props: [{ id: 'c', prefab: 'crate', pos: [3, 0, 2] }] }));
    if (!r.ok) throw new Error(r.errors.join());
    const crate = buildCollision(r.map, TEST_PREFABS).solids.find((s) => s.sourceId === 'c')!;
    expect([crate.minX, crate.maxX, crate.minY, crate.maxY]).toEqual([2.5, 3.5, 0, 1]);
  });
});
