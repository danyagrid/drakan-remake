# Engine Status (Antigravity)

- **Current Wave:** Wave 2 Complete (Core Gameplay Loop, Combat, AI, Interactables, Audio & HUD)
- **Contract Version:** `v1.2` (backward-compatible with `v1.1` mock bundles)
- **Build Status:** Passing (`npm run build` in `engine/`: `tsc --noEmit` 0 errors, `vite build` clean; 0 `ruined_village` hardcodes in `engine/src/`; 0 per-frame math allocations in hot loops)

## Implemented Systems (`engine/src/`)
- **Core & World:** `Engine`, `FixedLoop` (60 Hz), `EventBus`, `InputManager`, `LayeredAssetProvider` (`/overrides/` -> `/export/` -> `/export-mock/`), `WorldManager` (`SkeletonUtils` + distinct placeholders), `CollisionWorld` (`three-mesh-bvh`), `ProceduralArena`, `CutscenePlayer`
- **Modes & Render:** `ControlModeManager`, `OnFootMode` (walk/run/jump/dodge i-frames/swim/dive/oxygen), `FlightMode` stub, `RendererManager`, `QualityManager` (`low`/`medium`/`high`/`ultra`), `AnimationSystem` (`AnimationMixer` + procedural fallback)
- **Gameplay & Audio:** `CombatSystem` (3-hit melee combo, `verticalReachLow` spider hit check, RMB block, Wartok `friendlyFire`), `EnemyAI` (`Idle/Chase/Attack/Stagger/Dead`, `leather`/`plate` variants, low-preset sleep/cull), `InteractableSystem` (pickups, levers, keyed/lever doors + collision toggle, destructibles + drops, triggers), `Inventory`, `QuestTracker`, `AudioManager` (`.wav`/`.ogg` + silent fallback)
- **UI:** `HudManager` (red health orb, armor/weapon/potion/key badge, `[E]` prompt, oxygen bar, collapsible objectives, damage/block vignette, death/restart overlay, `F3` debug)

## Controls
- `WASD`/Arrows move, `Shift` run/dive, `Space` jump/ascend, `Alt`/`Ctrl` dodge
- `LMB` melee combo, `RMB` block, `E` interact, `Q`/`H` drink potion, `V` cycle weapon
- `Tab`/`J` toggle objectives, `M` mute audio, `R` restart (on death), `1`/`2`/`3` quality, `F3` debug

## Waiting on `pipeline/`
- `export_v1.zip` dropped into `engine/public/export/` containing:
  - `manifest.json` (v1.2), `balance.json`, `levels/<level_id>/level.json`, `levels/<level_id>/world.glb`
  - `models/*.glb` (optional rigged clips), `audio/*.wav` (or `.ogg` SFX)
