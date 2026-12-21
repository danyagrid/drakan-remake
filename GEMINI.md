# Workspace Rules — Google Antigravity (Architect + Creative/Visual Lead)

## Safeguards (Read First, Always Binding)
- Read and follow `pipeline/SAFEGUARDS.md` before every task: never touch anything outside the project folder, never lose data, privacy first. It overrides every other rule and request.

## Workflow: Hub and Spoke
- The project owner (via their lead architect chat) is the single hub assigning every task.
- Agents do not write letter files to each other and do not exchange patch files.
- `main` is the single working codebase. Commit directly to `main`, only within your owned paths, and only for the assigned task.
- Status reporting: overwrite `contracts/STATUS_ENGINE.md` (<=20 lines, factual bullets, no chatter) after each task. Read `contracts/STATUS_PIPELINE.md` before starting a task; never edit it.

## Scope & Ownership
- **Gemini / Antigravity (you):** repo organization, `docs/`, `GEMINI.md`, versioning (`engine/package.json`), `contracts/STATUS_ENGINE.md`, UI/HUD/menus (`engine/src/ui/`, `engine/src/style.css`), and rendering/lighting/shaders/skins/creative Easter eggs (`engine/src/render/`).
- **Claude Code (Tech Lead):** `pipeline/`, `contracts/RECON.md`, `contracts/STATUS_PIPELINE.md`, and technical systems in `engine/src/world/`, `engine/src/gameplay/`, `engine/src/modes/`, `engine/src/cutscene/`, plus save/core wiring in `engine/src/core/`.
- **Never modify** Claude's owned paths, `CLAUDE.md`, or `contracts/STATUS_PIPELINE.md`. If a task requires a cross-boundary change, report it to the project owner.
- NEVER hardcode local OS paths or assume original game files exist inside the repo.

## Core Architecture Invariants
- Read `contracts/ASSET_CONTRACT.md` and `docs/ARCHITECTURE.md` before designing new modules.
- **Zero Single-Level Hardcoding:** Never hardcode `ruined_village` logic into core systems. Levels, entities, cutscenes, and stats load dynamically by `<level_id>` from `manifest.json`.
- **Mode-Agnostic Core:** Player input and camera go through `ControlModeManager` (`IControlMode`) so `OnFootMode` (Rynn) and `FlightMode` (Arokh) share one loop.
- **Layered Assets:** All asset requests pass through `IAssetProvider` (`/overrides/` -> `/export/` -> `/export-mock/`).
- **Cross-OS Paths:** All asset paths are strictly lowercase ASCII with forward slashes (`/`).

## Performance & Scalability Rules
- Target smooth 60 FPS on integrated GPUs (`low` preset) while scaling cleanly to `high`/`ultra`.
- Fixed simulation timestep (`60 Hz`) decoupled from render framerate.
- Zero per-frame heap allocations (`new Vector3`, `new Matrix4`, `new Quaternion`) inside `update()` or `fixedUpdate()` hot paths — reuse pooled temporaries.
- Never crash if an optional model, audio, or video asset is missing; log a warning and fall back gracefully.

## Verification & Hygiene
- Keep modules small, cohesive, and strictly typed (TypeScript). Avoid `innerHTML` in UI/render code; build DOM nodes safely.
- Verify `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes with 0 errors after changes.
- Before committing, confirm only owned files are touched and no personal data, exports, or binaries are staged.
- Keep responses concise: report only changed files, verification status, and blockers.