# Plan: finish Ruined Village 🥞

Goal: play the first level from the original intro to the exit into Wartok Canyons, with real characters.
**[M]** measured in the retail files, **[I]** inferred. Positions are metres in our export.

## What we learned
- **The original files drive the plan.** They name the animations, sounds, combat values, patrol paths and cutscenes [M].
- **OpenDrakan helps with formats, not gameplay.** Its player only runs forward and back, its attack only writes a log line, and it has no enemy AI class. It is GPL-3.0: use it as documentation, never copy code.
- **Animations can be exported now.** All 126 animation fields on Rynn, 23 per Wartok type, 21 on the Scavenger and 17 on the Spider fit their skeletons. Posed meshes keep their shape [M].
- **The engine already plays glTF clips** for enemies (`AnimationSystem`). The player is still a capsule: `OnFootMode` never loads `models/rynn.glb`.

## How the original level runs [M]
1. Sequences `1.1` (61 s), `1.2a` (53 s) and `1.3` (91 s) sit at the player start. `1.1` starts by itself. [I] The other two follow it.
2. Village, iron gates, Priests Key (402, 28, 333), Priests door.
3. `flamebook` (551, 38, 458) opens `altarlock` (546, 40, 296). That starts `Book 1A` and the temple floor and cogs.
4. Temple: three pressure plates feed a counter that raises the floor ring. Blades, collapsing floors and death zones guard the way.
5. Detector (952, 46, 392) starts `arokh awakening` (149 s). Its last camera position is (278, 50, 408).
6. Detector (294, 50, 414) loads Wartok Canyons. [I] The cutscene carries the player there, so flight may not be needed to finish.

## Steps, in order
| # | Step | Pipeline | Engine |
| --- | --- | --- | --- |
| 1 | **Animated characters** | Skinned `.glb` with clips for Rynn, both Wartoks, Scavenger, Spider; weapon joint | Load Rynn, attach the weapon to her hand |
| 2 | **Correct combat numbers** | Export the values below | Use them |
| 3 | **Enemies behave** | Patrol waypoints (48 Wartok links), `dormant`, `targets` | Patrol, wake on trigger, field of view, flee |
| 4 | **Level can be finished** | Movers, pressure-plate counter, altar lock, timers, collapsing floors, hazards, exit | New entity types, checkpoints |
| 5 | **Original cutscenes** | Camera, actors, voices and sounds from the `.ssd` files | Play several sequences, animate actors |
| 6 | **Atmosphere** | 126 placed sounds, music zones, river currents, level lights | 3D sound, currents |

Steps 1 and 2 come first: they are the most visible, and steps 3 and 5 need the animations.
Dragon flight (M2) and other levels wait until step 4 is playable.

## Values to correct (step 2) [M]
| Value | Original | Now |
| --- | --- | --- |
| Rynn block | 75 % less damage | engine default 65 %, never exported |
| Chain Mail | 20 % less damage | 11 % (`armorValue` 20 x 0.0055) |
| Wartok Plate | `Armor %` 40 | engine constant 15 % |
| Fall damage / death speed | 12.4 / 19 m/s | not exported |
| Camera distance / height | 2.15 / 0.68 m | not exported |
| Wartok low attack / Rynn swing | 0.93 s / 0.87-0.93 s | estimated cooldowns |

## Contract additions needed before step 4
- `params`: `dormant`, `targets`, `openAngle`, `waypoints`. Clip names: `idle`, `walk`, `run`, `swim`, `block`, `attack_1`-`3`, `dodge`, `hit`, `death`.
- New types: `mover`, `counter`, `timer`, `hazard`; use the reserved `zone_portal` and `checkpoint`.
- Several cutscenes per level, with actors. The engine developer has to agree to these.

## Done when
- Step 1: every clip passes a shape check, and Rynn walks, fights and swims as herself in the engine copy.
- Step 4: one play-through from start to exit without debug tools, on PC and on a phone.

## Open questions
- Which joint is which "channel" (needed for hands and weapons), and how upper- and lower-body clips combine.
- Sequence rotations: OpenDrakan inverts them; check against a known shot.
- Whether the awakening cutscene really moves the player to the exit.
- Frame rate on a real phone, before adding animated crowds.
