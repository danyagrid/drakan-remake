# Project state (23 Dec 2026, stage 2, part 6 done)

**Start here.** Newest results first; older sections below stay valid unless this part says otherwise.
- Parts 3-4 (terrain layers, collision service): `functions/world.md`, `functions/player.md`, guide 4.17.
- Part 5: the engine collides spheres with spheres and with boxes only (drakan.exe 0x00402230, read in full). The bounds
  come from `.mod` record 0x0207, now decoded for all 3,122 models (`pipeline/FORMAT_NOTES.md` section 5; guide 4.19).
- Part 6: **model steps answered.** Rynn's foot sphere reaches its radius + 155 wu (0.30 m) to a walkable polygon, which
  becomes her support; her height is then taken from that triangle (`functions/player.md`; guide 4.20).
- Tools were rebuilt on a second machine; the launcher is now `pipeline/tools/re/rk.py` (`tooling/SETUP_REPORT.md`, last
  section). `run_retrokit.cmd`, `rk_guard.py`, `mcp_probe.py` and other `pipeline/tmp/re/` helpers named in older text no
  longer exist.
- Inventory: 66 modules (the installed copy `Game/` added). `Game/` is damaged: 105 files are all zero bytes.
- The port was changed only for graphics speed (potato preset), not for these findings
  (`pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md`, last section).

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

- Stage 2: the game library's own class schema (resource OBJECTS/ROC, 145 classes; all 4,203 retail class
  records match it exactly) in `structures/classes.md`; handler messages 1 create / 2 destroy / 4 update / 8 second
  pass and the engine's frame order (`functions/modules.md` section 6); guide section 4.15.
- Stage 2, part 2: message 0x10 = hit event (engine 0x00403ff0), the field accessor (object +0xa4, slot 1, by
  schema index), the world pointer, LANDTYPES decoded (`functions/modules.md` section 7); first player findings
  and the stair result (`functions/player.md`); catalog now 31 functions; guide section 4.16.

## Analysed binaries
- `pipeline/tmp/game/dragon.rfl` SHA-256 `9b6496b65e962cf3...`: 5,036 functions (1,293 named).
- `pipeline/tmp/game/drakan.exe` SHA-256 `23630f48e20e8a9f...`: 2,365 functions (303 named).
  Full hashes in `inventory/hashes.sha256`.

## Workspaces / MCP
- `pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis/`, `.../drakan_exe_retail_analysis/`.
- `.mcp.json` (servers `retrokit-rfl`, `retrokit-exe`): written, tested by stdio client; approved by the owner 23 Dec (loads in a new session); stays out of git (owner, 23 Dec; in `.gitignore`).

## Confirmed (CONFIRMED)
- The engine loads the game library by name (0x00437ab0 -> 0x00411c00), requires RiotDllIdentifier() == 0x101 or
  0x80000101, calls GetRFLInterface and keeps the returned C++ object (0x00483bf4); 46 call sites use its vtable.
- GetRFLInterface returns the global object 0x1017aeb8 whose vtable is 0x1016b794.
- The class table at 0x10174788 (143 records) is keyed by the RFL class id stored in every `.odb` class record;
  all 77 ids used by the retail data are in it. IsObjectLight = ids 132 (Static Vertex Light), 133 (Dynamic Light).

- The class schema lives in dragon.rfl as the Win32 resource OBJECTS/ROC; the engine refuses class records whose
  id or field count do not match it. Messages: 1 create, 2 destroy, 4 update, 8 second pass (engine 0x0040aa80).
- Message 0x10 = hit event with a 0x34-byte record in engine global 0x00483bc4; Dragon Control handles it in
  `DragonControl::HandleCollision()` (name from the library's own string); Rynn's handler does not take 0x10.
- Class fields are read by schema index through object +0xa4, slot 1 (22 of 22 indices in Rynn's frame code fit).
- Frame time = engine global 0x00483944 (from QueryPerformanceCounter / timeGetTime).

## Hypotheses (LIKELY, to test)
- The third class-table value is an object size (fits Rynn; too small for Detector / Map Trigger to be sure).
- The engine's +0x250 list holds animation players, advanced between messages 4 and 8.
- The library's world pointer 0x1017ae98 is the engine object 0x00483928, set in slot 2 (0x10013600) from an
  engine-supplied function (three offsets match engine globals).
- The retail code never reads Rynn's six "Stairs" animation fields (three recall-checked searches found no
  read); stair climbing must come from general movement and collision. Foot sphere: moved away while crouching
  or rolling (0x1006b970 / 0x1006b9e0 / 0x1006ba70).
- DirectPlay is created through COM; Winsock is used for the master server already in retail.

## Contradictions
None yet.

## Unknown
- (answered in part 6: the step response) Message 0x20; what
  slot 0's result (0x1017aec0) is; the field type codes above 16 (flags such as 0x1000 = list).
- Everything else beyond the earlier capstone findings in `pipeline/ORIGINAL_ENGINE_NOTES.md` (to re-check in Ghidra).
