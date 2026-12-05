# Architecture decisions

Short records of choices that shape the codebase. Newest last.

1. **Monorepo with a shared simulation package.** Client and server import the same `packages/sim`, so
   server-authoritative multiplayer with client prediction needs no rewrite of gameplay code.
2. **Simulation is pure and deterministic.** No engine, DOM, Node, `Math.random` or clock access; seeded RNG; fixed
   60 Hz tick. Enforced by TypeScript config (no DOM lib) and `tests/sim-purity.test.ts` rather than an ESLint plugin,
   to keep dependencies light.
3. **No physics engine yet.** Maps are boxes, ramps and stairs and players are boxes, so a few hundred lines of swept
   AABB collision with step-up is simpler, deterministic and identical on client and server. Rapier stays an option
   behind `CollisionWorld` if bouncing grenades or physics props arrive.
4. **Ramps collide as thin steps.** One collision primitive (AABB) for everything; the 0.45 m step-up hides the 0.1 m
   slices. Rendering still uses the true slope.
5. **Maps are JSON data from day one.** The test range uses the final format and validator, so the map creator in
   Phase 5 is a UI over a format that already works.
6. **React draws menus and HUD only.** The loop and Three.js live outside React. The game writes to a Zustand store
   only when a value changes. Zustand holds UI state (settings, screens, HUD mirror), never game state.
7. **Pixel look by low internal resolution.** Render at screen / pixel size, upscale with CSS `image-rendering:
   pixelated`. It is the art style and the main GPU saving.
8. **Procedural textures and audio.** Generated at runtime from small descriptions, so the first milestones carry no
   asset licences. Hand-made assets can replace any of them later.
9. **Gameplay hitboxes are fixed per stance.** Appearance never changes what can be hit; dummies and players share the
   same layout.
10. **Sprint blocks firing.** Gives sprint a real trade-off in a tactical shooter.
11. **Round rules live in the sim, not the server.** Bomb mode (phases, plant/defuse, economy, buying) is plain data
    and pure functions in `packages/sim`, so the server, the solo bomb drill and the tests run the same code. The
    server only decides what each client may see: enemy credits, enemy health and the bomb carrier are stripped
    per recipient.
12. **Movement locks are input filters.** Buy-phase freeze, plant/defuse lock and scoped walking are applied by
    `filterInput` inside `stepPlayer`, which the client also runs for prediction, so frozen players don't rubber-band.
13. **Armour absorbs half of each hit.** Simple to read in the buy menu, keeps rifle headshots lethal through armour
    (150 - 50 = 100) and makes the Kestrel body shot lethal only without armour.
14. **Scores follow sides, swapped at half time.** `scores.attack` always means the team attacking now; at half time
    teams, scores and credits swap and reset together, so clients never need to track squad identity.
