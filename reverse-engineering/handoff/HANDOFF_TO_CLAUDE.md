# Handoff to Claude

Read first: `pipeline/SAFEGUARDS.md`, `CLAUDE.md`, then `reverse-engineering/PROJECT_STATE.md`.

- Mission: recover the original architecture from `pipeline/tmp/game/drakan.exe` and `dragon.rfl` (retail, Aug 1999)
  with Ghidra + Retrokit. Do not audit or rewrite the browser port in this stage.
- Tools are in `pipeline/tmp/tools/` (Ghidra 12.2, JDK 21, portable Python) and
  `pipeline/tmp/downloads/retrokit-src/retrokit-0.2.1/`. Always start them through `pipeline/tmp/tools/run_retrokit.cmd`,
  and only after the owner has approved checkpoints 1 and 2 (`tooling/SETUP_REPORT.md`). Never run `claude mcp`
  commands without approval (checkpoint 3, `tooling/MCP_STATUS.md`).
- Binary hashes: `inventory/hashes.sha256`. Never mix retail, AiO (rebased, Feb 2000) and editor (Oct 1999) addresses.
- Earlier findings: `pipeline/ORIGINAL_ENGINE_NOTES.md` (capstone-era, re-check in Ghidra before calling them CONFIRMED).
- Open Level 1 questions that need this research: stair climbing (foot sphere 0.16 m vs 0.26-0.53 m steps), step-sound
  timing, breakable floor piece order, music zone fades, enemy behaviour in the walk run.
- Next actions: `handoff/NEXT_ACTIONS.md`.
