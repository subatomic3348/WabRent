# PIXELSTRIKE

A browser-based, first-person, pixel-art tactical shooter. Working title.

This repository is at **Phase 3A: tactical rounds**. Real browsers play round-based bomb matches (attackers plant,
defenders defuse, credits and a buy menu, five weapons, armour, side swap at half time) or Team Deathmatch on the
first original map, Saltworks, through an authoritative Node game server with client-side prediction, interpolation
and lag-compensated hitscan. Offline there is a practice range (every weapon free) and a solo bomb drill.
See [TODO.md](TODO.md) for progress.

## Quick start

Requirements: Node.js 22+ and pnpm 10 (`corepack enable` installs the pinned pnpm).

```bash
pnpm install
pnpm dev          # game server on :8420 + client on http://localhost:5420
pnpm test         # simulation, content and multiplayer tests (Vitest)
pnpm typecheck    # strict TypeScript across all packages
pnpm start        # production: builds the client, then one server serves the page and the game on :8420
```

**Ports:** the client runs on **5420** and the game server on **8420**, chosen to stay clear of other projects on the
usual 5173/8080. If either is taken, the dev server stops with an error instead of quietly switching ports. Pick others
with `CLIENT_PORT=6420 SERVER_PORT=9420 pnpm dev`.

**Play online:** open http://localhost:5420, click **Play online**, enter a name and **Create private room**. Share the
five-letter code or the invite link; others choose **Join room**. The host presses **Start match**. To try it alone,
open a second browser window (or a private window) and join your own room.

Other machines on your network can join if you run `pnpm dev:server` and `pnpm dev:client -- --host`, then open
`http://<your-ip>:5420`. For testing under bad network conditions, start the server with `FAKE_LAG_MS=150 pnpm dev:server`.

**Host it online:** the repository includes a `Dockerfile`, `render.yaml` (Render, free tier) and `fly.toml` (Fly.io).
See [docs/deploy.md](docs/deploy.md). `pnpm build:offline` builds a static, practice-only page with no server.

**Practice range:** click **Practice range**, then **Resume** if the mouse is not captured. Esc releases the mouse and
opens the pause menu.

## Controls

| Action | Keys |
| --- | --- |
| Move | W A S D (or arrow keys) |
| Look | Mouse |
| Fire | Left mouse button (hold for automatic fire) |
| Jump | Space |
| Sprint (cannot fire while sprinting) | Shift |
| Walk (silent footsteps, tighter spread) | Left Alt or X |
| Crouch (tighter spread, fits under low ceilings) | C |
| Reload | R |
| Scope (Kestrel) | Hold right mouse button |
| Primary / sidearm | 1 / 2 |
| Buy menu (buy phase; any time in practice) | B, then click or press the item number |
| Plant / defuse the bomb | Hold E (on a site / at the bomb) |
| Spectate next teammate (while dead in bomb mode) | Left mouse button |
| Scoreboard (online) | Hold Tab |
| Pause | Esc |

Ctrl is deliberately not bound: Ctrl+W closes the browser tab.

## What works

### Bomb mode (Phase 3A)

- Attackers and defenders, one life per round. Each round: 20 s buy phase (frozen in spawn), 100 s to plant, 40 s fuse.
  Attackers win by detonation or eliminating the defenders; defenders win by elimination before a plant, the clock, or
  a defuse (7 s, hold E at the bomb). Planting takes 4 s on a site and locks movement.
- The bomb starts on a random attacker, drops where its carrier dies (or leaves) and is picked up by walking over it.
  Only attackers are told who carries it; teammates see a pack on the carrier's back.
- First to 13 rounds (or 3, 5, 8 for shorter games). Sides swap at half time with a fresh economy.
- Economy: 800 credits to start, 3000 for a round win, 1900/2400/2900 loss bonus for consecutive losses, 200 per kill,
  300 for planting, capped at 9000. Survivors keep their weapons and armour; the dead restart with the Pike sidearm.
  Enemy credits are never sent to your client.
- Buy menu (B) with five weapon classes and two armour pieces, validated by the server:

  | Item | Class | Credits | Notes |
  | --- | --- | --- | --- |
  | Pike | Sidearm | free | semi-auto, 12 rounds, starting weapon |
  | Wasp | SMG | 1500 | 14 rounds/s, accurate on the move, short range |
  | Ram | Shotgun | 1700 | 8 pellets, pump, deadly up close |
  | Hornet AR | Rifle | 2900 | 10 rounds/s, one-shot headshots, learnable spray |
  | Kestrel | Sniper | 4500 | bolt action, hold right mouse to scope, 150 body damage |
  | Light vest / Heavy plate | Armour | 400 / 1000 | 25 / 50 points, absorbs half of each hit |

- Weapon slots (1 primary, 2 sidearm) with draw times, per-class first-person models and gunshot sounds.
- Round HUD: score and phase clock, round banners (round start, won/lost and why, plant, half time), credits, armour,
  loadout, bomb indicator, plant/defuse progress, blinking bomb with accelerating beeps, explosion, spectate a living
  teammate after death, credits column on the scoreboard.
- **Saltworks**, the first original bomb map: two sites (A with a split wall, B with a raised loading dock), main
  corridors with doorways from the attacker side, a mid lane and courtyard, and back routes from the defender spawn.
  Generated from `tools/gen-saltworks.py`; tests walk a player from spawn to both sites to prove the routes are open.
- **Bomb drill (solo, offline):** the same rules on Saltworks without opponents, to learn routes, buying and planting.

### Online (Phase 2)

