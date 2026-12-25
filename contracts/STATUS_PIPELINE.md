# STATUS_PIPELINE (Claude, 25 Dec 2026)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b10`, from export v19; 13 levels, 0 errors.
- The game can be finished: every level runs by script from its start to its exit, Riftworld to the credits.
- Playthrough scripts: Level 1 26/26, Level 2 21/21, Level 3 15/15, Level 4 10/10. The other levels: `useall.js`.
- Blockers fixed: keys with own lock codes, pressure plates, Bell Hammer, grouped objects, Delon, counters.
- Light per surface, baked by the exporter (`_LIGHT`), from the right side.
- Heavy hits, wear of weapons and armour, goblin hops, blade blur, spell ribbons, blood pools, swimming, flame energy.
- Doors bear spamming; pieces of boxes roll and rest; scenes: no hop, no repeated clips, no sinking sailors.
- Scenes without a camera run while the game goes on.
- Optional, off by default: death and return (`gameplay/SoulReturn.ts`).
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`.
- Start for a new developer: `pipeline/START_HERE.md`. The way there: `debug/2026-12-25_to_the_end/PROCESS.txt`.
- Contract: optional additions of 24 and 25 Dec 2026 at the end of `ASSET_CONTRACT.md`.
- Edits in `engine/src/ui/` and `engine/src/render/` were allowed by the owner.
- Not tested and open: end of the plans file.
- Next: owner's answers in `OWNER_TODOS.md`, drawings, inventory.
