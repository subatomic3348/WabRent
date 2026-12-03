# TODO

Roadmap and reasoning: see the plan document (architecture and roadmap). Phases run in this order:
1 foundation, 2 netcode, 3 tactical loop, 4 abilities and roster, 5 map creator and environments,
6 character studio, 7 persistence and polish.

## Milestone 1: walk and shoot in a pixel box (Phase 1)

- [x] pnpm monorepo: `apps/client`, `packages/sim`, `packages/content`, strict TypeScript, Vitest
- [x] Sim purity guard (no Three.js, DOM, Node, `Math.random` or clock in `packages/sim`)
- [x] Fixed 60 Hz tick with interpolated rendering
- [x] Map format v1 (JSON) with schema validation, limits and semantic checks
- [x] Collision built from map data (boxes, stairs, ramps, prefab props)
- [x] Test range map loaded from JSON: floor, walls, two platforms, stairs, ramp, crouch tunnel, cover props
- [x] Pixel renderer with adjustable pixel size
- [x] Procedural pixel textures per material
- [x] Pointer-lock mouse look with sensitivity, invert Y and FOV settings
- [x] WASD movement with run, sprint, walk, crouch, jump, ground detection, step-up, slope sticking
- [x] Footsteps, jump and landing sounds; fall damage; out-of-bounds respawn
- [x] Hornet AR: hitscan, fire rate, magazine, reserve, reload, spread, recoil pattern, recovery, falloff
- [x] Practice targets with head/body/legs hitboxes, death and respawn
- [x] Hit markers, kill feed, tracers, muzzle flash, impacts, bullet holes, damage flash
- [x] React HUD (health, ammo, reload, crosshair, FPS) without per-frame re-renders
- [x] Settings panel saved to localStorage; crosshair customisation
- [x] Environment presets applied independently of geometry (Map default, industrial-day, neon-night)
- [x] Unit tests for movement, collision, combat, map validation, determinism, content
- [ ] Measure FPS on a real integrated-graphics laptop (needs a human with the hardware)

## Next: Phase 2, netcode core

- [ ] `apps/server`: Node + `ws`, rooms with join codes
- [ ] `packages/protocol`: input, snapshot and event messages (JSON first, binary later)
- [ ] Server-authoritative tick running `packages/sim`
- [ ] Client prediction and reconciliation for the local player
- [ ] Interpolation for remote players
- [ ] Lag-compensated hitscan (hitbox history, rewind capped at ~200 ms)
- [ ] Team Deathmatch with respawns; disconnect and rejoin grace period
- [ ] Latency and packet-loss simulation plus a debug overlay

## Later (from the plan)

- [ ] Phase 3: five weapon classes, armour, economy and buy menu, rounds, attackers and defenders, bomb plant and defuse,
      scoreboard, two original maps, practice range tuning panel
- [ ] Phase 4: ability framework, four original characters, character select, ultimates last
- [ ] Phase 5: map creator, object library, validation, playtest from editor, full environment editor
- [ ] Phase 6: modular character studio
- [ ] Phase 7: accounts, persistence, map sharing, match history, audio and animation pass, matchmaking

## Known limitations and tech debt

- Collision queries are brute force over all solids; fine for a few hundred, add a grid broadphase before large maps.
- Hitboxes are axis-aligned and ignore facing.
- One texture per material rather than a shared atlas (draw calls are already one per material).
- Free-rotated props use the bounding box of the rotated shape for collision.
- Client bundle is ~250 KB gzipped in one chunk; split menus and editor later.
- No key rebinding UI yet (bindings live in `apps/client/src/engine/input.ts`).
