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

## 6. Stage 2 (23 Dec 2026): the schema, the messages and the frame loop — CONFIRMED unless marked
- **The schema is a resource.** `drakan.exe` 0x00429b00 loads the Win32 resource `OBJECTS` of type `ROC` from the
  game library (through 0x00411cc0) and, for every 0x0102 class record of a level's object database, looks up its
  RFL class id there. Unknown id: "invalid update function!"; field count different from the resource: "parameters
  do not match the RFL!"; database version other than 0x102: "Unsupported object database version!".
- The resource lists 145 classes (id, category from the `TYPES` resource, name, groups of fields; each field has a
  name, a type code and a default). All 4,203 retail class records match it exactly (count, names, type codes).
  The full class list: `structures/classes.md`.
- **Messages:** the engine calls each object's handler through object+0xa8 with (object, message):
  1 create (0x004298a0), 2 destroy (0x004292d0), 4 update and 8 second pass (frame loop 0x0040aa80).
  Rynn's handler (class 9 "Human Control", 0x10068470) implements exactly 1, 2, 4 and 8; message 1 builds a C++
  object with its own vtable (0x1016bad8), message 2 frees it.
- **Frame order** (0x0040aa80): a pass over the engine's +0x250 list (two functions on each entry's +0x78),
  message 4 to two object lists (+0x220, +0x22c), two more functions over the +0x250 list, message 8 to two
  more lists (+0x238, +0x244), then message 4 to the object at +0x260. Objects flagged bit 31 at +4 are deleted.
  The +0x250 list: first guessed to be movement / collision; reading 0x00416d60 corrected that - it steps a frame
  index forwards or backwards (flag bit 0), walks 16-byte keyframes and resets 0x68-byte channel records, so the
  list is LIKELY the engine's animation players (0x00417a20, the second pass, still to read). Order per frame:
  objects update (4), animations advance, objects see the result (8).
- The game library reads the same engine object: its global 0x1017ae98 is used at +0x1ac, +0x194, +0x260, +0x29c,
  +0x2a0 — LIKELY the engine's world object handed to it (to confirm through interface method 2).
- 11 classes have no handler (data only): Level Properties, Inventory, Level Map, Standard / Blended Material,
  User Interface Properties, Bounding Sphere, Null Marker, Player Skin, Multiplayer Sounds, Water Effect Properties.

## 7. Stage 2, part 2 (23 Dec 2026): hit messages, the field accessor, the world pointer
- **Message 0x10 = hit / collision event — CONFIRMED.** Engine 0x00403ff0 stores a pointer to a 0x34-byte hit
  record in global 0x00483bc4 (its size, 0x34, in 0x00483bc8; the previous pair is saved and restored, so hits can
  nest), then sends message 0x10 to the object that was hit and, when asked (argument 6), to the hitter too.
  Before each send it fills record word 8 with the *other* object and words 9 / 10 with two pointers into a contact
  block (swapped per side). In multiplayer the same function packs the event into a network message (types 0x0e /
  0x0f) and asks the game library (interface slot +0x34) whether the pair may interact.
  Other senders of 0x10: 0x004553c0 and 0x004554f0. Message 0x20 is sent by 0x0040f320 and 0x00455630 (meaning
  UNKNOWN; Dragon Control passes the same global record to its vtable slot 0).
- The full list of engine message sends found by a code search: 1, 2, 4, 0x10, 0x20 (message 8 is sent from the
  frame loop through another code path, see section 6).
- **Dragon Control's handler 0x1004ff90** implements 1, 2, 4, 8, 0x10 and 0x20; on 0x10 it calls 0x10055c70,
  which the library's own error text names `DragonControl::HandleCollision()` (original method name, from a
  string; CONFIRMED). Rynn's handler implements only 1, 2, 4, 8 — her collision handling is not driven by 0x10.
- **Field accessor — CONFIRMED.** Game code reads an object's class fields with
  `engine_object->(+0xa4)->slot 1 (field index, -1)`, which returns a pointer to the field's value; the index is
  the field's position in the ROC schema (`structures/classes.md`). Check: in Rynn's per-frame code (0x10069500)
  all 22 literal indices fit their use (7 Ready, 8 Walk, 9 Run, 13 Run Speed, 14 Walk Speed, 15 Walk Back Speed,
  19 Roll Speed, 22 Roll Damping, 178-188 the ground transition clips, 58-60 the one-handed movement clips). Some
  calls pass 1, 2 or 3 instead of -1 as the second argument (0x10071740) — meaning of that argument UNKNOWN.
- **The library's world pointer 0x1017ae98 = the engine object at 0x00483928 — LIKELY (three matches).** Interface
  slot 2 (0x10013600) sets it from a function pointer the engine supplies (0x1017aec4). Offsets line up with engine
  globals: +0x1c = 0x00483944 (the frame time: written each frame from QueryPerformanceCounter or timeGetTime in
  0x00407d00, previous value in 0x00483948; Rynn's timers subtract it), +0x1ac = 0x00483ad4 (both binaries read
  its +0x46 the same way; LIKELY the multiplayer session), +0x29c = 0x00483bc4 (the hit record above).
  The engine's own code calls 0x00483928 through a vtable and passes it to its object-list functions.
- **LANDTYPES resource — decoded.** Count (76), then 8-byte entries (name offset, colour 0x00RRGGBB), then names:
  "Normal", "Water, Still", water currents (slow / medium / fast, 8 directions each), "Water Phase 0-7",
  "Shallow Water 92%...60%", "Warping Phase 0-7", "Ceiling Water" (3 kinds), "Underwater 1-8", four colour
  entries, plus "Reserved" slots. These are the names of the per-vertex "atmosphere" byte of terrain layers that
  the exporter already reads (`pipeline/exporter/srsc.py`). The colour is LIKELY the editor's display colour.
