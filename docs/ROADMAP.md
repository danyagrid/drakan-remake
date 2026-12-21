# Project Roadmap & Progress Tracker

Factual tracker for `drakan-remake`, synced with `pipeline/PLANS_AND_FIXES.md` (Step 2A + Wave 3.5). Open technical root causes and measurements live in `pipeline/PLANS_AND_FIXES.md`; visual/creative specs live in `docs/CREATIVE_VISION.md`.

## Versioning Policy

Game builds and exported asset bundles are versioned separately so players never confuse exporter iterations with game maturity:

- **Game Version (`engine/package.json`):** Shown in the HUD badge and main menu (e.g., `v0.1.0-pre-alpha`).
- **Bundle Revision (`manifest.json -> exportVersion`):** Internal exporter revision shown strictly in the `F3` debug overlay as `bundle r<N>` (currently `bundle r9`, contract `v1.3`).

### Milestones
| Game Version | Target | Summary |
| --- | --- | --- |
| `0.1.0-pre-alpha` (current) | Prototype baseline | Unified engine on `main`, Step 2A + Wave 3.5 fixes, wired Geralt bunny, skin catalog, brief script. |
| `0.2.0-alpha` | Ruined Village polished | Remaining ladders/gate/T-pose bugs resolved, lamp bake checked, balance parity, modern-retro loading screen. |
| `0.3.0-alpha` | Campaign mechanics | `logic.json` movers/counters/timers/plates/hazards, cutscene chains, Arokh flame breath, Rynn flip/crouch, music & atmosphere. |
| `0.5.0-beta` | Full campaign & mobile | All 13 levels playable end-to-end, bows/ropes/ballistas/weather, Android device performance tuning. |
| `1.0.0` | Complete remake | Polished PC & mobile release plus optional PBR `/overrides/` HD visual pipeline. |

---

## Working
- [x] Unified `engine/` on `main` (`60 Hz` fixed loop, layered `/overrides/` -> `/export/` -> `/export-mock/` asset provider, `three-mesh-bvh` collision).
- [x] Asset exporter `bundle r9` (contract `v1.3`, 13 levels) validating with 0 errors (bundles stay gitignored).
- [x] **Step 2A — Saves fixed:** exact position (last firm ground when airborne), facing, on-foot or riding Arokh (resumes in saddle), Arokh state, seen scenes; old saves still load and are never deleted.
- [x] **Step 2A — Scene input lock:** in-level cutscenes block movement, attacks, grunts, saving, and calling Arokh until finished (tested in Alwarren).
- [x] **Step 2A — Arokh parity:** 32° head-relative fireball cone, stays 1.2 m above water, 5 s sky fly-in arrival, story-gated `T` (only after awakening, where visible, finished levels, or cheats).
- [x] **Step 2A — Empty hands (`V`), closed doors/gates solid boxes (5/6 walks), enemy facing fix (`(180°, y, 180°)` placements), real-export level-only objectives, drawn ladder models, angled ladder grab (12/13) & ledge climb-down (13/13).**
- [x] Honest `v0.1.0-pre-alpha` HUD badge & main menu watermark, `bundle r<N>` + culled-mesh stats in `F3`, browser-safe `Quit` overlay, `F1` key legend (Firefox-safe `Alt`/`C` dodge notes), touch controls, single-file phone build pipeline.
- [x] Zero-`innerHTML` Flight HUD (`engine/src/ui/FlightHud.ts`) wired into `FlightMode.ts` (sharing `FLIGHT_HUD_HINT`).
- [x] Runtime zero-binary skin recolouring catalog (`engine/src/render/SkinCatalog.ts` + `Skins.ts`): 4 Rynn looks and 4 Arokh looks with Options swatch cards.
- [x] Distance culling (`QualityManager.ts`, `RendererManager.ts`) wired to `WorldManager` decorative props and torch visuals for `low`/`medium` presets (skips animating culled flames).
- [x] **Geralt the White Bunny Easter egg** (`GeraltBunny.ts` + `world/EasterEggs.ts`) placed safely on Ruined Village courtyard ground via raycast: `[E] Pet Geralt` chime, witty toast, one-time full heal per level load, invulnerable to melee/fireballs.
- [x] One-click architect brief script (`npm --prefix engine run brief` -> gitignored `engine/dist/BRIEF.txt`).
- [x] **Wave 3.5 — Fall damage:** reads `balance.json` `fallDamageSpeed` (`12.4 m/s`) and `fallDeathSpeed` (`19.0 m/s`), scaled damage to lethal impact, skipped when landing in water.
- [x] **Wave 3.5 — Rynn death animation:** plays `death` clip first and delays the death/respawn overlay by clip duration (~1.5 s fallback) instead of snapping immediately.
- [x] **Wave 3.5 — Armor parity:** `Inventory.getArmorDamageMultiplier()` applies exact `armorValue` % (20 -> 20% blocked, clamped 0–90%); `EnemyAI` plate armor uses original 40% (`0.60`).
- [x] **Wave 3.5 — Stairs climbing & descent fix:** raised `MAX_STEP_HEIGHT` to `0.52 m`, widened walkable slope normal to `0.60` (~53°), replaced broken step-up check with 3-stage lifted capsule sweep + 3-point tread probe, and matched downward snap distance to `MAX_STEP_HEIGHT`.
- [x] **Wave 4A — Real-art level loading screen:** zero-`innerHTML` `engine/src/ui/LoadingScreen.ts` displays `menu/maps/<level_id>.png` -> `menu/loading/1400.png` -> dark fallback with chapter title, rotating tip, `v0.1.0-pre-alpha`, and `0%->100%` progress bar.
- [x] **Wave 4C — HUD/options polish & standalone FX/respawn modules:** polished obsidian-gold health orb, `ARM %` pill, `V` unarmed badge, `FlightHud`, responsive/touch non-overlap rules, `HudManager` target/boss HP bar (`setEnemyTarget`, Wave 5 wiring), `MainMenu` Options quality selector (`Low`/`Med`/`High`) & skin swatch grid, updated `KeyLegend` (`V`, `F7`/`Shift+F7`, Arokh `RMB` flame breath), plus built standalone `engine/src/render/DebrisFx.ts` and `engine/src/ui/RespawnOverlay.ts` ready for Wave 5 wiring.
- [x] **Wave 5B — Ruined Village immersion modules (on-demand per level, Wave 5C ready):** added lazy `engine/src/audio/MusicPlayer.ts` (DirectMusic/DLS note + sample crossfade sequencer, silent no-op in mock/`--no-audio`), lazy `engine/src/audio/AtmospherePlayer.ts` (3D positional loops/one-shots, ambient transitions, water currents, music zones), `AudioManager.getContext()`, zero-`innerHTML` `engine/src/ui/MapOverlay.ts` (lazy `menu/maps/<level_id>.png` + parchment fallback, pulsing player marker, crossed-out objectives), updated `KeyLegend.ts` (`M` map, live Arokh `RMB` flame breath, `F2`/`F4`/`F6`/`F8` cheats with deduplication), and zero-allocation `engine/src/render/HazardFx.ts` (hexagonal golden-amber altar/reliquary aura + rising ember motes + metallic blade glints).

