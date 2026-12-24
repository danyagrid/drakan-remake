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
- No step height appears in this routine (CONFIRMED by reading it); it is in the polygon test, next section. The
  port's MAX_STEP_HEIGHT is 0.495 m since 23 Dec (engine/src/modes/onfoot/rynnBody.ts), from that test.

## How she gets onto model steps (stage 2, part 6, 23 Dec 2026)
World units: 2048 per LU, 512 per metre. Order of events, all in retail `dragon.rfl`:
1. The hit event reaches her handler 0x10068470 -> 0x10065450, which sorts out object classes (ladder, pushable ...)
   -> 0x100657f0, her response to one contact. CONFIRMED (call chain).
2. 0x100657f0 reads class field 26 "Foot Sphere" (index 0x1a pushed at 0x10065ef2) and hands it with the contact list
   to the polygon test 0x100046e0. CONFIRMED.
3. 0x100046e0 goes through the polygons near the touching spheres. A polygon counts when the sphere's centre is at most
   one radius away from its plane. For the foot sphere on a walkable polygon the reach is **radius + 155 wu (0.30 m)**
   (0x10006468-0x100064b4). A second sphere (number 4, set by the caller) gets 100 wu more. CONFIRMED in the
   disassembly.
4. Walkable (0x100089c0): surface normal y above 0.7 (about 45 degrees). Between 0.4 and 0.7 a further check with a
   400 wu limit decides. CONFIRMED for the numbers; the further check is not read in full.
5. If a walkable polygon is found, 0x10009a80 stores it as her support: object at Rynn +0x10c with a counted reference to
   the model (+0xc) and the triangle's corners and normal (+0x58, +0x64, +0x70, +0x7c). CONFIRMED.
6. After the contacts, 0x10070cd0 sets her height once per frame while flag +0x64 bit 0x40 (on the ground) is set:
   from the support triangle (0x1000a9b0) if there is one, else from the terrain layer (0x1002ab60) less 23.6 wu.
   CONFIRMED. This also answers where the ground height is written back.
- So there is no "step up" move: a tread the foot sphere can reach becomes the ground, and she is put on it.
- Resulting limit (LIKELY, calculated): foot sphere radius 0.16 m (82 wu) + 155 wu = 0.46 m above the sphere's centre, or
  about 0.62 m above its lowest point. That point lies under the floor: standing, the sphere's centre is only 16.5 wu
  above the ground (her model's lowest point, less the 23.6 wu of step 6; the sphere is on the root joint, so it does
  not rise with her feet). So the highest step she gets onto is 16.5 + 82 + 155 = 253.5 wu = **0.495 m above the
  ground**. Not checked against the running original.
- The game's stair models rise 0.26-0.35 m per step (the tavern stairs 0.26-0.27 m). The "0.26-0.53 m" of older notes
  was measured on our engine's lifts, which sometimes took two treads at once.
- Steep polygons (normal y 0.7 or less) push her out; the push is made horizontal while she is on the ground.
- She leaves a support when her feet are more than 110 wu (0.21 m) above the ground: state 6 (air). CONFIRMED.
- A support is dropped, and polygons are treated as walls, in more cases (jumping, sliding, moving platforms); those
  branches of 0x100657f0 are only partly read.

## Port test (23 Dec 2026)
- `npm --prefix engine run test:collision` runs `engine/scripts/collision_course.ts`: original box / ramp test
  geometry through the real CollisionWorld at 60 Hz, 30 Hz and uneven frame times. 61 of 61 pass: steps 0.1 to
  0.5 m climbed; 0.6, 0.8 and 1.2 m blocked; stairs, running and walking; 0.15 m ledge followed with no air time;
  0.5 m and 3 m drops land once; 20 deg slope walked; 70 deg not; low bar and low headroom block; surfaces read.
- That script was not in the downloaded project, so it was written again on 23 Dec with 38 cases (no surface names, no
  platforms, no 0.5 m drop): 38 of 38 pass with the 0.495 m limit. It tests the game's fixed 1/60 s step from eight
  starting distances; other step lengths never occur in the game and are printed as notes only.
- Known difference: on terrain layers the original accepts higher steps (section above); the port uses 0.495 m for both.

## Open
- The rest of 0x100046e0 (11,458 bytes, mostly polygon clipping) and 0x100657f0 (jumps, slides, moving platforms).
- The caller of 0x10058a10 / 0x10054bd0, another walker class that uses the same support object with -95 wu.
- The structure behind engine object +0x74 / +0x3c (LIKELY the feet offset).

## Currents and hits (24 Dec 2026)
- 0x10064530 stores the current she touches (+0x290) and her "home" (+0x292); 0x10085450 turns it into a velocity, eased over 0.8 s; 0x100741a0 uses it
  only while she swims when "Usage" is 0. CONFIRMED.
- Hits: 0x1006b330, gate 0x10082db0. No pause between two hits was found. LIKELY there is none: hits are single events.
- Which function plays which move: `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`, sections 12 to 13c.
