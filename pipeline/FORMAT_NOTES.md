# Riot Engine Format Notes (Ruined Village, retail `data1.cab`) 🥞

**[M]** measured by probes on the retail files, **[D]** taken from OpenDrakan headers/docs, **[I]** inferred.
Little-endian. `LU` = length unit = 4.0 m. Object positions and layer heights are stored in world units (2048 per LU).
Reference = `u16 record id, u16 database index`. Readers: `pipeline/exporter/srsc.py`.

## 1. Terrain and water (`.lvl`, record 0x0001)

Layer header, repeated after a `u32` count:
`u32 id, width, height, kind, x, z; f32 y; str name; u32 flags; f32 light direction, ascension; u8[4] light; u8[4] ambient; u32 ?, n; u32[n] visible layers`
- `str` = `u16 length` + bytes. Colours are stored B, G, R, 0.
- `kind`: 0 floor, 1 ceiling, 2 between. Counts here: 188 / 56 / 102 [M].

After the headers: one `u32`, then per layer `u32 size` + zlib data, which holds:
1. `(width+1)*(height+1)` vertices, 4 bytes each: `u8 ?, u8 ?, u16 h`. Height in LU = `(y + (h - 0x8000) * 2) / 2048`.
2. `width*height` cells, 26 bytes each: `u16 flags; ref left; ref right; u16 u[4]; u16 v[4]`, UVs in corner order c, d, b, a, divided by 65535.

Cells are 1 x 1 LU. Corners: a = (x, z), b = (x+1, z), c = (x, z+1), d = (x+1, z+1).

| `flags & 1` | Diagonal | Left triangle | Right triangle | Cells (floor) |
| --- | --- | --- | --- | --- |
| 0 | c-b | a, c, b | b, c, d | 5632 |
| 1 | a-d | a, c, d | a, d, b | 14223 |

- Orders above are counter-clockwise seen from above (floor). Reverse them for ceilings.
- Each triangle has its own texture. Id 65535 = hole, no triangle.
- There is no rotation flag: rotated and mirrored tiles are expressed only through the four UV pairs [M].
- Terrain V is bottom-up: use `1 - v` with top-down images. Picked by colour continuity across tile edges (mean error 0.33; mirrored or rotated variants were worse) [M].
- There is no wall kind. Walls are steep floor cells or placed models.

**Solid or water?** Use `kind`, not names or `flags` (layer flags are 0 on all 346 layers):
- All textured `between` cells use the water texture `(270, 8)`: 15,710 triangles, no exception [M].
- Names are unreliable: 73 `between` layers but also 7 floor layers have water-like names [M].
- One exception: floor layer `River 22` (12 cells) also uses the water texture. It is currently exported as solid.
- Result: `between` goes to `world_visual.glb` (`collision: false`), floor and ceiling to `world.glb`.
- Cells differing by more than 0.15 LU in height are waterfalls (419): drawn, but not in `waterVolumes[]`.

## 2. Textures (`.txd`, record 0x0040; palette 0x0030)

`u32 width, height, pitch; u16 bpp, alpha bpp; u32 colour key; ref mipmap, alternate, bump; u8 fps, u8 flags, u16 ?; ref material; u32 ?, compression level, size; data` (zlib if level > 0)
- Rows are bottom-up. Palette: `u16 count`, then 4 bytes per entry (R, G, B, unused).
- Flags: 0x02 pixel holds alpha, 0x20 next animation frame. 0x08, 0x40 and 0x80 also occur; meaning unknown.

| bpp / alpha bpp | Layout | Used here (612 textures) [M] |
| --- | --- | --- |
| 16 / 0 | RGB565 | 435 |
| 16 / 4 | ARGB4444 | 117 |
| 8 / 0 | palette index | 59 (7 with a colour key) |
| 16 / 1 | ARGB1555 | 1 |

- 16/8 (ARGB8332), 24 bit (R, G, B) and 32 bit (B, G, R, A) are implemented but do not occur in this level.
- Colour key 0xRRGGBB, 0xFFFFFFFF = none. On 8 and 24 bit textures, matching pixels get alpha 0.
- PNG bytes: signature; `IHDR` (bit depth 8, colour type 2 or 6); `IDAT` = zlib of rows top-down, each with a leading filter byte 0; `IEND`. Each chunk is length, tag, body, CRC-32 of tag + body, big-endian.

