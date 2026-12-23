# Handoff to Claude

**Current state is at the top of `PROJECT_STATE.md`; next steps at the top of `NEXT_ACTIONS.md`.** Differences to the text
below: start tools with `pipeline/tools/re/rk.py`, ask the servers with `pipeline/tools/re/mcp_call.py` (interpreter
`pipeline/tmp/tools/rkenv/Scripts/python.exe`); the `run_retrokit.cmd`, portable Python and `pipeline/tmp/re/` helpers named
below are gone. The stair question is answered (`functions/player.md`). If `pipeline/tmp/` is missing, follow the
last section of `tooling/SETUP_REPORT.md`.

Read first: `pipeline/SAFEGUARDS.md`, `CLAUDE.md`, then `reverse-engineering/PROJECT_STATE.md`.

- Mission: recover the original architecture from `pipeline/tmp/game/drakan.exe` and `dragon.rfl` (retail, Aug 1999)
  with Ghidra + Retrokit. Do not audit or rewrite the browser port in this stage.
- Tools are in `pipeline/tmp/tools/` (Ghidra 12.2, JDK 25, portable Python 3.15.3 with capstone, Retrokit 0.2.1) and
  `pipeline/tmp/downloads/retrokit-src/retrokit-0.2.1/`. Always start them through `pipeline/tmp/tools/run_retrokit.cmd`,
  and only after the owner has approved checkpoints 1 and 2 (`tooling/SETUP_REPORT.md`). Never run `claude mcp`
  commands without approval (checkpoint 3, `tooling/MCP_STATUS.md`).
- Binary hashes: `inventory/hashes.sha256`. Never mix retail, AiO (rebased, Feb 2000) and editor (Oct 1999) addresses.
- Earlier findings: `pipeline/ORIGINAL_ENGINE_NOTES.md` (capstone-era, re-check in Ghidra before calling them CONFIRMED).
- Open Level 1 questions that need this research: stair climbing (foot sphere 0.16 m vs 0.26-0.53 m steps), step-sound
  timing, breakable floor piece order, music zone fades, enemy behaviour in the walk run.
- Stage 1 done (23 Dec 2026): both retail binaries analysed; engine loads the game DLL at 0x00437ab0/0x00411c00 and
  talks to it only through the C++ object GetRFLInterface returns; the class table 0x10174788 maps every RFL class
  id of the data to a handler. Details: `functions/modules.md`, `ghidra/function_catalog.csv`.
- Stage 2 (23 Dec 2026): class schema = dragon.rfl resource OBJECTS/ROC (decoder `pipeline/tmp/re/roc_decode.py`),
  `structures/classes.md`; messages 1/2/4/8; engine frame order; +0x250 list LIKELY animation players.
- Stage 2, part 2: message 0x10 = hit event (0x00403ff0, record in 0x00483bc4); field accessor = object +0xa4
  slot 1 (schema index, -1); world pointer 0x1017ae98 = engine object 0x00483928 (LIKELY); LANDTYPES decoded;
  Rynn never reads her "Stairs" animation fields (LIKELY, `functions/player.md`). Useful helpers (tmp only):
  `pipeline/tmp/re/field_read_scan.py` (who reads field N), `human_control_values.py`, `mcp_schema.py`.
  Note: pass the launcher to `mcp_probe.py` with backslashes (`pipeline\tmp\tools\run_retrokit.cmd`); the
  `strings` tool filters with `pattern` (regex), not `query`.
- Known tool limit: Retrokit's `read_bytes` refuses `.rdata`/`.data` addresses; read data from the file
  (`pipeline/tmp/re/rfl_read.py`). `drakan.exe` has no relocations, so its pointer index is empty.
- Logging: `pipeline/handbook/LOGGING_METHODS.txt` (full guide + generated RE-only log).
- Next actions: `handoff/NEXT_ACTIONS.md`.
