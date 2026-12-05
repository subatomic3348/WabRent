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

## Phase 2: netcode core

- [x] `apps/server`: Node + `ws`, rooms with five-letter join codes, invite links, host, max players
- [x] `packages/protocol`: hello/resume, rooms, input, snapshot and event messages (JSON), Zod validation, rate limit
- [x] Server-authoritative 60 Hz tick running `packages/sim`; 30 Hz snapshots with full state for your own player
- [x] Client prediction and reconciliation (rewind to server state, replay unacknowledged inputs, smooth small errors)
- [x] Interpolation for remote players (100 ms behind, server clock estimate)
- [x] Lag-compensated hitscan (64-tick hitbox history, rewind capped at 200 ms)
- [x] Teams, friendly fire off, spawn selection away from enemies
- [x] Team Deathmatch: kills, deaths, headshots, score and time limits, match end, return to lobby
- [x] Disconnect handling: 60 s grace period, automatic reconnect and resume
- [x] Lobby, team switch, host settings, score bar, Tab scoreboard, ping, kill feed with names
- [x] Simulated latency (`FAKE_LAG_MS`)
- [x] Integration tests with real WebSocket clients
- [ ] Debug overlay that draws the server position next to the predicted one
- [ ] Packet-loss simulation (needs an unreliable transport to be meaningful)
- [ ] Binary snapshot encoding and delta compression (JSON is fine at 10 players)
- [ ] Measure with players on different machines and real internet latency

## Phase 3A: tactical rounds

- [x] Hosting: Dockerfile (one container, page + `/ws` on `$PORT`), `render.yaml`, `fly.toml`, `docs/deploy.md`
- [x] Five weapon classes: Pike sidearm, Wasp SMG, Ram shotgun (pellets), Hornet AR, Kestrel sniper (scope)
- [x] Weapon slots, switching with draw time, per-class viewmodels and gunshot sounds
- [x] Armour (absorbs half of each hit) and the shop, validated in the sim on the authority
- [x] Bomb mode: buy phase freeze, live round, plant (4 s on a site), fuse (40 s), defuse (7 s), explosion damage
- [x] Bomb carry, drop on death or disconnect, pickup; carrier hidden from defenders
- [x] Win conditions (elimination, time, detonation, defuse), first to N rounds, half-time side swap
- [x] Economy: start, win, loss streak bonus, kill and plant rewards, cap; enemy credits hidden
- [x] One life per round, late joiners wait for the next round, spectate teammates
- [x] Round HUD, banners, buy menu, scope overlay, plant/defuse bar, bomb model, site letters, scoreboard credits
- [x] Lobby: mode, map and rounds-to-win settings
- [x] Saltworks bomb map with walkability tests
- [x] Solo bomb drill offline; practice range buy menu (all free)
- [x] Tests: bomb rules (10), shop and map routes, bomb mode over real WebSockets

## Phase 3B: next

- [ ] Second original bomb map
- [ ] Practice range tuning panel (weapon stats, dummy behaviour, show hitboxes)
- [ ] Drop/give weapons (G), weapon pickup from the floor
- [ ] Third-person weapon models and positional plant/defuse sounds for other players
- [ ] Sell back items bought this round; buy-menu loadout presets
- [ ] Overtime at 12-12 (currently the 25th round decides)
- [ ] Minimap with site markers and teammate positions

## Later (from the plan)

- [ ] Phase 4: ability framework, four original characters, character select, ultimates last
- [ ] Phase 5: map creator, object library, validation, playtest from editor, full environment editor
- [ ] Phase 6: modular character studio
- [ ] Phase 7: accounts, persistence, map sharing, match history, audio and animation pass, matchmaking

## Known limitations and tech debt

- Snapshots are full JSON (no delta compression yet); about 2-4 KB each at 10 players and 30 Hz.
- All rooms run in one Node process; no regional servers or matchmaking yet.
- Resume tokens are kept in memory for the life of the server process.
- Enemy positions are always sent (no interest management yet), so wallhacks are possible.
- Client prediction replays recoil exactly, but the random sway after the 20th shot can differ slightly from the server.

- Collision queries are brute force over all solids; fine for a few hundred, add a grid broadphase before large maps.
- Hitboxes are axis-aligned and ignore facing.
- One texture per material rather than a shared atlas (draw calls are already one per material).
- Free-rotated props use the bounding box of the rotated shape for collision.
- Client bundle is ~260 KB gzipped in one chunk; split menus and editor later.
- Spectating uses interpolated teammate positions and their sent view angles; recoil and the viewmodel are not shown.
- Plant and defuse are decided on the server only; the client shows the movement lock after the next snapshot.
- Bomb-mode remote players always see the dropped bomb, which is intended (it is on the floor).
- No key rebinding UI yet (bindings live in `apps/client/src/engine/input.ts`).