## 3. Interactive links (`.lvl` 0x0020 + `.odb` 0x0102)

Each object has a `u16[]` list of linked **object indices** (position in 0x0020, not the object id). An event sends a message along these links.
Fields come from the class; a placed object stores only its overrides. Messages [D]:
`0 Off, 1 On, 2 Lock, 3 Unlock, 4 PlaySequence, 5 BlowUp, 6 Triggered, 7 MoveToWaypoint, 8 ImDead, 9 Gib`

| Class (RFL) | Fields that matter | Links to |
| --- | --- | --- |
| Switch 0x0d | `Message to send when on` / `off` | door, switch wheel |
| Door 0x13 | `Locked`, `Open Direction`, `Opened Rotation Angle`, `Move Distance (lu)` | its lock |
| Lock 0x22 | `Lock Code`, `Trigger To Send` | door or machinery |
| Key 0x21 | `Lock Code` (matches the lock; a single object may have its own) | things started on pickup |
| Detector 0x3d | `Trigger Message`, `Detect Which?`, `Detect Only Once?` | doors, enemies, timers, sounds, floors |
| Pressure plate 0x1d | `Send Message When`, `Stay Down When Pressed?` | plates, counter, timers |
| Building 0x11 | `Initial Health` (0 or less = indestructible), `Message To Send` = 5, `Explosion Generator` | rarely used |

Puzzles found, by object index [M]:
- **Iron gates:** switches 262 and 777 open gate 260; switch 774 opens gate 772. Exported as `targetId`.
- **Priests door:** key 718 (code 1) -> SilverLock 644 sends 3 (Unlock) -> door 373 (`Locked` = 1). Exported as `requiresKey: "priests_key"`.
- **Altar:** flamebook 419 (code 8) -> altarlock 693 sends On to 873, 875, 876 (`floortemple`, `templecog`). Not exported: the contract has no mover type.
- **Pressure plates:** 438, 439, 440 -> counter 441. Plates exist as triggers; counter logic is not exported.
- **Temple doors:** detectors 431, 432 and 1383 send On on approach; 433 sends Off.
- **Hidden enemies:** 48. Detectors link directly to 39; timers add 1, keys and locks 6 more; 2 have no source found.
- **Breakables:** Barrel 5 HP, Crate 20, Crate Short 5. None define item drops in their fields.

## 4. Audio (`.sdb`, record 0x0302)

`str name; u32 ?; u16 channels, bits; u32 rate; i32 volume; f32 ?; u32 ?, size, level`, then raw PCM, or `u32 packed size` + zlib data if level > 0.
- The four common databases hold 1137 sounds, all mono: 1021 at 16 bit / 22,050 Hz, 104 at 16/11,025, 10 at 16/44,100, 2 at 8/11,025 [M].
- Exported `.wav` files keep the original rate. Full name map: `ENGINE_SFX` and `SFX` in `pipeline/exporter/export_level.py`.
- Referenced by class fields [M]: swing `Whoosh1`-`3`, pickup `SwordUp_5`, door `BigDoorO_5`, lever `Switchverb_1`, potion `Drink_5`, splash `Dive into water`, hurt `hurt1`-`9`, locked `Its Locked 2`.
- Chosen by name only [I]: hit `Flesh01`, block `Sword01`, barrel `Barrel Explode`, death `death 1`. `Sword01`-`05` look like impact sounds by material (next to `Flesh01`, `Wood01`...), not swings. Not checked by ear.

## 5. Models and handedness (`.mod`)

