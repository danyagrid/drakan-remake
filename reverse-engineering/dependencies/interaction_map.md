# Interaction map (preliminary, from import and export tables only)

Evidence level: PE tables are **CONFIRMED** for what is imported; purposes are **LIKELY** until checked in code.
Raw lists: `imports_exports.csv` (2,620 rows), graph: `dependency_graph.mmd`.

## Retail engine `drakan.exe` (2 Aug 1999, MSVC 6 linker 6.00, base 0x400000)
| Target | What is imported | Likely purpose |
|---|---|---|
| DDRAW | DirectDrawCreate, DirectDrawEnumerateA | display; Direct3D is not imported, so it must come from DirectDraw (QueryInterface, DirectX 6 era) |
| DSOUND | ordinals 1, 2 | DirectSoundCreate / DirectSoundEnumerate by ordinal |
| DINPUT | DirectInputCreateA | keyboard, mouse, joystick |
| WS2_32 | 22 functions by ordinal | network: the retail build already contains Winsock (postmortem: Winsock front end to the master server) |
| ole32 | CoInitialize, CoCreateInstance, CoUninitialize | COM objects; **DirectPlay has no import**, so it is probably created here (to confirm) |
| WINMM | mciSendCommandA | MCI (probably CD audio or video; to confirm) |
| KERNEL32 | LoadLibraryA, GetProcAddress, FreeLibrary, file and find functions | loads `dragon.rfl` at run time (to confirm the call site) |
| ADVAPI32 | Reg* | settings in the registry |
| comdlg32, COMCTL32, GDI32, USER32, MPR | dialogs, window classes, palette | launcher and window |

## Retail game DLL `dragon.rfl` (3 Aug 1999, base 0x10000000)
- Exports: `GetRFLInterface` (RVA 0x15650), `IsObjectLight` (0x15560), `RiotDllIdentifier` (0x15550), `DllMain` (0x15530).
- Imports only KERNEL32 (77), USER32 (3), ADVAPI32 (6): **no DirectX, no Winsock, no file format code from the OS
  besides KERNEL32**. Every engine service must arrive through interfaces handed over at `GetRFLInterface`. This fits
  the postmortem's split (game code calls engine classes, contains no platform code). CONFIRMED by tables, the
  handover mechanism LIKELY.
- Imports CreateProcessA and LoadLibraryA/GetProcAddress: purpose unknown, to check.

## RTTI
- Both retail modules contain RTTI type names only for the C++ runtime (iostream classes, type_info). The game's own
  classes have no RTTI, so the class map must be rebuilt from vtables and constructors, not from RTTI names.

## Versions (never mix addresses between them)
| Binary | SHA-256 | Built | Image base |
|---|---|---|---|
| `pipeline/tmp/game/drakan.exe` | 23630f48e20e8a9f42026501165ae1df407cfcee545a784ec930a4c25ee70648 | 1999-08-02 | 0x400000 |
| `pipeline/tmp/game/dragon.rfl` | 9b6496b65e962cf35dd1e18f424f2c8af08ceade78331dcc0b6da332ce844ac3 | 1999-08-03 | 0x10000000 |
| `Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Drakan.exe` | 0d0cbabc9a2603a9e467c8ee595806edd09c476ba37d9272f9badf0558bb598b | 2000-02-02 | 0x400000 |
| `Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Dragon.rfl` | cb5afb2177634f916f24198e278569de15d1d43dd3e6593f65ad0a9be0ed7089 | 2000-02-08 | 0x68700000 |
| `Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/Engine.exe` | 11a1cf38eefd8886a9a12ed3a3ca56008e7fa1201b98131dca2c4290f04cff27 | 1999-10-08 | 0x400000 |
The AiO `Dragon.rfl` is rebased (0x68700000) and rebuilt or patched (Feb 2000, 1.445 base), so all addresses differ.
The editor's `Engine.exe` (8 Oct 1999) is a later engine build than retail. The official 1.445 patch payload is inside
InstallShield 5 cabinets (`Drakan/drakan_patch445_eng/data1.cab`) and was not extracted (it would need a tool).

## Unresolved
- Where and how `drakan.exe` loads `dragon.rfl` and calls `GetRFLInterface`; the interface table layout.
- How DirectPlay is created (COM CLSID) and where Winsock replaces it.
- Whether `IsObjectLight` is called by the engine or the editor.

## Libraries and compilers (`retrokit info` on all 46 modules, 23 Dec 2026)
Raw output: `pipeline/tmp/reverse-engineering/info/`. Evidence: signatures, strings, Rich header (CONFIRMED as
detections; library use inside a subsystem still to be traced).
- Every Surreal binary (retail engine and game, editor `Engine.exe`, `Level Editor.exe`, `Modeler.exe`,
  `Control.rfl`, the Max 3.0 plug-ins, the demo) is **VC++ 6.0** by the Rich header.
- Every community addition (AiO `d3dim.dll`, `dinput.dll` wrappers, `DrakanServer.exe`, `miniupnpc.dll`,
  `natpmp.dll`) is **VC++ 7.1 (VS .NET 2003)**: a clean marker separating community files from original ones.
- The engine (`drakan.exe`, editor `Engine.exe`, `Level Editor.exe`) links **zlib 1.0.2** statically and uses DirectX.
  The game DLL `dragon.rfl` contains no recognised library.
- Editor `DEM.dll` (no Rich header, linker 3.04, time stamp 0): zlib and **IJG libjpeg 6a**; not MSVC 6 (compiler
  unknown).
- The official 1.445 patch `SETUP.EXE` uses the PKWARE Data Compression Library (an InstallShield installer).
- The disc's online-service files (`system/`, `programs/`) bundle zlib 1.1.2 and are third-party (no Surreal code).
