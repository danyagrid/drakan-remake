# Project Roadmap & Progress Tracker

Factual tracker for `drakan-remake`. Open technical root causes and measurements live in `pipeline/PLANS_AND_FIXES.md`; visual/creative specs live in `docs/CREATIVE_VISION.md`.

## Versioning Policy

Game builds and exported asset bundles are versioned separately so players never confuse exporter iterations with game maturity:

- **Game Version (`engine/package.json`):** Shown in the HUD badge and main menu (e.g., `v0.1.0-pre-alpha`).
- **Bundle Revision (`manifest.json -> exportVersion`):** Internal exporter revision shown strictly in the `F3` debug overlay as `bundle r<N>` (currently `bundle r9`, contract `v1.3`).

### Milestones
| Game Version | Target | Summary |
| --- | --- | --- |
| `0.1.0-pre-alpha` (current) | Prototype baseline | Unified engine on `main`, playable vertical slice, retro menu, skin catalog, repo cleanup. |
| `0.2.0-alpha` | Ruined Village polished | Fix-first bugs resolved, original lighting/balance parity, `low`-preset culling budget, modern-retro HUD & loading screen. |
| `0.3.0-alpha` | Campaign mechanics | `logic.json` movers/counters/timers/plates/hazards, cutscene chains, story-gated Arokh, flame breath, Rynn flip/crouch, music & atmosphere. |
| `0.5.0-beta` | Full campaign & mobile | All 13 levels playable end-to-end, bows/ropes/ballistas/weather, Android device performance tuning. |
| `1.0.0` | Complete remake | Polished PC & mobile release plus optional PBR `/overrides/` HD visual pipeline. |

---

## Working
- [x] Unified `engine/` on `main` (`60 Hz` fixed loop, layered `/overrides/` -> `/export/` -> `/export-mock/` asset provider, `three-mesh-bvh` collision).
- [x] Asset exporter `bundle r9` (contract `v1.3`, 13 levels) validating with 0 errors (bundles stay gitignored).
- [x] On-foot Rynn movement (walk/run, jump, dodge, swim/dive/oxygen), melee combo, block, pickups, armor `bodyModel` swaps, checkpoints, ladders (prototype).
- [x] Arokh riding and flight, fireballs, enemy dragons, and level exits (`zone_portal`).
- [x] Retro main menu with 3D spinning crystals, level/chapter cards, 6-slot save UI, `F5`/`F9` quick save/load, autosave, browser-safe `Quit` overlay.
- [x] `F1` key legend (with Firefox-safe `Alt`/`C` dodge notes), honest `v0.1.0-pre-alpha` UI badge & `bundle r<N>` `F3` label, touch controls, single-file phone build pipeline.
- [x] Runtime zero-binary skin recolouring catalog (`engine/src/render/SkinCatalog.ts` + `Skins.ts`): 4 Rynn looks and 4 Arokh looks.
- [x] Standalone procedural Easter egg module (`engine/src/render/GeraltBunny.ts`): Geralt the White Bunny with idle & happy-hop `pet()` animation.
- [x] Quality presets (`low`/`medium`/`high`/`ultra`) with zero-allocation distance-culling thresholds and hooks (`QualityManager.ts`, `RendererManager.ts`).
- [x] Zero-`innerHTML` Flight HUD builder helper (`engine/src/ui/FlightHud.ts`) ready for `FlightMode.ts` integration.

## Broken / Fix First
- [ ] Cutscene actor T-poses remaining after `bundle r9` rest poses (needs full clip coverage audit across all scenes).
- [ ] Ladders failing in real play despite scripted test success (approach angle & grab distance).
- [ ] Save/load regressions (saving, loading, list display, older save compatibility without losing data).
- [ ] Dark ground in Ruined Village (Julian's yard) — static lamps not yet baked into `world.glb` vertex colours.
- [ ] Arokh issues: fireballs following mouse regardless of head orientation, flying into water, spawning abruptly instead of flying in.
- [ ] Missing exported swords and textures in several levels.
- [ ] Original balance parity: Chain Mail (20% vs 11%), Wartok Plate (40% vs fixed 0.85), fall damage/death speeds, camera offsets, attack cooldowns, enemy sight cone (`fieldOfViewDeg`) & hearing radius.
- [ ] Dense-scene draw-call budget (450+ draw calls) on integrated GPUs — wire `RendererManager` distance-culling roots and tune geometry batching.
- [ ] Legacy `innerHTML` usage remaining in `engine/src/modes/flight/FlightMode.ts` (switch to `createFlightHud()` from `engine/src/ui/FlightHud.ts`).

## Planned
- [ ] Arokh flame breath (RMB short-range fire splash) and story-gated awakening before `T` calls him.
- [ ] Rynn flip/somersault while crouching, empty-hands state, and item animations (drinking potions, draw/sheathe).
- [ ] Geralt the White Bunny Easter egg wired into Ruined Village with interactive `[E] Pet` hook.
- [ ] Custom skins visual tuning against reference palettes and expanded Options preview polish.
- [ ] Modern-retro HUD refinement (enemy target bar, cleaner status layout) & level loading screen using original level artwork + progress bar.
- [ ] Campaign mechanics: `logic.json` movers/counters/timers/pressure plates/collapsing floors/hazards, `dormant` ambushes & `targets[]`, hinged doors (`openAngle`), patrols (`waypoints`), fleeing (`fleeBelowHp`).
- [ ] Complete cutscenes (`intro.scene` -> `next` chains, trigger cutscenes with voices/captions, 32 scenes lacking cameras).
- [ ] Ropes, bows, ballistas, force fields, weather, breath crystals, and power-ups.
- [ ] Web Audio player for `music/` (11 songs) and `atmosphere.json` (3D sounds, currents, music zones).
- [ ] Combat hit physics (knockback/stagger/corpse fall), colliding barrel/crate debris, and short checkpoint respawn animation.
- [ ] Optional PBR `/overrides/` HD texture/mesh pipeline, volumetric atmosphere, and real-device Android polish.