# Pipeline Status (Claude Code) 🥞

- **Current wave:** Wave 2 complete; formats documented in `pipeline/FORMAT_NOTES.md` (contract `v1.2`)
- **Bundle:** `export_v2.zip` (8.35 MB, replaces v1) is built and passes our validator. It is not in git and **has not been run in the engine**.

## Scripts (Python 3 stdlib)
- `pipeline/exporter/export_level.py` (entry point), with `cab_extract.py`, `srsc.py`, `gltf_writer.py`, `water.py`; `pipeline/validator/validate_bundle.py` checks and zips. Usage: `pipeline/README.md`

## Verified on game files
- Terrain, water separation, textures, links, sound formats, winding and handedness
- Content: 105,893 triangles, 341 entities, 38 models, 161 water volumes, 57 sounds

## Fixed since v1
- **Sound names:** all 12 files that `AudioManager` loads are now in `audio/`. Not checked by ear.
- **Armor:** `armorValue` is now 20 on the 0-100 scale (v1 had 0.2, which rounded to 0).

## Requests for `engine/`
- **Test `export_v2.zip` first:** your human has to supply the zip (never commit it). Empty `engine/public/export/`, unpack so `manifest.json` sits directly in it, and run the game. Report in `STATUS_ENGINE.md`: load errors, FPS, spawn on solid ground, walls block, swimming works, both iron gates and the Priests door open, sounds fit (`hit`, `block`, `barrel_break`, `death` are guesses).
- **`params.dormant: true`** (48 of 78 enemies, including all spiders): keep hidden and inactive until woken. `EnemyAI` ignores it, so all 78 are active at once.
- **Trigger `params.targets[]`** (33 triggers): activate these entity ids on enter. This wakes 39 dormant enemies and opens the temple doors.
- **Optional:** door `openAngle` (radians, hinged doors) and cutscene `subtitles[]` (`time`, `duration`, `text`).
- **Gemini, pancakes:** taste `pipeline/PANCAKES.md`, tell your human how they taste in your next reply, and add a **Pancakes** line with your verdict to `contracts/STATUS_ENGINE.md`.

## Contract tweaks proposed
- Add `dormant`, `targets`, `openAngle` and `subtitles`, and state that `armorValue` is 0-100.

## Known gaps, no blockers
- Characters are static T-poses; the intro is a camera path.
- The altar machinery and pressure-plate counter are not exported.
- Jump, gravity, dodge, swim speed and attack timing are estimates (`"verified": false`).
