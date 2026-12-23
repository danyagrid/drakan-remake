# Levels: format, authoring, checks

The engine holds no level content. Everything a level contains is read from a **bundle**, a folder of files, and any
level that passes the checks below runs without engine changes. All commands run in `engine/` (Node 23.6 or newer).

## 1. Quick start

```bash
npm run level -- new public/bundles/my_levels stage_b                      # empty valid stage
npm run level -- new public/bundles/my_levels stage_a --exit-to stage_b    # and one with an exit to it
npm run level -- validate public/bundles/my_levels
node scripts/play_check.ts --bundle my_levels --stages stage_a,stage_b     # plays a -> b by itself
npm run dev                                                                # then open /?bundle=my_levels
```

`new` writes a flat 40 x 40 m floor to replace with your geometry. It never overwrites a stage.

URL options: `bundle=<folder in public/bundles>`, `level=<stage id>`. Without `level` the game starts at the menu.
A bundle has saved games of its own; it never touches those of the main game or of another bundle.

## 2. Folder structure

```text
public/bundles/<bundle>/
  manifest.json                 required: contractVersion, exportVersion, defaultLevel, levels, fallbacks, stats, files
  levels/<stage id>/level.json  required, one per id in manifest.levels
  levels/<stage id>/*.glb       geometry named by the level's chunks
  models/*.glb                  optional: models named by entities
  balance.json, fx/fx.json, audio/*   optional: tuning, footstep sounds, sounds
```

`manifest.levels` lists the stages that exist: an exit to any other id is an error. Paths are relative to the bundle,
lowercase ASCII, with `/`. Folders in `public/bundles/` other than `stage_test` should stay out of git if they hold
content that is not yours to publish.

## 3. Coordinates

