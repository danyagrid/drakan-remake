# STATUS_PIPELINE (Claude, 26 Dec 2026)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b16`, built anew on 26 Dec from export v35; 13 levels, 0 errors; opened and tested from file://. The APK was built, not started.
- The whole game was played through by script with export v35 (Normal, 26 Dec): 81 of 81 steps, credits. Impossible: last run on 25 Dec.
- New from the original: enemy dragons, Arokh by himself, his landing, giants throw, ice, shields, blows only where and when they touch, swings by direction and weapon speed, hit sounds by material.
- Owner's answers built: Easy, Normal, Hard by the original's rule (health 75%, 100%, 128%) and Impossible (190%), asked at New Game; kickboxing guard with empty hands; waterfalls and swimming.
- Owner's 61 reports: all answered; open: which details of Arokh are missing on the Islands (45); two not seen again (39, 40). List: `PLANS_AND_FIXES`.
- New in it, from the original: scavengers eat, queen's and succubus's attacks, the view along the bow, bleeding, Arokh at caves, bricks that fall one by one. 208 fields our code never names were looked through (guide 4.84).
- Regression set (14 runs) and all 85 cutscenes: the same as before the last changes, no errors.
- Tests: `pipeline/tools/scenecheck/` (`regress.js`, `routes.js`, `onfloor.js`, `hanging.js`, `nerves.js`, `dropped.js`, `wholegame.js`, `strikes.js`, `landing.js`, `scenepops.js`, `treestand.js`, `whoflees.js`, `headless.mjs`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: guide sections 4.38 to 4.84.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`. New developers: `pipeline/START_HERE.md`.
- Export v35: `logic.json` has every rotation (left out before when zero: death zones and passage pieces lay crosswise); the engine mends older exports.
- Contract: optional additions up to export v35 (`breakFloor.pieces`, `objects_no_footing`, material `surface` on models, `weaponHitNotes`) at the end of `ASSET_CONTRACT.md`.
- Edits in `engine/src/render/` were allowed by the owner.
- Not tested: a real phone, sounds by ear, whole levels by hand. Next: owner's answers in `OWNER_TODOS.md`.
