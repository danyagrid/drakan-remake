# Pipeline Status (Claude Code) 🥞

- **Step 2A (21 Dec 2026), on `main`.** Engine build (tsc + vite) passes, 0 errors. Export v9 rebuilt for all 13 levels and validated.
- **Saves fixed:** exact place (last firm ground if saved mid-air), facing, on foot or on Arokh (resumes in the saddle), Arokh's place, HP and energy, scenes seen. Old saves still load; nothing is deleted.
- **Scene input lock:** scenes started inside a level stop movement, attacks, grunts, saving and calling Arokh until they end (tested in Alwarren).
- **Arokh:** fireballs limited to a 32° cone at his head; stays 1.2 m above water; 5 s fly-in from the sky ahead of Rynn; T works only after his awakening (Ruined Village), where he starts visible, in finished levels, or with cheats.
- **Ladders:** grab at an angle (12 of 13 at 70°); holding W from the ledge climbs down (13 of 13). Ladder models are now drawn (exporter).
- **Empty hands:** V cycles weapons, then no weapon; no swoosh or slash arc when unarmed.
- **Gates:** closed doors and gates block with a solid box (5 of 6 test walks); "Door opened" vs "Gate opened".
- **Enemy facing:** fixed (mirrored turning from (180°, y, 180°) placements). Real export shows only the level's own objectives.
- **Open:** scene T-poses (no full T-pose found in 148 s of the opening: need scene, character, time); Mines ladder #3 and Alwarren ladder #1 do not climb up; one side of Mines `gate_iron_02`; per-object enemy weapons and enemy drops.
- **Queued for later (owner):** dark ground lamp bake (shelved, not in git), stairs unusable, no fall damage, no death animation.
- **Engine files touched:** only `engine/src/{gameplay,modes,cutscene,world}/` and `engine/src/core/Engine.ts` (save, scene lock, unarmed, door, Arokh wiring).
- **Plans and fixes:** `pipeline/PLANS_AND_FIXES.md`. Safeguards: `pipeline/SAFEGUARDS.md`.
