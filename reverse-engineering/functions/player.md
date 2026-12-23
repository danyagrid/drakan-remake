# Player (Rynn) — binary findings

Class 9 "Human Control" in `dragon.rfl` (retail, SHA-256 9b6496b6...). Evidence labels as in `../README.md`.
Raw output (decompiled slices) stays in `pipeline/tmp/re/` and is not tracked.

## Structure (23 Dec 2026)
- Handler 0x10068470: messages 1 (build the C++ object, vtable 0x1016bad8), 2 (free), 4 (per frame), 8 (after
  the animation pass). CONFIRMED.
- Message 4 calls 0x10069500 (7,671 bytes, 52 callees) unless the object is flagged for removal or the
  multiplayer check sends it elsewhere; 0x10069500 is the per-frame movement / state function. LIKELY.
- The engine object of Rynn is at her C++ object +0x58 (`param_1[0x16]`): position at +8 / +0xc / +0x10, the
  model / animation state at +0x78, the field accessor at +0xa4. CONFIRMED for the accessor, LIKELY for the rest.
- Creation-time setup 0x10068cf0 reads Ready, Walk, Run, the strafe clips, Run Speed and Multiplayer Speed Scaling.

## Rynn's template values (retail `common/system/system.odb`, class record 2640 "Rynn")
- Run Speed 1.1 lu/s (the schema default is 0.7), Walk Speed 0.4 lu/s; Foot Sphere = 15 (an index into the
  model's bounding-sphere table, see below); Stairs Up = animation 512, Stairs Down = 651, Ladder Up 1 = 491.
  It is the only Human Control template in the retail databases.

## Foot sphere (field 26) — LIKELY
- 0x1006b970 (from the create-time setup) saves the height of sphere number "Foot Sphere" of the model
  (model +0x9c: 16-byte sphere entries, word 1 = index of a 12-byte point in the table at +0x14) to Rynn +0x866.
- 0x1006b9e0 moves that sphere down to at least -100 units; 0x1006ba70 puts the saved height back and clears flag
  0x80000 at Rynn +0x79e. Their callers read the crouch clips (Noncombat / Combat To Crouch, Waddle Forward) and
  Roll Back, so the foot sphere is moved out of the way while crouching or rolling. Not a stair mechanism.

## Stairs — LIKELY: the retail code never reads the six "Stairs" animation fields
- First found on 23 Dec 2026 during the port work (handbook guide section 4.12, search over 0x10070000-0x1007c000);
  re-checked here over the whole library with three recall-checked searches. Same result.
- From 4.12 (measured from data): Foot Sphere 15 has radius 0.16 m and sits 0.914 m below Rynn's origin; the
  steps of the tavern stairs rise 0.26-0.53 m, so how she gets over them is the open question.
- Fields 99-104 (Stairs Up, Stairs Down, Stairs Up / Down Idle L / R) are filled in Rynn's template, but no code
  in Rynn's part of the library reads them. Three searches, recall checked on index 7 (Ready, 108 reads found):
  a decompiled-code search for literal indices, a byte search for `push -1; push idx`, and a disassembly sweep for
  `push idx` followed by `call [reg+4]`. The only reads of indices 99-104 are in Dragon Control code (whose
  fields 99-104 are different fields) and in two other classes. Ladder fields are read (88 and 95 inside
  0x100787a0, called from 0x10069500), which shows the method finds this kind of read.
- Consequence for the port: climbing stairs in the original is not a separate animation state; it has to come
  from the general ground movement and collision response (not yet located). Still open: an indirect read through
  a table of indices would escape all three searches.

## Open
- Where the ground / step response runs (inside 0x10069500's callees or an engine call), the foot sphere's role
  there, and the step height it allows.
