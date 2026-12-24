# World: terrain layers in memory (retail `dragon.rfl`)

Binary: retail `dragon.rfl`, SHA-256 `9b6496b65e962cf35dd1e18f424f2c8af08ceade78331dcc0b6da332ce844ac3`, base 0x10000000.
Raw output: `pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis/` (git-ignored). Names below are
proposals (`notes/names_world.csv` in that workspace), not original symbols. Started 23 Dec 2026 (stage 2, part 3).

## Entry points
| Address | Proposed name | Confidence | What it does |
|---|---|---|---|
| 0x100021d0 | `layer_height_at` | LIKELY | height and surface normal of one layer at x, z; 92 callers |
| 0x10002680 | `layer_find_below` | LIKELY | highest layer surface at x, z at or below a height y; 39 callers |
| 0x10002c60 | (unnamed) | UNKNOWN | the other layer picker `layer_height_at` uses when flag 2 is not set |
| 0x10002010 | (unnamed) | UNKNOWN | caller of `layer_find_below` (priority table row 8) |

The layer system object is reached as world (+0x194), world = the DLL global 0x1017ae98 (LIKELY the engine object
0x00483928, see `modules.md` section 7). 92 callers of `layer_height_at` include Rynn, Dragon Control, creatures and
projectiles, so terrain height is one shared query.

## Memory layout seen in the two functions (CONFIRMED offsets, meanings LIKELY)
Layer system object:
- +0x04 / +0x08: world size in cells (x, z); positions are rejected outside `size << 11` (2048 wu per cell).
- +0x0c: array of layer records, stride 0xa8.
- +0x14: number of layers (used when no start layer is given).
- +0x3c + i * 0x28: a 0x28-byte table indexed by the first byte of each vertex; its float is added to the vertex
  height (UNKNOWN purpose; candidates: per-vertex height group or animated offset).

Layer record (0xa8 bytes):
| Offset | Use in code | File field (`pipeline/FORMAT_NOTES.md` section 1) |
|---|---|---|
| +0x08 | float added to every vertex height | `f32 y` (layer base height) |
| +0x10 / +0x14 | cell origin x / z of the layer's rectangle | `x`, `z` |
| +0x18 / +0x1c | width / height in cells | `width`, `height` |
| +0x20 | cell array, 0x16 bytes per cell; bit 0 of the first byte = diagonal; shorts at +2 / +4 = left / right triangle, -1 = hole | 26-byte cell: `u16 flags; ref left; ref right; uv[4]` (UVs not kept here, or kept elsewhere) |
| +0x24 | vertex array, 10 bytes per vertex: byte 0 = table index, float at +6 = height | 4-byte vertex `u8 ?, u8 ?, u16 h` |
| +0x28 | layer kind: 0 floor, 1 ceiling, 2 between | `kind` |
| +0x44, +0x48, +0x4a, +0x4c, +0x54 | the column's list of neighbouring layers (count, range, index array) walked by `layer_find_below` | `u32 n; u32[n] visible layers` (LIKELY the same list) |

## Behaviour (from the code)
- Interpolation: the cell under x, z is split by its diagonal flag exactly as FORMAT_NOTES section 1 describes;
  the height is linear in the chosen triangle. CONFIRMED match between the exporter's reading and the engine.
- Normal: from the triangle's two edges with the 2048 wu cell size (flag 1 of the call skips normalising).
  Ceiling layers (kind 1) always flip the normal; "between" layers (kind 2, water) flip it when the query point is
  on the other side, so water surfaces work from above and below. CONFIRMED in code.
- Out of the layer's rectangle: `layer_height_at` picks a new layer (through `layer_find_below` with flags 5 or
  the caller's flags, or 0x10002c60 with 0x11) and recurses on it.
- `layer_find_below` flags: 1 = treat hole triangles as missing, 2 = only a surface below y (no fallback),
  4 = accept a surface below y only from floor layers (kind 0), 8 = accept a surface above y only from ceiling
  layers (kind 1), 0x20 = ignore ceiling layers, 0x10 = skip kind-2 (water) layers, 0x40 = do not remember the
  first surface above. Returns NaN when nothing fits. (Read from the conditions in the code; what each caller
  means by them is LIKELY.)

## Use by Rynn
See `functions/player.md`, "Ground state on terrain layers": her ground is read at her ORIGIN height, so a
higher layer surface still below her origin is taken as ground (LIKELY step-up rule on terrain); she falls
when her feet are more than 110 wu above the ground.

## Postmortem comparison
The postmortem's "layer-based landscape" with height-field layers that can lie above each other (caves, bridges)
is what these structures implement: several layers per column, each a height field, chosen by height. Historical
statement now backed by code (CONFIRMED for the query side; the renderer side is not traced).

