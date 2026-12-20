# Project Roadmap

- **M1 — Playable Vertical Slice (Day 1):**
  - Generic level loader, `OnFootMode` (Rynn), BVH collisions, melee combat, basic FSM AI, levers/doors/pickups, intro cutscene, `low/med/high` scalability presets.
  - Content target: `ruined_village` (first 15 minutes).
- **M2 — Dragon Flight & Dual Gameplay:**
  - Implement `FlightMode` (Arokh aerodynamics, hover, fire breath), seamless mount/dismount transitions, ballista/aerial AI, second level export.
- **M3 — Full Campaign Scalability & Direct Local Loading:**
  - Multi-chunk async world streaming, save/load state, `.adb` skeletal animations, browser-side `BrowserSrscAssetProvider` (pick local Drakan folder directly).
- **M4 — Modern Visuals ("Enhanced" Look) & Native Performance:**
  - PBR `/overrides/` HD texture/mesh pipeline, volumetric atmosphere & WebGPU backend, optional C++/WASM shared physics/parser core.