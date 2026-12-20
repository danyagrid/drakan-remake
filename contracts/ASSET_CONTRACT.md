# Asset Contract (Version 1.2)

This document defines the strict interface between `pipeline/` (offline exporter) and `engine/` (browser runtime). Neither side may assume internal details of the other beyond what is specified here.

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
│       └── cutscene.json
├── models/
│   └── *.glb
├── audio/
│   └── *.wav | *.ogg
└── video/
    └── *.webm
```

- `audio/` accepts both `.wav` and `.ogg` (browsers decode PCM `.wav` natively via Web Audio API, removing any `ffmpeg` dependency from the Python stdlib pipeline).

---

## 3. `manifest.json` Schema

```json
{
  "contractVersion": "1.2",
  "exportVersion": 1,
  "defaultLevel": "ruined_village",
  "levels": ["ruined_village"],
  "fallbacks": {
    "animations": "fallback_procedural",
    "cutscenes": "camera_json"
  },
  "stats": {
    "<level_id>": {
      "triangles": 0,
      "entities": 0,
      "bboxMin": [0, 0, 0],
      "bboxMax": [0, 0, 0]
    }
  },
  "files": ["balance.json", "levels/<level_id>/level.json"]
}
```

- `contractVersion`: Must be `"1.2"` (runtime remains compatible with `"1.1"` mock bundles).
- `defaultLevel`: Initial `<level_id>` loaded on boot.
- `levels`: List of available level IDs (must match `levels/<level_id>/`).
- `fallbacks`: Signals runtime fallback strategy when animations or cutscenes are missing.
- `stats`: Per-level export summary for diagnostics and loading UI.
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
    "cutscene": "levels/ruined_village/cutscene.json"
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
  "entities": []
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
- `intro`: Optional `{ "video": string | null, "cutscene": string | null }`.
- `chunks[]`: World geometry slices for chunk-ready streaming:
  - `id`, `mesh` (`.glb` path), `collision` (`boolean`), `bounds` (`[[minX,minY,minZ],[maxX,maxY,maxZ]]`).
- `spawns`:
  - `player`: `{ "position": [x, y, z], "rotationY": number }` (radians).
  - `arokh`: Same transform object or `null` when unavailable in the level.
- `waterVolumes[]`: Axis-aligned volumes enabling swimming/diving (required for underwater tunnels in Ruined Village):
  - `id`: Unique string identifier.
  - `bounds`: `[[minX, minY, minZ], [maxX, maxY, maxZ]]`.
  - `surfaceY`: World Y height of the water surface (`number`).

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
| `enemy_spider` | Low-profile melee enemy | `hp`, `aggroRadius`, `patrolRadius` |
| `enemy_scavenger` | Standard humanoid/scavenger melee | `hp`, `aggroRadius`, `patrolRadius` |
| `enemy_wartok` | Heavy melee enemy (mapped from Riot `Orc`, RFL `0x31`; supports friendly fire) | `hp`, `aggroRadius`, `friendlyFire`, `variant` (`"leather" \| "plate"`) |
| `pickup_weapon` | Equipable melee/ranged weapon | `weaponId` |
| `pickup_potion` | Restores HP | `healAmount` |
| `pickup_key` | Key item for locked doors/levers | `keyId` |
| `pickup_armor` | Armor upgrade | `armorValue` |
| `lever` | Interactive switch | `targetId`, `requiresKey` |
| `door` | Openable gate/door | `locked`, `requiresKey`, `openOffset` |
| `trigger` | Invisible volume/script trigger | `radius`, `event` |
| `prop_static` | Non-interactive decorative mesh | `collidable` |
| `prop_destructible` | Breakable crate/barrel | `hp`, `drops`: `[{ "type", "params", "chance" }]` |
| `light_torch` | Cheap dynamic point light for night visibility | `color`, `intensity`, `distance`, `flicker` |

> **Note (`enemy_wartok`):** Maps from Riot Engine `Orc` classes (RFL `0x31`) using `params.variant: "leather" | "plate"` (`Orc Leather` / `Orc Plate`).

#### Reserved Entity Types (M2+)
| Type | Purpose | Common `params` |
| --- | --- | --- |
| `mount_arokh` | Mountable dragon interaction point | `arokhId` |
| `enemy_ballista` | Anti-air/ground siege emplacement | `range`, `damage`, `fireRate` |
| `enemy_dragon` | Aerial enemy dragon | `hp`, `flightRadius` |
| `zone_portal` | Transition to another `<level_id>` | `targetLevel`, `targetSpawn` |
| `checkpoint` | Respawn / save marker | `checkpointId` |

---

## 5. `balance.json` Schema

Every tunable numeric field uses a verified wrapper:

```json
{ "value": 100, "verified": false }
```

- `verified`: `false` for placeholder estimates; `true` once measured or confirmed against original data.

### Required Sections
- `player`: `maxHp`, `walkSpeed`, `runSpeed`, `swimSpeed`, `oxygenSeconds`, `dodgeSpeed`, `dodgeCooldown`, `jumpVelocity`, `gravity`.
- `flight`: Arokh M2 placeholder stats (`cruiseSpeed`, `boostSpeed`, `turnRateDeg`, `hoverClimbSpeed`, `breathDamage`, `breathCooldown`).
- `weapons`: Map keyed by `<weapon_id>` containing `damage`, `range`, `attackCooldown`, `arcDeg`, and `verticalReachLow` (supports hitting low targets such as spiders).
- `enemies`: Map keyed by enemy type/id (`enemy_spider`, `enemy_scavenger`, `enemy_wartok`, etc.) containing `maxHp`, `damage`, `moveSpeed`, `attackRange`, `attackCooldown`, `aggroRadius`, and optional `friendlyFire` (`boolean`, e.g., `true` for Wartoks).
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
