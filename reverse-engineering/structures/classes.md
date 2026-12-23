# Classes of the retail game library (dragon.rfl), from its own description (23 Dec 2026)

Binary: retail `dragon.rfl`, SHA-256 `9b6496b65e962cf3...` (`inventory/hashes.sha256`). Sources, both CONFIRMED by
reading the file (no decompiled code here):
- the Win32 resource `OBJECTS` of type `ROC` (72,075 bytes): class id, category, name, field groups and fields
  (name, type code, default) - the schema the engine checks every `.odb` class record against;
- the class table at 0x10174788 (returned by interface method 1): class id, message handler, object size.

Check [measured]: all 4,203 class records of the retail `.odb` databases have exactly the field count, field names
and type codes, in order, that this description gives for their class id. Category names come from the `TYPES`
resource; a third resource, `LANDTYPES` (76 entries), names the per-vertex terrain "atmosphere" types (decoded 23 Dec 2026, see `functions/modules.md` section 7).

Messages a handler receives (CONFIRMED in `drakan.exe` 0x004298a0 / 0x004292d0 / 0x0040aa80 and Rynn's handler):
1 = create (Rynn: builds its C++ object in memory the engine reserved; the third table value 3,408 fits its members, but small values such as Detector 24 leave "object size" unproven), 2 = destroy, 4 = update (every
frame), 8 = second per-frame pass (after the engine's own pass over its +0x250 list). An object whose flag bit 31
(object+4) is set after a message is deleted by the engine.

| id | name | category | fields | groups | handler | third value (object size? LIKELY for Rynn only) |
|---:|---|---|---:|---:|---|---:|
| 1 | Rising Smoke | Special Effect | 14 | 1 | 0x1008f720 | 60 |
| 2 | Simple Flame | Special Effect | 4 | 1 | 0x1008ff00 | 40 |
| 3 | Explosion | Special Effect | 9 | 1 | 0x1008e820 | 26 |
| 4 | 3D Particle Explosion | Special Effect | 15 | 1 | 0x100902c0 | 92 |
| 5 | Burn | Damage Effect | 5 | 1 | 0x100b2380 | 108 |
| 6 | Sound Effect | Special Effect | 5 | 1 | 0x101554a0 | 16 |
| 7 | Count Down To Zero | System | 6 | 1 | 0x10092b60 | 8 |
| 8 | Generic Missile | Projectile | 32 | 4 | 0x100ca570 | 382 |
| 9 | Human Control | Player | 221 | 35 | 0x10068470 | 3408 |
| 10 | Health Pack | Item | 14 | 2 | 0x100be920 | 378 |
| 11 | Rotating Powerup Effect | Powerup | 5 | 2 | 0x100d3650 | 24 |
| 12 | Animation Demo | Debug | 2 | 1 | 0x10011be0 | 8 |
| 13 | Switch | Ground Object | 11 | 1 | 0x100406c0 | 42 |
| 14 | Hand Weapon | Hand Weapon | 31 | 5 | 0x100de220 | 478 |
| 15 | Ladder | Ground Object | 0 | 0 | 0x10047cc0 | 0 |
| 16 | Pushable Object | Ground Object | 18 | 3 | 0x10043380 | 622 |
| 17 | Building | Ground Object | 20 | 3 | 0x1002a530 | 128 |
| 18 | Rynn Launch Pad | System | 1 | 1 | 0x10080160 | 16 |
| 19 | Door | Ground Object | 16 | 1 | 0x100460d0 | 68 |
| 20 | Flickering Torch | Special Effect | 8 | 1 | 0x100a0290 | 12 |
| 21 | Stream | Projectile | 9 | 2 | 0x100d6560 | 74 |
| 22 | Shadow | Special Effect | 2 | 1 | 0x1003d500 | 72 |
| 23 | Bounding Sphere | Debug | 1 | 1 | none (data only) |  |
| 24 | Sphere Generator | Debug | 1 | 1 | 0x10010da0 | 24 |
| 25 | Way Point Generator | Debug | 2 | 1 | 0x100117e0 | 12 |
| 26 | Domed Sky | System | 13 | 2 | 0x10032810 | 22 |
| 27 | Tracking Camera | System | 4 | 1 | 0x1002b4c0 | 364 |
| 28 | Dragon Control | Player | 104 | 20 | 0x1004ff90 | 1996 |
| 29 | Pressure Plate | Ground Object | 13 | 1 | 0x10048050 | 32 |
| 30 | Flying Creature | Flying Enemy | 70 | 14 | 0x100ec150 | 598 |
| 31 | Pool | Special Effect | 8 | 2 | 0x100a49f0 | 96 |
| 32 | Freeze | Damage Effect | 9 | 1 | 0x100b9090 | 140 |
| 33 | Key | Item | 14 | 2 | 0x100c3900 | 378 |
| 34 | Key Hole | Ground Object | 3 | 1 | 0x100c39d0 | 4 |
| 35 | Mechanism | Ground Object | 31 | 3 | 0x10038ef0 | 124 |
| 36 | Riding Creature | Flying Enemy | 3 | 1 | 0x100ebd80 | 132 |
| 37 | Weapon Battery | Ground Enemy | 15 | 3 | 0x10025fb0 | 110 |
| 38 | Dart Gun | Hand Weapon | 17 | 2 | 0x100b5870 | 398 |
| 39 | Ammo Pack | Item | 14 | 2 | 0x100ac950 | 378 |
| 40 | Crawler | Ground Enemy | 125 | 23 | 0x100e4db0 | 942 |
| 41 | Scavenger | Ground Enemy | 122 | 22 | 0x1010a550 | 1002 |
| 42 | Freeze Weapon | Projectile | 32 | 4 | 0x100bb380 | 382 |
| 43 | Particle Fountain | Special Effect | 21 | 2 | 0x100a2a00 | 44 |
| 44 | Break Away | Ground Object | 6 | 1 | 0x10028680 | 176 |
| 45 | Armor | Item | 19 | 3 | 0x100aca20 | 378 |
| 46 | Inventory | System | 6 | 1 | none (data only) |  |
| 47 | Gas Cloud | Special Effect | 6 | 1 | 0x100bb860 | 266 |
| 48 | Flame Ball | Projectile | 33 | 5 | 0x100b66c0 | 382 |
| 49 | Troll | Ground Enemy | 125 | 23 | 0x1010e740 | 952 |
| 50 | Splatter | Special Effect | 4 | 1 | 0x1003fa20 | 20 |
| 51 | STOMP Player | System | 4 | 1 | 0x10040450 | 8 |
| 52 | Flask | Item | 16 | 2 | 0x100b7e00 | 414 |
| 53 | Landscape Morph | Ground Object | 9 | 1 | 0x1009df00 | 340 |
| 54 | Level Properties | System | 20 | 3 | none (data only) |  |
| 55 | Level Transition | System | 4 | 1 | 0x10036010 | 16 |
| 56 | Match | Item | 13 | 1 | 0x100ca070 | 382 |
| 57 | Dragon Powerup | Powerup | 10 | 3 | 0x100b63d0 | 96 |
| 58 | Lightning | Projectile | 22 | 3 | 0x100c4380 | 136 |
| 59 | Giant | Ground Enemy | 127 | 22 | 0x100f68c0 | 1030 |
| 60 | Tracer Effect | Special Effect | 4 | 1 | 0x100db700 | 106 |
| 61 | Detector | System | 12 | 1 | 0x100339e0 | 24 |
| 62 | Timer | System | 7 | 1 | 0x100928d0 | 12 |
| 63 | Object Generator | Special Effect | 19 | 2 | 0x1009a2b0 | 110 |
| 64 | Streak Powerup Effect | Powerup | 8 | 2 | 0x100d3760 | 68 |
| 65 | Boids | Special Effect | 19 | 5 | 0x10089530 | 80 |
| 66 | Cow | Ground Enemy | 48 | 9 | 0x100e2a20 | 514 |
| 67 | Flame Effect | Special Effect | 9 | 1 | 0x100b6c00 | 34 |
| 68 | Knight | Ground Enemy | 135 | 24 | 0x10100d70 | 1116 |
| 69 | Poison Gas | Damage Effect | 11 | 1 | 0x100d1c10 | 58 |
| 70 | Bouncing Ball | Projectile | 34 | 5 | 0x100af270 | 390 |
| 71 | Graviting Particle Spawner | Special Effect | 10 | 2 | 0x1009cd60 | 48 |
| 72 | Null Marker | System | 0 | 0 | none (data only) |  |
| 73 | Rope | Ground Object | 14 | 1 | 0x1003bfa0 | 200 |
| 74 | Force-Field Effect | Ground Object | 7 | 1 | 0x100992a0 | 80 |
| 75 | Standard Material | Material | 16 | 3 | none (data only) |  |
| 76 | Whirl-pool Effect | Special Effect | 8 | 1 | 0x100abbe0 | 116 |
| 77 | Follower Effect | Special Effect | 5 | 1 | 0x100b8450 | 50 |
| 78 | Group | System | 1 | 1 | 0x1003a7b0 | 132 |
| 79 | Bow | Hand Weapon | 26 | 5 | 0x100aff70 | 388 |
| 80 | Quickening Effect (attach to powerup) | Special Effect | 16 | 2 | 0x100a52a0 | 72 |
| 81 | Trail Master Effect | Special Effect | 18 | 1 | 0x100a9f20 | 48 |
| 82 | Death Mage | Ground Enemy | 129 | 24 | 0x100e81a0 | 996 |
| 83 | Ice Effect | Special Effect | 13 | 3 | 0x100beab0 | 310 |
| 84 | Lightning Effect | Special Effect | 2 | 1 | 0x100c7af0 | 34 |
| 85 | Lightning Ball | Projectile | 32 | 4 | 0x100c78c0 | 382 |
| 86 | Soul Stone | Item | 14 | 2 | 0x10152ff0 | 384 |
| 87 | Light Map | System | 0 | 0 | 0x10037f60 | 12 |
| 88 | Goblin | Ground Enemy | 120 | 22 | 0x100fbcc0 | 1102 |
| 89 | Potion | Item | 18 | 2 | 0x100d3390 | 378 |
| 90 | Firering Effect | Special Effect | 12 | 1 | 0x10094e10 | 130 |
| 91 | Magic Crystal | Item | 16 | 2 | 0x100b4c60 | 396 |
| 92 | Worm | Ground Enemy | 50 | 9 | 0x1011d860 | 4028 |
| 93 | Water Ripple | Special Effect | 1 | 1 | 0x100ab700 | 12 |
| 94 | Water Effect Properties | System | 7 | 1 | none (data only) |  |
| 95 | Arrow | Projectile | 38 | 6 | 0x100acb10 | 448 |
| 96 | Lightning Crystal Effect | Special Effect | 11 | 2 | 0x10097940 | 36 |
| 97 | Environmental Effects (rain+snow) | Special Effect | 11 | 2 | 0x10093810 | 74 |
| 98 | User Interface Properties | System | 37 | 5 | none (data only) |  |
| 99 | Morphing Object | Ground Object | 9 | 1 | 0x100a1ee0 | 56 |
| 100 | Succubus | Flying Enemy | 81 | 15 | 0x1010cca0 | 610 |
| 101 | Queen | Flying Enemy | 75 | 15 | 0x101091e0 | 614 |
| 102 | Level Map | System | 6 | 2 | none (data only) |  |
| 103 | EARTHQUAKESCROLL Effect | Special Effect | 5 | 1 | 0x10098d40 | 12 |
| 104 | Map Trigger | System | 9 | 2 | 0x10038ce0 | 8 |
| 105 | Ghoul Missile | Projectile | 35 | 5 | 0x100bdfe0 | 394 |
| 106 | Stream Link | Projectile | 26 | 6 | 0x100d7ff0 | 58 |
| 107 | Smoke Stream | Special Effect | 9 | 2 | 0x100d65d0 | 74 |
| 108 | Magma Ball | Projectile | 35 | 5 | 0x100c86b0 | 382 |
| 109 | (empty) | 0 | 0 | 0 | not in table |  |
| 110 | Player Skin | System | 3 | 1 | none (data only) |  |
| 111 | Current | System | 2 | 1 | 0x10034cc0 | 1 |
| 112 | Way Point | System | 17 | 2 | 0x1011b4b0 | 4 |
| 113 | Thrown Weapon | Hand Weapon | 53 | 8 | 0x100d9650 | 1496 |
| 114 | Blended Material | Material | 21 | 4 | none (data only) |  |
| 115 | Sound Tester | Debug | 1 | 1 | 0x10011d40 | 32 |
| 116 | Environmental Audio | System | 6 | 1 | 0x10154fb0 | 24 |
| 117 | Magic Item | Item | 15 | 2 | 0x100c3ce0 | 378 |
| 118 | (empty) | 0 | 0 | 0 | not in table |  |
| 119 | Ice Shield Effect | Special Effect | 7 | 1 | 0x100c05a0 | 30 |
| 120 | Rynn Powerup | Powerup | 10 | 3 | 0x100d5520 | 98 |
| 121 | Visibility Toggler | System | 3 | 1 | 0x10092d80 | 1 |
| 122 | Magma Follower | Special Effect | 45 | 8 | 0x100c8e90 | 412 |
| 123 | Combination Lock | System | 3 | 1 | 0x100c4100 | 12 |
| 124 | Tornado Effect | Special Effect | 15 | 3 | 0x100417a0 | 678 |
| 125 | Flash | Special Effect | 6 | 1 | 0x1008e4e0 | 0 |
| 126 | Player FX Powerup | Powerup | 14 | 4 | 0x100b5f50 | 92 |
| 127 | Dragon Launch Pad | System | 1 | 1 | 0x100802c0 | 16 |
| 128 | QOD Launch Pad | System | 3 | 2 | 0x100803d0 | 18 |
| 129 | Music Detector | System | 7 | 1 | 0x10034d00 | 24 |
| 130 | Way Point Follower | Ground Object | 6 | 1 | 0x1011b570 | 172 |
| 131 | Ambient Sound | Special Effect | 3 | 1 | 0x10154890 | 20 |
| 132 | Static Light | Light Source | 5 | 1 | 0x10015660 | 0 |
| 133 | Dynamic Light | Light Source | 9 | 2 | 0x100156d0 | 28 |
| 134 | Shrapnel Generator | Special Effect | 17 | 2 | 0x100a7e30 | 142 |
| 135 | Lens Flare | Special Effect | 7 | 1 | 0x1009f550 | 62 |
| 136 | Fader | Special Effect | 5 | 1 | 0x10093080 | 16 |
| 137 | Class Messager | System | 2 | 1 | 0x100936e0 | 1 |
| 138 | Player Health Powerup | Powerup | 10 | 4 | 0x100b5e80 | 92 |
| 139 | NPC Shield | Shield | 0 | 0 | 0x100d0f50 | 4 |
| 140 | Particle Smoke | Special Effect | 14 | 2 | 0x100a3b60 | 74 |
| 141 | User Interface Launcher | System | 1 | 1 | 0x10024a70 | 0 |
| 142 | Rail-Gun Weapon | Special Effect | 2 | 1 | 0x100d4930 | 1 |
| 143 | Fog+Sky Switcher | System | 2 | 1 | 0x10035900 | 0 |
| 144 | Water Particle Generator | Special Effect | 3 | 1 | 0x1009c7b0 | 12 |
| 145 | Multiplayer Sounds | System | 6 | 1 | none (data only) |  |

Proposed names for handlers follow the pattern `classNN_<name>_handler` (proposed, not original symbols).
