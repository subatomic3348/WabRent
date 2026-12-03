/** How the client should paint a material's pixel texture. Generated procedurally, so no image licences apply. */
export type MaterialPattern = 'tiles' | 'concrete' | 'brick' | 'grate' | 'planks' | 'hazard' | 'paint' | 'panel';

export interface MaterialDef {
  id: string;
  pattern: MaterialPattern;
  /** Base colour; light and dark shades are derived from it. */
  color: string;
  accent?: string;
  /** World metres covered by one texture repeat. */
  worldSize: number;
}

export const MATERIALS: ReadonlyMap<string, MaterialDef> = new Map(
  (
    [
      { id: 'floor_tiles', pattern: 'tiles', color: '#5f6a70', worldSize: 2 },
      { id: 'concrete_wall', pattern: 'concrete', color: '#8c8a80', worldSize: 2 },
      { id: 'brick_red', pattern: 'brick', color: '#8a4b3c', worldSize: 2 },
      { id: 'metal_grate', pattern: 'grate', color: '#56616b', worldSize: 1 },
      { id: 'wood_crate', pattern: 'planks', color: '#a2713f', worldSize: 1 },
      { id: 'hazard', pattern: 'hazard', color: '#d9a52b', accent: '#26262b', worldSize: 1 },
      { id: 'paint_teal', pattern: 'paint', color: '#2f8c86', worldSize: 1 },
      { id: 'paint_red', pattern: 'paint', color: '#b0413a', worldSize: 1 },
      { id: 'steel_panel', pattern: 'panel', color: '#6f7a82', worldSize: 2 },
    ] satisfies MaterialDef[]
  ).map((m) => [m.id, m]),
);
