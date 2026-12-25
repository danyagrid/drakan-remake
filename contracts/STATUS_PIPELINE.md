# STATUS_PIPELINE (Claude, 25 Dec 2026, late night)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b13`, from export v23; 13 levels, 0 errors; tested from file://.
- The game can be finished: every level runs by script from its start to its exit, Riftworld to the credits.
- New from the original: 16 spiders hang from ceilings and drop on a thread; orcs and trolls cower or run, also from dragon breath; creatures turn on whoever struck them; cries when burning or losing a limb.
- Fixed: creatures slid off steep ground on their rounds (`ebon_knight_11`, Volcano, fell 11 m).
- Open: hiding behind things, dropping the weapon with a lost limb, `wartok_plate_07` between its barrels.
- Regression set, levels 2 to 4, levers, traps, endurance runs, way points: nothing new.
- Tests: `pipeline/tools/scenecheck/` (`regress.js`, `routes.js`, `onfloor.js`, `hanging.js`, `nerves.js`, `headless.mjs`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: guide sections 4.38 to 4.71.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`. New developers: `pipeline/START_HERE.md`.
- Contract: optional additions of export v23 (`hangsFrom`, `web`) at the end of `ASSET_CONTRACT.md`.
- Edits in `engine/src/render/` were allowed by the owner.
- Not tested: a real phone, sounds by ear, whole levels by hand. Next: owner's answers in `OWNER_TODOS.md`.
