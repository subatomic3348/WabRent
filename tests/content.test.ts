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

describe('shop', () => {
  it('sells real weapons, starts with a free sidearm and lists armour', async () => {
    const { SHOP_ITEMS, DEFAULT_SIDEARM } = await import('@pixelstrike/content');
    for (const item of SHOP_ITEMS) if (item.weaponId) expect(WEAPONS.has(item.weaponId), item.id).toBe(true);
    expect(WEAPONS.get(DEFAULT_SIDEARM)?.class).toBe('pistol');
    const classes = new Set(SHOP_ITEMS.flatMap((i) => (i.weaponId ? [WEAPONS.get(i.weaponId)!.class] : [])));
    expect([...classes].sort()).toEqual(['pistol', 'rifle', 'shotgun', 'smg', 'sniper']);
    expect(SHOP_ITEMS.some((i) => i.armor)).toBe(true);
  });
});

describe('Saltworks', () => {
  /** Walks a player along waypoints with real movement and collision; returns where they ended up. */
  function walk(waypoints: [number, number][]) {
    const r = parseMap(BUILTIN_MAPS.saltworks);
    if (!r.ok) throw new Error(r.errors.join('\n'));
    const world = createWorld({ map: r.map, content: SIM_CONTENT, dummies: false });
    const p = spawnPlayer(world, 'p', [...WEAPONS.keys()][0]!, 'attack');
    for (const [x, z] of waypoints) {
      for (let i = 0; i < 60 * 20 && Math.hypot(p.pos.x - x, p.pos.z - z) > 0.6; i++) {
        const yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z));
        stepWorld(world, new Map([['p', { ...emptyInput(yaw), moveZ: 1 }]]));
      }
      expect(Math.hypot(p.pos.x - x, p.pos.z - z), `stuck before (${x}, ${z}) at ${JSON.stringify(p.pos)}`).toBeLessThan(0.7);
    }
    return p;
  }

  it('attackers can walk from spawn to site A through A main', () => {
    const p = walk([[-17, 26], [-15, 2], [-15, -2], [-17, -6], [-21, -12]]);
    expect(p.alive).toBe(true);
  });

  it('attackers can walk to site B and up onto the loading dock', () => {
    const p = walk([[17, 26], [15, 2], [15.5, -16], [22.5, -16], [22.5, -12.6], [27, -12.6]]);
    expect(p.pos.y).toBeCloseTo(1.4, 1);
  });

  it('mid connects both spawns', () => {
    walk([[0, 20], [-2.5, 12], [-2.5, 4], [-2.5, -12], [-2.5, -30]]);
  });
});