- Private rooms with five-letter codes and invite links, up to 10 players (5v5), automatic team balance, team switching
  in the lobby, host-only settings (mode, map, rounds to win or score/time limits) and start.
- Team Deathmatch: kill credit, headshot tracking, score limit and time limit, victory or defeat screen, automatic
  return to the lobby, respawns placed away from enemies, no friendly fire.
- Server-authoritative: the server runs the same simulation at 60 Hz from player inputs only. Clients never report
  positions, hits, damage or kills. Every client message is schema-validated and rate limited.
- Client prediction and reconciliation for your own movement and weapon; other players interpolated 100 ms behind.
- Lag compensation: the server rewinds targets (up to 200 ms) to what the shooter saw when they fired.
- Disconnect handling: a dropped player keeps their slot, team and score for 60 seconds and reconnects automatically.
- Allies drawn in teal with name tags, enemies in red; positional footsteps and gunshots; team score bar with clock;
  Tab scoreboard with kills, deaths, headshots and ping; ping display.

### Practice range (Milestone 1)

- Fixed 60 Hz simulation with interpolated rendering.
- Movement: acceleration and friction, run 5.4 m/s, sprint 7 m/s, walk 2.9 m/s, crouch 2.4 m/s, jumping, gravity,
  limited air control, ground detection, AABB collision, automatic step-up for stairs and ramps, sticking to slopes
  when walking down, crouch that refuses to stand under a low ceiling, footsteps only when running, fall damage,
  out-of-bounds death and respawn.
- Hornet AR rifle: hitscan, 10 rounds/s, 25-round magazine with reserve, 2.3 s reload, first-shot accuracy, spread that
  grows with movement, jumping and spraying, a fixed 20-shot recoil pattern then random sway, recoil recovery, head/body/legs
  damage with range falloff, auto-reload on empty, dry-fire click.
- Five practice targets (static and strafing) with the same head/body/legs hitboxes players will have; they fall and
  get back up after 2 seconds.
- Feedback: tracers, muzzle flash, impact sparks, bullet holes, hit markers (white body, amber head, red kill),
  kill feed, damage flash, procedural sounds for shots, reloads, footsteps, jumps, landings and hits.
- HUD: health, ammo and reserve, reload bar, weapon name, configurable crosshair, FPS counter.
- Settings (saved in the browser): sensitivity, invert Y, horizontal FOV, pixel size, atmosphere preset, FPS counter,
  master volume, crosshair colour, length, gap, thickness, dot and outline.

## Architecture

```
apps/client         Vite + React + Three.js browser client
apps/server         Node game server: rooms, lobbies, authoritative tick, lag compensation (ws)
packages/sim        Pure TypeScript gameplay simulation, run by both the browser and the server
packages/protocol   Client/server message types and validation schemas
packages/content    Data only: weapons, prefabs, materials, environment presets, built-in maps
tests/              Cross-package checks: content validity, simulation purity rules
docs/               Map format and architecture decision notes
```

**The simulation is the only thing that decides what happens.** `packages/sim` owns movement, collision, weapons,
damage, targets and map validation. It has no access to Three.js, React, the DOM, Node APIs, `Math.random` or
wall-clock time (enforced by its `tsconfig` having no DOM types and by `tests/sim-purity.test.ts`). It uses a seeded
random generator, so the same inputs always produce the same state (`packages/sim/test/determinism.test.ts`). The Node
server runs this exact code as the authority while the client runs it to predict its own player.

**Networking** is described in [docs/networking.md](docs/networking.md).

**The client presents the simulation.** `apps/client/src/game/base-session.ts` draws a world; `local-session.ts`
simulates practice in the browser and `online-session.ts` predicts and reconciles against the server. A session owns one world, feeds it one `PlayerInput`
per tick, turns the resulting `SimEvent`s into sound, effects and HUD updates, and renders the interpolated state.
The game loop runs outside React. React draws menus and the HUD; the HUD store is only written when a value changes,
so HUD components re-render a few times per second at most, never once per frame.

**Maps are data.** The test range is `packages/content/src/maps/test-range.json` in the same versioned format
player-made maps will use. On load it is validated, then collision (sim) and meshes (client) are rebuilt from it.
Static brushes are merged into one mesh per material and props are drawn with one `InstancedMesh` per prefab part.
See [docs/map-format.md](docs/map-format.md).

**The pixel look comes from rendering small.** The world is rendered at `screen size / pixel size` (3x by default,
about 427x240 on a 1280x720 window) and the browser upscales the canvas with nearest-neighbour filtering. Textures are
32x32 and painted procedurally from a four-shade palette per material, so there are no image files or licences.

More detail and the reasoning behind each choice: [docs/decisions.md](docs/decisions.md).

## Testing

`pnpm test` runs 44 tests covering map validation, collision building, movement (speeds, walls, stairs, ramps,
jumping, crouching, footsteps, fall damage, respawn), combat (fire rate, reload, head/body damage, wall blocking,
recoil and recovery, sprint lockout, falloff), Team Deathmatch rules, determinism, content validity, simulation purity,
lag compensation, and real multiplayer: two WebSocket clients against a live server creating and joining a room,
moving, killing each other to the score limit, hitting under 120 ms of simulated latency, reconnecting, and sending
malformed messages.

Phase 2 was also checked with two headless Chrome windows: lobby, team assignment, start, remote movement,
server-confirmed kill, kill feed, death banner, team score and scoreboard all worked.

The client was checked in headless Chrome (software WebGL): the title screen, test range, movement, firing, hit
registration, kill feed and reload all work, and the FPS counter read 60. It has **not yet been measured on a real
integrated-graphics laptop**; please report your FPS counter reading.
