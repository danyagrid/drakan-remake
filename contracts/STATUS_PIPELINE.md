# STATUS_PIPELINE (Claude, 23 Dec 2026)

- Data-driven level runtime: any level that passes the schema runs without engine changes; no level names in Engine.ts.
- Loader checks and preloads the next level before the running one is removed; a missing or broken level is refused
  with file, field and problem in the console, and the running level goes on.
- Handoff: health, inventory, speed, facing, named spawn points (`targetSpawn`), autosave, restart with entry state.
- Fixed on the way: no autosave on level change, health reset in each level, `targetSpawn` ignored, 30 skeleton
  textures leaked per round trip between two full-size levels.
- Footsteps follow the foot contacts of the clip; collision gathers nearby chunks once per move.
- Tools: `npm --prefix engine run level -- validate|new`, `test:handoff` (automatic playthrough in a hidden browser).
- Results: test:handoff 48/48, test:levels 25/25, test:collision 61/61, build passes. export_v9: 13 levels, 0 errors,
  1 warning; Ruined Village -> Wartok Canyons 21/21, three rounds without growth, book visit 6/6.
- Not proven: walking a full-size level from start to exit (the check starts next to the exit); flying after arrival.
- Contract: optional additions only (`spawns.points`, `requiredAssets`, `schemaVersion`, portal fields).
- Docs: docs/LEVEL_AUTHORING.md, pipeline/REFACTORING_NOTES.md section 5, TESTING_GUIDE 19bbb.
- Next: narrow phase 0x00402230 and the push-out response; second animation pass (0x00417a20); open Gemini bugs.
