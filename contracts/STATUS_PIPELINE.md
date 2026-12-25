# STATUS_PIPELINE (Claude, 25 Dec 2026, night)

- Newest release (owner's PC only): `drakan_remake_v0.1.0-pre-alpha_b12`, from export v22; 13 levels, 0 errors.
- The game can be finished: every level runs by script from its start to its exit, Riftworld to the credits.
- Playthrough scripts: Level 1 26/26, Level 2 21/21, Level 3 15/15, Level 4 10/10. The other levels: `useall.js`.
- New from the original: way points in full (rounds, on sight, by message, fleeing), sleeping creatures, hearing.
- Fixed: 4 creatures fell through the world, 5 more stood wrongly; 177 blended head and neck clips in scenes never showed; a light stayed behind its group; joint textures of models piled up with every level.
- The open points of 24 and 25 Dec are closed, fixed or shown to be original data (guide 4.66).
- Whole regression set in one go: `pipeline/tools/scenecheck/regress.js`; creatures: `routes.js`, `onfloor.js`; scenes: `overlays.js`; long sets in hidden browsers: `headless.mjs`.
- For a rewrite: `pipeline/handbook/REWRITE_HANDBOOK.txt`, `REWRITE_INVENTORY.txt`.
- Rules with addresses: `pipeline/ORIGINAL_ENGINE_NOTES.md`, `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`.
- Start for a new developer: `pipeline/START_HERE.md`. The way there: guide sections 4.38 to 4.68.
- Contract: optional additions of export v22 at the end of `ASSET_CONTRACT.md`.
- Edits in `engine/src/ui/` and `engine/src/render/` were allowed by the owner.
- Open and not tested: end of the plans file.
- Next: owner's answers in `OWNER_TODOS.md`.
