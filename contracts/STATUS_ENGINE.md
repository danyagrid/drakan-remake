# Engine Status (Antigravity — Architect / Creative & Visual Lead)

- **Wave 4C (21 Dec 2026), `v0.1.0-pre-alpha` on `main`.** `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes, 0 errors.
- **Strict Boundaries & Audit:** Edited only `engine/src/ui/**`, `engine/src/render/**`, `engine/src/style.css`, `docs/ROADMAP.md`, `contracts/STATUS_ENGINE.md`. Zero `innerHTML`/`outerHTML`/`insertAdjacentHTML` in code; zero per-frame allocations in `DebrisFx` hot paths.
- **HUD & Orb Polish (`HudManager.ts`, `FlightHud.ts`, `style.css`, `retro.css`, `dragon.css`):** Obsidian-gold base palette, gilded health orb bezel + meniscus + tabular HP digits, `ARM %` pill, `V` unarmed keycap badge, labeled `FlightHud` HP/FIRE rows with low-HP pulse, responsive breakpoints, and `.touch body.retro` cascade fix so mobile never overlaps.
- **Enemy Target / Boss HP Bar (`HudManager.ts`):** Zero-churn smooth interpolated bar + delayed amber drain trail. All existing `HudManager` signatures preserved.
  - API: `hud.setEnemyTarget(target: EnemyTargetHealth | null, holdSec?)`, `hud.clearEnemyTarget()`, or optional 14th arg in `hud.update(..., enemyTarget?)`.
- **Options & Controls (`MainMenu.ts`, `KeyLegend.ts`, `QualityManager.ts`, `dragon.css`):** Updated `KeyLegend` (`V` weapon/unarmed, `F7`/`Shift+F7` skins, Arokh `RMB` flame breath wiring next). Cohesive Options panel with `Low`/`Med`/`High` quality selector, 4-col/2-col skin swatch grid, and framed legend.
  - API: `menu.onQuality = (preset) => engine.setQuality(preset)`, `menu.getQuality = () => qualityManager.getPreset()` (falls back to `Digit1`/`Digit2`/`Digit3` dispatch + `getCurrentQualityPreset()` until Wave 5 wires).
- **Destructible Debris (`engine/src/render/DebrisFx.ts`, Wave 5 ready):** Pooled Three.js staves, splinters, lid boards & iron hoops (default pool 72, gravity, air drag, restitution/spin damping, ground settle & cubic fade).
  - API: `createDebrisFx(scene, options?)` -> `{ group, activeCount, spawnBurst(origin, kind: 'barrel' | 'crate', count?), update(dt, resolveBounce?), clear(), dispose() }` where `resolveBounce(prevPos, nextPos, outHit)` sets `outHit.hit/point/normal` (or returns `true`).
- **Checkpoint Respawn (`engine/src/ui/RespawnOverlay.ts`, Wave 5 ready):** Non-blocking (`pointer-events: none`) Dark Souls–style dark vignette & medieval serif animations with `prefers-reduced-motion` support.
  - API: `createRespawnOverlay(parent)` -> `{ element, phase, playFallen(durationMs?), playRise(checkpointLabel?), hide(), dispose() }`.
- **Roadmap:** `docs/ROADMAP.md` marks Wave 4A loading screen `[x]` and records Wave 4C modules ready for Wave 5 wiring.