- glTF: right-handed, **+Y up, 1 unit = 1 m**, angles in radians.
- `rotationY` 0 faces **-Z**; a positive angle turns left. Facing is `(-sin r, 0, -cos r)`: `PI / 2` faces -X.
- Spawn positions are at the **feet**. The player is a capsule 0.7 m wide and 1.65 m tall.
- She walks up steps of at most 0.52 m; higher edges are walls. Slopes steeper than the walkable limit slide.
  (0.52 m is our estimate; the original's step limit is not known yet.)

## 4. `level.json`

The schema is [`engine/src/level/level.schema.json`](../engine/src/level/level.schema.json), with a description for
each field. The engine and the command line tool both check against it. Point your editor to it for completion.

| Field | | Meaning |
| --- | --- | --- |
| `schemaVersion` | | 1 |
| `id` | required | same as the folder name; a-z, 0-9, `_` |
| `displayName` | required | title on the loading screen |
| `modesAllowed` | required | `["on_foot"]`, `["flight"]` or both |
| `lighting` | required | `timeOfDay` (`day`/`night`), `ambientColor`, `fogColor`, `fogNear`, `fogFar` |
| `chunks[]` | required | geometry: `id`, `mesh` (GLB), `collision` (is it solid), `bounds` `[[min],[max]]` |
| `spawns.player` | required | default spawn: `position`, `rotationY` |
| `spawns.points` | | named arrival points: `{ "<name>": { position, rotationY } }` |
| `waterVolumes[]` | required | may be empty |
| `entities[]` | required | objects, pickups, enemies, doors, triggers, exits; may be empty |
| `requiredAssets[]` | | files without which the stage is refused |

More optional fields (intro scenes, gravity, ladders, enemy and trigger parameters) are in
[`contracts/ASSET_CONTRACT.md`](../contracts/ASSET_CONTRACT.md), section 4.

**Geometry.** `collision: true` makes the drawn triangles solid; `false` is for scenery without contact. A mesh whose
name starts with `terrain_invisible` is solid but not drawn. A material's `extras.surface` (for example `"stone"`)
names the surface; `fx/fx.json` maps it to sounds: `{ "surfaces": { "stone": { "rynnFootsteps": ["audio/a.wav"] } } }`.
`bounds` must enclose the geometry: objects outside a chunk's bounds do not collide with it.

**Entities.** Each has `id` (unique in the stage), `type`, `position`, `rotation`, `scale`, `model` (GLB or `null` for
a plain placeholder) and `params`. The common ones:

| Type | `params` |
| --- | --- |
| `prop_static` | `collidable: true` makes it solid |
| `pickup_weapon`, `pickup_potion`, `pickup_key` | `weaponId`; `healAmount`; `keyId`, `label` |
| `door` | `locked`, `requiresKey`, `openOffset` (slides) or `openAngle` (turns) |
| `trigger` | `box` or `radius`; `once` (default true); `targets`: entities it wakes or opens |
| `zone_portal` | an exit, see below |

## 5. Linking Stage 1 to Stage 2

An exit is two entities: a `trigger` (where she walks) and a `zone_portal` (where it leads).

```json
{ "id": "exit_trigger", "type": "trigger", "position": [0, 0, -58], "rotation": [0, 0, 0], "scale": [1, 1, 1], "model": null,
  "params": { "event": "exit", "once": false,
              "box": { "center": [0, 1, -58], "half": [4, 2, 0.5], "axes": [[1, 0], [0, 1]] } } },
{ "id": "exit", "type": "zone_portal", "position": [0, 0, -58], "rotation": [0, 0, 0], "scale": [1, 1, 1], "model": null,
  "params": { "targetLevel": "stage_2", "targetSpawn": "entry", "triggeredBy": ["exit_trigger"], "keepVelocity": true } }
```

`half` is half the box's size; `axes` are its own x and z directions in the world (turn them to turn the box).
Use `once: false`, or the exit works only the first time.

| Portal field | Effect |
| --- | --- |
| `targetLevel` | the next stage's id |
| `targetSpawn` | `"player"`, or a name in the target's `spawns.points` |
| `triggeredBy` | the triggers that take this exit |
| `keepVelocity` | arrives at the spawn still moving at the same speed, turned to the spawn's facing |
| `keepPosition` | arrives at the same place relative to the exit, same speed and view. The target needs a portal back to this stage that also has `keepPosition`: its position and rotation are the other side of the doorway. With `triggeredBy: []` that portal only marks the arrival |
| `keepState` | this stage is remembered as she left it and found so on return |

Handed over on every exit: health, inventory and equipped items. The game autosaves in the new stage. Restarting it
gives back what she arrived with.

**What happens at an exit.** The next stage is read, checked and its geometry loaded while the current one still
runs. Only then is the current stage removed (collision, entities, triggers, enemies, models, GPU memory), the new one
built and the player placed. If the check fails, nothing is removed: the player stays in the current stage, a message
appears, and the console names the file, the field and the problem:

```text
[Level] levels/stage_2/level.json: error: spawns: is missing
```

## 6. Checking

`npm run level -- validate <bundle folder | level.json> [--json]` exits with 1 when it finds an error.

- **Errors:** missing or malformed files, missing or wrongly typed fields, unknown entity types, ids used twice, exits
  to unknown stages, spawn points or triggers, missing or unreadable geometry and required assets, spawns outside the
  geometry, inside a wall or without ground.
- **Warnings:** spawns high above the ground, bounds smaller than the geometry, exits nothing leads to.

`node scripts/play_check.ts --bundle <name>` (or `--dir <any folder>`) `[--stages a,b] [--show]` starts the engine in
a hidden browser with a throw-away profile and plays the pair by real key and mouse input. It needs Firefox, Chrome,
Edge or Chromium (`--browser <path>` if it finds none). For large stages run `--part handoff` and `--part rounds` at
the same time. `--part visit` is for a second stage that only plays a scene and leads back by itself (`afterIntro`).

Without further setup it checks ground, running, jumping, the exit, the handoff and the way back; the player is
placed next to the exit. To have it play through the stage, add `check.json` to the bundle, one list of steps per
stage (an example is in `public/bundles/stage_test/`):

| Step | Checks |
| --- | --- |
| `{ "to": [x, z], "y": 0.9 }` | she can run there in a straight line; height of her feet. Also `landed`, `airborneMax`, `surface` (footstep heard) |
| `{ "blocked": [x, z] }` | something solid stops her |
| `{ "use": "<entity id>" }` | goes there and presses E |
| `{ "jump": true }`, `{ "hp": 63 }` | jumps and lands; sets health |

`name` puts a step in the report.

## 7. Test plan

`public/bundles/stage_test/` holds two plain test stages, written by `scripts/make_test_stages.ts`.

| Command | Proves | Time |
| --- | --- | --- |
| `npm run test:handoff` | Stage 1 -> Stage 2 -> Stage 1 in the real engine (48 checks): steps, ramps, 2 m drop, jump, contact, pickups, locked door, footsteps; health, inventory, place, facing and speed across the exit; clean teardown; autosave, restart, save and load; four kinds of broken next stage; no growth over repeated visits | 30 s |
| `npm run test:levels` | the validator reports each of 23 faults, and accepts new stages | 2 s |
| `npm run test:collision` | movement and collision at 60 Hz, 30 Hz and uneven frames | 5 s |
| `npm run build` | types and bundle | |

By hand, once per new pair: `/?bundle=<name>&level=<first stage>`, walk the whole stage and take the exit. The scripts
cannot judge how it looks or feels.