- 0x0203 vertices: `u16 count`, `f32[3]` in LU. 0x0204 polygons: `u16 count`, then `u16 flags, n, texture` + n x (`u16 vertex, f32 u, f32 v`). 0x0206: texture references.
- **0x0207 collision bounds** of every model without a skeleton (3,122 of 3,122 in the retail game read to the last byte,
  23 Dec 2026) [M]: `f32[4]` bounding sphere; `f32[12]` outer box (one corner, then three edge vectors); `u16 n`; when
  n > 0: `u16 type`, n x (`u16 first child, u16 next sibling`, 0 = none, root 0), then n bounds. Type 0 (1,227 models):
  sphere `f32[4]`. Type 1 (1,718): box `f32[12]` like the outer one, `u16 k`, k x `u16` polygon number of 0x0204.
  n = 0 (177): outer bounds only. 295 box models list only part of their polygons, some none. The engine tests these trees
  (`reverse-engineering/functions/world.md`). Not exported: the port collides with the drawn mesh. Models with a
  skeleton have none and use 0x0208. Check: `python pipeline/tools/re/model_bounds.py --game-dir pipeline/tmp/game`.
- glTF position = `(4x, 4y, 4z)`, no axis swap and no mirroring. Yaw = `rot_y - 90` degrees about +Y.
- **Winding:** stored faces are clockwise, so reverse them. Signed volume: Barrel -0.317 m3 as stored, +0.317 exported; Crate -0.496 -> +0.496 [M].
- **Handedness:** named joints on Rynn, Orc, Scavenger and Spider put the right side at +X while the face points to -Z, which is right-handed and matches glTF [M].
- Texture V counts upwards for models and terrain alike: glTF needs 1 - V. Checked on Rynn's face, the chain mail, torch flames and bottles [M]. (Exports up to the first v3 had model textures upside down.)
- Armour classes name a whole body in `Armor Model`. All of Rynn's bodies share one skeleton [M].
- Rotation order for objects tilted on several axes is not verified.

## 6. Skeletons, animations and sequences

**Skeleton** (`.mod`, record 0x0208) [M]: sphere (16 bytes), oriented box (48), `u16 LODs`, LOD names (one fewer than LODs), `u16 n` + n x (`char[32] name, i32 joint`), then `u16 joints`, each `f32[12] matrix; i32 mesh, first child, next sibling` and, per LOD, `u16 n` + n x (`u32 vertex, f32 weight`). Child and sibling <= 0 mean none.

