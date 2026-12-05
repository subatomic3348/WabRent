import type { PrefabCollision } from '@pixelstrike/sim';

/** Visual parts are simple shapes painted with materials; the client turns them into meshes. */
export type PrefabPart =
  | { kind: 'box'; center: [number, number, number]; size: [number, number, number]; material: string }
  | { kind: 'cylinder'; center: [number, number, number]; radius: number; height: number; material: string };

export interface PrefabDef extends PrefabCollision {
  id: string;
  name: string;
  category: 'cover' | 'decor' | 'structure';
  parts: PrefabPart[];
}

const box = (id: string, name: string, size: [number, number, number], material: string): PrefabDef => ({
  id,
  name,
  category: 'cover',
  blocksBullets: true,
  boxes: [{ center: [0, size[1] / 2, 0], size }],
  parts: [{ kind: 'box', center: [0, size[1] / 2, 0], size, material }],
});

export const PREFABS: ReadonlyMap<string, PrefabDef> = new Map(
  [
    box('crate_small', 'Small crate', [1, 1, 1], 'wood_crate'),
    box('crate_large', 'Large crate', [1.6, 1.6, 1.6], 'wood_crate'),
    {
      id: 'barrier_concrete',
      name: 'Concrete barrier',
      category: 'cover',
      blocksBullets: true,
      boxes: [{ center: [0, 0.55, 0], size: [2, 1.1, 0.6] }],
      parts: [
        { kind: 'box', center: [0, 0.15, 0], size: [2, 0.3, 0.6], material: 'concrete_wall' },
        { kind: 'box', center: [0, 0.7, 0], size: [2, 0.8, 0.36], material: 'concrete_wall' },
        { kind: 'box', center: [0, 1.08, 0], size: [2, 0.04, 0.38], material: 'hazard' },
      ],
    } satisfies PrefabDef,
    {
      id: 'barrel',
      name: 'Barrel',
      category: 'cover',
      blocksBullets: true,
      boxes: [{ center: [0, 0.5, 0], size: [0.7, 1, 0.7] }],
      parts: [{ kind: 'cylinder', center: [0, 0.5, 0], radius: 0.35, height: 1, material: 'paint_red' }],
    } satisfies PrefabDef,
    {
      id: 'container_short',
      name: 'Shipping container (short)',
      category: 'structure',
      blocksBullets: true,
      boxes: [{ center: [0, 1.3, 0], size: [2.6, 2.6, 6] }],
      parts: [{ kind: 'box', center: [0, 1.3, 0], size: [2.6, 2.6, 6], material: 'paint_teal' }],
    } satisfies PrefabDef,
  ].map((p) => [p.id, p]),
);
