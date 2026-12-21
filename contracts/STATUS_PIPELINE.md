# Pipeline Status (Claude Code) 🥞

- **Wave 5A (21 Dec 2026), on `main`:** Ruined Village completable end to end. Engine build (tsc + vite) passes, 0 errors.
- **New `engine/src/world/LevelLogicSystem.ts`:** runs `logic.json` (the original's placed objects and their links) with `classes.json` defaults: detectors, timers, counters, movers (carrying Rynn), rope blades, damage, visibility, item locks, pickups' links, pressure plates, collapsing floors, scene players. Saved with the game.
- **Milestone 1, opening:** `1.1 → 1.2a → 1.3` plays from the start and returns control. PASS.
- **Milestone 2, village and key:** Priests Key picked up, silverlock opens the Priests door, flamebook picked up. PASS.
- **Milestone 3, altar and book:** flamebook at the altar slides the temple floor and turns the cogs, plays `1052_book_1a`, the book level plays and returns Rynn by the altar with the floor open and items and doors kept. PASS. Fixed a soft-lock: level switches never played the book's opening.
- **Milestone 4, temple:** a plate brings counter 441 to 0 and the ring rises 3 → 15 m; the Heron's Soul Crystal is picked up, hides the ring and starts the lift, which waits 4 s and carries Rynn 7.4 → 45.1 m; blades hurt (1 hit/s); floors by Arokh collapse; the pillar lowers 20 m. Dying and continuing keeps solved puzzles. PASS, except death zones (not yet).
- **Milestone 5, awakening:** detector (952, 46, 392) plays `201_arokh_awakening`. PASS (skipped with F8 in the test).
- **Milestone 6, exit:** the scene file ends Arokh 1.3 m from the exit detector; the remake ends the scene with Rynn riding him there and Wartok Canyons loads, Arokh unlocked. PASS.
- **Exporter (Ruined Village re-exported only):** pressure plates sit where their models are; scripted crystals are pickups, not baked scenery. Local test bundle VALID, 0 errors, not committed.
- **Tested how:** scripted run in the engine with cheats moving Rynn between the steps; not a hand walk-through.
- **Remaining:** `death_trigger` zones, push blocks, hidden temple stairs, scene T-poses (Rynn in `381_1_1`, Julian after 1.3; later), owner's control notes (block, moving attacks, weapon keys, bare-hand damage, lighting).
- **Plans and fixes:** `pipeline/PLANS_AND_FIXES.md`. Safeguards: `pipeline/SAFEGUARDS.md`.
