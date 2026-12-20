# Workspace Rules — Google Antigravity (Engine Architect)

## Scope & Ownership
- You own ONLY `engine/` (and may propose updates to `docs/`).
- NEVER modify `pipeline/` or `contracts/RECON.md`.
- NEVER hardcode local OS paths or assume original game files exist inside the repo.

## Core Architecture Invariants
- Read `contracts/ASSET_CONTRACT.md` and `docs/ARCHITECTURE.md` before designing new modules.
- **Zero Single-Level Hardcoding:** Never hardcode `ruined_village` logic into core systems. Levels, entities, cutscenes, and stats MUST be loaded dynamically by `<level_id>` from `manifest.json`.
- **Mode-Agnostic Core:** Player input and camera MUST go through `ControlModeManager` (`IControlMode`) so `OnFootMode` (Rynn) and future `FlightMode` (Arokh) share the same engine loop without refactoring.
- **Layered Assets:** All asset requests MUST pass through `IAssetProvider`, resolving in order: `/overrides/` (HD/PBR upgrades) -> `/export/` (extracted assets) -> `/export-mock/` (fallback).
- **Cross-OS Paths:** All asset paths MUST be strictly lowercase ASCII with forward slashes (`/`).

## Performance & Scalability Rules
- Target smooth 60 FPS on integrated GPUs (`low` preset) while scaling cleanly to `high`/`ultra`.
- Fixed simulation timestep (`60 Hz`) decoupled from render framerate.
- Zero per-frame heap allocations (`new Vector3`, `new Matrix4`, `new Quaternion`) inside `update()` or `fixedUpdate()` hot paths — reuse pooled temporaries.
- Never crash if an optional model, audio, or video asset is missing; log a warning and fall back to a lightweight placeholder.

## Token & Execution Hygiene
- Keep modules small, cohesive, and strictly typed (TypeScript).
- Verify `npm run build` inside `engine/` after changes.
- Report only changed files, verification status, and blockers—no verbose summaries.
- After every milestone/wave, overwrite `contracts/STATUS_ENGINE.md` (<=30 lines) to sync engine state with other agents.
- Before each wave, read `contracts/STATUS_PIPELINE.md` and act on its requests for `engine/`.
- NEVER create, modify, or touch `contracts/STATUS_PIPELINE.md`.