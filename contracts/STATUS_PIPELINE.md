# STATUS_PIPELINE (Claude, 27 Dec 2026)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b18` from export v40. Release b18 opened from file:// (release_sound.mjs): menu, music, difficulty, first scene, Wartok Canyons, no errors. Whole-game run still to do. The APK was built, not started.
- Fixed after b18, NOT in a release yet (guide 4.98): crouched and rolling body as low as in the original (way out of the spiders' cave), bow and arms seen in the view along the bow, no slide after landing, rain and snow only under open sky (export v41, optional `open`). The globe's pictures are painted on canvases now (stayed away in the owner's Firefox; not reproduced, waits for the owner's look).
- New in b17 (guide 4.96): bow held drawn, Arokh solid and square to slopes, song and noise in saves, sounds of the surroundings rebuilt (`placed.js`), no false shine, no drifting, creatures get up before they act.
- New from the original: enemy dragons, Arokh by himself, his landing, giants throw, ice, shields, blows only where and when they touch, swings by direction and weapon speed, hit sounds by material.
- Owner's answers built: Easy, Normal, Hard by the original's rule (health 75%, 100%, 128%) and Impossible (190%), asked at New Game; kickboxing guard with empty hands; waterfalls and swimming.
- Owner's reports: all answered (newest five: `PLANS_AND_FIXES`, seventh round, in b18); not seen again: 39, 40, Rynn not falling at death.
- Every estimate and every unused field held against the original's code (guide 4.88, 4.89): swimming, Arokh's flight, ducking, ladders, rocks, pace of creatures, turrets. Creatures' shots hurt each other, dragons fight back, broken floors stay. What stays ours: `PLANS_AND_FIXES`.
- New in it (export v37): water and lava flow as in the original; her blade itself decides whom it hits; jump, falling, air, globe, flame by the original's rules; scenes at 21:9 and 165 Hz; Volcano after its scene.
- New in it, from the original: scavengers eat, queen's and succubus's attacks, the view along the bow, bleeding, Arokh at caves, bricks that fall one by one. 208 fields our code never names were looked through (guide 4.84).
- Regression: each fault has a check that fails on b17 and passes now (random play in rooms: the cellar, Alwarren and Grotto 0 on the build with the guard; the other levels were 0 on the build just before it). THE WHOLE-GAME RUN (reg_fin9, 183 runs) IS STILL TO DO: the owner stopped the tests to get the release first
- Tests: `pipeline/tools/scenecheck/` (`regress.js`, `routes.js`, `onfloor.js`, `hanging.js`, `nerves.js`, `dropped.js`, `wholegame.js`, `strikes.js`, `landing.js`, `scenepops.js`, `scenelifts.js`, `blasts.js`, `treestand.js`, `whoflees.js`, `headless.mjs`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: guide sections 4.38 to 4.97.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`. New developers: `pipeline/START_HERE.md`.
- Export v35: `logic.json` has every rotation (left out before when zero: death zones and passage pieces lay crosswise); the engine mends older exports.
- Contract: optional additions up to export v41 (`layers[].open`, `extras.flow`, a light's `pulse`, `rotation` and `scale` of sound objects) at the end of `ASSET_CONTRACT.md`.
- New in it: traps, falling trees, pace, heads, blasts, detours, Arokh's landing (guide 4.92, `settled.js`); shots, panic, push blocks (4.93, `shots.js`); burning wood and limbs, thrown axe, what blasts throw, walking up to things, creatures' distance and steep land (4.94, `loose.js`); planned ways of creatures, fire on Rynn, rocks, take-off (4.95, `lastopen.js`). More: end of `PLANS_AND_FIXES`.
- Edits in `engine/src/render/` were allowed by the owner.
- Not tested: a real phone, sounds by ear, whole levels by hand. Owner to decide: echo in caves (the original had it on EAX cards). Next: owner's answers in `OWNER_TODOS.md`.
