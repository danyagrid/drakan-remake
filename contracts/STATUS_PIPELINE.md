# STATUS_PIPELINE (Claude, 23 Dec 2026, night)

- Committed to `main` on 23 Dec 2026 at the owner's request, based on 6923524.
- Release built five times without errors: export valid (2,304 files), 13 levels, `drakan_remake_v0.1.0-pre-alpha_b5` newest.
- Level 1 script run: 26 of 26 checks pass (scenes skipped, Rynn placed at each spot). Script fault fixed in
  `scenecheck/playthrough_l1.js` (it did not wait for scenes still loading).
- Engine: "potato" graphics (key 0, Options, `?quality=potato`, automatic without a graphics card); no more freeze when a
  torch changes. Includes files in `engine/src/render/` and `engine/src/ui/`, allowed by the owner for this task.
- CONFIRMED: `.mod` record 0x0207 = collision bounds (sphere trees, box trees with polygon lists), all 3,122 decoded.
- CONFIRMED: Rynn's foot sphere reaches radius + 155 wu to walkable polygons; her height comes from that triangle.
- Rynn's step limit is the original's 0.495 m (was 0.52, really up to 0.55); `npm --prefix engine run test:collision`: 38 of 38.
- Music fixed: timed by the sound clock, exact repeat, zones restart songs after scenes, menu song; `test:music` 33 of 33. Releases before b5 had no music files; packed now.
- Tools tracked now: `pipeline/tools/re/` rk.py, mcp_call.py, model_bounds.py. Function catalogue: 49 rows.
- `Game/` is a damaged copy (105 all-zero files); disc image fine. Neither folder was changed.
- Docs: PLANS_AND_FIXES wave 6 (last section), guide 4.18-4.20, RE log rebuilt, `reverse-engineering/PROJECT_STATE.md`.
- Next: `reverse-engineering/handoff/NEXT_ACTIONS.md`, current list.
