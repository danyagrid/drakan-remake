# Architecture Overview

The `drakan-remake` engine is designed around five explicit scalability seams so that the M1 vertical slice (`ruined_village`) grows cleanly into full-campaign streaming, dragon flight, HD overrides, and optional direct local asset loading without core rewrites.

## Core Simulation Principles
- **Zero Single-Level Hardcoding:** All level data, entities, lighting, water volumes, cutscenes, and stats are loaded dynamically by `<level_id>` from `manifest.json`.
- **Fixed Timestep:** Simulation runs at `60 Hz` (`fixedUpdate`) decoupled from render framerate (`render`).
- **Zero Per-Frame Heap Allocations:** Hot paths (`update`, `fixedUpdate`) reuse pooled temporaries (`Vector3`, `Matrix4`, `Quaternion`).
- **Graceful Fallbacks:** Missing optional meshes, audio, video, or animation clips log a warning and degrade cleanly.

---

## The 5 Scalability Seams

### 1. `IAssetProvider` (`engine/src/assets/`)
All runtime asset fetches go through a single provider interface.
- **Default Layered Order:**
  1. `engine/public/overrides/` (HD/PBR replacements)
  2. `engine/public/export/` (extracted original game files)
  3. `engine/public/export-mock/` (fallback mock bundle)
- **Future Swap (M3/M4):** Implement `BrowserSrscAssetProvider` (direct user-selected local Drakan folder parser) or a WASM-backed loader behind the exact same `IAssetProvider` interface without touching gameplay or world code.

### 2. `ControlModeManager` (`engine/src/modes/`)
Player input, locomotion, and camera behavior are delegated to the active `IControlMode` implementation:
- **`OnFootMode` (`engine/src/modes/onfoot/`):** Rynn's third-person controller with distinct sub-states for ground locomotion (walk/run/dodge/jump/melee) and water locomotion (swim/dive/oxygen management driven by `waterVolumes[]`).
- **`FlightMode` (`engine/src/modes/flight/`):** Arokh's M2 flight controller (aerodynamics, hover, fire breath).
- **Mode-Agnostic Loop:** The core engine ticks whichever mode is active; mounting/dismounting simply swaps modes via `ControlModeManager`.

### 3. Chunk-Ready `WorldManager` + `CollisionWorld` (`engine/src/world/`)
- **`WorldManager`:** Loads `level.json` chunks (`chunks[]`) asynchronously by bounds, enabling M1 single-chunk levels and M3 multi-chunk world streaming through the same lifecycle (`load`, `activate`, `dispose`).
- **`CollisionWorld`:** Builds spatial acceleration trees using `three-mesh-bvh` per collidable chunk for fast raycasts, capsule sweeps, and ground/water queries at 60 FPS on integrated GPUs.

### 4. `QualityManager` (`engine/src/render/`)
Scales rendering cost across four presets: `low`, `medium`, `high`, and `ultra`.
- **Night-Friendly Lighting:** Levels with `lighting.timeOfDay === "night"` rely on tuned ambient fill, distance fog, and cheap `light_torch` point lights.
- **Preset Rules:**
  - `low`: Targets 60 FPS on integrated GPUs; torches do **not** cast shadows, minimal shadow map resolution, reduced pixel ratio.
  - `medium`: Balanced shadow map and fog/post defaults.
  - `high` / `ultra`: Higher shadow resolution, richer lighting/post-processing, and future WebGPU/volumetric upgrades.

### 5. `AnimationSystem` (`engine/src/gameplay/` or `engine/src/render/`)
- Uses Three.js `AnimationMixer` when glTF assets include baked `.adb`-derived skeletal clips.
- Provides a seamless **procedural fallback** (idle breathing, bobbing walk/swim cycles, swing arcs, hit recoil) whenever animation clips are absent (`fallbacks.animations === "fallback_procedural"`).

---

## Directory Responsibilities (`engine/src/`)
- `core/`: Fixed-timestep loop, event bus, input polling, pooled math temporaries.
- `render/`: Renderer setup, `QualityManager`, night/day lighting, torch light pool.
- `assets/`: `IAssetProvider`, layered HTTP provider, glTF/audio/JSON caching.
- `world/`: `WorldManager`, chunk lifecycle, `CollisionWorld` (`three-mesh-bvh`), `waterVolumes`.
- `modes/onfoot/`: `OnFootMode` (ground + swim/dive sub-states).
- `modes/flight/`: `FlightMode` placeholder & M2 Arokh controller.
- `gameplay/`: Entities, melee combat, enemy FSMs, destructibles, levers/doors, pickups, `AnimationSystem`.
- `cutscene/`: Intro video & `cutscene.json` camera-track player.
- `ui/`: Minimal HUD (HP, oxygen when submerged, prompts, quality selector, pause/loading).
