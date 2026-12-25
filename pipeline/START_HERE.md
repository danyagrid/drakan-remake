# Start here

For a developer or an AI who takes over this project without having seen it before.

## What this is

A remake of the game Drakan: Order of the Flame for the browser, PC and Android. An exporter in Python reads the original game files (you need your own copy) and
writes models, levels, sounds and scripts. An engine in TypeScript (three.js, Vite) plays them. Nothing of the original game is in this repository.

## First hour

1. Read `SAFEGUARDS.md`, then `README.md` in this folder: how to export, check, start and release.
2. Start the game locally (`README.md`, quick start) and open `http://localhost:5191/?level=ruined_village&cheats`. Every level can be loaded this way.
3. Read `../contracts/STATUS_PIPELINE.md` (where we are) and the last section of `PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md` (what is open).

## Where the knowledge is

| Question | File |
|---|---|
| How does the original do it? Rules with addresses | `ORIGINAL_ENGINE_NOTES.md`, `ORIGINAL_SCRIPTS_REFERENCE.md` |
| What do the files look like inside? | `FORMAT_NOTES.md`, `../contracts/RECON.md` |
| How was it found out, in order, with dead ends? | `handbook/REVERSE_ENGINEERING_GUIDE_CHRONOLOGICAL.txt`, then `../debug/*/PROCESS.txt` |
| What does the exporter write for the engine? | `../contracts/ASSET_CONTRACT.md` |
| Where do we differ from the original on purpose? | `CREATIVE_ADDITIONS.md` |
| How is it tested? | `handbook/TESTING_GUIDE.txt`, `tools/scenecheck/README.md` |
| What does the owner still have to decide? | `../OWNER_TODOS.md` |

## Where the code is

| Part | Place |
|---|---|
| Reading the game files | `exporter/srsc.py` (containers), `scene.py` (level objects), `characters.py`, `effects.py`, `sequences.py`, `light.py` |
| A level's scripts: triggers, movers, counters, plates, ropes, groups | `engine/src/world/LevelLogicSystem.ts` |
| Rynn, Arokh | `engine/src/modes/onfoot/`, `engine/src/modes/flight/` |
| Fights, enemies, their special powers, last boss | `engine/src/gameplay/` (`CombatSystem`, `EnemyAI`, `EnemyPowers`, `Navaros`) |
| Scenes | `engine/src/cutscene/` |
| Everything wired together, saves | `engine/src/core/Engine.ts` |

## Rules that saved us most often

- The owner decides the design. Follow the original unless `CREATIVE_ADDITIONS.md` says otherwise, and never guess what the original does: look it up or mark it as an estimate.
- Images, game files and releases stay on the owner's PC. Code and texts go to GitHub.
- Every rule found goes into the two reference files at once; every bug the owner finds gets a check of its own.
- After a change to the logic run `useall.js` in every level: many faults show only far from the place that was changed.