## Collision service (drakan.exe, stage 2 part 4, 23 Dec 2026)
- The engine frame loop 0x0040aa80 sends messages 4 / 8 and runs the animation passes, but moves no object
  (CONFIRMED): each object moves itself and asks the collision service, world+0x1bc (exe global 0x00483ae4 ->
  object 0x0047f628, vtable 0x475374, built in 0x00407390). The DLL's DAT_1017ae98 is LIKELY that world object.
- Slots (CONFIRMED addresses, meanings LIKELY): +0 0x00404460 walks a segment through the 2048-wu cells (DDA) and
  tests each cell (0x00404780); +4 0x00403580 gathers contacts for one object from an N x N box of cells around it
  (usual call `(obj, &list, mode, 3)`), using the layer system and 0x00420e10 (the exe's `layer_find_below`);
  +8 0x00403ff0 sends hit event 0x10 (0x34-byte record); +0xc 0x00404430 is +8 with an extra 0.
- 0x00403b00 (per cell, from +4) walks the cell's object chain; a class-pair byte table at service+0x4d0 decides
  per pair: bit 1 = solid test, bit 2 = flag passed on, bit 4 = also test inactive objects, bit 8 = touch only.
  Objects with flag 0x400000 are skipped. A solid pair goes to 0x00402230 (narrow phase, next section), which appends
  contact points (0x18 bytes each) to a contact record (0x24 bytes: flags, two point arrays, other object at +0x20).
  Record flag bit 1 = solid contact, bit 2 = touch. The call returns true when the list is not empty.
- 57 DLL call sites use these slots. Rynn's is 0x10064530 (see functions/player.md).

## Narrow phase 0x00402230, read in full (drakan.exe, 23 Dec 2026)
- It walks two bound trees against each other. CONFIRMED: the only tests are sphere against sphere (centre distance
  at most the sum of the radii) and sphere against oriented box (0x00401b70). Two box objects are never tested against
  each other. There is no polygon test, no surface normal and no step height in it.
- The model (object +0x74) holds the tree: short +0x8c = type (0 spheres, 1 boxes), short +0x8e = number of bounds,
  +0x90 = pairs (first child, next sibling), +0x94 = spheres (16 bytes), +0x98 = boxes (0x3c bytes: corner, three edge
  vectors, three more words). With no list it uses the outer sphere (+0x28) or outer box (+0x38). Allocated in
  0x00423ad0. CONFIRMED, and it is `.mod` record 0x0207 field for field (`pipeline/FORMAT_NOTES.md` section 5).
- Objects with a skeleton always count as sphere trees; their sphere centres follow the animated points. A sphere is
  skipped while its joint is switched off. CONFIRMED in code.
- A contact entry (0x18 bytes) = own bound number, other bound number, sphere centre (3 floats), radius; at most 20 per
  side. So a contact says WHICH sphere touches WHICH box, not where the surface is. CONFIRMED.
- The segment query's object test 0x004049e0 walks the same trees (0x00405260 box, 0x00405140 sphere) and returns true
  at the first leaf hit. CONFIRMED for the parts read (the first 250 of 289 lines).
- In the file each box carries the numbers of the polygons it covers, so polygon-exact collision is possible after a
  box contact. The game library does so for Rynn (0x100046e0, see
  `functions/player.md`). CONFIRMED that it tests polygons; that it takes them from these lists is LIKELY.

## Open
- 0x10002c60 and 0x10002010; where the layer records are filled from the `.lvl` record 0x0001 (loader not located).
- The +0x3c table (0x28-byte entries) and why vertices keep a byte index into it.
- (answered for Rynn) The response after slot +4, which puts her on a model step: `functions/player.md`.

## Traps, boulders, zones (24 Dec 2026)
CONFIRMED unless marked. Details and numbers: `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`, "Hazards".
- Mover contact 0x100390f0. Pushable 0x10043380 (start 0x10043690, tick 0x10043ed0, ground 0x10044460, contact 0x10044b40, amount 0x10045210, messages
  0x10045a90, breaking 0x10045ca0, health 0x10046080). Particle fountain and death zone 0x100a2a00 (0x100a2b10, 0x100a2dc0, 0x100a2f40, 0x100a3920).
- River current 0x10034cc0 (only registers itself; Rynn's side is in `player.md`). Visibility toggler 0x10092d80 changes the drawn bit only.
- 0x1002a530 is class 0x11 (building), not the boulder: a dead end that cost an hour. Look handlers up in the class table at 0x10174788.
