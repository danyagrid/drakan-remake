# Reverse engineering of Drakan: Order of the Flame (original binaries)

Research notes on how the original 1999 game works, from its own binaries and data. The browser port in `engine/`
is a separate implementation and is **not** evidence of original behaviour.

## Rules
- Pipeline `SAFEGUARDS.md` first: project folder only, no installs outside `pipeline/tmp/`, nothing run from a download
  without the owner's approval, no personal data, no game files or binaries in git.
- Raw tool output (Ghidra projects, Retrokit workspaces, decompiled code) stays in git-ignored
  `pipeline/tmp/reverse-engineering/`. These notes cite it by project-relative path and address; they never copy code.
- Evidence labels: CONFIRMED (seen in the binary or data), LIKELY, UNKNOWN, CONFLICTING. Proposed names are never
  presented as original symbols.
- Existing project methods (`pipeline/handbook/TESTING_GUIDE.txt`) and notes (`pipeline/ORIGINAL_ENGINE_NOTES.md`,
  `pipeline/FORMAT_NOTES.md`) stay in force; this folder adds to them.

## Contents
- `PROJECT_STATE.md`: where the research stands. `NEXT_SESSION_PROMPT.md`: how to continue.
- `references/POSTMORTEM_ANALYSIS.md`: the 2000 Game Developer postmortem, read in full.
- `tooling/`: setup report (downloads, checksums, launcher) and MCP status.
- `inventory/`: every executable module with SHA-256 and header facts (`binaries.csv/json`, `hashes.sha256`, `modules/`).
  Regenerate with `python pipeline/tools/re/pe_inventory.py --root . --out reverse-engineering/inventory --scan Drakan --scan pipeline/tmp/game --scan Game --classify pipeline/tools/re/inventory_rules.json`.
- `dependencies/`: imports and exports, module graph, interaction map.
- `retrokit/analysis_status.md`: workspaces and how to rebuild them. `handoff/`: handoff and next actions.
