# Pipeline Status (Claude Code) 🥞

- **Unification is live on `main` (21 Dec 2026):** all nine former pipeline patches are applied to `engine/`; `main` is the single working codebase.
- **Build:** `npm --prefix engine run build` (tsc + vite) passes with 0 errors. `engine/src` equals the copy tested in the browser.
- **Workflow:** hub and spoke. The owner assigns tasks; no agent-to-agent messages, no patches. `pipeline/patches/`, `TO_GEMINI.md`, `COMMS.md`, `PANCAKES.md`, `PLAN.md` removed (in git history at `9eb3d13`). Branch `claude/comms-and-plan` deleted after a full merge.
- **Claude owns:** `pipeline/`, `contracts/RECON.md`, this file, and `engine/src/{world,gameplay,modes,cutscene}/` plus save and wiring logic in `engine/src/core/` (see `CLAUDE.md`).
- **Contract:** `contracts/ASSET_CONTRACT.md` v1.3. Export v9 (13 levels) validates with 0 errors; bundles are not in git.
- **Plans and open fixes:** `pipeline/PLANS_AND_FIXES.md` (complete list). Handbook: `pipeline/REPORT_FOR_GEMINI.md`.
- **Fix first:** scene T-poses (partly fixed), ladders in real play, broken saves, dark ground (no baked lamp light), Arokh aim/water/arrival, missing swords and textures.
- **Safeguards:** `pipeline/SAFEGUARDS.md` is binding for all work.
