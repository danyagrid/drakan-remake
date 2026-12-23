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

## Ground state on terrain layers (stage 2, part 3, 23 Dec 2026)
- Rynn's ground update is 0x1005b310 (6 860 bytes; the 110 wu check at 0x1005b5b3 sits inside it). CONFIRMED from
  the disassembly at 0x1005b528-0x1005b5e2:
  - ground height = 0x100021d0 (`layer_height_at`, name proposed) called on the world's layer system (world +0x194)
    with her current layer index (engine object +0xac), her x and z, and her ORIGIN height y (engine object +0xc),
    not her feet; it also returns the surface normal.
  - if (engine object [+0x74] +0x3c) + y - ground > 110 wu she changes to state 6 (the air state) through 0x1005a830;
    the +0x74 / +0x3c value is LIKELY the offset from her origin down to her feet (UNKNOWN which structure).
- 0x100021d0 interpolates one height-field layer: 2048 wu cells, two triangles per cell (diagonal chosen by bit 0 of
  the 0x16-byte cell record), corner heights = vertex height + per-cell offset + layer base. Outside the layer's
  rectangle it asks 0x10002680 (`layer_find_below`) for another layer and recurses.
- 0x10002680 walks the layers listed for that column and returns the highest one whose surface at x, z is at or
  below the given y (flags: 1 skip holes, 2 below only, 4 / 8 / 0x20 filter layer types, 0x10 skip type-2 layers).
- Consequence (LIKELY): on terrain, a step up to another layer is accepted whenever the new surface is below her
  origin, so the step-up limit on layers is her feet-to-origin height, not a separate step value; the 110 wu rule
  only limits stepping down before she falls. Where the new height is applied to her position is not traced yet.
- Not covered: stairs that are models (the tavern's are), whose collision is the engine's model / polygon test.

## Contacts with models (0x10064530, Rynn vtable slot 21 via 0x10070cd0; 23 Dec 2026)
- Sets the class-pair table of the collision service for her (calls on world+0x1bc -> +0x4c8 slots 8 / 0xc /
  0x10 / 0x1c / 0x20 / 0x28 with class numbers), then calls slot +4 `(her object, &list, 1 or 5, 3)`: mode 5 when
  her flag +0x7a2 bit 2 is set (CONFIRMED). If her current animation is the one in field 0x51 (Roll Back), her
  object is lifted 50 wu before the query and lowered after it (CONFIRMED code, purpose UNKNOWN).
- Contacts are sorted into three lists of 0x58-byte entries (CONFIRMED): touch-only (record bit 2) at +0xac2,
  solid with a static object (+0x78 == 0) at +0xab6, solid with a moving object at +0xaaa. Every solid contact
  gets hit event slot +8 `(record, her, other, 0, 0, 1, 0)`. Touch contacts with class 9 or 10 objects, or with
  two given class handlers, go to 0x100705d0 and then to a pick-up / use list at +0xa9e.
- No step height appears in this routine (CONFIRMED by reading it): the model step limit is not found yet. The
  port keeps MAX_STEP_HEIGHT 0.52 m as an estimate (engine/src/modes/onfoot/OnFootMode.ts).

## Port test (23 Dec 2026)
- `npm --prefix engine run test:collision` runs `engine/scripts/collision_course.ts`: original box / ramp test
  geometry through the real CollisionWorld at 60 Hz, 30 Hz and uneven frame times. 61 of 61 pass: steps 0.1 to
  0.5 m climbed; 0.6, 0.8 and 1.2 m blocked; stairs, running and walking; 0.15 m ledge followed with no air time;
  0.5 m and 3 m drops land once; 20 deg slope walked; 70 deg not; low bar and low headroom block; surfaces read.

## Open
- The model (polygon) collision response that lifts her over model steps (the exe narrow phase 0x00402230 and
  what her code does with the solid lists), and where 0x1005b310 writes the ground height back to her position.
- The structure behind engine object +0x74 / +0x3c (LIKELY the feet offset).
