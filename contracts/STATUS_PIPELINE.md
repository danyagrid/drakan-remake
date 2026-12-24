# STATUS_PIPELINE (Claude, 24 Dec 2026)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b8`, from export v16; 13 levels.
- Original scripts rebuilt: exits, effects, sky, fog, ropes, ships, birds, turrets, items, enemy powers, dragons, Navaros, credits.
- Rynn's missing moves (`modes/onfoot/Moves.ts`), Arokh's clips and breath powers; keys configurable under Options.
- Playthrough scripts: Level 1 26/26, Level 2 21/21, Level 3 15/15; real exits tested up to Riftworld.
- Hazards with a Rynn who can be hurt: traps, deadly zones, shooters, boulders. Level 1's currents can carry her to her death.
- Fixed: "hidden" was read as "switched off" (deadly zones, flames); currents and sound zones turned the wrong way.
- New: boulders and snowballs bounce, lose health and break by the original's rule (dragon.rfl 0x10021640, 0x10046080).
- Packer follows class references: 207 effect models would have been missing from the release.
- Rules with addresses: `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`; the way there: `debug/2026-12-23_original_scripts/PROCESS.txt`.
- New tests in `pipeline/tools/scenecheck/`; testing guide rules 19hhh to 19kkk.
- `save_screenshots.py`, `save_messages.py`, `save_outputs.py` run after every task; pictures and outputs stay local.
- Edits in `engine/src/ui/` and `engine/src/render/` were allowed by the owner.
- Contract: `hidden` in `logic.json` means "not drawn", not "off".
- Not tested in play: list in PROCESS.txt. Not built: phone buttons for new actions, heavy-hit chance, a few small visuals.
- Next: owner's answers in `OWNER_TODOS.md`, drawings, inventory.
