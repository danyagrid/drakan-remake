# Asset Contract (Version 1.3)

This document defines the strict interface between `pipeline/` (offline exporter) and `engine/` (browser runtime). Neither side may assume internal details of the other beyond what is specified here.

> **v1.3 (December 2026)** documents the additive fields agreed between the pipeline and the engine (`C-004`, `G-001`; see git history): optional files (`world_visual.glb`, `logic.json`, `atmosphere.json`, `cutscenes/`, `menu/`, `music/`, `fx/`), `intro.scene` and scene `next`, `extras.ladders`, and the entity params `dormant`, `targets`, `openAngle`, `waypoints`, `bodyModel`, `armorValue`, `startDead`. Every addition is optional: a v1.2 engine that ignores them still runs a v1.3 bundle.

---

## 1. Universal Rules

- **Coordinate System:** glTF 2.0 right-handed (`+Y` up, `-Z` forward, `+X` right).
- **Scale:** `1 unit = 1 meter`. Agreed Riot Engine conversion constant: `1 LU = 4.0 meters` (Rynn ~1.64 m at 0.41 LU); the exporter converts all positions, model vertices, speeds, and radii from LU to meters using this exact factor.
- **Paths & Filenames:** Strictly lowercase ASCII (`[a-z0-9_/-.]`) with forward slashes (`/`). Never emit backslashes, spaces, or absolute OS paths.
- **Layered Override Resolution:** At runtime, `engine/` resolves every relative asset path in priority order:
  1. `engine/public/overrides/<path>` (HD/PBR meshes, textures, audio upgrades — gitignored)
  2. `engine/public/export/<path>` (extracted original game assets — gitignored)
  3. `engine/public/export-mock/<path>` (minimal mock fallback bundled in repo)
- **Graceful Degradation:** Missing optional `.glb`, `.wav`/`.ogg`, `.webm`, or `cutscene.json` files must not crash the engine; the runtime logs a warning and falls back to placeholders or procedural behavior.

---

## 2. Export Bundle Layout

```text
<bundle-root>/
├── manifest.json
├── balance.json
├── levels/
│   └── <level_id>/
│       ├── level.json
│       ├── world.glb
│       ├── world_visual.glb        (v1.3, optional)
│       ├── logic.json              (v1.3, optional)
│       ├── atmosphere.json         (v1.3, optional)
│       ├── cutscene.json
│       └── cutscenes/<scene>.json  (v1.3, optional)
├── models/
│   └── *.glb
├── audio/
│   ├── *.wav | *.ogg
│   └── original.json               (v1.3, optional)
├── menu/   menu.json + images      (v1.3, optional)
├── music/  index.json + songs      (v1.3, optional)
├── fx/     fx.json + sprite strips (v1.3, optional)
├── classes.json                    (v1.3, optional)
└── video/
    └── *.webm
```

