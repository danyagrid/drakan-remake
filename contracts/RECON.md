# Wave 1 Recon 🥞

Date: 2026-12-20. Target: `ruined_village`. Contract: v1.1.
**[M]** = measured from the files, **[D]** = from OpenDrakan code/docs, **[I]** = inferred, needs confirmation.
`LU` = Riot Engine length unit.

## 1. Needs a decision
1. **1 LU is not 1 m.** Rynn's mesh is 0.41 LU tall, a door 0.51, a long sword 0.26 [M]. That implies about **4 m per LU** [I]. Agree one exact constant before any export.
2. **No placed enemy is called "Wartok".** The level has 43 "Orc" soldiers (section 4). Whether they map to `enemy_wartok` is open. "Wartock Leather/Plate/Chain" exist only as building-class props (`0x11`) [M].
3. **No video files on the disc** [M]. `intro.video` has no source here; the candidates are the `.ssd` sequences or the separate `Intro Level`.
4. **`ffmpeg` is missing**, so `.ogg`/`.webm` output is blocked on this machine.

## 2. Game files
- `DRAKAN.mdx` (714,408,384 B): 64-byte header, then plain ISO9660/Joliet with 2048-byte sectors. Volume `DRAKAN`, 841 files [M]. No mounting needed.
- After the ISO: 305.5 MB that looks like 16-bit stereo PCM, about 28m52s at CD rate. Probably CD audio tracks; track boundaries not decoded [I].
- All game assets are in `Setup/data1.cab` (280.9 MB, InstallShield 5, not a Microsoft CAB). Chunks are `uint16 size` + raw deflate [M].
- Extraction test in Python stdlib: 218/218 game data files matched their expected size; every SRSC-type file had the right magic [M]. 22 CAB entries have invalid name offsets and were skipped.
- CAB contents by type: `sdb` 19, `adb` 12, `txd` 38, `mod` 29, `lvl` 23, `odb` 39, `ssd` 16, `db` 39, `rrc` 2, `rfl` 1 [M].
- `Drakan_AiO_Patch_Final2.170/`: unofficial patch by UCyborg with replacement `lvl`/`odb`/`txd` and binaries. `drakan_patch445_eng/`: InstallShield patch, not unpacked.
- Retail and AiO `ruined village.lvl` differ: 1858 vs 1859 objects [M]. The export must pick one baseline.

## 3. Formats (SRSC container, little-endian)
Header: `SRSC`, `u16` version (0x0100), `u32` directory offset, `u16` count. Directory entry: `u16` type, id, group; `u32` offset, size.

| Data | Records | OpenDrakan entry points (`include/odCore/`) | Status [D] |
| --- | --- | --- | --- |
| Level `.lvl` | 0x0000-0x0002, 0x0020 | `Level.h`, `Layer.h`, `ObjectRecord.h` | Parsed; 0x0003 occurs but is undocumented |
| Model `.mod` | 0x0200-0x0209 | `db/Model.h` `_loadVertices/_loadPolygons/_loadLodsAndBones` | Parsed; 0x0205 (BSP?) uncertain |
| Texture `.txd` | 0x0030, 0x0040 | `db/Texture.h` | Parsed |
| Class `.odb` | 0x0100-0x0102 | `db/Class.h`, `rfl/FieldLoaderProbe.h` | Parsed; field names are stored in the file |
| Animation `.adb` | 0x0501-0x0503 | `db/Animation.h`, `anim/Skeleton.h` | Keyframes parsed; no IK |
| Sequence `.ssd` | 0x0310-0x0312 | `db/Sequence.h` | Parser exists; TODO lists STOMP as open |
| Sound `.sdb` | 0x0301-0x0302 | `db/Sound.h` | Parsed |

- Docs: `doc/lvl_format.txt`, `doc/riot_database_format.txt`. The `lvl` doc is ambiguous on object fields; follow `ObjectRecord.cpp` and `FieldLoaderProbe.cpp`.
- Object positions are in world units: divide by 2048 for LU (`Units.h`). Model vertices are already LU-sized [M].
- Axes: `+Y` up, origin at the level's top-left, X right, Z down the map. This looks right-handed like glTF [I]; verify with one asymmetric model.
- Object rotations are degrees. OpenDrakan subtracts 90 from Y ("determined by experiment") [D].
- OpenDrakan is **GPL-3.0**. Copying its code into `pipeline/` has licence consequences; the format facts can be reimplemented.

