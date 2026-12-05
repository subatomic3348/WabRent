import { MapSchema, MAP_VERSION, type MapData } from './schema';

export interface MapValidationOptions {
  /** Prefab ids the game knows; unknown prefabs are rejected when provided. */
  knownPrefabs?: ReadonlySet<string>;
  /** Material ids the game knows; unknown materials are rejected when provided. */
  knownMaterials?: ReadonlySet<string>;
}

export type MapParseResult = { ok: true; map: MapData } | { ok: false; errors: string[] };

/**
 * Upgrades older map documents to the current version. Version 1 is the first format,
 * so there is nothing to migrate yet; each future version adds one step here.
 */
export function migrateMap(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const version = (raw as { version?: unknown }).version;
  if (version === MAP_VERSION) return raw;
  return raw;
}

/** Parses untrusted map JSON (a file import, a shared map, a server upload) into a valid map. */
export function parseMap(input: unknown, opts: MapValidationOptions = {}): MapParseResult {
  const parsed = MapSchema.safeParse(migrateMap(input));
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.length ? i.path.join('.') : '(root)'}: ${i.message}`),
    };
  }
  const map = parsed.data;
  const errors: string[] = [];

  const ids = new Set<string>();
  const checkId = (kind: string, id: string) => {
    if (ids.has(id)) errors.push(`${kind} ${id}: duplicate id`);
    ids.add(id);
  };
  for (const b of map.brushes) checkId('brush', b.id);
  for (const p of map.props) checkId('prop', p.id);
  for (const m of map.markers) checkId('marker', m.id);

  const matCount = map.materials.length;
  for (const b of map.brushes) {
    for (const [slot, idx] of Object.entries(b.mat)) {
      if (idx !== undefined && idx >= matCount) errors.push(`brush ${b.id}: material slot ${slot} uses index ${idx}, map has ${matCount}`);
    }
    if (b.shape === 'stairs' && b.size[1] / b.steps > 0.45) {
      errors.push(`brush ${b.id}: steps are ${(b.size[1] / b.steps).toFixed(2)} m tall; the limit is 0.45 m`);
    }
  }
  if (opts.knownMaterials) {
    for (const m of map.materials) if (!opts.knownMaterials.has(m)) errors.push(`material ${m}: unknown`);
  }
  if (opts.knownPrefabs) {
    for (const p of map.props) if (!opts.knownPrefabs.has(p.prefab)) errors.push(`prop ${p.id}: unknown prefab ${p.prefab}`);
  }

  const spawns = map.markers.filter((m) => m.type === 'spawn');
  if (spawns.length === 0) errors.push('map needs at least one spawn marker');
  if (map.meta.modes.includes('bomb')) {
    const sites = map.markers.filter((m) => m.type === 'bombsite');
    if (sites.length < 2) errors.push('bomb mode needs at least two bombsite markers');
    if (!spawns.some((s) => s.team === 'attack')) errors.push('bomb mode needs an attack spawn');
    if (!spawns.some((s) => s.team === 'defend')) errors.push('bomb mode needs a defend spawn');
  }

  return errors.length ? { ok: false, errors } : { ok: true, map };
}
