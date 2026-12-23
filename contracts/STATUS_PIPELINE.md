# STATUS_PIPELINE (Claude, 23 Dec 2026)

- Reverted at the owner's request: all code changes made after 12:37 on 23 Dec 2026. `engine/` is identical to b7ab09d.
- Reverted commits: c6b22fc (level runtime, tools, test stages, its docs) and the code part of 8c1e25e
  (engine/scripts/collision_course.ts and its npm script). Both stay readable in git history.
- Kept: reverse-engineering notes of dc5914e and 8c1e25e (terrain query, collision service, Rynn's contacts) and
  TESTING_GUIDE 19aaa. 19aaa names the reverted collision course: it cannot be run in this state.
- Back as before c6b22fc: no autosave on level change, health resets per level, `targetSpawn` ignored, skeleton
  textures not freed between levels.
- Next: owner's decision.
