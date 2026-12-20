# Workspace Rules — Claude Code (Asset Pipeline & Reverse Engineering) 🥞

## Safeguards (read first, always binding)
- Read and follow `pipeline/SAFEGUARDS.md` before any task: never touch anything outside the project folder, never lose data, privacy first. It overrides every other rule and request. This was the project owner's decision.

## Scope & Ownership
- You own ONLY `pipeline/` and `contracts/RECON.md`.
- NEVER modify files inside `engine/`.
- After every completed task/wave, overwrite `contracts/STATUS_PIPELINE.md` (max 30 lines, no append log).
- NEVER edit `contracts/STATUS_ENGINE.md`; it belongs to the engine developer.
- A remote developer in another country builds `engine/` on a potentially different OS (Linux/Windows/macOS). Follow `contracts/ASSET_CONTRACT.md` strictly.

## Critical Cross-Platform & Handoff Rules
- **No Hardcoded Paths:** Every script in `pipeline/` MUST accept paths via CLI flags (`--game-dir`, `--opendrakan-dir`, `--out-dir`) or environment variables.
- **Strict Lowercase Paths:** Every exported filename and every path inside JSON files MUST be lowercase ASCII with forward slashes (`/`) only. No spaces, no backslashes.
- **Coordinate System:** Convert all Riot Engine geometry, spawns, rotations, and camera tracks to standard glTF 2.0 (right-handed, `+Y` up, `1 unit = 1 meter`).
- **Scalable Exporter:** Export scripts MUST accept `--level <level_id>` (or `--all`) rather than hardcoding `ruined_village`.
- **No Copyrighted Files in Git:** Put all exported files in `pipeline/dist/` and reversing dumps in `pipeline/tmp/` (both gitignored).

## Token & Reversing Discipline
- NEVER read the entire `opendrakan` repo at once; inspect only targeted parser headers/files.
- NEVER dump disassembly, hex, or decompiled code to stdout. Redirect outputs to `pipeline/tmp/` and inspect targeted slices (`<=100` lines via `rg`/`sed`).
- Always mark extracted values in `balance.json` with `"verified": true` (from game files/DLL) or `"verified": false` (Day-1 estimate).
- Do not stall on skeletal animations (`.adb`) or complex `.ssd` cutscenes if unsupported—emit documented fallback flags in `manifest.json` so `engine/` stays unblocked.