## 4. Ruined Village (retail) [M]
- 256 x 256 grid, 346 layers (188 floor, 56 ceiling, 102 between), 36,493 grid vertices. Layer heights 0 to 97.7 LU.
- 1858 objects, 364 classes, 46 RFL class types. All class references resolve. Object extent: X 25-245, Y 0-98, Z 52-169 LU.
- Dependencies: own database, Mountain World Common (+ TD), Common NPC / Resources / FX / System.
- Records in the level's own database: 282 models (2 with character data), 435 textures, 9 sequences including `Entrance Stomp` and `arokh awakening`.
- Water: many layers have water names (`Well Water`, `North Underwater`, `Temple Water 03`...); 61 `river current` objects.
- Player start: one `Rynn` object at (107.63, 9.40, 86.23) LU. No placed class name contains "Arokh".

| Contract type | Source class (RFL id) | Count |
| --- | --- | --- |
| `enemy_spider` / `enemy_scavenger` | Spider (0x28) / Scavenger (0x29) | 16 / 19 |
| `enemy_wartok`? | Orc Plate (yellow) / Orc Leather (purple) (0x31) | 22 / 21 |
| `pickup_potion` | Health Potion Red / Blue (0x0a) | 18 / 3 |
| `pickup_weapon` | Weapons (0x0e); may include weapons held by enemies | 21 |
| `door` / `trigger` | Door classes (0x13) / Detector (0x3d) | 13 / 107 |
| `pickup_key` | Priests Key (0x21) | 1 |

Detector (0x3d) field `Task` (names as documented by OpenDrakan's Detector.h, read as documentation only):
0 Transfer Link, 1 Enable/Disable Saving, 2 Message Screen, 3 No-Fly Zone, 4 Play Sequence ("Sequence To Play"),
5 reserved, 6 Trigger Only, 7 Cave Entrance, 8 Message, 9 Teleport Dragon. `Detect Which?`: 0 Rynn on ground,
1 Rynn on dragon, 2 both, 3 Rynn on dragon or NPCs. Ruined Village's awakening: floor detector 1848 (Trigger Only)
switches on detector 454 (Initial State 1 = off), which starts cutscene player 661 (`stomp_player`).
Heron's Soul Crystal (0x75): pickup with `Lock Code` 6, `Activation Radius (lu)` 2.0, DisplayName "Heron's Crystal".

## 5. Balance values found (class defaults; placed objects can override) [M]
| Class | Health | Max speed LU/s | Detect LU | Attack LU |
| --- | --- | --- | --- | --- |
| Spider | 15 | 1.4 | 12 | 0.5 |
| Scavenger | 35 | 3.2 | 20 | 1.0 |
| Orc Leather / Plate | 20 / 25 | 1.15 | 25 | not read |
| Rynn | 100 | run 1.1, walk 0.4 | - | - |

Max damage: Short Sword 5, Mace 10, Magic Short Sword 10, Long Sword 15, Battle Axe 25, Battle Hammer 30. Potions: Red 25, Blue 100.

## 6. Tools on this machine (Windows 11)
- Present: `python3` 3.15.3 (no numpy, Pillow, pygltflib or trimesh), `git`, `tar`; 7-Zip installed but not on PATH; `sed`, `perl`, `xxd` bundled with Git.
- Not found: `g++`, `clang++`, `cl`, `cmake`, `ffmpeg`, `ghidra`, `rizin`, `r2`, `zip`, `rg`, `node`, `java`. WSL is not installed.
- OpenDrakan (C++17; needs zlib, Bullet, glm, OpenSceneGraph, OpenAL) cannot be built here as is.

## 7. Suggested next step
Write the exporter in pure Python: ISO + CAB extraction, then SRSC, then textures, models and layers to `.glb`. Not yet tested: texture decoding, terrain face data, skeletons, sequences, sounds. Use the contract's fallbacks for animations and cutscenes.