- **`world_visual.glb`** (v1.3): non-collidable geometry (water surfaces, waterfalls). Listed in `chunks[]` with `"collision": false`.
- **`logic.json`** (v1.3): `{ "note", "nodes": [{ "id", "kind", "class", "position", "rotation"?, "hidden"?, "links"?, "fields"?, "entity"?, "mover"? }] }`. Placed objects with behaviour; `hidden: true` = its model is not drawn; it does NOT mean switched off (that is each class's own field, e.g. "Initial State"); `links` are the node ids that receive this node's messages; `fields` override `classes.json`. Kinds include `mover` (`mover: { type: "slide" | "rotate" | ..., loop, pauseForward, pauseBackward, damage, startsOn, slide | rotate: {...} }`), `counter`, `timer`, `detector`, `pressure_plate`, `cutscene_player`, `level_exit`, `waypoint`. `entity` names the `entities[]` id that the node moves.
- **`atmosphere.json`** (v1.3): `sounds`, `lights`, `reverb`, `ambientTransitions`, `currents`, music zones. Positions in meters.
- **`cutscenes/<scene>.json`** (v1.3): original in-engine scenes, see section 7.
- **`menu/`, `music/`, `fx/`, `classes.json`, `audio/original.json`** (v1.3): referenced from `manifest.extras` (section 3).

- `audio/` accepts both `.wav` and `.ogg` (browsers decode PCM `.wav` natively via Web Audio API, removing any `ffmpeg` dependency from the Python stdlib pipeline).

---

## 3. `manifest.json` Schema

```json
{
  "contractVersion": "1.3",
  "exportVersion": 8,
  "defaultLevel": "ruined_village",
  "levels": ["ruined_village"],
  "fallbacks": {
    "animations": "fallback_procedural",
    "cutscenes": "camera_json",
    "audio": "omitted"
  },
  "stats": {
    "<level_id>": {
      "triangles": 0,
      "entities": 0,
      "bboxMin": [0, 0, 0],
      "bboxMax": [0, 0, 0]
    }
  },
  "extras": {
    "classes": "classes.json",
    "music": "music/index.json",
    "menu": "menu/menu.json",
    "fx": "fx/fx.json",
    "sounds": "audio/original.json",
    "itemModels": { "heavy_bow": "models/long_bow.glb" }
  },
  "files": ["balance.json", "levels/<level_id>/level.json"]
}
```

- `contractVersion`: `"1.3"` (runtime remains compatible with `"1.2"` and `"1.1"` bundles; v1.3 only adds optional fields).
- `defaultLevel`: Initial `<level_id>` loaded on boot.
- `levels`: List of available level IDs (must match `levels/<level_id>/`).
- `fallbacks`: Signals runtime fallback strategy when animations or cutscenes are missing.
- `stats`: Per-level export summary for diagnostics and loading UI.
- `fallbacks.audio` (v1.3, optional): `"omitted"` when the bundle was packed without `.wav`/`.ogg` files (for upload size limits). JSON files still name the sounds; the engine plays nothing for them.
- `extras` (v1.3, optional): map of extra JSON documents by key (`classes`, `music`, `menu`, `fx`, `sounds`).
- `files`: Manifest of exported relative paths.

---

## 4. `level.json` Schema

```json
{
  "id": "ruined_village",
  "displayName": "Ruined Village",
  "modesAllowed": ["on_foot"],
  "lighting": {
    "timeOfDay": "night",
    "ambientColor": "#1e2738",
    "fogColor": "#0c111a",
    "fogNear": 18,
    "fogFar": 95
  },
  "intro": {
    "video": "video/intro.webm",
    "cutscene": "levels/ruined_village/cutscene.json",
    "scene": "levels/ruined_village/cutscenes/381_1_1.json"
  },
  "chunks": [
    {
      "id": "main",
      "mesh": "levels/ruined_village/world.glb",
      "collision": true,
      "bounds": [[-500, -100, -500], [500, 500, 500]]
    }
  ],
  "spawns": {
    "player": { "position": [0, 1, 0], "rotationY": 0 },
    "arokh": null
  },
  "waterVolumes": [
    {
      "id": "water_tunnel_01",
      "bounds": [[-6, -3, -24], [6, 0.2, -12]],
      "surfaceY": 0.0
    }
  ],
  "entities": [],
  "extras": {
    "logic": "levels/ruined_village/logic.json",
    "atmosphere": "levels/ruined_village/atmosphere.json",
    "cutscenes": [],
    "ladders": []
  }
}
```

### 4.1 Top-Level Fields
- `id`: Lowercase ASCII level identifier matching directory name.
- `displayName`: Human-readable title shown in UI.
- `modesAllowed`: Array of `"on_foot"` and/or `"flight"`.
- `lighting`:
  - `timeOfDay`: `"night"` or `"day"`.
  - `ambientColor`: Hex string for ambient/hemisphere fill.
  - `fogColor`: Hex string for distance fog.
  - `fogNear` / `fogFar`: Distances in meters.
- `intro`: Optional `{ "video": string | null, "cutscene": string | null, "scene"?: string }`.
  - `scene` (v1.3): the level's original opening scene (`levels/<id>/cutscenes/<scene>.json`). Play it, then follow each scene's `next`. Engines without scene support keep using `cutscene`.
- `chunks[]`: World geometry slices for chunk-ready streaming:
  - `id`, `mesh` (`.glb` path), `collision` (`boolean`), `bounds` (`[[minX,minY,minZ],[maxX,maxY,maxZ]]`).
- `spawns`:
  - `player`: `{ "position": [x, y, z], "rotationY": number }` (radians).
  - `arokh`: Same transform object or `null` when unavailable in the level.
- `waterVolumes[]`: Axis-aligned volumes enabling swimming/diving (required for underwater tunnels in Ruined Village):
  - `id`: Unique string identifier.
  - `bounds`: `[[minX, minY, minZ], [maxX, maxY, maxZ]]`.
  - `surfaceY`: World Y height of the water surface (`number`).
  - Derived by the original's rule (dragon.rfl 0x10054fcb): a point is in water when the nearest non-ceiling,
    non-hole layer above it is a water ("between") layer; no sideways spread (22 Dec 2026).
  - `corners` (optional, one terrain cell): surface heights `[a, b, c, d]` at (minX, minZ), (maxX, minZ), (minX, maxZ),
    (maxX, maxZ); the surface at a point is the cell's triangle there. `surfaceY` is then the highest corner.
  - `diagonal` (with `corners`): `"ad"` (triangles a-c-d, a-d-b) or `"bc"` (a-c-b, b-c-d).
  - `triangles` (with `corners`): bit 1 = first triangle holds water, bit 2 = second (the other is a hole).
  - `unseen` (optional, true): the original never draws this surface (Rift World, Volcano: over the rifts). It counts for swimming, but
    has no look: no surface, no tint under it.
- `extras` (v1.3, optional):
  - `logic`, `atmosphere`: paths of the level's `logic.json` and `atmosphere.json`.
  - `cutscenes`: the scenes of the level (`{ id, file, ... , next? }`).
  - `ladders`: `[{ "bottom": [x,y,z], "height", "width", "normal": [x,0,z] }]` in meters. `bottom` is the middle of the lower edge of an invisible climbable strip; `normal` is horizontal; it can be climbed from either face and reaches about 1 to 1.5 m above the floor at its top.

- `physics` (optional): `{ "gravity": { "value": m/s^2, "verified": true } }`, the level's own gravity (original
  Level Properties "Gravity (wu/s^2)" / 2048 x 4 m: 6000 -> 11.72 in most levels, 4096 -> 8.0 in the intro and the
  book). Without it the engine uses `balance.json` `player.gravity`.
  `flightCeiling` (optional, same form, metres): Level Properties "Flight Ceiling (wu)" / 512, a world height no dragon rider flies over.

