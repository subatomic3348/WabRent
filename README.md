# PIXELSTRIKE

A browser-based, first-person, pixel-art tactical shooter. Working title.

This repository is at **Milestone 1: "walk and shoot in a pixel box"**: a single-player test range with
first-person movement, one automatic rifle, practice targets and a HUD, built on the architecture that
multiplayer, rounds, abilities and the map creator will grow into. See [TODO.md](TODO.md) for progress.

## Quick start

Requirements: Node.js 22+ and pnpm 10 (`corepack enable` installs the pinned pnpm).

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # simulation and content tests (Vitest)
pnpm typecheck    # strict TypeScript across all packages
pnpm build        # production build of the client into apps/client/dist
```

Click **Play test range**, then click **Resume** if the mouse is not captured. Esc releases the mouse and opens the pause menu.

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
| Pause | Esc |

Ctrl is deliberately not bound: Ctrl+W closes the browser tab.

## What works in Milestone 1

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
packages/sim        Pure TypeScript gameplay simulation (runs in browser and, from Phase 2, on the server)
packages/content    Data only: weapons, prefabs, materials, environment presets, built-in maps
tests/              Cross-package checks: content validity, simulation purity rules
docs/               Map format and architecture decision notes
```

**The simulation is the only thing that decides what happens.** `packages/sim` owns movement, collision, weapons,
damage, targets and map validation. It has no access to Three.js, React, the DOM, Node APIs, `Math.random` or
wall-clock time (enforced by its `tsconfig` having no DOM types and by `tests/sim-purity.test.ts`). It uses a seeded
random generator, so the same inputs always produce the same state (`packages/sim/test/determinism.test.ts`). In Phase 2
the Node server will run this exact code as the authority while the client runs it to predict its own player.

**The client presents the simulation.** `apps/client/src/game/session.ts` owns one world, feeds it one `PlayerInput`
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

`pnpm test` runs 30+ tests covering map validation, collision building, movement (speeds, walls, stairs, ramps,
jumping, crouching, footsteps, fall damage, respawn), combat (fire rate, reload, head/body damage, wall blocking,
recoil and recovery, sprint lockout, falloff), determinism, content validity and simulation purity.

The client was checked in headless Chrome (software WebGL): the title screen, test range, movement, firing, hit
registration, kill feed and reload all work, and the FPS counter read 60. It has **not yet been measured on a real
integrated-graphics laptop**; please report your FPS counter reading.
