# STATUS_PIPELINE (Claude, 25 Dec 2026, late night)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b15`, from export v24; 13 levels, 0 errors; tested from file://.
- The game can be finished: every level runs by script from its start to its exit, Riftworld to the credits.
- New from the original: creatures drop their weapon with a lost limb or at death; orcs hide behind big things; creatures walk through things where their way point says so; Rynn cannot take creatures' own clubs and axes; weapons show the original's names.
- Fixed: items out of barrels and bodies were gone after loading a saved game; four creatures that never arrived do now.
- Open: nothing known that can be done here.
- Regression set, levels 2 to 4, levers, traps, endurance runs, way points: nothing new.
- Tests: `pipeline/tools/scenecheck/` (`regress.js`, `routes.js`, `onfloor.js`, `hanging.js`, `nerves.js`, `dropped.js`, `headless.mjs`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: guide sections 4.38 to 4.72.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`. New developers: `pipeline/START_HERE.md`.
- Contract: optional additions of export v24 (`covers`, `coverVolume`, `takeable`) at the end of `ASSET_CONTRACT.md`.
- Edits in `engine/src/render/` were allowed by the owner.
- Not tested: a real phone, sounds by ear, whole levels by hand. Next: owner's answers in `OWNER_TODOS.md`.
