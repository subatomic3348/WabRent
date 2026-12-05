# Map format (version 1)

Maps are JSON documents validated by `packages/sim/src/map/schema.ts` (Zod) and `validate.ts`. Nothing is baked:
the game rebuilds collision and meshes from this data on every load, so every map stays editable.

| Field | Meaning |
| --- | --- |
| `format`, `version` | Always `"pixelstrike.map"` and `1`. Older versions will be upgraded by `migrateMap`. |
| `meta` | `id`, `name`, `author`, `modes` (`practice`, `tdm`, `bomb`), `gridSize` (default 0.25 m). |
| `materials` | Material ids from `packages/content/src/materials`; brushes reference them by index. |
| `brushes` | Structure. `shape` is `box`, `wedge` (ramp) or `stairs` (+ `steps`). `pos` is the centre of the bounding box, `size` is `[width, height, length]` before rotation, `rotY` is 0, 90, 180 or 270. Wedges and stairs rise towards local +Z. `mat` has `all` plus optional `top`, `bottom`, `side`. `collides` and `blocksBullets` default to true. |
| `props` | Instances of prefabs (`crate_small`, `barrier_concrete`, ...). `pos` is the base of the prop, `rotY` any angle, `scale` 0.25 to 4, optional `tint`. |
| `markers` | Gameplay points: `spawn` (team, yaw), `bombsite` (label, size), `dummy` (practice target, `static` or `strafe`). |
| `environment` | `preset` id plus `overrides` (sky, fog, sun, ambient). Kept apart from geometry so atmosphere can change without touching layout. |

Coordinates are metres, +Y is up, yaw 0 faces -Z.

Bombsite markers describe a volume: `pos` is the centre of its floor area and `size` is `[width, height, length]`
extending upwards from it. A player can plant while standing inside it. Bomb maps should give each team at least as
many spawns as players per team (5); extra players share spawns.

Validation rejects: schema errors (with a path such as `brushes.3.size`), duplicate ids, material indices out of range,
unknown materials or prefabs, stair steps taller than 0.45 m, maps with no spawn, and bomb maps without two sites and
both team spawns. Limits: 5000 brushes, 5000 props, 512 markers, coordinates within ±1024 m.

Ramps are drawn as true slopes but collide as 0.1 m slices; the player's step-up makes that feel smooth.
