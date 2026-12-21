# Pipeline Status (Claude Code) 🥞

- **Wave 4B (21 Dec 2026), on `main`.** Engine build (tsc + vite) passes, 0 errors.
- **Bundle:** export v9 rebuilt (bundle r9, contract 1.3), all 13 levels: VALID, 2248 files, 543 glb, 0 errors. Local only, never committed.
- **Exporter:** per-object enemy weapons (models `<class>_<weapon>` / `_unarmed`); `Small (Iron) Gate` with `Open Direction` 3 opens down (`openOffset` [0, -3, 0]).
- **Mines cell gates** `gate_iron_02..05` were not one-sided: they hang open and trigger 540 drops them by timers (0.5-2 s). The engine blocks the gateway while they are down. Capsule test: 6 closed doors stop 12/12 walks, dropped cell gates 8/8.
- **Ladders:** all 14 strips (Mines 7, Alwarren 2, Grotto 1, Islands 3, Wartok Canyons 1) climb up onto the ledge and back down; no code change needed.
- **Enemy AI:** sight cone (`fieldOfViewDeg`) with line of sight; hearing (`hearingRadius`) only when Rynn runs; always noticed within 2.2 m; patrols on `waypoints` with `loopTo`; fleeing below `fleeBelowHp`; guards with no path stand still. Tested in Ruined Village.
- **Drops:** the original "Death Items Discarded" (potions, keys) appear with their models when an enemy dies. The weapons stored 390 m up are not drops ("Drop Weapon?" is 0 in every class).
- **Arokh flame breath (RMB):** original `flame_breath_stream` (28 m/s, 20 m, a link every 0.05 s, 1 damage each) from the jaw, held to the head cone, burns enemies, looped sound. Energy 25/s is an estimate.
- **Lamp bake:** looked at again, not convincing; shelved (`pipeline/tmp/lamp_bake_shelved_v2.diff`, not in git).
- **Wave 4A audit:** `manifest.json` fallbacks unchanged (engine reads `cutscenes: camera_json`; procedural animation still covers models without clips). dragon.rrc has no map or loading art for intro, riftworld or ruined_village_book: only the generic "Loading..." banner (1400), a placeholder thumbnail (1401) and a map pin (1100).
- **Engine files touched:** `engine/src/{gameplay,modes,world}/` (not EasterEggs) and `engine/src/core/Engine.ts` (drops and flame wiring).
- **Open (in PLANS_AND_FIXES):** scene cameras through walls, enemy health bars, scene T-poses, level logic timers (the cell gate trap does not fire yet).
- **Plans and fixes:** `pipeline/PLANS_AND_FIXES.md`. Safeguards: `pipeline/SAFEGUARDS.md`.
