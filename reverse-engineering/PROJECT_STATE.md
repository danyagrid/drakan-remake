# Project state (23 Dec 2026)

## Done
- Postmortem read in full (local PDF in `drakan-refs/`): `references/POSTMORTEM_ANALYSIS.md`.
- Environment detected (project only). Ghidra 12.2, Temurin JDK 21.0.13.1+2, portable Python 3.15.3, capstone 5.0.9
  wheel and Retrokit 0.2.1 source downloaded from official sources, checksums verified, unpacked into `pipeline/tmp/`.
  **Nothing downloaded has been run.**
- Retrokit inspected by reading (pure Python, one dependency, no install hooks, no network; writes `~/.retrokit` and
  temp files, which the launcher redirects; default output next to the exe, which the guard blocks).
- Launcher `pipeline/tmp/tools/run_retrokit.cmd` + guard `rk_guard.py` written, not run.
- Inventory of 46 executable modules with SHA-256 (`inventory/`), by header, not by extension.
- Preliminary dependencies from import and export tables (`dependencies/`).

## Analysed binaries
None in Ghidra yet. Retail (authoritative):
- `pipeline/tmp/game/drakan.exe` SHA-256 `23630f48e20e8a9f...` (full hash in `inventory/hashes.sha256`)
- `pipeline/tmp/game/dragon.rfl` SHA-256 `9b6496b65e962cf3...`

## Workspaces / MCP
None / not configured (approval checkpoints 1-3 open).

## Confirmed relationships (PE tables)
- `dragon.rfl` exports GetRFLInterface, IsObjectLight, RiotDllIdentifier; imports no DirectX and no network API.
- `drakan.exe` imports DirectDraw, DirectSound (by ordinal), DirectInput, Winsock (22 by ordinal), COM, MCI,
  LoadLibrary/GetProcAddress.
- No RTTI for game classes (only C++ runtime iostream classes).

## Hypotheses (LIKELY, to test)
- The engine loads `dragon.rfl` and calls GetRFLInterface to get the game's class table (the postmortem's
  engine / game split and the editor's "generic interface").
- DirectPlay is created through COM; Winsock is used for the master server already in retail.
- The per-class field descriptors found earlier in the databases (0x0102 records) are produced by class code in
  `dragon.rfl`, and the editor reads them the same way (`Control.rfl` exports the same interface).

## Contradictions
None yet.

## Unknown
Everything in the code beyond the earlier capstone findings in `pipeline/ORIGINAL_ENGINE_NOTES.md` (to re-check in Ghidra).

## Next
See `handoff/NEXT_ACTIONS.md`.
