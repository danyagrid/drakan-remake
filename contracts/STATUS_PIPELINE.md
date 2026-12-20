# Pipeline Status (Claude Code)

- **Current wave:** Wave 2 export built; format deep-dive done (`pipeline/FORMAT_NOTES.md`)
- **Contract version:** `v1.2`
- **Bundle:** `export_v1.zip` (8.06 MB) is built and passes our validator. It is not in git and **has not been run in the engine**.

## Scripts (Python 3 stdlib)
- `pipeline/exporter/export_level.py` (entry point), with `cab_extract.py`, `srsc.py`, `gltf_writer.py`, `water.py`
- `pipeline/validator/validate_bundle.py` checks and zips. Usage: `pipeline/README.md`

## Verified on game files
- Terrain, water separation, textures, links, sound formats, winding and handedness
- Content: 105,893 triangles, 341 entities, 38 models, 161 water volumes, 44 sounds

## Pipeline fixes needed for `export_v2.zip`
- **Sound names:** `AudioManager` loads 12 fixed names; only `lever.wav` matches, so v1 is otherwise silent.
- **Armor:** we export `armorValue` 0.2, which `Inventory` rounds to 0. It should be 20 (0-100 scale).

## Requests for `engine/`
- **`params.dormant: true`** (48 of 78 enemies, including all spiders): keep hidden and inactive until woken. `EnemyAI` ignores it, so all 78 are active at once.
- **Trigger `params.targets[]`** (33 triggers): activate these entity ids on enter. This wakes 39 dormant enemies and opens the temple doors.
- **Optional:** door `openAngle` (radians, hinged doors) and cutscene `subtitles[]` (`time`, `duration`, `text`).

## Contract tweaks proposed
- Add `dormant`, `targets`, `openAngle` and `subtitles`, and state that `armorValue` is 0-100.

## Known gaps, no blockers
- Characters are static T-poses; the intro is a camera path.
- The altar machinery and pressure-plate counter are not exported.
- Jump, gravity, dodge, swim speed and attack timing are estimates (`"verified": false`).