## Broken / Fix First
- [ ] Remaining partial cutscene actor T-poses (no full bind pose found in 148 s of Ruined Village opening; awaiting specific scene, character, and timestamp).
- [ ] Remaining 2 ladders that grab but fail to climb up: Mines ladder #3 and Alwarren ladder #1.
- [ ] Mines `gate_iron_02` solid collision still passes on one side.
- [ ] Dark ground in Ruined Village (Julian's yard) — static lamp bake shelved (`pipeline/tmp/lamp_bake_shelved.diff`) pending visual check against original.
- [ ] Per-object enemy weapon overrides (3 Ruined Village Wartoks) and off-map enemy death-drop weapons not yet exported; confirm any user-reported missing swords or textures.
- [ ] Remaining balance parity items: camera distance/height (`2.15 / 0.68 m`), exact Wartok/Rynn attack cooldowns (`0.93 s / 0.87–0.93 s`), enemy sight cone (`fieldOfViewDeg`) & `hearingRadius`.

## Planned
- [ ] Rynn flip/somersault while crouching and item animations (drinking potions, draw/sheathe).
- [ ] Campaign mechanics: `logic.json` movers/counters/timers/pressure plates/collapsing floors/hazards, patrols (`waypoints`), fleeing (`fleeBelowHp`).
- [ ] Complete cutscenes (32 scenes lacking cameras).
- [ ] Ropes, bows, ballistas, force fields, weather, breath crystals, and power-ups.
- [ ] Wave 5C wiring into `Engine.ts`: `DebrisFx`, `RespawnOverlay`, `MapOverlay` (`M` key — reconcile with mute key), `MusicPlayer`, `AtmospherePlayer`, `HazardFx`, `HudManager.setEnemyTarget`, and `MainMenu.onQuality`/`getQuality`.
- [ ] On-demand folder release architecture (replacing the 158 MB single-file HTML bundle with `index.html` + `assets/` + lazy per-level `export/levels/<id>/...` for PC and Android WebView).
- [ ] Combat hit physics (knockback/stagger/corpse fall).
- [ ] Optional PBR `/overrides/` HD texture/mesh pipeline, volumetric atmosphere, and real-device Android polish.