**Animation** (`.adb`) [M]: every file read was consumed to the last byte.
- 0x0501 info: `str name; f32 duration; u32 original frames, frames, flags, nodes, channels, ?, references; f32[3] thresholds`. Looping if `flags & 1` is 0 [D].
- 0x0502 keys: `u16 count`, then `f32 time, f32[12] matrix`.
- 0x0503 lookup: one `u32 first key, u32 key count` per joint.
- Matrix = nine rotation values, then x, y, z in LU. The nine values are for row vectors: transpose them for column vectors.
- **Keys are offsets from the rest pose in model space**, with the joint pivot already in the translation. Skin matrix = parent's skin matrix x own key. Do not apply the 0x0208 matrix.
- The 0x0208 matrix maps model space to joint space. Its inverse gives the joint's pivot and frame [M].
- "... Channel" class fields are joint indices: `Rweapon` is 18 on Rynn, `rweapon` 24 on Wartoks [M]. Weapon models need half a turn in that frame (blade forward) [checked on renders].
- Keys can contain scale: Rynn's thighs are 4 % longer in every clip [M].
- The vertical position of a clip is free (the Scavenger's run sits 0.6 m too low), so the exporter puts ground clips on the ground.
- Rynn's `HitRxn` class fields do not resolve to animations. The clips are called `hitrxn_FSL`, `hitrxn_HSL` and so on [M].
- Check: with this rule the median edge length stays at 0.995-1.000 of the rest pose, and Rynn is 1.63 m tall standing (1.65 m at rest). The other conventions tried distort the meshes.
- Rynn's walk and run move the root joint along -Z (1.86 m and 2.97 m per cycle). Enemy walk and run cycles stay in place.

**Sequence** (`.ssd`, 0x0311) [M for sizes, D for meaning]: `str name; u32 flags, run state, ?, actors`. Actor: `str name; u32 id, ?, ?, level object id, actions`. Action: `u16 type, f32 time` + data:
0 transform (36 bytes: quaternion, position in world units, relative actor, options), 1 animation (24), 3 sound (12), 4 attach (8), 5 AI on/off (4), 6 show/hide (4), 7 message (8), 8 music (16).

## 7. Level logic: patrols, movers, puzzles and exits

**Patrols** (waypoint class 0x70) [M]: an enemy links to a waypoint, each waypoint links to the next.
| Enemies (78) | Awake | Hidden at start |
| --- | --- | --- |
| No waypoint | 11 | 18 |
| One waypoint, 1 to 15 m away | 9 | 19 |
| Path of 2 to 8 points | 10 (7 loop) | 11 (2 loop) |

- [I] One point for a hidden enemy is an ambush: it appears, then runs to that spot. Waypoints can also play an animation, ignore the player or wait until the player is seen.
- Waypoints can send messages: 7 of the links lead to enemies, so a patrol can wake others.

**Senses** (class fields, overridden per enemy) [M]: `Detect Radius` is what an enemy can see, inside `Field of Vision` (Wartok 100, Scavenger 110, Spider 140 or 210 degrees). `Hearing Distance` is shorter, 4 to 32 m. `Flee Health Limit`: Wartok 2 (one has 5), Scavenger 20, Spider 0.

**Movers** (0x23) [M]: `Type`, slide distance in LU, axis (0 x, 1 y, 2 z), total time including acceleration and deceleration, pauses at both ends, `Looping?`, `Damage`. The same set exists for rotation.
| Object index | What it does | Started by |
| --- | --- | --- |
| 873 floortemple | slides along axis 0 in 7 s | altarlock; sent Off by detector 1109 through timer 1797 |
| 875, 876 templecog | turn against each other | altarlock |
| 434 Lift | 9.42 LU = 37.7 m up in 8 s, waits 4 s, loops | detector 436 |
| 952 Rising Floor Ring | rises 3 LU = 12 m in 5 s | counter 441 |
| 930, 932, 933, 935-937 Swing Blade 02 | 100 damage, 0.5 to 0.75 s strokes, 0.7 to 2.2 s pauses | detector 931, once |
| 576-584 Blade on ropes | 10 damage, rope period 0.8 to 1.5 s | always |
| 889-928 Break Brick floor | 37 stones, each falls 0.1 to 1.5 s after the trigger (class default 2 s) | detectors 923 and 907 |

**Counter** [M for values, D for behaviour]: 441 starts at 1. On (1) lowers it, Off (0) raises it; two steps after the last message it looks, and at zero it sends On [binary, 25 Dec 2026]. Order: statue on 440, then 439, then 438. Each pressure plate also toggles a neighbour, and the push block is linked to plate 440.

**Exits** (0x37) [M]:
- Detector 451 (294, 50, 414) -> `wartok canyons.lvl`.
- The book scene is a level of its own: timer 1404 loads `ruined village book.lvl`, with an exit and an entrance sequence.
- The disc holds 23 levels: 13 single-player including the intro level and the book scene, and 10 multiplayer.

**Rotation movers** [M]: `Rotate Distance (r)` counts turns. Doors, lids and gates use +-0.25. `Type` 0 slides, 1 rotates, 2 to 4 combine both; the order in 2 to 4 is not settled.

**Not settled:** the meaning of `Move To When...` and `Move To By...` on waypoints, and the exact extent of music and sound zones.

## 8. Arokh and enemy dragons

Class type 0x1C, class `Dragon`, 50 joints. Rynn sits on joint 49 (`Saddle Channel`), fire leaves at joint 22 (`Jaw Channel`) [M].
| Value (1 LU = 4 m) | Original | `balance.json` `flight` |
| --- | --- | --- |
| Speed back / forward | 3.25 / 4.5 lu/s | 13 / 18 m/s |
| Sideways / up | 4.5 / 4.0 lu/s | 18 / 16 m/s |
| Acceleration throttle / side / up | 2.5 / 15 / 10 lu/s2 | 10 / 60 / 40 m/s2 |
| Damping pitch / turn / roll | 6 / 8 / 8 | same |
| Climb / dive factor | 0.5 / 3.0 | same |
| Camera in the air | 4320 / 1215 wu | 8.44 m behind, 2.37 m above |
| Health, energy recharge | 200, 10 per s | same |
| Fire Ball | 15 damage, 0.3 s reload, 5 of 100 energy, 15 lu/s, 6 s life | 60 m/s |

- `boostSpeed` and `turnRateDeg` are estimates (`verified: false`): the class has no such fields.
- **Mounting** [M]: the root of Rynn's `mount` clip travels from Arokh's left shoulder to (-0.54, +0.63, -1.05) m and turns by 180 degrees. Started at that offset and facing his tail, she ends exactly on the saddle joint, where the static `ride` clip takes over.
- Dragons of other species are `enemy_dragon` with `params.species`, `flightRadius` and `flightFloor`. How the original steers them is native code and unknown.

## 9. Main menu, maps and texts (`dragon.rrc`)

- 115 textures [M]: main menu, message boxes, options, icons, fonts, loading pictures, and 10 level maps cut into tiles, each with pages for open and finished quests.
- The main menu is a 512 x 512 picture with seven round holes. A crystal model sits in each hole, glows on hover and hums at its own pitch (0 to -13 semitones).
- **Texts** [M]: 425 strings, XOR with 0x5FDD390D; the key rotates left by 3 bits per 32-bit word. There are no subtitles in the game.

## 10. Music

DirectMusic segments with DLS instruments, 11 songs [M]. Segment n plays with DLS collection n + 255, 768 ticks per quarter. Song 4 is the menu, 7 the credits. All notes find their instrument. Our renderer (`music.py --preview`) has no reverb or filters, so it sounds drier than the original.

Music audit, 23 Dec 2026 (owner: "the music DOESN'T match"; probes `pipeline/tmp/musicprobe/probe1.py`, `probe2.py`,
counts over all 11 songs and their 11 instrument collections) [M]:
- Tracks per segment: tempo (`tetr`), sequence (`seqt`), time signature (`tims`), band (`DMBT`); songs 2-11 also a chord
  track (`cord`), which only matters for style playback; all notes are in the sequence track. Tempos 21-31 BPM
  (song 1: 106, song 6: 120) at 768 ticks per quarter give lengths of about 4 minutes.
- Sequence events (DMUS_IO_SEQ_ITEM, `<iiIhBBB`): note-ons (0x90) and, in song 4, 14 pitch-bend events (0xE0, value =
  byte1 | byte2 << 7).
- Curves (DMUS_IO_CURVE_ITEM, 28 bytes: start, duration, reset duration, channel, offset, start, end, reset value, type,
  shape, controller, flags): type 3 = pitch bend (15-37 per song), type 4 = controller: CC7 volume (137-2876 per song),
  CC10 pan, CC64 sustain pedal (song 6), RPN 0 bend range (CC101/100/6/38 in songs 5, 8, 11: all 2 semitones), type 5
  (songs 1, 6, aftertouch, not used). EVERY curve has shape 1 (instant): volume changes are steps.
- Bands: one band per song at time 0 or -1. In songs 2-11 every instrument has the volume flag (0x20) set with volume
  0: channels start silent and the CC7 steps open them.
- DLS articulations: attack / decay / sustain / release (dests 0x206 / 0x207 / 0x20A / 0x209), per-region pan (dest
  0x0004, 0.1 % units, -50..+50 %) in every collection, LFO -> pitch vibrato with LFO rate (0x104) and delay (0x105) in
  collection 257, velocity -> attack and key -> pitch-EG decay (not used). Region velocity ranges are all 0..0 (DLS
  level 1: unused); regions split by key only.
- What our player had wrong: a volume step reached only notes that started after it (DirectMusic applies it to notes
  already sounding); pitch bends, region pan, vibrato and the sustain pedal were dropped; decay and release fell
  linearly in amplitude (DLS: linearly in dB, 96 dB over the stated time) and releases were cut at 2 s; when 48 voices
  were busy, new notes were dropped. Fixed: the export keeps every curve (`curves`, `curveFormat`), each channel's
  `bendRange`, region `pan` / `vibratoCents` / `vibratoHz` / `vibratoDelay`, and holds notes under the sustain pedal;
  the player mixes per channel (volume x expression and pan change sounding notes), bends `detune`, uses dB-shaped
  envelopes and steals the voice nearest its end.
- Still open: the original's synthesizer reverb (DirectMusic ports may add reverb; whether Drakan's does is not
  confirmed), the sustain level's scale (read as 0.1 % of the 96 dB range: inferred), the voice limit of the
  original synthesizer (unknown; 48 kept).
