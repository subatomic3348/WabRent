import { describe, expect, it } from 'vitest';
import { createWorld, parseMap, spawnPlayer, stepWorld, emptyInput } from '@pixelstrike/sim';
import { BUILTIN_MAPS, ENVIRONMENTS, MATERIALS, PREFABS, SIM_CONTENT, WEAPONS } from '@pixelstrike/content';

describe('built-in content', () => {
  for (const [id, raw] of Object.entries(BUILTIN_MAPS)) {
    it(`map ${id} validates against known prefabs and materials`, () => {
      const r = parseMap(raw, { knownPrefabs: new Set(PREFABS.keys()), knownMaterials: new Set(MATERIALS.keys()) });
      if (!r.ok) throw new Error(r.errors.join('\n'));
      expect(ENVIRONMENTS.has(r.map.environment.preset)).toBe(true);
    });

    it(`map ${id} spawns a player on solid ground`, () => {
      const r = parseMap(raw);
      if (!r.ok) throw new Error(r.errors.join('\n'));
      const world = createWorld({ map: r.map, content: SIM_CONTENT });
      const p = spawnPlayer(world, 'p', [...WEAPONS.keys()][0]!);
      for (let i = 0; i < 60; i++) stepWorld(world, new Map([['p', emptyInput(p.yaw)]]));
      expect(p.grounded).toBe(true);
      expect(p.alive).toBe(true);
    });
  }

  it('prefab parts reference known materials', () => {
    for (const p of PREFABS.values()) for (const part of p.parts) expect(MATERIALS.has(part.material), `${p.id}`).toBe(true);
  });

  it('weapons have a sane recoil pattern and stats', () => {
    for (const w of WEAPONS.values()) {
      expect(w.magazine).toBeGreaterThan(0);
      expect(w.fireRate).toBeGreaterThan(0);
      expect(w.recoil.pattern.length).toBeGreaterThan(0);
    }
  });
});