### 4.2 Entity Record (`entities[]`)
Each entity has:
- `id`: Unique string within the level.
- `type`: One of the supported entity types below.
- `className`: Original engine class name for traceability (optional/string).
- `position`: `[x, y, z]` in meters.
- `rotation`: `[rx, ry, rz]` Euler radians.
- `scale`: `[sx, sy, sz]`.
- `model`: Relative `.glb` path or `null`.
- `params`: Type-specific key/value object.

#### Supported Entity Types (M1)
| Type | Purpose | Common `params` |
| --- | --- | --- |
| `enemy_spider` | Low-profile melee enemy | `hp`, `aggroRadius`, `patrolRadius`, + enemy params (v1.3) |
| `enemy_scavenger` | Standard humanoid/scavenger melee | `hp`, `aggroRadius`, `patrolRadius`, + enemy params (v1.3) |
| `enemy_wartok` | Heavy melee enemy (mapped from Riot `Orc`, RFL `0x31`; supports friendly fire) | `hp`, `aggroRadius`, `friendlyFire`, `variant` (`"leather" \| "plate"`), + enemy params (v1.3) |
| `pickup_weapon` | Equipable melee/ranged weapon | `weaponId` |
| `pickup_potion` | Restores HP | `healAmount` |
| `pickup_key` | Key item for locked doors/levers | `keyId` |
| `pickup_armor` | Armor upgrade | `armorValue` (0–100), `bodyModel` (v1.3) |
| `pickup_item` | Arrow pack, magic potion or elemental crystal: a counted item | `itemId` (class id in `classes.json`), `itemKind` (`arrows`, `magic_potion`, `crystal`), `label`, `quantity` |
| `lever` | Interactive switch | `targetId`, `requiresKey` |
| `door` | Openable gate/door | `locked`, `requiresKey`, `openOffset`, `openAngle` (v1.3), `keyFrom` |
| `trigger` | Invisible volume/script trigger | `radius`, `event`, `targets` (v1.3), `cutscenes` (v1.3) |
| `prop_static` | Non-interactive decorative mesh | `collidable`, `mover` (v1.3), `breakFloor` (v1.3; optional `pieces`: one model per brick, all in the floor's own space, for floors whose bricks break one by one), optional `hidden` (shown by a visibility toggler), optional `push` (`{ friction, detectOthers }`: a push block Rynn moves by walking into it; original class fields), optional `roll` (`{ friction, elasticity, waitForTrigger, damagePerMps }`: a boulder that rolls downhill once pushed or, with `waitForTrigger`, once a logic message frees it; hurts by speed) |
| `prop_destructible` | Breakable crate/barrel | `hp`, `drops`: `[{ "type", "params", "chance" }]` |
| `light_torch` | Cheap dynamic point light for night visibility | `color`, `intensity`, `distance`, `flicker` |

> **Note (`enemy_wartok`):** Maps from Riot Engine `Orc` classes (RFL `0x31`) using `params.variant: "leather" | "plate"` (`Orc Leather` / `Orc Plate`).

#### Entity params added in v1.3 (all optional)
| Param | On | Meaning |
| --- | --- | --- |
| `dormant` | enemies | `true`: hidden and inactive at start until a trigger lists it in `targets`. |
| `targets` | `trigger` | Entity ids this trigger wakes, opens or starts when it fires. |
| `waypoints` | enemies | Patrol points `[[x,y,z], ...]` in meters; at the end continue at index `loopTo`, or stay if `loopTo` is `null`. Use the ground for the height. |
| `messagePath` | enemies | `{ waypoints, loopTo, run }`: the way it takes when a detector, timer or pickup sends it "Move to WayPoint" (message `7`); `run` true: at its running speed. |
| `holdIgnoringPlayer` | enemies | `true`: stands at its first waypoint without noticing the player until it gets "Move to WayPoint" or is hit. |
| `box` | `trigger` | Detector volume `{ center: [x,y,z], half: [x,y,z], axes: [[x,z],[x,z]] }` in meters: inside when the point is within `half` along each horizontal axis (`axes`: the box's own x and z as world x/z) and the body overlaps its height. Replaces `radius` when present; `radius` stays as the fallback. |
| `message` | `trigger` | The original message the detector sends its `targets` (`0` Off, `1` On, `6` Triggered, `7` Move to WayPoint, ...). |
| `fieldOfViewDeg`, `hearingRadius` | enemies | Senses: view cone in degrees, hearing radius in meters. |
| `fleeBelowHp` | enemies | Below this hp the enemy runs away. |
| `breakOffRadius`, `walkSpeed`, `turnSpeedDeg`, `armorPct` | enemies | Optional, from the class: chase give-up distance (m), patrol walking speed (m/s), fastest turn (deg/s), damage taken reduced by this %. |
| `pathEvents`, `messagePath.events`, `messagePath.ignorePlayer` | enemies | Optional. Scripted waypoints `[{at, message, targets, hold}]`: at waypoint `at` the walker stops `hold` s, then sends `message` to the logic node ids `targets`. `ignorePlayer`: it walks its message path without turning on Rynn. |
| `maxHp` | enemies | Full health; always `> 0`. |
| `startDead` | enemies | `true`: the original places it already dead. Spawn it as a corpse (death pose, no AI, not a target). Its `hp` is `0`. |
| `openAngle` | `door` | Radians to turn around the model origin, which is the hinge (the original's "Opened Rotation Angle" with the "Open Direction" sign). Engines that only slide doors use `openOffset`. |
| `armorValue` | `pickup_armor` | Damage blocked in percent (0–100): Chain Mail 20, Scale 30–35, Banded 40, Plate 60, Dragon Armor 75. |
| `bodyModel` | `pickup_armor` | `.glb` that replaces Rynn's body when worn. |
| `cutscenes` | `trigger` | Scene ids it starts (`levels/<id>/cutscenes/<scene>.json`). |
| `mover` | `prop_static` | Id of the `logic.json` mover node that moves this prop. |
| `afterIntro` | `zone_portal` | `true`: take this exit as soon as the level's `intro.scene` chain ends (a level that is only a scene, such as the book). |

#### Reserved Entity Types (M2+)
| Type | Purpose | Common `params` |
| --- | --- | --- |
| `mount_arokh` | Mountable dragon interaction point | `arokhId`, `hidden`, `initialMode`, `saddleNode`, `jawNode`, `riderOffsetY` (v1.3) |
| `enemy_ballista` | Anti-air/ground siege emplacement (class `0x25`) | `range`, `damage`, `fireRate`, optional `hp`, `detectRadius`, `reload`, `aimSpeed`, `shots`, `fireHeight`, `pitch` `[min, max]` in degrees, `projectile`, `explosion` (class ids), `base` (model), `baseHeight` |
| `enemy_dragon` | Aerial enemy dragon | `hp`, `flightRadius`, + enemy params (v1.3) |
| `enemy_boss` | One head of Navaros (class `0x5C`), a neck that grows out of the ground. Optional type. | `hp`, `maxHp`, `reactionDamage`, `vulnerableSeconds`, `idleSeconds`, `idleAfterReaction`, `turnSpeed` and `turnAcceleration` (rotations/s), `sectors` (degrees with 2, 3, 4 heads alive), `dodgePct`, `damage`, `attackSpeed`, `range`, `neck` and `touch` (joint nodes), `head`, `mouth`, `weapons` and `gibs` (class ids), `sounds`, `ambientPeriod`, `headless` (model with a `death` clip), `dormant` |
| `zone_portal` | Transition to another `<level_id>` | `targetLevel`, `targetSpawn`, `triggeredBy` (v1.3), `onMessageOnly` (v1.3) |
| `checkpoint` | Respawn / save marker | `checkpointId` |

---

## 5. `balance.json` Schema

Every tunable numeric field uses a verified wrapper:

```json
{ "value": 100, "verified": false }
```

- `verified`: `false` for placeholder estimates; `true` once measured or confirmed against original data.

### Required Sections
- `player`: `maxHp`, `walkSpeed`, `runSpeed`, `swimSpeed`, `oxygenSeconds`, `dodgeSpeed`, `dodgeCooldown`, `jumpVelocity`, `gravity`; optional `cameraDistance` and `cameraHeight` (on-foot camera, metres behind and above; Rynn's "Camera Horz/Vert Distance" / 2048 x 4 m, `verified: true`).
- `flight`: Arokh M2 placeholder stats (`cruiseSpeed`, `boostSpeed`, `turnRateDeg`, `hoverClimbSpeed`, `breathDamage`, `breathCooldown`).
- `weapons`: Map keyed by `<weapon_id>` containing `damage`, `range`, `attackCooldown`, `arcDeg`, and `verticalReachLow` (supports hitting low targets such as spiders).
- `enemies`: Map keyed by enemy type/id (`enemy_spider`, `enemy_scavenger`, `enemy_wartok`, etc.) containing `maxHp`, `damage`, `moveSpeed`, `attackRange`, `attackCooldown`, `aggroRadius`, and optional `friendlyFire` (`boolean`, e.g., `true` for Wartoks) and optional `acceleration` (m/s², the class's "Acceleration (lu/s^2)" x 4 m, `verified: true`; engines fall back to their own default when it is missing). Optional `attackCooldownJitter` (0-1, the class's "Attack Speed Perturbation", `verified: true` as data): each delay between swings varies by up to this share; missing means no spread. `attackCooldown` itself is an estimate (`ATTACK_SPEED_DELAY_S / "Attack Speed"`, `verified: false`, Wave 6 A2).
- `notes`: Array of strings documenting calibration assumptions.

---

## 6. `cutscene.json` Schema (Fallback Camera Tracks)

Used when intro video is unavailable or for in-engine scripted camera sequences:

```json
{
  "id": "intro",
  "duration": 6.0,
  "skippable": true,
  "keyframes": [
    { "time": 0.0, "position": [0, 8, 16], "lookAt": [0, 1, 0], "fov": 55 },
    { "time": 6.0, "position": [0, 2.5, 6], "lookAt": [0, 1.4, 0], "fov": 55 }
  ]
}
```

---

## 7. `cutscenes/<scene>.json` Schema (v1.3, original in-engine scenes)

```json
{
  "id": "381_1_1",
  "name": "1.1",
  "level": "ruined_village",
  "duration": 30.0,
  "skippable": true,
  "keyframes": [{ "time": 0.0, "position": [0, 8, 16], "lookAt": [0, 1, 0], "fov": 60, "rotation": [0, 0, 0, 1] }],
  "subtitles": [],
  "actors": [{
    "name": "Rynn", "actorId": 2, "object": 12, "class": "rynn", "model": "models/rynn.glb", "entity": "rynn_01",
    "keys": [{ "time": 0.0, "curve": "cut", "position": [0, 0, 0], "rotation": [0, 0, 0, 1] }],
    "clips": [{ "time": 0.0, "clip": "idle", "duration": 2.0, "channel": 0, "startAt": 0.0, "blend": 0.0, "speed": 1.0 }],
    "sounds": [{ "time": 0.1, "file": "audio/original/line.wav", "duration": 6.0, "volume": 1.0 }],
    "events": [{ "time": 0.0, "visible": true }, { "time": 28.5, "attachTo": 19, "channel": 4, "joint": "channel_4" }],
    "rest": { "clip": "1_1walk", "time": 0.0 }
  }, {
    "name": "Rynns Sword", "actorId": 19, "object": 779, "class": "2_handed", "model": "models/2_handed.glb",
    "place": { "position": [0, 0, 0], "rotation": [0, 0, 0] }
  }],
  "next": "964_1_2a"
}
```

Optional (Wave 6): each animation in a scene actor model (`models/cutscene/*.glb`) may carry glTF `extras.lowest`:
the clip's lowest drawn vertex in metres relative to the model origin (negative = below), the minimum over 9 fixed
clip times. Engines may use it to set a standing actor keyed a little above the floor onto it; without it, keep the
keyed height.

- `keyframes`: camera track, as in `cutscene.json`, plus an optional `rotation` quaternion.
- `subtitles`: captions (`[{ time, duration, text }]`); empty today because the original stores none.
- `actors[]`: objects that move in the scene. All fields but `name`, `actorId` and `object` are optional. `keys` are timed transforms in meters (`curve`: `cut`, `linear` or `spline`). `clips` name glTF animations of `model`. `sounds` are voice and effect lines. `events` switch visibility (`visible`), AI (`ai`), send messages (`message`), attach to another actor (`attachTo`, `channel`) or change music. Optional `visibleAtStart` (boolean): whether the level placed that object visible; the scene starts the actor so (the original's actor is the level object), and `visible` events change it later.
- `next` (optional): id of the scene that starts when this one ends, in the same folder.
- `rest` (optional): the pose while no clip plays: hold clip `clip` paused at `time` from the start, and blend from it into the first clip. It is the first frame of the actor's first clip, its class idle, or its first pose in another scene of the level. After its clips an actor keeps its last pose; an engine must never show the bind (T) pose.
- `scale` (optional, `[x, y, z]`): the level object's scale when it is not 1; the engine draws the actor at that scale and scales its root motion (1.1's Wartok Chain 1 and Plate 1 are placed at 1.5). Absent = 1.
- `place` (optional): for actors without `keys`, where the level places them (meters, Euler radians as in entities) until a holder takes them.
- `attachTo` events: the actor takes actor `attachTo` (an `actorId` of the same scene) into the node `joint` of its model; `attachTo: 0` lets go of what it holds on that `channel`, which stays where it is. Skinned scene models have one node `channel_<n>` per attachment channel, oriented like `weapon_r` (blade along +Z).

## Optional additions, 24 Dec 2026

- `level.json` environment `fogVerified: true`: fog colour and distances come from the level's own properties; without it the engine uses its older fog.
- `atmosphere.json` `layers[]`: `lightDir`, `lightAsc` (radians): direction and height of the layer's light.
- Door `params`: `openSpeed`, `closeSpeed` (m/s, sliding gates), `bounce`, `lockAfterClosing`, `sounds`. Destructible `params`: `burst`, `blast` (effect classes).

## Optional additions, 24 and 25 Dec 2026 (export v19)

- Vertex attribute `_LIGHT` (4 bytes, normalised) on ground, ceilings and fixed objects: colour of the light there and, in the fourth byte, the share of it that
  has a direction (0 to 230). Without it the engine lights the surface by its place.
- `atmosphere.json` `layers[]`: `cells` [width, height], `heights` and `solid` (base64): the ground of a layer, to find the layer below a moving thing.
- `atmosphere.json` `layers[]`, optional, since export v41: `open` (base64, a bit per corner, row by row, width + 1 per row): this corner lies open to the sky; rain and snow are seen over such corners only. Left out when a floor has none; when no floor of a level has it, they are seen everywhere.
- Animations: `extras.swing` (which kind of swing a blow is: across, from above, thrust). Clips `reel_h`, `reel_o`, `reel_big`, `reel_big_h`, `reel_big_o`.
- Rynn: `swimBackSpeed` (m/s). Goblins: clips `hop_off`, `hop_down`, `shoot`.
- Effect classes: `reach` (half size per axis, metres), `pictures` (their own texture sheets).
- `prop_destructible`: `bounds` [[min], [max]] in metres for one without a visible model (it can still be shot); `burst` and `blast` now also on scripted ones.

## Optional additions, 25 Dec 2026 (export v21)

- Animations of creatures: `extra_1` to `extra_5`, their "Spontaneous Idle Anims". Without them they only use `idle`.
- Looping clips whose first and last pose differ by more than 30 degrees in a joint end on their last pose, without a closing key back to the first.
- `sounds[]` of a scene: `everywhere: true` for a sound of the scene that has no distance to the camera.

## Optional additions, 25 Dec 2026 (export v22)

- Animations of creatures: `doze_in`, `doze`, `doze_out` (sleep), `rise_up` (getting up from a way point's pose), `act_1`, `act_2`, ... (clips of way points; `extras.source` is the original's
  name, as in the way point's "Anim to Play", `extras.loop` its loop flag). Without them the creature stands still there.
## Optional additions, 25 Dec 2026 (export v23)

- `params` of spiders that hang from a ceiling at the start: `hangsFrom` (height of the ceiling in metres, +Y up) and `web` (path of the thread's model, `models/web.glb`). Without them they stand on the floor.
## Optional additions, 25 Dec 2026 (export v24)

- `level.json`, `covers`: things big enough for a creature of the level to hide behind: `at` (middle, metres), `radius`, `box` (12 numbers: a corner, then three edges), `entity` (its id, when it is one).
- `params.coverVolume` of orcs and trolls: smallest box volume (m^3) that hides them. `params.takeable: false` of a placed weapon: Rynn cannot take it.
- `extras.itemModels` also lists the weapons that a creature drops and Rynn may take. Without any of these: no hiding, everything can be taken, no model in her hand.
## Optional additions, 25 Dec 2026 (export v31)

- `models/more/`: models of the original that no placed object uses. The engine needs none of them; they are there so that an export drops nothing.
- Clips: every clip of a model is exported, also those no rule names; `extras.source` is the original's name.
- Creatures: what they carry hangs on named joints: node `held_shield` on joint `shield`, `head_piece` (glowing eyes) on `head_mount`, `held_left` (second blade) on `weapon_l`. Without them nothing is drawn there.
- Slaves and Navy Hueges are creatures like the others; figures that a level places in a pose keep it.
- Pictures with soft edges have `alphaMode: BLEND`; samplers clamp where the original does.
- `atmosphere.json` `sounds[]`: torches have a negative `node` (minus the index of the object), since no script node belongs to them.
- `atmosphere.json` `sounds[]` (export v39, optional): `rotation`, `scale`: the turn and size of the box the sound comes from (2 m to each side times the scale). A light's `pulse` (export v38, optional): seconds from full to dark.
- `fx/effects.json`: class `throwingaxe` (original class 0x71) with a `model`.
## Optional additions, 26 Dec 2026 (export v32)

- Models: a material's `extras.surface` names its material class (as in the levels). Without it a blade sounds as on the default surface.
- `fx/fx.json` `surfaces.*.weaponHitNotes`: how far the pitch of a hit may shift, in notes, up or down.
- **`objects_no_footing`** (export v33, optional): a node of `world.glb` with the trees that are part of the level. Extras `collision: true`, `footing: false` (it stands in the way, nobody stands on it) and `trunks: [[x, y, z], ...]`.
- `fleeBelowHp` (26 Dec 2026): the engine uses it for class 49 (0x31, orcs and trolls) only, like the original.
## Optional additions, 26 Dec 2026 (exports v36, v37)

- Objects that a scene moves are entities (`prop_static`) in every level, no longer part of `world.glb` (v36).
- A material's `extras.flow` (v37): `{ "first": "fx/flow/<name>.png", "second": "fx/flow/<name>.png", "speed": [sideways, along] }`: the surface shows both pictures added together, the first shifted sideways,
  the second along, in pictures per second. Without it the material's own picture is shown as it is.
