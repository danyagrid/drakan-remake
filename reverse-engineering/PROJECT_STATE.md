# Project state (23 Dec 2026, end of stage 1)

## Done
- Postmortem read in full (local PDF in `drakan-refs/`): `references/POSTMORTEM_ANALYSIS.md`.
- Tools inside the project only, with the owner's approval (checkpoints 1-3): Ghidra 12.2, Temurin JDK 25.0.5.1+2
  (Ghidra 12.2 needs Java 25; JDK 21 also downloaded, unused), portable Python 3.15.3 with pip run from its wheel,
  capstone 5.0.9, Retrokit 0.2.1. Started only by `pipeline/tmp/tools/run_retrokit.cmd` + guard `rk_guard.py`.
  Redirection checked before and after every run: nothing written outside the project (`tooling/SETUP_REPORT.md`).
- Inventory of 46 executable modules with SHA-256 (`inventory/`); `retrokit info` on all 46.
- Preliminary dependencies from import and export tables (`dependencies/`).
- Ghidra analyses of retail `dragon.rfl` and `drakan.exe`; MCP servers in `.mcp.json`, tested with real queries.
- First pass on the engine / game interface and the class table: `functions/modules.md`,
  `ghidra/function_catalog.csv` (14 functions), name proposals in the workspaces.
- Every step logged for a reader without context: `pipeline/handbook/REVERSE_ENGINEERING_GUIDE_CHRONOLOGICAL.txt`
  sections 4.13-4.14 and the RE-only `pipeline/handbook/REVERSE_ENGINEERING_LOG.txt` (`LOGGING_METHODS.txt`).

## Analysed binaries
- `pipeline/tmp/game/dragon.rfl` SHA-256 `9b6496b65e962cf3...`: 5,036 functions (1,293 named).
- `pipeline/tmp/game/drakan.exe` SHA-256 `23630f48e20e8a9f...`: 2,365 functions (303 named).
  Full hashes in `inventory/hashes.sha256`.

## Workspaces / MCP
- `pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis/`, `.../drakan_exe_retail_analysis/`.
- `.mcp.json` (servers `retrokit-rfl`, `retrokit-exe`): written, tested by stdio client; app approval pending.

## Confirmed (CONFIRMED)
- The engine loads the game library by name (0x00437ab0 -> 0x00411c00), requires RiotDllIdentifier() == 0x101 or
  0x80000101, calls GetRFLInterface and keeps the returned C++ object (0x00483bf4); 46 call sites use its vtable.
- GetRFLInterface returns the global object 0x1017aeb8 whose vtable is 0x1016b794.
- The class table at 0x10174788 (143 records) is keyed by the RFL class id stored in every `.odb` class record;
  all 77 ids used by the retail data are in it. IsObjectLight = ids 132 (Static Vertex Light), 133 (Dynamic Light).

## Hypotheses (LIKELY, to test)
- Each class record's code address is a message handler (object, message number); the engine drives objects by
  numbered messages. The third value of a record is an object size.
- The engine hands its own interface to the game through vtable slot 2 (0x10013600); 0x1017ae98 is that object.
- DirectPlay is created through COM; Winsock is used for the master server already in retail.

## Contradictions
None yet.

## Unknown
- Message numbers and meanings; field registration; what slot 0's result (0x1017aec0) is.
- Everything else beyond the earlier capstone findings in `pipeline/ORIGINAL_ENGINE_NOTES.md` (to re-check in Ghidra).
