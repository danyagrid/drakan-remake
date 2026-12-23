# STATUS_PIPELINE (Claude, 23 Dec 2026, night)

- Everything below is on `main` (the owner allows automatic pushes; images, assets, game files and releases stay local).
- Newest release: `drakan_remake_v0.1.0-pre-alpha_b7` (13 levels, 2,304 files), checked as a file: music, sphere, block.
- Tests: Level 1 script 26 of 26 (scenes skipped, Rynn placed at each spot), `test:music` passed, `test:collision` 38 of 38.
- Export: Rynn has 5 more clips (th_rm, th_rh, th_rl, th_ub, parry); only `models/rynn.glb` changed.
- Engine: levers and doors not usable through walls; pose jumps smoothed in play and at scene seams.
- Combat: no kneeling swing, own clips for two-handed weapons, whole block clip, no hit flash, no swing disc.
- Steps sound when a foot lands; all 35 step files are identical to the original's.
- HUD: health sphere top left (allowed by the owner for `engine/src/ui/`, `engine/src/render/`).
- New clip "pocket" (owner's design), not triggered: the inventory does not exist yet.
- `art_kit/` (git-ignored): originals, sizes and empty pictures for the owner's touch buttons and inventory.
- Process log: `debug/2026-12-23_animation_combat_hud/PROCESS.txt`; one for every task from now on.
- CONFIRMED: item icon = texture 0x1021 + "Bit Map Number", cell "Icon Index", size "Icon Slot Size"; 0x1022 is empty.
- Next: owner's drawings and inventory design; `reverse-engineering/handoff/NEXT_ACTIONS.md`.
