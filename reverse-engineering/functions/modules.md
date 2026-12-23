# The module system: engine, game DLL and classes (first pass, 23 Dec 2026)

Binaries: retail `drakan.exe` (SHA-256 `23630f48...`) and retail `dragon.rfl` (`9b6496b6...`); full hashes in
`inventory/hashes.sha256`. Workspaces: `pipeline/tmp/reverse-engineering/retrokit/*_retail_analysis/`.
Function details: `ghidra/function_catalog.csv`.

## 1. How the engine takes in the game code — CONFIRMED
1. `drakan.exe` 0x00437ab0 builds the library file name ("Dragon.rfl" is a string in the engine; the editor's file
   dialog speaks of "Riot Function Libraries (*.rfl)") and calls 0x00411c00.
2. 0x00411c00: `LoadLibraryA`; the export `RiotDllIdentifier` must return 0x101 or 0x80000101, otherwise the library
   is freed and the load fails (error -11). A previously loaded library is freed.
3. Back in 0x00437ab0: `GetProcAddress("GetRFLInterface")`, call it, keep the returned object in the engine global
   0x00483bf4, call its virtual method 0 and hand the result to 0x00408a70.
4. From then on the engine calls the game only through that object: 46 call sites use vtable offsets +0x00 ... +0xa4
   (about 42 methods), for example +0x0c, +0x10, +0x14, +0x18, +0x1c, +0x20/+0x24 (with a 0x10000 flag), +0x34,
   +0x50, +0x7c ... +0xa4.

## 2. The game's interface object — CONFIRMED
- `GetRFLInterface` (0x10015650) returns the address of a global object at 0x1017aeb8 (uninitialised data).
- A static initialiser (0x10015520) writes the vtable pointer 0x1016b794 into it: a C++ object with virtual methods,
  so the game's whole interface is that vtable. First slots: 0x100155a0 (returns 0x1017aec0), 0x10015590 (returns
  the class table), 0x10013600, 0x100139c0, 0x10014a70, 0x10022c80, 0x100147c0, ...
- `dragon.rfl` imports no DirectX and no network API: engine services must reach it the other way, through an engine
  object given to it (candidate: slot 2, 0x10013600; the global 0x1017ae98 is used with virtual calls at +0x1a0) —
  LIKELY, to confirm.

## 3. The class table: data meets code — CONFIRMED (shape), LIKELY (meaning of fields)
- 0x10174788 in `dragon.rfl`, 143 records of three 32-bit values, ending with a zero record at 0x10174e3c.
- Value 1 is the **RFL class id**: the same number every class record (0x0102) of the original `.odb` databases
  carries. All 77 class ids used in the 4,203 retail class records appear in the table [measured].
- Value 2 is a code address in 132 records: a per-class function taking (object, message). Example 0x100d65d0 acts
  only on message 1; Rynn's (class 9) is 2,083 bytes calling 44 functions. These are the "modules" of the
  postmortem: the engine sends numbered messages, each class's handler reacts.
- Value 3: a size or count (Dragon 1,996, Rynn 3,408, Camera 364); meaning not yet proven.
- First records are the game's singletons: 28 Dragon, 9 Rynn, 27 Camera, 51 Stomp (scene) Player, 141 GUI.
- `IsObjectLight` tells a caller which classes are lights: 132 (Static Vertex Light) and 133 (Dynamic Light).

## 4. Against the postmortem
- "Game code and engine are separate projects; engine classes are the interface": matches. The engine is
  `drakan.exe`, the game is a DLL loaded by name and reached through one C++ interface object.
- "No scripting language; modules with parameters": matches so far. The table maps each data class to native code;
  no interpreter or script format has been seen. The parameters are the class records' fields (FORMAT_NOTES.md).
- "The editor is a generic interface": `Control.rfl` (editor) exports the same `GetRFLInterface` and
  `RiotDllIdentifier`; the editor's `Engine.exe` is a later build of the same engine — LIKELY the same mechanism.

## 5. Open
- The message numbers and what each means; who sends them (engine) and how object links forward them.
- Where field descriptors are registered and read (0x0102 fields -> object memory).
- What slot 0's result (0x1017aec0) is and what 0x00408a70 does with it.
