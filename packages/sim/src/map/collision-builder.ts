import { CollisionWorld } from '../physics/collision-world';
import type { Solid } from '../physics/aabb';
import { brushCollisionBoxes, localBoxToWorld, propWorldBoxes, type PrefabCollision } from './brush-geometry';
import type { MapData } from './schema';

/** Rebuilds collision for a map from its editable data. Runs identically in the browser and on the server. */
export function buildCollision(map: MapData, prefabs: ReadonlyMap<string, PrefabCollision>): CollisionWorld {
  const solids: Solid[] = [];
  for (const b of map.brushes) {
    if (!b.collides && !b.blocksBullets) continue;
    for (const lb of brushCollisionBoxes(b)) {
      solids.push({ ...localBoxToWorld(b, lb), blocksMovement: b.collides, blocksBullets: b.blocksBullets, sourceId: b.id });
    }
  }
  for (const p of map.props) {
    const prefab = prefabs.get(p.prefab);
    if (!prefab) continue;
    for (const box of propWorldBoxes(p, prefab)) {
      solids.push({ ...box, blocksMovement: true, blocksBullets: prefab.blocksBullets, sourceId: p.id });
    }
  }
  return new CollisionWorld(solids);
}
