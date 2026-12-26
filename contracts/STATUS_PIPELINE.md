# STATUS_PIPELINE (Claude, 26 Dec 2026)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b16`, built anew in the evening of 26 Dec from export v37, with everything below. Opened from file://: menu, music, difficulty, first scene, Wartok Canyons, no errors. The APK was built, not started. The one before is `superseded_26dec_night_b16` in the archive on E:. Older ones: `E:/drakan-remake-archive`.
- The whole game was played through by script with export v37 (Normal, 26 Dec): 81 of 81 steps, credits. Impossible: last run on 25 Dec.
- New from the original: enemy dragons, Arokh by himself, his landing, giants throw, ice, shields, blows only where and when they touch, swings by direction and weapon speed, hit sounds by material.
- Owner's answers built: Easy, Normal, Hard by the original's rule (health 75%, 100%, 128%) and Impossible (190%), asked at New Game; kickboxing guard with empty hands; waterfalls and swimming.
- Owner's 78 reports: all answered; open: which details of Arokh are missing on the Islands (45); two not seen again (39, 40). List: `PLANS_AND_FIXES`.
- Every estimate and every unused field held against the original's code (guide 4.88, 4.89): swimming, Arokh's flight, ducking, ladders, rocks, pace of creatures, turrets. Creatures' shots hurt each other, dragons fight back, broken floors stay. What stays ours: `PLANS_AND_FIXES`.
- New in it (export v37): water and lava flow as in the original; her blade itself decides whom it hits; jump, falling, air, globe, flame by the original's rules; scenes at 21:9 and 165 Hz; Volcano after its scene.
- New in it, from the original: scavengers eat, queen's and succubus's attacks, the view along the bow, bleeding, Arokh at caves, bricks that fall one by one. 208 fields our code never names were looked through (guide 4.84).
- Regression: 146 runs on the final build, no page errors, no failed check; whole game (Normal, by script) 81 of 81 steps with credits; ways round a wall 120 of 120 (before: 118; the check now counts a hit past the edge as arrived).
- Tests: `pipeline/tools/scenecheck/` (`regress.js`, `routes.js`, `onfloor.js`, `hanging.js`, `nerves.js`, `dropped.js`, `wholegame.js`, `strikes.js`, `landing.js`, `scenepops.js`, `scenelifts.js`, `blasts.js`, `treestand.js`, `whoflees.js`, `headless.mjs`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: guide sections 4.38 to 4.95.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`. New developers: `pipeline/START_HERE.md`.
- Export v35: `logic.json` has every rotation (left out before when zero: death zones and passage pieces lay crosswise); the engine mends older exports.
- Contract: optional additions up to export v37 (`extras.flow` for water and lava, objects moved by scenes are entities) at the end of `ASSET_CONTRACT.md`.
- New in it: traps, falling trees, pace, heads, blasts, detours, Arokh's landing (guide 4.92, `settled.js`); shots, panic, push blocks (4.93, `shots.js`); burning wood and limbs, thrown axe, what blasts throw, walking up to things, creatures' distance and steep land (4.94, `loose.js`); planned ways of creatures, fire on Rynn, rocks, take-off (4.95, `lastopen.js`). Open: whether bricks of a blast hurt. More: end of `PLANS_AND_FIXES`.
- Edits in `engine/src/render/` were allowed by the owner.
- Not tested: a real phone, sounds by ear, whole levels by hand. Next: owner's answers in `OWNER_TODOS.md`.
