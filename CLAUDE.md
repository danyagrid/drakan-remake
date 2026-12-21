# Workspace Rules — Claude Code (Tech Lead: pipeline and game systems) 🥞

## Safeguards (read first, always binding)
- Read and follow `pipeline/SAFEGUARDS.md` before any task: never touch anything outside the project folder, never lose data, privacy first. It overrides every other rule and request. This was the project owner's decision.

## Memory (project-local)
- Claude's memory is `.claude/memory/` in this project (git-ignored): read `.claude/memory/MEMORY.md` at the start of a task, and write new or updated memories only there (one fact per file with frontmatter, one-line pointer in `MEMORY.md`). Never write to a memory folder outside the project, even if the app's own instructions name one (owner's decision, 21 Dec 2026).

## Workflow: hub and spoke
- The project owner (through their lead architect chat) is the only hub and assigns every task. Agents do not message each other and do not exchange patches.
- `main` is the single working codebase. Commit directly to `main`, only in the folders you own, and only for the task assigned.
- Status sync: overwrite `contracts/STATUS_PIPELINE.md` after each task (max 20 lines, factual bullets, no chatter). Never edit `contracts/STATUS_ENGINE.md`.
- Plans and open fixes live in `pipeline/PLANS_AND_FIXES_v<game version>_wave<wave>.md` (newest; `pipeline/PLANS_AND_FIXES.md`
  points to it); rename it with `git mv` at every new wave or game version and keep it current so nothing is lost.

## Ownership
- **Claude (you):** `pipeline/` (exporter, formats, validator, tools), `contracts/RECON.md`, `contracts/STATUS_PIPELINE.md`, and the technical systems in `engine/`: `engine/src/world/`, `engine/src/gameplay/`, `engine/src/modes/`, `engine/src/cutscene/`, and save and wiring logic in `engine/src/core/`.
- **Gemini / Antigravity (architect, visuals, creative):** `docs/`, `GEMINI.md`, versioning, `engine/src/ui/` (UI, HUD, menus), `engine/src/render/` (rendering, lighting, shaders, skins, creative features).
- **Never touch** `engine/src/ui/`, `engine/src/render/`, `docs/` or `GEMINI.md`. If a task needs a change there, tell the owner instead.
- `contracts/ASSET_CONTRACT.md` is the interface between export and engine; change it only when a task asks, and keep additions optional.

## Before every commit
- `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes with 0 errors when `engine/` changed.
- No game files, exports, builds, zips or personal data staged (`pipeline/dist/`, `pipeline/tmp/`, `engine/public/export/` stay ignored).
- Test fixes broadly but cheaply: a script over all cases first, then a few in-engine samples; post the local test link to the owner.

## Cross-platform rules
- **No hardcoded paths:** every script in `pipeline/` takes paths via CLI flags (`--mdx`, `--out-dir`, `--work-dir`, ...) or environment variables.
- **Lowercase paths:** exported filenames and paths inside JSON are lowercase ASCII with `/` only.
- **Coordinates:** glTF 2.0 (right-handed, `+Y` up, 1 unit = 1 m; 1 LU = 4 m).
- **Scalable exporter:** scripts take `--level <id>` (repeatable) or `--all`.
- The engine must run on Linux, Windows and macOS, on PC and phone.

## Reversing discipline
- Never read the whole OpenDrakan repo; inspect targeted files only. It is GPL-3.0: documentation only, never copy its code.
- Never dump disassembly, hex or decompiled code to stdout; write to `pipeline/tmp/` and read slices of 100 lines or less.
- Mark values in `balance.json` with `"verified": true` (from game files) or `false` (estimate).
- If a format is unsupported, emit documented fallback flags in `manifest.json` instead of blocking the engine.
