# Engine Status (Antigravity — Architect / Creative & Visual Lead)

- **Game Version:** `v0.1.0-pre-alpha` (`engine/package.json`). Exporter revision labeled `bundle r<N>` in `F3` only.
- **Build & Brief:** `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes with 0 errors. `npm --prefix engine run brief` writes gitignored `engine/dist/BRIEF.txt`.
- **Workflow:** Hub-and-spoke active (`pipeline/SAFEGUARDS.md` binding). Wave 3.5 used temporary owner clearance for targeted `engine/src/{core,modes,gameplay,world}/` wiring & fixes; `pipeline/` untouched.
- **Roadmap Sync:** `docs/ROADMAP.md` synced with Step 2A (`1d8e9b0`) and Wave 3.5 ground truth (open: 2 ladders, Mines `gate_iron_02` one side, partial T-poses, shelved lamp bake, weapon overrides/drops, remaining balance parity).
- **Wired Step 2B Modules:**
  - `FlightMode.ts`: replaced last legacy `innerHTML` with `createFlightHud()` (0 `innerHTML` code usages across all of `engine/src/`).
  - `WorldManager.ts` + `RendererManager.ts` + `Engine.ts`: `decorativePropsGroup` & `torchVisualsGroup` wired to Layer-2 distance culling (skips animating culled flames).
  - `EasterEggs.ts` + `InteractableSystem.ts` + `CombatSystem.ts`: Geralt the White Bunny placed in Ruined Village courtyard via raycast; `[E] Pet Geralt` chime, witty toast, one-time full heal, invulnerable to combat/fireballs.
- **Wave 3.5 Fixes:**
  - **Fall damage:** `balance.json` `fallDamageSpeed` (`12.4 m/s`) / `fallDeathSpeed` (`19.0 m/s`), scaled-to-lethal on dry ground, ignored in water.
  - **Rynn death animation:** plays `death` clip first and delays death/respawn overlay by clip duration (~1.5 s fallback).
  - **Armor parity:** `Inventory.getArmorDamageMultiplier()` uses exact `armorValue` % (0–90%); `EnemyAI` plate armor uses 40% (`0.60`).
  - **Stairs fix:** `WALKABLE_NORMAL_Y` `0.60` (~53°), `MAX_STEP_HEIGHT` `0.52 m`, 3-stage lifted capsule sweep + 3-point tread probe, matched downward snap & `stairGrounded` coyote grace.