- Settled the same day from drakan-refs/drakan-rust-main (MIT runtime documentation of a recompilation of the original
  program; facts only) [docs]: Drakan opens DirectX 6.1's Microsoft Software Synthesizer port with default
  parameters, so the default reverb is ON (Waves SimpleVerb; documented defaults 1000 ms decay, highs damped almost at
  once, -10 dB mix); the default port has 32 voices at 22,050 Hz; DLS level 1 rules: concave 40 log(127/x) for
  velocity, CC7 and CC11, envelopes linear in amplitude rising and in dB falling, 96 dB to silence, sustain floor
  -(1 - sustain) x 96 dB. Our player now uses 32 voices and its own room from those reverb numbers (not their code).
- Second pass, rule by rule against the reference synthesizer (owner: "music doesn't sound like it sounds in the
  original"): (1) nothing above 11,025 Hz sounds, as at the synthesizer's 22,050 Hz rate: two lowpass filters at
  11,025 Hz (Q 0.707) on the music bus. A separate 22,050 Hz audio context was tried first and removed: it starts
  suspended and played pending songs at random later clicks (owner: "false musik plays at random times"); (2) the decay
  now falls linearly in dB at 96 dB per decay time and stops at the sustain floor (reached after decay x (1 -
  sustain)); it had eased toward the sustain level exponentially; (3) rgnh options and key group are read: a region
  without "self non-exclusive" cuts its own earlier note on the same key with a 15 ms fade (6 regions, all in song
  9), key groups are unused. Checked and already equal: velocity, CC7 and CC11 as 40 log(x/127) (our squares),
  equal-power pan, region pan scale, bend range, vibrato, attack linear in amplitude, release linear in dB. Not used
  by the data: velocity splits, modulation envelope to pitch, LFO to gain, mod wheel. Remaining difference: the
  original's linear-interpolation aliasing is not imitated (the browser resamples).
- Third pass (owner: "sounds weird, like only upper tones"): 186 of the 197 DLS waves are Microsoft ADPCM (wave
  format 2, 4 bits, block align 512 or 1024 bytes); only 11 are PCM. We had played the ADPCM bytes as 8-bit PCM, which
  is noise with high tones only. `music.py` now decodes MS ADPCM (block header: predictor index, delta, sample 1,
  sample 2; output sample 2 then sample 1; nibbles high first; prediction (s1 x c1 + s2 x c2) / 256; delta floor 16;
  trimmed to the fact chunk's sample count) and refuses any other non-PCM format instead of guessing. Checked: median
  zero-crossing rate 0.040 over all decoded waves (snares and percussion highest); 4 loops end 1 sample past the
  wave. Method 19oo: every format field is read and handled or refused.
- When music plays (owner: "find in the original game *when* the music plays and how often"): every segment repeats
  32767 times, so a started song plays on until something changes it. Starts and changes come from (a) the level's
  Initial Music (Ruined Village: song 8), (b) scene music actions (381 "1.1" camera at 11.52 s: song 6, fade in 7,
  fade out 3; 390 "1.3" camera at 4.58 s: song 0 = stop with a 9 s fade out), now played by the engine, including the
  last one of a skipped scene, and (c) music zones (class rfl 129, Ruined Village objects 719, 1103, 1711, 1725, 1767,
  all Initial State 0, no logic links). Not settled: what Initial State 0 means for a music zone, and the zone shape.

## 11. Cutscene sequences

- The stored quaternion is the inverse of the glTF orientation; checked on 96 keys of placed objects, 83 % within 3 degrees [M]. The camera looks along -Z.
- Key options: 0x00 cut, 0x10 linear, 0x20 and 0x30 splines (their exact shape is not settled). Field of view is not stored as far as we know: we write 60 (estimate).
- 21 sequences are leftover drafts whose actors are not placed in the level. They are skipped.
- References from a placed object resolve through the database of its **class**, not of the level [M].

## 12. Effects, surfaces and scene triggers (export v7)
- **`fx/fx.json`** describes Arokh's "Fire Ball" weapon (class 0x30 in `common/system`, the Dragon's "Default Weapon"). Its numbers are converted to metres, and the field names are camelCase. Each effect part is a single quad whose model texture list holds the animation frames. They are exported as horizontal strips in `fx/fireball/*.png`, with `frames` and `fps`. The parts are: `ball`, `trail` (`spawnEvery`, `life`, `fade`, `scale` from and to), `light`, `ring` (lies flat on the hit surface), `fire_explosion` (×4, `scatter`), and the smoke parts (`pickOne`: one of them is chosen). Then come `flash` (alpha, seconds, full and zero distance), `splash` (damage, radius) and `burn` (damage per second, seconds, sound).
- **Surfaces.** In a texture record, the flags are followed by a 4-byte class reference: the material class (record 0x4b Standard, 0x72 Blended). Its fields include "Rynn Foot Sounds", "Weapon Hit Sounds", "Damage (hp/s)" and "Landable?". `fx.json → surfaces` maps each surface slug to these values. A texture without a class uses the system class "Materials", which is exported as `dirt`. World materials carry `extras.surface`, and the atlas packer keeps different surfaces apart.
- **`params.cutscenes`** on a `trigger` lists the scene ids it starts (`levels/<id>/cutscenes/<scene>.json`). It is worked out from the logic graph: cutscene_player (0x33) ← timers or counters ← the first detector on each path.
- **Class kinds.** In `logic.json` and `classes.json`, class 0x0F is `ladder` (it was wrongly called `ammo` before v7). The classes not reversed yet now carry names taken from the classes placed with them: `turret` (ballista), `arrows`, `bow`, `rope`, `force_field`, `elemental_crystal`, `dragon_power_up`, `weather`, `sky_fog_changer`, `map_marker`, and others (see `scene.KINDS`). Their behaviour is not exported yet.

## 13. Story chain, ladders (export v7, December 2026 update)
- **`intro.scene`** in `level.json` names the level's original opening scene (`levels/<id>/cutscenes/<scene>.json`). It is the one cutscene_player (0x33) that is switched on from the start ("Initial State" 1), has no incoming links, and whose scene has its own camera. Ruined Village: `381_1_1`. Engines without scene support keep using `intro.cutscene`.
- **`next`** in a scene file (and in `extras.cutscenes`) is the scene it starts when it ends. A scene starts the next one by sending a message to a cutscene player that is one of its actors ("Trigger 1.2", "Trigger 1.3"). Ruined Village: `381_1_1` → `964_1_2a` → `390_1_3`.
- **`extras.ladders`**: `[{bottom, height, width, normal}]` in metres. A ladder object (class 0x0F) is an invisible flat strip (model x = width, y = up) laid over a ladder of the level geometry. `bottom` is the middle of its lower edge, and `normal` is horizontal. The strip reaches about 1 to 1.5 m above the floor at its top. It can be climbed from either face. Found in Alwarren, Grotto, Islands, Mines and Wartok Canyons; Ruined Village has none.
- **Doors:** `params.openAngle` (radians, the original's "Opened Rotation Angle" with the "Open Direction" sign) turns a hinged door around its model origin, which is the hinge. The patched engine swings it away from Rynn. `openOffset` is still written for engines that only slide doors.

## 14. Scene poses, held objects, book level, corpses, flames (export v9, 21 December 2026)
- **Limb lengths [M]:** scene clips are exported exactly as stored (Wave 6 A12). Export v9 kept the model's bind translation for arm and leg joints because Julian's forearm moves 0.25 m from his elbow pivot in the clip but 0.06 m in his model; measuring showed his model pivots lie inside the mesh (elbow pivot 0.21 m from the middle, mesh elbow about 0.45 m), the clip's lengths fit the mesh, and the exact keys stretch no edge more than the shortened ones in any scene clip (Julian 2.8x vs 6.4x). The shortened arms had raised his hand above the shoulder.
- **Channels [M, layout as documented by OpenDrakan]:** record 0x0208 continues after the joints with a mesh list per LOD (H count, 28 bytes each), the animation list (H count, 4-byte refs) and the channels (H count; joint u32, two 3x4 float matrices, caps). Scene "attach" actions and class fields such as "Right Weapon Channel" use channel numbers, not joint numbers: Rynn's channel 4 is `rweapon`, a Heuge's 2 is `rweapon`, a Wartok's 9 is `weapon_r`.
- **Attach [M]:** action type 4 means "this actor takes actor `id` into channel `n`"; `id` 0 lets go. Held weapons have no keys until they are dropped; Rynn's sword is parked off the map (its placed position) until she takes it at 28.5 s of 1.1.
- **Rest poses [I]:** actors are visible long before their first clip (the Ebon Knight in 1.2a for 43 s). Without a rule they showed the bind pose. The original most likely keeps the object's own pose; we hold the first clip's first frame.
- **Book level [M]:** it has no cutscene player. Timer `ruin_book.timer.23` (0 s, nothing starts it) sends the level exit its message at once; the exit's "ExitSequence" is `1_backstory`, then it loads Ruined Village keeping Rynn's position. Exported as `intro.scene` plus `afterIntro` on the exit. The intro level's opening player (450) is also linked from a start detector, so the opening rule now accepts one linked player when no free one exists.
- **Corpses [M]:** an enemy with `Initial Health <= 0` (Ruined Village: `wartok_plate_22` with -50) is placed dead: `startDead`, `hp` 0, `maxHp` from its class.
- **Flames [M]:** flame classes have their own models: Torch Flame is drawn 2.5 to 3.0 m above its origin (on top of a pole), SconceFlame 0 to 0.6 m, Hanging Flame 1 to 1.4 m below. All flames used to borrow the torch's, so sconces and hanging flames floated 2.5 to 4 m too high. Burning Flame (Wide) has no model and now borrows the one drawn closest to its origin.
- **Dark ground [I]:** near Julian (1.3) the textures are normal and there are no vertex colours; the original bakes its static lamps into the level surfaces, which we do not do yet.
- **Body spheres [M, 25 Dec 2026]:** record 0x0208 goes on after the channels: `u16 LODs`, then for each LOD `u16 n` + n x (`u16 first child, u16 next sibling, u32 vertex, f32 radius, u32 joint`). A tree; entries without a
  child are the body. The original adds up their volumes (0x10110810). Read by `characters.body_volume`.
- **Body spheres, used by number [M, 26 Dec 2026, fifth round]:** Arokh's 12 is his head (joint 21), 17 the root of his tail (joint 35), 28 and 9 the outer wings (joints 6 and 12). Table 0x1016c8bc names them.
- **Creatures' own clips [M, 26 Dec 2026, sixth round]:** a placed creature may set its resting, sleeping and getting-up clips itself; since export v38 they are in the main model file (before: only as numbered clips in `models/more/`). Numbers of clips changed, none was lost (compared by original name).
- **Sound objects [M, 26 Dec 2026, sixth round]:** `atmosphere.json` `sounds[]` have `rotation` and `scale` since export v39: they sound from the nearest point of a box 2 m to each side times the scale.
- **Lights [M, 26 Dec 2026, sixth round]:** class 0x85, "Intensity Effect" 1 with "Effect Time": optional `pulse` (seconds each way) in the light's params, since export v38.
- **Looped clips that travel [M, 26 Dec 2026, seventh round]:** since export v40 the closing key of the root goes on by the last step; turn and height come back to the first key, unless the clip ends elsewhere (over 0.4 m higher or 30 degrees turned): then it keeps its last turn. No new fields.
- **Terrain corner, second byte [M, 27 Dec 2026, eighth round]:** bit 0: does not share its light with the next layer; bit 1 (value 2): open to the sky, rain and snow are drawn there. Since export v41 `atmosphere.json` `layers[].open`.
- **Body spheres, their points [M, 27 Dec 2026, eighth round]:** the `u32 vertex` counts in the whole vertex list (record 0x0203); these points lie behind the drawn ones and belong to the sphere's joint alone. Rynn: 22 spheres, 19 of them the body.
- **Walls without thickness [M, 27 Dec 2026, evening]:** upright faces of a level (the wall over the spiders' hole, Wartok Canyons 48, 192) have no top or underside. A search for low places from above does not see them; rays sideways do. Some outer rocks end openly (Alwarren 823.5, 155, 818): nothing lies beyond.
