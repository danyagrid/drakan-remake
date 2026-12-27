# Original scripts and mechanics: complete reference

What the retail game's own code does with every scripted object, item and effect, and where the remake does the same.
Written for a person or an AI without other context. Started 23 Dec 2026; add every new finding here at once.

**Binary**: retail `dragon.rfl`, SHA-256 `9b6496b65e962cf35dd1e18f424f2c8af08ceade78331dcc0b6da332ce844ac3`, base 0x10000000
(the class library: every object type of the game lives in it). **Rules only**: nothing here is copied code.

| Mark | Meaning |
|---|---|
| [binary] | read in the decompiled function at the address given |
| [data] | read in the original level or class files |
| [measured] | measured by a script on the exported clip or in the running game |
| [inferred] | follows from evidence, but not seen directly |
| [estimate] | not found; a value was chosen so the feature works, and is open to correction |
| [adaptation] | the remake does it differently on purpose |

Units: 1 lu = 2048 wu = 4 m in the remake, so 1 wu = 1.953 mm. Angles in class fields are degrees unless noted.

## 0. How to read such a rule yourself

1. `reverse-engineering/structures/classes.md` gives each class number (0x3D = Detector) and its **callback address**.
2. The callback is `f(object, event)`. Events: 1 created, 2 destroyed, 4 every step, 8 second pass of a step, 0x10 contact,
   0x20 a message arrived. The object's private memory is at object +0xa0, its position at +8/+0xc/+0x10, its layer at +0xac.
3. A class field is read by position: `(*(object + 0xa4) + 4)(slot, -1)`; the second number picks a list element. The order
   of fields is the order in the class record, which `classes.json` keeps, except that a few unused fields are missing there.
4. Global world object: `0x1017ae98`; +0x1c is the length of the step in seconds, +0x194 the terrain layers, +0x78 the object
   table (6 bytes per entry), +0x25c Rynn, +0x29c the current contact or message, +0x1a4 sound, +0x1c4 particles.
5. Random numbers: `0x1015785f` gives 0..32767; times 3.0518509e-05 (at 0x10176474, 0x10176628, 0x10176a4c) = 0..1.
6. `1.4013e-45`, `-NAN` in decompiled text are the integers 1 and -1 shown as floats.
Tools: `pipeline/tmp/trace/cut.py <address>` writes one function to its own file (local); `pipeline/tools/scripttrace.py`
prints which object sends what to which in a level.

## 1. Messages [binary, list at 0x10147920]

| Number in the fields | Name | Internal | Notes |
|---|---|---|---|
| 0 | Off | 0x1002 | |
| 1 | On | 0x1001 | |
| 2 / 3 | Lock / Unlock | 0x1101 / 0x1102 | doors and locks |
| 4 | (no name) | 0x10a1 | STOMP player: next sequence in its list |
| 5 | (no name) | 0x10a3 | destroys creatures, buildings, ships |
| 6 | Triggered | 0x1007 | |
| 7 | Move to WayPoint | 0x1161 | |
| 8 | I'm Dead | 0x1003 | what a creature sends by default when it dies |
| 9 | Gib | 0x10d2 | kills to pieces |
| - | taken | 0x1004 | sent by a picked-up item to its links (0x100c1e80); neither On nor Off |
| - | switch used | 0x10e1 | |
| - | use begins / held / released | 0x10ca / 0x10cb / 0x10da | crystals and magic blades; 0x10da launches |
| - | damage | 0x10d0, 0x10d4 | amount at +6 of the message |

## 2. Triggers and logic

**Detector 0x3D** [binary 0x100339e0 messages, 0x10034310 firing]
- Any message *toggles* it on or off. It fires after 0.1 s of contact.
- "Detect Method" 1, or Task 1, 3 or 7, makes it fire on *leaving* too.
- "One Way": silent while the dot product of its forward axis and the direction to Rynn is above 0.
- "Which": 0 Rynn on foot, 1 the dragon, 2 both, 3 dragon and other characters. A carry condition can require an item.
- "Detect Only Once" deletes it as it fires, so later messages find nothing.
- Task 3 (no-fly, three in Alwarren): as Arokh leaves the detector on its back side he may no longer fly (flag 1 of +0x560),
  on its front side he may again. He then cannot take off (0x1004a760 path) and is made to land once he is within 2048 wu
  (4 m) of the ground. Task 1 (saving) sets a global 0/1 the same way, but no level uses it. Task 0 (transfer) adds the
  visitor to the first link's own links, then the message goes out: that is how the level exit 133 and the deadly floor 1800
  of Alwarren learn whom to act on.
- Order: first its own Task, then "Trigger Message" to all links. Tasks: 0 transfer, 1 saving, 2 and 8 message, 3 no-fly,
  4 play sequence, 7 cave entrance, 9 teleport dragon.

**Timer 0x3E** [0x100928d0]: the disable message switches it over (enabled again, it starts afresh); every other message only
starts it and does not turn a running timer back.

**Counter** [0x10092b60]: "When Triggered?" 0 counts down on *any* message; else its own messages for +1, -1 and reset. Every message
starts a wait of two steps, and only after it the count is compared with zero. A burst therefore counts as one: see the lock below.

**Lock 0x22, Door** [0x100460d0]: On opens, Off closes, Lock and Unlock change only the lock.

**Combination lock 0x7B** [0x100c4100, 0x100c4140, 0x100c4160]: three messages: A goes on 1-2-3, B 1-2, "Fire" sends On (A - 1) * 2 + B
times in one go. In the Rift Crystal counters 1 to 6 hang on it, so each setting answers with one of them: A1 B1 frees the crystal,
A1 B2 earthquake, A2 B1 ice, A2 B2, A3 B1, A3 B2 (fire) the others. The plate in the middle (node 45) fires. Both dials are moved once at the
start (timers 112, 113), so it begins at A2 B2.

**Level transition 0x37**: reacts to On only.

**Mechanism (mover) 0x23** [0x10038ef0, 0x10039b60]: without "loop", On asks for one whole move forward and Off for one back, from wherever it
stands: no end stops, waiting moves are counted, opposite ones cancel out. Mines lever 293 sends Off first and moves the spikes that way. It sends On to its links at the end of *every* move, there and back. "Generate Events"
1 sends as it starts to slow down, 2 at both moments; no placed mechanism with links uses 1 or 2 [data].

**Switch 0x0D**: sends when its own motion ends; a crank (type 2) sends at each step. On makes it usable, Off resets it silently.

**Break-away floor 0x2C** [0x10028680]: On shows a hidden one, or lets it wobble for "Pause" and fall. Triggered drops it at once.

**Building 0x11** [0x1002b0a0]: 5 destroys it, 6 shows a hidden one; destroyed, it sends "Message To Send".

**Creatures** [0x100f5a90, 0x101164a0]: 1, 6, 8, "taken" and 0x11 (a scene takes its mind) make a hidden one appear; 5 and 9 kill; 7 sets it walking along its
way points without waking it. On death it sends "Message To Send" (default 8).

**Force field 0x4A**: On and 6 raise it; Off fades it, and it can be walked through from half way. A hit lights it for 2 s, with
the sound at most every 0.65 s.

**Fader** [0x10093180]: the first message starts the cycle (default fade in 2 s, held -1 = until triggered, fade out 2 s); the
next one clears a held one; then it is deleted.

**STOMP player**: message 4 plays the next sequence of its list; order 0 once, 1 loop, 2 random.

**Class messenger 0x89**: passes a message to every object of a class. 

**Group 0x4E** [0x1003a7b0, 0x1003b4f0, 0x1003ac90, 0x1003ad80, 0x1003ab10]: its **first link leads**, all others keep their place and turn towards it in every
picture ("Maintain...": 1 place, 2 turn, 3 both). It sends nothing; "taken" lets one drop out. Used for kill boxes on crushers, locks and pickups on
chests that rise, the target on the Volcano's turning platform.

**Map trigger 0x68** [0x10038ce0]: first message puts its quest on the map, the second marks it done. The parchment picture
(`menu/misc/0017.png`) blinks for 5.5 s.

**Dragon power-up 0x39 / 0x8A** [0x100b63d0]: collected when Arokh touches it, sends "taken", gives a "Weapon" and an "Alt.
Weapon" class: lightning / alt_lightning_ball, main_ice_weapon / alternative_ice_weapon, main_magma_shot /
alternative_magma_shot, main_poison_breath / alt_poison_breath.

## 3. Ropes 0x49 [binary 0x1003bfa0, 0x1003c140, 0x1003c5b0, 0x1003cbd0, 0x1003d020]

| Slot | Field | Meaning |
|---|---|---|
| 0 / 1 | Starting / Final Length | |
| 2 | "On Message On...." | not 0: gets longer; 0: shorter |
| 3 | "Use with..." | 1 runs by itself after one On; 0 a little per crank message |
| 4 | rate | lu per second |
| 5, 6, 7 | sounds | |
| 8 / 9 | Swing Period / Maximum Swing | |
| 10 | Swing Sounds | |
| 11 | Activate on Trigger | |
| 12 / 13 | drop / pause before dropping | |

- At its end length an On makes it send Off back. The first On to an idle rope only activates it. Off stops it.
- 6: it drops after the pause, with gravity, and everything linked to it falls too. "taken" detaches. Nothing catches it: the crystal and the
  bridge of the Mines fall out of the world. During the pause rope and load tremble, up to 0.01 lu per step and axis (0x1003c5b0).
- The swing is a steady pull that changes sign every period: parabolic, back in the middle after one period, and its furthest
  point is **twice** "Maximum Swing" (radians).

**The Grimstone Mines puzzle, link by link** [data]: release levers 143, 147, 152, 156 -> counter 166 -> force fields 53, 232, 786.
Timers 780-783 -> counter 779 -> rope 47 drops crystal 9. Rope 177 lifts the platform (lever 360). Rope 182 drops the bridge
(detector 197).

**Volcano, the arrow puzzle** [data, played by script]: a button turns the platform; the target (invisible building 1187, led by a group) turns with
it. A first arrow lights it and swaps the buttons, a second one becomes a burning arrow that melts the ice in front of the Runeblade.

**Alwarren, the Bell Hammer** [played by script]: scene `63_6_5` -> the giant falls -> counter 798 -> 5 s -> the hammer appears -> taking it (counter 1428)
opens the lightning pit and shows Arokh's power-up.

**Riftworld, the end** [played by script]: four dragons -> counter 142 -> rib doors -> detector 26 -> scene `177_10_1a` -> Delon falls -> `280_10_2a` -> timer 73 wakes
Navaros' four heads -> counter 25 -> `115_end_sequence` -> credits.

**Keys** fit by their "Lock Code", which single objects can change: two keys of one class may open different locks.

## 4. Ways out of the levels [data, tested in the running remake]

| Level | Exit object | Set off by |
|---|---|---|
| Volcano | 427 (Riftworld) | detector 1147, only for Arokh; off until the Runeblade 1104 is taken (timer 1158) |
| Succubus Lair | 158 (Volcano) | detector 693 -> counter 695 -> ship 142, which sends at the end of its way |
| Succubus Lair | 57 (Islands Night) | detector 243 |
| Grotto | 170 (Islands), 207 (Mines) | detectors 171, 205 |
| Islands | 28 (Grotto), 444 (Alwarren), 958 (Rift Crystal) | detectors 27, 443, 957 |
| Alwarren | 133 (Islands) | detector 132 |
| Rift Crystal | 75 (Islands Night) | detector 74 |
| Islands Night | 163 (Succubus Lair) | detector 162 |
| Ruined Village | 1120 | |
| Book | 13 | timer 12 |
| Wartok Canyons | 1429 (to the Mines) | detector 1428. Exit 535 has no incoming link and is never used |
| Grimstone Mines | 236 (Grotto) | detector 233 |
| Grimstone Mines | 1022 (back to Wartok) | detector 1021 |
| Grimstone Mines | 1 | has no destination |

What is shown or hidden when a scene ends: Alwarren giant 975 and the Volcano queen (scene 266_9_4) wake up; Islands succubi 1-3
(1_stomp5_1), succubus_07 and death_mage_04 vanish; Riftworld runeblade_01, Volcano rune_cage_key_01, Ruined Village club_01
and short_sword_01 are hidden; Wartok rune_of_stone_01 is shown.

**The mine key** (Wartok): it lies hidden in the level and a scene shows it. The exporter used to leave hidden pickups out, so
the key never existed and the spider cave stayed shut. Over all levels it is the only item of that kind [data].

## 5. Things that make other things

**Object Generator 0x3F** [0x1009a2b0, 0x1009add0]
| Slot | Field | Meaning |
|---|---|---|
| 0 | Spawn Object | list of classes |
| 1 | Object Selection | 0 random, 1 in order, 2 "Multiples" times *every* listed one at once, then the generator is deleted |
| 2 | Multiples | |
| 3 / 4 | Release Period / Deviation | seconds |
| 5 | Initial Velocity | lu/s along the generator's -z axis |
| 6 | Y Rotation | |
| 7 / 8 | Random H / V | extra speed when there is no cone |
| 9 | Sounds | |
| 10 | Limit | |
| 11 | Align | |
| 12 / 13 | cone | direction turned away from the axis inside this angle |
| 14 | LifeTime | |
| 15 | Run Mode | 0 from the start, 1 waits |
| 16 | On Trigger | 0 any message starts, 1 deletes, 2 switches, 4 obeys On and Off |

**Rising Smoke 0x01** [0x1008f720, f780, fa00, fca0] - pictures that rise, turn, grow and fade.

**Explosion 0x03** [0x1008e820, 0x1008ee80] - damage inside its radius, a sound, and a camera shake of
(1 - distance x 2.7127e-5)^2 x Magnitude x share of time left x 600 wu, distance in wu.

**Particle Fountain 0x2B** [0x100a2a00 ... 0x100a2f40], **Shrapnel Generator** [0x100a7e30] (streaks that grow out of the middle and
let go), **Rain and snow 0x61** [0x10093810] (On and Triggered start it, Off lets it fade).

**Graviting particles 0x47** [0x1009cd60 ... 0x1009d6e0] - spread in a cone for a moment, then most fly to the nearest linked
object, one in five to any of them, at 0.36 to 0.5 of the speed times the time since the spread ended. Colour runs from the first
to the final one.

**Morphing Object 0x63** [0x100a1ee0, 0x100a24a0, 0x100a2990] and **Landscape Morph 0x35** [0x1009df00 ... 0x1009ed80] - geometry
with several stored states; the vertices glide between them. The exporter writes all states into one model.

**Lens Flare 0x87** [0x1009f550]. 0x3C Tracer (blur of blades) [0x100db700 ... 0x100ddd90], 0x43 Flame Effect [0x100b6c00, 0x100b7060, 0x100b7900] and 0x51 Trail Master (ribbons) [0x100a9f20, 0x100aa130, 0x100aa450] are built since 24 Dec 2026. Also listed, cosmetic: 0x6A Stream Link, 0x6B
Smoke Stream. Object flags: 0x1 visible, 0x100 scaled only.

**Water droplet 0x90** [0x1009c7b0, 0x1009c9d0, 0x100aab70, 0x100aaef0]
- Placed 10 wu below its marker. When its countdown ends it lets one drop go and starts a new countdown of
  Period + random(-1..1) x Deviation. In the data: 2 s, deviation 6 s, so a negative countdown (next step) happens often.
- "Type" 0 makes a falling drop (10 to 18 wu, white); other types use a second routine. All 108 placed ones are type 0 [data].
- Remake: `AmbientSystem.ts`; the drop's picture is a soft white dot [estimate], a countdown is never shorter than 0.1 s.

## 6. Sky, fog, weather

**Domed Sky 0x1A** [0x10032810, 0x10032970]: a dome that moves with the camera. Its lightning routine (0x10033110) is never used.
**Fog+Sky Switcher 0x8F** [0x10035900]: inside its box the fog colour, and the sky if it links to two, change with the place
along the box's own z axis.

## 7. Birds, bats, fish: Boids 0x41 [binary]

Functions: callback 0x10089530, start values 0x1008c050, creation 0x1008c0b0, flock step 0x10089620, leading the flock 0x1008aa50,
looking for trees 0x1008bd40, removal 0x1008c8b0.

| Slot | Field | Used for |
|---|---|---|
| 0 | Model Or Particle | 0 models, 1 flat pictures |
| 1 | Population Size | |
| 2 / 3 | Min / Max Particle Size | only for pictures |
| 4 | Initial Spread Distance | +- around the marker |
| 5 | Movement Speed | lu/s, of the flock; single birds reach twice that |
| 6 | Cohesion Factor | |
| 7 / 8 | Sensor / Collide Range | |
| 9 | Behavior Type | 1 follows an object, 2 birds that perch, 3 bats, 4 fish |
| 10 / 11 | Bird Habitat Objects / Scan Range | |
| 12 | Bat Detection Range | |
| 13 / 14 | Bat Flying / Bat Hanging | clips |
| 15 / 16 | Sounds / Play Mode | mode 0 a loop, 1 single sounds after a silence |

**Forces on each bird**, added to its velocity as (sum) x speed x step:
1. *Back to the flock's own place*: q = distance^2 / collide^2; above 2 it counts Cohesion x min(5, q), and the pull to the middle is
   multiplied by (that - 2) x 0.5 + 1.
2. *To the middle* of those within the sensor range: Cohesion x min(1, distance^2 / collide^2).
3. *Same heading*: average direction, weighted by the sum of (1 - distance^2 / sensor^2) / number of birds.
4. *Apart*: from the nearest, (1 - distance / collide)^3 x 20. When it acts, the other three shrink by 1 / (it + 1).
Top speed is 2 x the flock's speed (2.4 x while it is being called back hard, q above 4).

**Leading the flock**
- All: at least 500 wu above ground, and 500 wu below a ceiling.
- Type 1: sits at the first object the marker links to; when that is gone the flock is removed.
- Type 2: new direction every 0.2-1.5 s, half of them random, half towards the chosen tree. Within 300 wu of the tree's top the birds
  vanish into it one by one, every 0.2 s. After 5-15 s they come out the same way and pick another tree within the scan range.
- Type 3: they hang ("hanging") at the ceiling above the marker. When Rynn is inside the detection range all switch to "flying";
  new direction every 0.2-0.5 s, half random, half towards her. When she has gone they fly home and hang again within 300 wu of it.
- Type 4: new direction every 0.2-1.5 s with little up and down (+-0.1); they turn at the edge of the water; no fish swims
  steeper than half its speed.

**Where** [data]: Wartok Canyons 534 (crows, 16 trees in reach) and 1561, 1562 (bats); Mines 1413 (bats); Intro 15, 26 (crows);
Islands Night 563-568 (fish).
**Clips** [data]: bats 660 "flying" 0.5 s, 661 "hanging" 0.07 s. The crow's class names no clip; clip 659 "flying" (0.53 s) lies right
before the bat's in the same archive (`mountain world common`) and fits the crow's six joints, so it is used [inferred].
Fish have no skeleton.
**Remake**: `engine/src/world/AmbientSystem.ts`, trees from `scene.perches()`. Adaptations: a flock is only calculated within
160 m of the camera; the bats' detection range (0.4-0.5 lu, 1.6-2 m) gets 2 m added because Rynn's height is measured at her feet;
fish stay below their marker's height instead of testing the water's layer.

## 8. Ships: Way Point Follower 0x82 [binary 0x1011b570, 0x1011b870, 0x1011bc80, 0x1011c460]

- Moves as soon as it exists if it links to a way point; keeps the last way points to bend its path ("Use spline
  interpolation?"). Speed = "Velocity (lu)" per second (1.3 = 5.2 m/s). It can carry attached objects.
- 7 (Move to WayPoint) sends it on its way again; 5 destroys it; damage counts against "Health", 0 means it cannot be hurt.
- [data] Islands Night only: 268 along 269-276, 295 along 296-300 and 369-362 (the last way points link to visibility togglers),
  443 stands still.
- Remake: `AmbientSystem.ts`. Not done: togglers at the end of the path, since that level is only seen in scenes.

## 9. Bows and arrows

**Bow 0x4F** [binary: callback 0x100aff70, setup 0x100b0040, shot 0x100b0360 / 0x100b08b0; Rynn's attack 0x1005e9d0, aim
0x100761a0, ammunition 0x1006fc70]
- Held in the **left** hand (Rynn's "Left Weapon Channel", field 0x2b); the arrow is in the right one (0x2a).
- A shot plays "Archer Medium" (field 0x72; crouched "Archer Low", 0x73) at the bow's "Rate of Fire". While she moves only her arms play it.
- Without matching arrows she says "No Arrows Sound" (field 0xd7).

| Bow | Durability | Rate | Reload | Auto-aim cone | Else |
|---|---|---|---|---|---|
| Long Bow | 75 | 1.75 | 1.10 s | 25 deg | |
| Heavy Bow | 150 | 1.75 | 1.10 s | 25 deg | uses the Long Bow's model |
| Speed Bow | 75 | 2.25 | 0.86 s | 25 deg | |
| Energy Bow | 50 | 2.25 | 0.86 s | 35 deg | 50 charges, needs no arrows |

All: range 16000 wu (31.25 m), accuracy 100 %, missile offset 60 wu up and 100 wu forward, zoomed view angle 40.

**CORRECTION 26 Dec 2026, sixth round:** the original keeps her on that first picture all the time the bow is in her hands (0x100b1e70), not only for the shot. Rules: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, sixth round".
**The clip** [measured from her hand positions, 1.933 s]: it *starts* at full draw, so the arrow leaves at once. The right hand
reaches over her shoulder at about 0.9 s, lays the next arrow on at about 1.29 s and has drawn it by about 1.8 s.
Reload = 1.933 s / rate.

**Arrow packs 0x27** (10 arrows each) name an **Arrow 0x5F**:
| Arrow | Damage | Effect |
|---|---|---|
| standard | 10 | speed 6 lu/s (24 m/s) after 0.1 s of acceleration, no gravity, life 15 s |
| magic | 15 | seeks its target |
| flame | 10 | small_fire_effect |
| explosive | 25 | explosion |
| freeze | 15 | freeze_arrow_damage |
| poison gas | 10 | gas cloud |
| energy | 25 | seeks its target |

**Remake**: `ItemPowers.ts` (shot, aim, reload), `EffectSystem.shoot()` (flight), `OnFootMode` (hands). The arrow model lies along x with
its tip at -x and its origin at the nock [measured]. Several bows share one model file, so the manifest lists `extras.itemModels`.
Not in the remake: Archer Low (there is no crouching yet), the zoomed view (camera, the remake's own).

## 10. Crystals, magic potions, magic blades

**Elemental Crystals 0x5B** [binary 0x100b4c60, use 0x100b5250]: clip "Use Magic Crystal" (field 0x6b, 0x10076ce0). 0x10ca plays the
"Activate Sound" and starts, 0x10da launches the class named in "Effect". A pack holds 5 (one of the two in Wartok's data: 2).
| Crystal | Effect class | What it does |
|---|---|---|
| Fire | fire_crystal_fx 0x5A | a ring of fire that runs outward at 4000 wu/s (7.8 m/s) for 1.5 s; 6 damage, then med_fire_effect: 5 per second for up to 6 s |
| Ice | ice_shield_fx 0x77 | 15 s, radius 500 wu (0.98 m), 400 particles of 8 wu, 5 damage per second, freezes with frozen_sword_fx |
| Lightning | lightning_crystal_fx 0x60 | "Hold Use Button To Charge": full after 3 s = 100 damage, lets go by itself after 10 s; ground lightning up to 10 lu to at most 4 targets; flash and sounds |

When the power leaves her hands in the clip: 0.72 s [estimate; the hands are furthest out at 0.7 s, measured].

**Magic Potions 0x59** [binary 0x100d3390, use 0x100d34a0]: "FX Type" 0 invisibility, 45 s; 1 invulnerability, 30 s, with a chrome
picture over her. Own sounds at the start and end. The invisible flag (Rynn +0x250, bit 2) stops turrets from finding her.
In the remake she is drawn at 25 % when invisible and with a grey shine when invulnerable [estimate of the look].

**Magic blades** [binary 0x100e0df0]: "Secondary Attack Object" is launched by 0x10da, "# of Secondary Charges" times, with the clip
"Fire SA" (1.933 s). Flame Sword and Runeblade: fire_crystal_fx. Ice Sword: ice_shield_fx. Lightning Axe:
lightning_crystal_fx_for_knigh (5 charges). "Damage Effect" works on every hit: Flame Sword small_fire_effect, Ice Sword freeze_effect.
Heavy hit chance: two-handed sword 25 %, Mournbringer 20 %, troll axe 5 %, troll hammer and mace 25 %.

**Damage effects**: Burn 0x05 ("Damage / sec", "Maximum Burning Time"); Freeze 0x20 (freezing 1 s, frozen 3 s, thawing 1-1.5 s, own
sounds, ice_shard pieces); gas 0x45 (5 per second, 2.5 s). In the remake a frozen enemy stands still in its pose; the pieces are not done.

## 11. Turrets: Weapon Battery 0x25 [binary 0x10025fb0, 0x10026f10, 0x10027270, 0x100276c0, 0x10028030]

- Idle until Rynn (or Arokh) is inside the "Attack Radius"; then it aims; idle again beyond the "Detect Radius".
- Fires when it points at her, has reloaded and nothing is in between. Does not find an invisible Rynn.
- Its "Base" is a separate object kept at the turret's own place. Destroyed, it releases its "Explosion Generator".
| Turret | Health | Projectile | Damage | Reload | Attack / Detect radius |
|---|---|---|---|---|---|
| ballista | 45 | flaming_bolt | 18 | 2 s | 32 / 35 lu |
| crystal_magic | 75 | evil_tower_lightning | 10 | | 20 lu |
| evil_tower_grim_crystal | 10 | | | | 32 lu |

Pitch of the ballista -40 to 45 degrees, "Firing Height" 0.06 lu. "Aiming Speed" 1.0 is taken as radians per second [estimate], and 0.05
rad as "points at her" [estimate]. No level script links to any turret [data]. Remake: `engine/src/gameplay/Turrets.ts`.

## 12. Drawing and putting away a weapon [binary 0x1006cd60, 0x1006ce10, 0x1006d000, 0x1006d0d0; fields 0xa3, 0xa4, 0xd8]

- Away: sound at 0.2 s, the weapon leaves her hand at 0.4 s, the clip plays to its end. Out: in her hand at 0.26 s.
- Crouched she uses the Right Weapon Channel (0x2a); swimming it happens without a clip.
- Remake: also used round the pocket (owner's design): she puts the sword away, reaches into her pocket, and draws the weapon she
  has chosen, or the old one, when the inventory closes. `OnFootMode.openPocket()` / `closePocket()`.

## 13. Which function plays which of Rynn's moves [binary]

| Move (class field) | Read at |
|---|---|
| Jump | 0x1005a830, 0x1005b310 |
| Landing, Landing Small, Landing Run | 0x1005d330 |
| To Crouch | 0x10059660, 0x100603b0, 0x10060830, 0x10067730, 0x10067bf0, 0x100752e0 |
| Crouched | 0x1005d990, 0x10067730, 0x1006cf30 |
| Waddle Forward | 0x100603b0 |
| Roll Left, Right, Back | 0x10074b60 (and 0x1005d990) |
| Roll Forward | 0x10060f8e, 0x10060fc0 |
| Cartwheel Left / Right, Flip Forward | 0x10060bd0 |
| Flip Back | 0x1005a6c0 (jump + back; an earlier note said "read nowhere", that was wrong) |
| Push Rollable, Push Slidable | 0x10079380 |
| Ladder up, down, idles, Get Off Bottom | 0x100787a0 |
| Ladder Get On Bottom / Top | 0x100779c0 |
| Ladder Get Off Top | 0x100787a0, 0x10078fc0 |
| 180 Turn | 0x10061a20 |
| Roll Left / Right Attack, OneHand RL / TwoHand RL while crouched | 0x1005d990, 0x1005ec90 |
| Crouched Block (field 161) | reader not found |
| Crouched Block (field 161), later | 0x1005d990, 0x1005ec90 (25 Dec 2026; corrects the line above) |
| Special attacks (fields 148-153) | 0x1005d990, chosen by the taps stored at 0x10073560 (see 13a) |
| Damage factors of the 180 and jump special attacks | 0x1005d990 |
| Bump Into Wall, Balancing, "Huh?" | never played in the retail game |
| Slide Forward / Backward, Slide Sound | 0x1005a830, kind 5 |
| Drown, Drown Sound (fields 54, 55) | fields read from the class data; the remake plays them when she dies under water |
| In Air To Swan Dive, Swan Dive | 0x1005b310 |
| Six stairs clips | read nowhere |
| Use Magic Crystal (0x6b) | 0x10076ce0 |
| Archer Medium (0x72) | 0x1005a830, 0x1005e9d0, 0x10061a20, 0x100761a0 |
| Archer Low (0x73) | 0x1005e9d0, 0x100761a0 |
| No Arrows Sound (0xd7) | 0x1006fc70 |

### 13a. How each move starts, and what it does [binary; numbers measured from the clips]

Units: 2048 wu = 1 lu = 4 m. Times are at normal clip speed.

**Commands and state.** The key commands have the text numbers 0x4010 Sneak, 0x4011 Jump / Up, 0x4012 Crouch / Down,
0x4013 / 0x4014 Strafe left / right, 0x4019 Forward, 0x4020 Back; they are handled in `0x1000c6c0`. They set fields of the
player object: 0x74 (1 forward, 2 back), 0x7c (1 right, 2 left), 0x78 (1 up, 2 down). Field 0x68 holds state bits: 0x10 in
the air, 0x20 sliding, 0x80 attacking, 0x200 landing, 0x400 crouched, 0x800 acrobatic, 0x1000 pushing, 0x4000 swimming.

**Jump and acrobatics** (`0x1005a6c0` chooses, `0x10060bd0` starts, `0x10060fc0` runs, `0x10061510` ends)

| Held with Jump | Move | Travel (clip root) |
|---|---|---|
| nothing, or forward | Jump. Above 1000 wu/s the clip starts 0.7 s in | gravity |
| Sneak | Flip Forward | 4.46 m in 1.83 s, turns her by half a turn |
| Strafe left / right | Cartwheel L / R | 4 m sideways in 1.0 s, up to 2.2 m high, ends 1.05 m up |
| Back | Flip Back | 3.5 m, ends 1.63 m up |

- The clip's root carries her, height included. After 0.3 s, touching ground ends the move. With forward held a cartwheel
  also moves 2048 wu/s forward. Where the clip ends in the air she falls on.
- The forward flip turns her by half a turn if it ended after 1.0 s. The camera follows for 1.1 s (cartwheel) or
  1.3 s (flip) (`0x10075820`).

**Crouching** (`0x100601d0`, `0x10060830`, `0x100603b0`): held key. Crouch + right, left, forward or back (tested in this
order) rolls that way without turning her: 2.8-3.2 m in 0.82-0.86 s. Crouch + Sneak + forward or back is Waddle Forward,
played backwards for back.

**Attacks** (`0x1005d990`; damage factors are class fields 154-159)

| Situation | Clip | Factor |
|---|---|---|
| Rolling left / right, first 0.6 s | Roll L / R Attack | normal |
| Rolling, later | the attack follows after the roll | normal |
| Crouched | OneHand RL / TwoHand RL | normal |
| In the air | OneHand RH, upper body only | normal |
| In the air, Jump and Crouch tapped within 0.7 s | Special Attack Jump | 2.75 |
| Forward tapped within 0.3 s | Special Attack Thrust (running: upper body only) | 1.0 |
| Right, then forward | Special Attack Right, turns her 90 degrees | 2.75 |
| Left, then forward | Special Attack Left, turns her 77 degrees | 2.0 |
| Forward, then back | Special Attack Spin, turns her half round | 1.75 |
| Back, then forward | Special Attack Swing 180 | 1.75 |

Taps are combined at `0x10073430` and stored at `0x10073560`. A speed potion makes the clips 1.2 times faster. The four
standing specials need a weapon in her hand.

**Landing** (`0x1005ce40`, `0x1005d330`): moving forward = Landing Run; strafing = no clip; faster than 3000 wu/s down =
Landing; 1000-3000 = Landing Small.

**Slopes** (`0x1005a830`, kind 5): Slide Forward or Slide Backward by the way she faces, with the looped slide sound.

**Ladders** (`0x100779c0` on, `0x100787a0` steps, `0x10078fc0` off at the top): rungs 155.996 wu (0.3047 m) apart, first
hold at 650 wu. Each step plays Ladder Up 1 / Up 2 (or Down 1 / Down 2) in turn at 2.5 times clip speed, about 0.65 m/s;
stopping shows the idle of that hand. She gets off when her middle is less than 700 wu below the strip's top edge.

**Water** (`0x1007a5e0`, `0x1007bab0`, `0x1005b310`): forward 2.0 lu/s, back 1.0 lu/s. Back at the surface turns her over
(Swim To Backswim, Backswim, Backswim To Swim). Tread Water at the surface, Idle Underwater below. A long fall over water
becomes In Air To Swan Dive, Swan Dive. Swim To Run plays 1.5 times faster.

**Pushing** (`0x10079380`): Push Rollable, her speed times 0.2. Push Slidable has no data that would use it.

**Turning on the spot** (`0x10061a20`): 180 Turn. The remake uses the Turn Left / Turn Right clips, since the mouse turns her.

**Never played in the retail game:** the six stairs clips, Balancing, Bump Into Wall, "Huh?".

**In the remake:** `player.moves` in `balance.json` holds each clip's length, end offset, turn and path (exported by
`pipeline/exporter/characters.py`, `clip_move`); `engine/src/modes/onfoot/Moves.ts` reads it and recognises the taps;
`OnFootMode.ts` moves her along the path with normal collisions. Estimates: the hit moment of the special attacks (same
share of the clip as a normal swing), and half speed for the backstroke clip.

### 13b. Arokh's clips [binary 0x10051370]

- Soar only with forward held, above his fly speed and with the nose below the soar angle (hysteresis 0.1): he glides
  only when diving. The remake used to glide level too; that is gone.
- Letting go of forward plays Fly-->Hover to its end before Hover. Hover Backwards below -50 wu/s. Strafe Left, Right and Up
  follow the keys held.
- Air Death Start, Loop and Impact have no reader in the retail program. The remake plays them in their named order when
  he is shot down.

### 13c. The bow at full draw [measured from the clips]

The bow is held tilted about 72 degrees, nearly flat; the arrow points exactly forward and the string faces Rynn. Her hands are
0.54 m apart.

## Navaros, the last enemy (class 0x5C "Dr. Evil", internal name "Worm") — 23 Dec 2026

Functions in `dragon.rfl`: callback `0x1011d860`, setup `0x1011dd60`, step `0x1011e480` (by state, at object +0x23a), second step
`0x1011ebe0` (shape and turning), messages `0x1011ee90`, touch `0x1011f240`, damage `0x1011f130`. Engine: `engine/src/gameplay/Navaros.ts`.
Test: `pipeline/tools/scenecheck/navaros.js`. Everything is [binary] unless marked otherwise.

### The path to the end of the game [data, run in the engine]
1. Delon dies (node 24, "I'm Dead") -> counter 60 -> cutscene player 45 -> scene `280_10_2a` (54 s).
2. The scene sends On to timer 73 at 53.856 s -> after 1 s On to nodes 20, 21, 22, 23: the four heads.
3. Each head sends On to counter 25 as it dies (`0x1011ff50`; not "I'm Dead" as other creatures do). Counter 25 starts at 4 and counts On down.
4. At 0: timer 71 (5 s) -> cutscene player 72 -> scene `115_end_sequence`.

### States
| No. | State | What happens | Leaves by |
|---|---|---|---|
| 10 | waiting | unseen until On or Triggered ("Emerge only when triggered?" 1) | emerge `0x1011fbb0` |
| 3 | emerging | clip `riseup`; the object is first lowered by the clip's whole rise (3.8 lu), so he ends at his placed spot | clip end -> 2; joins the ring of living heads (`0x10125cb0`) |
| 2 | idle | clip `ready`, 0.4 s blend; timer = "Default Idle Time" 4 s (1 s after reeling) | attack `0x101210e0`, or dodge |
| 13 | bite | clip `biteattack01`, sound navaros_bite | clip end -> idle |
| 6, 7 | aim, sweep | 6 solves the neck's reach (`0x101228a0`), 7 runs the sweep (`0x10123b40`) with clip `vertical` (a straight neck) | after phase 5 -> idle |
| 12 | breath | clip `breathattack` (4.9 s); **one** weapon object leaves at 0.5 s | clip end -> idle |
| 17 | dodge | clip DodgeL / DodgeR / (front: no clip in the class) / dodgeback | clip end -> idle |
| 14 | vulnerable | clip `hitrxn` for "Vulnerability duration" 4 s | idle for 1 s, reaction damage refilled |
| 4, 5 | dying, dead | headless model, clip `death`, generators of "Gib Generators" at the head, On to the links | stays |
| 8, 9, 11, 15, 16 | one-shot breath, others | **no code ever enters them**: the clips `breathattack02` and `hitrxnlight` and the light hit sound are unused in the original | - |

### Choosing an attack (`0x101210e0`)
Needs: idle timer at 0, target found, and the target within the head's view (cosine >= 0.3 to where the head points).
Distance is from the root. Beyond "Outer Attack Range" 50 lu: nothing. Beyond the neck's own length (sum of its joints, 47 m): breath.
Within it: from the mouth, |height| < 6000 wu (11.7 m) and distance < 30000 wu (58.6 m): bite; otherwise sweep.

### Damage (`0x1011f130`)
No damage while waiting, emerging, dying or dead. In every other state but "vulnerable" a hit anywhere lowers "Damage needed to cause
reaction" (250), never the health. At 0 he reels for 4 s. In that time only hits on the head channel (joint 10) lower the health (250). So one
head takes 250 anywhere plus 250 on the head within one or more 4 s windows; health lost stays lost.
"Physical Attack Damage" 30 for bite and sweep: no function of this class reads it; the touched side does. Once per attack [inferred].

### Dodging (`0x1011f7d0`, checked in idle only)
A shot that crosses into 12000 wu (23.4 m) of him in this step, and whose line passes the neck's upright axis within 3000 wu (5.9 m):
rand() % 99 + 1 < "Percent Chance of Dodge" 50. The side is the direction from the axis to the line (more than 0.7 along it).
Which of left and right belongs to which side is [inferred]: away from the shot.

### Turning (`0x101267f0`, `0x10126390`, `0x10126610`)
He turns only if the target has left the head's view (cosine < 0.3, until > 0.4) or while he is committed to an attack (from choosing it until the
breath leaves). Target ahead: speed = 2 x sine of the angle (rad/s); behind: "Turn Acceleration" 1 rot/s2 up to "Max Turn Speed" 1 rot/s, twice the
acceleration while committed. Sector: centred on the direction away from the middle of the living heads; its width by their number: 4 or more 120, 3 180,
2 270 degrees; alone: free. He never turns through the closed part.

### The neck's curve (`0x101203e0`, `0x10120330`, `0x101201c0`, `0x10120220`)
Joints 1-10 ("Bend Channel List"), middle joint 5. Lower half bends by `a` (rest -2.5 rad), upper by `b` (rest +2.5), joint 1 leans 1.25, joint 5 has
`c` more (rest 0.5). A half's bend is shared evenly; its two end joints get half a share. In idle only the difference to the rest curve is added to the clip,
because `ready` already holds that curve; in the sweep the whole curve is added to the straight clip.
Reach (`0x10120660`): chord of each half = |sum of L_i (sin, cos)((2i+1) x bend / 2n)|; two-link solution (`0x10120560`); start at 2.356 rad for both, five
rounds of averaging, lean limited to 0..1.25+pi/8, middle to 0..pi/4. The target's height is off by up to 200 wu either way.
Spring for every value (`0x101214b0`): acc = 4 (goal - x), minus 15 v when moving away; v += acc x gain x rate x dt (times (max-|v|)/max when
speeding up); x += rate x dt x mean v. rate = "Attack Speed" 0.333 x 15 (0.05..15). gain: curve 0.6, side 0.5, whip 1, head 0.5.
Sweep phases: 0 swing out to 0.15 rad on a random side; 1 brake; 2 return, whip bend = 2 (peak - x); 3 through the middle, whip = 2 ((peak - from) + (x - from)); 4 brake
on the other side; 5 spring back. The whip bends about the axis across the way to the target.
The head follows the target by the same spring (greatest speed 2), at most until the forward share of the direction is 0.5 before normalising.

### Weapons of the four heads [data]
| Node | Weapon object | Class | Damage | Top speed | Seeks |
|---|---|---|---|---|---|
| 20 | dr_evil_spray_attack | 0x6C | 75 | 30 lu/s | no |
| 21 | dr_evil_chaos | 0x08 | 20 | 15 lu/s | type 2, factor 2 |
| 22 | dr_evil_guided_attack | 0x08 | 20 | 5 lu/s | type 1, factor 2 |
| 23 | dr_evil_rapido_attack | 0x08 | 20 | 15 lu/s | no |

Aim: straight at the target if that is within cosine 0.7 of the mouth's direction, else along the mouth. Seek type 2 is treated like type 1 [estimate; difference not read].

### Models and clips
277 vertices, 16 joints. `vertical` holds the neck straight up, `ready` in its S-curve; the bind pose lies along -z. The headless model has 13 joints with the
same names but is modelled in the curve; its clip is computed from the joints' posed frames (`characters.py other_body`). [measured]
Ours: neck thickness 1.7 m, how far his voice carries (full to 40 m, gone at 260 m) [estimate].

## Quickening Effect 0x50: Arokh gains a power [binary 0x100a52a0, 5630, 5e30, 60b0, 6900, 6b00, 7080, 74c0, 77b0]

Four placed: Wartok Canyons 1473, Volcano 1179, Alwarren 1442, Grotto 429. Started by the scenes "quickening" (and Volcano `447_9_6b` at 6.84 s)
with any message. It takes the player; if that is class 9 (Rynn), her dragon instead. **So Arokh is the one taken apart**; his rider
(object data +0x360) is only not drawn. The first linked object is a ball that gives its triangles. Engine: `engine/src/world/Quickening.ts`.

| Time | What happens |
|---|---|
| 0 | effect moves to Arokh's place, his model is replaced by loose triangles (568) that still follow his pose |
| from 4 s | lightning (class of field 6) from up to 300 wu off his middle in a random direction; next after (14 - t) x 0.2 s until 13 s, later 0.4 to 1.0 s |
| 9 to 15 s | each triangle leaves at a random moment, 4000 wu/s straight away from his middle; 0.4 s later 750 wu/s towards the ball are added, and it begins to spark |
| 17 s | every triangle appears as triangle i mod (n - 1) of the ball, and drifts towards a point 4000 wu at his side at 125 to 375 wu/s |
| 17 to 26 s | speed x (1 + 0.4 dt) each step; once a triangle moves away from his middle again it circles it, axis = his z axis, (1..4 rad/s + 0.3 per s) x 0.698 |
| 26 to 31 s | each step the distance of every corner to its place in his pose is multiplied by left/total, total 2 to 2.8 s; when 1.5 s are left the triangle throws one last spark (10500 wu/s, 3 s) |
| 31 s | he and his rider are drawn again |

Sparks: (|cross product of the sides| in wu2, plus 12000 when below 6000) / field "Particle Density" 3900 per second and triangle, life 0.1 s plus one step;
colour field 4, one in five field 5. Flares: 2 at 1200 wu (3 rad/s) and 3 at 2500 wu (12 rad/s), both x 0.35 until 17 s, x 0.75 until 26 s, then full.
They start 6.28/(n-1) apart, so the first and last of each ring lie on each other (a slip of the original, kept).
How it was found: the first reading took the player object itself; on screen the camera looked at Arokh, not Rynn, which led to the class number check.

## Particle trails 0x53 "Ice Effect" [binary 0x100beab0, bee80, bf950, bf1b0, c0330]

Particles leave random points of random triangles of the first linked object. They only move straight up or down: "Particle Speed" +- deviation. Those
that reach the ground lie 5 wu above it for "Time before melting" +- 1 s; otherwise they live 25 s. Rate: standing (0.5 to 1.5) x field 6 per second; moving
(0.8 to 1.17) x field 7 x speed. The original's "speed" is way per picture x seconds per picture, so it depends on the frame rate; the remake takes 30 pictures/s [adaptation].
Consequences in the data: `runeblade_glow` (Volcano 1678, Riftworld 143) and the ones on the Tuiri lady (Alwarren 1357, 1374) have rate 0 in the branch
they reach and never release anything; visible are Alwarren 1355/1356, Rift Crystal 1544, Succubus Lair 896. Engine: `EffectSystem.stepTrail`.

## Arokh's breath powers (power-up class 0x39, weapons 0x30/0x15/0x2A/0x08/0x3A/0x55/0x6C/0x46)

Read from `dragon.rfl`: power-up handler 0x100b63d0 (message 0x1006), Arokh's message handler 0x10056550, saved state
0x10050e40 and 0x10057100, constructor 0x10050820.

- Arokh keeps a list of weapon *pairs* (+0x676, count +0x67e): "Weapon" is the main shot, "Alt. Weapon" the second one. The
  chosen pair is +0x672 (-1 none). A new pair (message 0x1005) is added at the end unless its main weapon is there already,
  and is chosen at once. Message 0x1028 adds without choosing, 0x1029 chooses by number, 0x102a adds and chooses.
- One store of energy for all: +0x682 now, +0x686 at most; both start at 100. A pickup raises the most to the weapon's "New
  Energy Limit" (field 8) if that is larger, and field 9 is the multiplayer refill. It refills by "Recharge Rate per s" (10).
- Every shot costs the weapon's "Energy Cost (0-100)" and blocks for its "Reloading Time (sec)"; "Auto Fire" 0 wants a new press.

| Power | Main | Damage, reload, energy, speed (lu/s) | Second | Damage, reload, energy |
|---|---|---|---|---|
| Fire | fire_ball_2 (0x30) | 15, 0.3, 5, 15 | flame_breath_stream (0x15) | stream, 25 energy a second |
| Ice | main_ice_weapon (0x2A) | 30, 1.0, 20, 18 | alternative_ice_weapon (0x08) | 15, 0.6, 25, seeks |
| Lightning | lightning (0x3A) | 40, 0.75, 25, at once, up to 15 lu, 4 targets | alt_lightning_ball (0x55) | 10, 0.75, 40, drops bolts on its way |
| Magma | main_magma_shot (0x6C) | 25, 1.0, 30, 20 | alternative_magma_shot (0x6C) | 25, 0.75, 40, four companions |
| Poison | main_poison_breath (0x08) | 5, 0.75, 15, gas | alt_poison_breath (0x46) | 5, 0.5, 35, bounces 5 times, 10 s |

- A shot's "Special Effect" list travels with it: generators, sparks, a lens flare, and followers (0x7A) that fly round it at
  "Max Spread" after "Spread Time". Each follower ends in its own "Spawned Explosions": the second magma shot is therefore
  worth 25 + 5 blasts of 40 + thrown lava (75 each) to something that stands in all of it.
- Placed: Alwarren 36 (fire), 1441 (lightning); Grotto 428 (ice); Riftworld 146 (fire); Ruined Village 1682 (fire); Volcano
  481 (fire), 482 (ice), 1154 (lightning), 1159 (magma), 1667 (poison), 1473 (health 50); Wartok Canyons 1471 (poison).
- In the remake: `FlightMode.learn/nextPower/breathePower`, `EffectSystem.shoot`, `ItemPowers.strike`; saved with the game.
  Switching uses the weapon key (V, configurable) or [ and ], as on foot. Estimates: the width of the cone in which lightning
  looks for targets (from "Seek Factor"), the even spacing of followers round their shot.

## Enemies on the ground

What each walking enemy does by itself, read from `dragon.rfl` (retail) and rebuilt in `engine/src/gameplay/EnemyPowers.ts`
(their own abilities) and `EnemyAI.ts` (walking, striking, being hit). All numbers are class fields and arrive through
`classes.json`; a level can change them for one enemy (`fields` of its node in `logic.json`). 1 lu = 4 m = 2048 wu.

### Class ids, virtual function tables and slots

| Class | Id | Table | Members |
|---|---|---|---|
| Orc / troll | 0x31 | 0x1016c07c | orc_*, troll (Wartoks included) |
| Goblin | 0x58 | 0x1016c1f4 | goblin, goblin_grenadier |
| Giant | 0x3B | 0x1016c0fc | primitive_giant, war_giant |
| Knight | 0x44 | 0x1016c178 | crimson_knight, ebon_knight |
| Mage | 0x52 | 0x1016bf08 | death_mage, delon |
| Crawler | 0x28 | 0x1016be8c | spider, tick |
| Scavenger | 0x29 | 0x1016c000 | scavenger |
| shared base | - | 0x1016bf84 | |

Slots (byte offsets): 0x0C a body part takes damage, 0x14 it sees its target, 0x18 its weapon is ready, 0x1C approach, 0x20 choose an
attack, 0x24 the attack or defence has ended, 0x28 hit reaction, 0x2C death, 0x5C one step of an attack, 0x60 one step of a defence,
0x78 set the state. The state is at object + 0x2D8, the squared distance to the target at + 0x176, the current target at + 0x1E8.

### Striking (0x10118640, choice 0x100fff20)

- **Damage:** the weapon's "Damage Maximum" (0x100dee50); without a "Weapon Object" the class's "Damage To Inflict".
  goblin_club and goblin_masher 8, club 15, troll_axe 15, flaming_sword 20, ebon_knight_r 20, clubaxe 100, slave_pick 10;
  primitive giant 100, spider 7, tick 15.
- **Speed of the clip:** "Attack Speed" +/- up to "Attack Speed Perturbation". (Older notes called this field unused: wrong.)
- **Which attack:** courage = Aggression - (1 - health) x Caution + (1 - health) x Berserk + (own health - Rynn's health) x Advantage,
  healths as shares of the full ones. 2/3 and more: one of the two strongest that fit (0x100ffd30); 1/3 to 2/3: number
  `(rand % (10 n - 9)) / 10`, so the last one is rare (0x100ffe10); below: the one with the longest reach (0x100ffe40). Every
  attack has a distance window (min x 1.1, max x 0.9). *Remake: the exports do not hold each clip's window, so the first and the
  last group take any attack.*
- **On the run:** inside "Running Attack Radius" with "Upper Body Attacks" and an "Upper Body Channel" it swings with its arms while
  its legs keep running. Nearer than 377487 wu^2 (1.2 m) it defends.
- **Nothing fits:** from 2048 wu (4 m) on it taunts with "Taunt %", nearer it steps back ("Walk Backwards").
- **Target gone:** "Victory Dance" and "Victory Sound" (state 0x1B, 0x1011a860).
- **Sounds:** an attack is heard in 45 of 100 swings (0x10118c30).

### Being hit (0x1011a160), dying (0x10118100), defending (0x10119850, 0x10119af0)

- It flinches only from "Hit Reaction Cutoff" points on (goblin 0, orc and troll 2, giants 30, knights 40) and not in the moment
  of its own strike. Below 8 points "Hit Rxn Low", below 16 "Med", else "High"; goblins always "Low" (0x100fdee0).
- Up to 3 points make no sound. "Back Stab %" comes on top when somebody it has not noticed hits it from behind (0x101148e0).
- Death: asleep "Sleep Death", idle "Idle Death", else "Death" or "Forward Death" by the side it was struck from.
- Defence: a swing of Rynn's in "Defend Radius" -> "Defense %" -> "Defense Animation" at "Defense Speed", then "Defense Attack %" ->
  "Defense Attack Animation". Crimson knights have 100 % but **no clip**, so they never defend in the retail game either.
- Crawlers curl up instead: "Defend Percentage" 25 %, damage less by "Defend Damage Reduction" (spider 0.2, tick 0.75; 0x100e78e0).

### Orcs, trolls: afraid of Arokh (0x1010f070, 0x1010f2e0, 0x1010f550, 0x1010f3e0)

When their target rides Arokh they run ("Flee" clip and sound, at most "Flee Time Limit" seconds, the way changed by up to 4 lu every
second), then crouch for "Cower Time Limit" (2 s; "Into Cower", "Cower"), and run again if he is still there.

### Goblins: gun, aim, sidestep (0x100fc920, 0x100fd2e0, 0x100fd680, 0x100fd780, 0x100fcbe0)

- Within reach: the club. Within "Fire Range" (dart gun 8 lu, mortar 10 lu) with a clear line: gun up for 0.3 s, then the "Fire" clip
  and the gun's "Dart Projectile", "Missile Y / Z Offset" (60 / 100 wu) from the hand. goblin_dart 15 points.
- **Aim (0x100274f0):** target + (its velocity - own velocity) x distance / "Top Speed" x 1.5; for missiles with gravity the height is
  solved from `y + g/2 x (y^2 + d^2) / v^2 = h` (bisection from +/-16384, at most 20 rounds, 100 wu exact; without an answer the
  target's own height). Fields read: 0x0F "Gravity Factor", 0x0C "Top Speed" (disassembly 0x100fd8b9, 0x100fd8dc).
- **Short grenades are original:** a missile starts at rest and gains "Acceleration" (lu/s^2) for "Acceleration Period" (0x100cb3f0;
  sideways speed capped at "Top Speed", falling at 30720 wu/s). goblin_grenade: 10 x 0.2 = 2 lu/s, though the aim reckons with 4.
- **Sidestep:** after a shot -1, 0 or +1 times 0.5 to 2.5 lu to the side; above 1.25 lu running and also 0.5 to 1.5 lu back, below it
  with the strafe clips.
- "Start Jump" / "End Jump" (`intorun`, `outofrun`) frame its run; *not rebuilt, it simply runs.*

### Knights: spears, blades, fire ring, phasing (0x101020e0, 0x101016c0, 0x10101bf0, 0x10102df0, 0x10103880, 0x10103310)

- Farther than "Throw Range" (crimson 2.5 lu, ebon 2.2 lu): blades away, "Summon Spear" (grows for 0.5 s), on with the spear raised until
  it faces her, "Throw"; the spear leaves 0.5 s into the clip. flaming_spear or lightning_spear, 15 points plus their blast.
- Nearer: first the blades. "Weapons Start Summoned" crimson 0, ebon 1; "Summon Weapon" lets them grow from 0.001 to 1 over the clip.
- Fire spell "Effect" (crimson, "Percentage" 20): the ring starts 1.3 s into the clip, 250 wu ahead (state 0x25).
- **Phasing:** with "Phase Out Type" 1 (ebon) it does not duck a swing but fades away: "Time to Phase" 0.5 s to vanish, "Total Phase out
  Time" 0.5 s gone, 0.5 s to return, with its own sound. Type 2 (flicker when hit, 0x10103a80) is on no placed knight.

### Mages: spells and teleporting (0x100eab90, 0x100ead80, 0x100e9d00, 0x100ea030, 0x100ea4b0)

- They never strike. They cast between 1/4 and 3/4 of "Detect Radius". Two spells with the same field names in the class: `mage_attack` 0.3 s
  into its clip, `mage_alternate_weapon` (delon: `delon_alt_attack`) after "Launch Time".
- After each spell: "Time to Transform" 2 s, faint ("Maximum Alpha" 0.2) and spinning, flight at "Teleportation Speed" 6 lu/s to a random place
  within "Teleport Range" (4 lu) of Rynn that has a floor, "Pause when done" 2 s. 6 s until the next spell.

### Giants: trembling ground, knock-down, grabbing (0x100f7050, 0x100facf0, 0x100f88d0, 0x100f9550)

- **Every foot set down** starts a tremor of 0.5 s: shake = near^2 x "Camera Shake" x (time left / 0.5)^2, near = 1 - distance / 36864 wu (72 m).
- **Knock-down:** in a blow, from 0.6 s on, while the ground trembles: near^2 > 1 - "Knock Down Range" (primitive 0.3 = 11.8 m, war 0.2 = 7.6 m),
  asked with "Knock Down %" in every frame (30 a second in the remake). Rynn plays her heavy hit reaction (`hitrxn_FSH`).
- **Grab** (only with "Solve To Channels": the primitive giant): 20 % of its attacks if she is on foot and lower than half its height. The hand
  closes 0.5 to 0.8 s into "Pickup"; "Throw" lets go at 40 %; "Throw Distance" 8 lu, "Throw Speed" 9 lu/s.
- The war giant has no "Throw Object" in any level, so it never throws rocks.

### In the code, but unused in the retail levels

- Crawlers' leap and cling (0x100e6ed0, 0x100e7060; "Cling for?" 2 s, 5 points a second): needs a "Jump" clip; spider and tick have none.
- Spiders hanging from the ceiling (0x100e6030, 0x100e6480, web object, "Let Go", "Land"): all 95 placed crawlers stand upright.

### Estimates in the remake

Moment of a strike inside a clip, blow as the start of a tremor, footfalls found from the lowest point of each foot joint, holding Rynn at her
middle, 24 tries for a teleport place, no clip in the hand for the goblin's gun and no spear model in the knight's hand before it flies.

## Hazards: visible or not, traps, boulders, rivers, shooters — 24 Dec 2026

### "Visible" and "active" are two different things [binary, drakan.exe and dragon.rfl]

- An object's flag word (object +4): bit 1 = its own model is drawn; bits 4 and 8 = it is active (4: only near the camera, 8: always).
- When an object is made (drakan.exe 0x00429640) the active bits come from its CLASS record (class flag 0x10 -> 8, flag 2 -> neither, else 4).
  The level file stores only 0x1 visible and 0x100 scaled; over all levels no other flag occurs [measured: 15,369 objects].
- The engine puts a near object on the run list (0x0040b010) BEFORE it asks whether it is visible (0x0043fe40). Scenes change the two with two
  different events (0x0042ce90: event 5 active, event 6 visible). The visibility toggler (0x10092d80) changes only bit 1.
- So a death zone or flame placed invisible works from the start. The remake used to read "hidden" as "off": that switched off death zones in
  Ruined Village (1847, 1849: the two waterfalls), Alwarren, Islands (8), Mines and Wartok, and most of Alwarren's magic flames.
- Particle Fountain 0x2B (flames, `death trigger`, `Kill Box`): 0x100a2b10 clears the active bits when "Initial State" is 0; On (0x1001) sets
  bit 4, Off (0x1002) clears both; contact 0x100a3920 does nothing without them. Damage is dealt "Damage (hp/s)" times a second as 1 point.
  Remake: half the damage at the touch, again every 0.5 s [estimate of the rhythm; the amount per second is the original's].

### Traps that move: Mover 0x23, contact 0x100390f0

- "Velocity-based damage?" 0: any contact gives the whole "Damage", moving or resting; the direction field is ignored.
- Not 0: only while moving, in the direction of "Which direction inflicts damage?" (0 forward, 1 back, 2 both), towards the body:
  trunc(Damage x min(speed, max) / max + 0.5) with max = "Velocity for Max Damage (lu/s)".
- Hits Rynn, always class kind 6, and creatures if "Do Damage to NPCs?". No pause between two hits was found (0x1006b330, 0x10082db0): the remake's
  1 s is an estimate.
- Places: Ruined Village 6 swinging axes (100; started by detector 931, one through timer 934) and 5 blades on ropes (10); Wartok 6 spikes, 2 rope
  blades (200), drill, cog; Mines 2 wrecking balls (25); Islands 49 spikes, smashers, crushing blocks, spin blade; Rift Crystal 8 spikes (100),
  4 crushing blocks; Succubus Lair 7 teeth (32); Volcano 8 door spikes.

### Boulders: Pushable 0x10 with "Push Mode" 1 [handler 0x10043380]

- Messages (0x10045a90): 1, 4 and 7 free it with a hop of 600 wu/s upwards; Off stops it; a "taken" message hands it to its taker.
- Contact (0x10044b40, amount 0x10045210): trunc(speed in lu/s x "Damage (per lu/s)"), no upper limit, to whatever it moves towards: creatures too,
  other boulders not. Rynn only with "Damage Player", and not while she pushes it (state bit 0x1000 longer than 0.1 s).
- Ruined Village 1341 `boulder_for_orc` is knocked loose BY an orc: way point 1350 plays its blow and sends 1. It rolls 40 m, 8.8 m/s, 220 damage.

### What a boulder's own blows cost it: health, bounce, breaking [binary]

- Bounce (0x10021640): the velocity changes by "Elasticity" x (speed into the surface) along the normal: 1 stops it, 1.5 (every boulder) gives half
  the speed back. Once it lies on the ground, the vertical part is left out, so plain rolling costs nothing.
- That change (lu/s) x "Damage (per lu/s)", cut to a whole number, goes off its health (0x10045154, 0x10045210, 0x10046080). Hitting a creature
  costs 1/8 of the damage it deals (constant 0x1016c74c). 0x10d0/0x10d4 (blade, shot, fire) take their damage, 0x10a3 all of it.
- At 0 it lets loose its "Explosion Generator" (0x10045ca0) and is removed. "Health" -1 never breaks.
- 38 placed ones can break: 23 snowballs in the Grotto (health 40, 50 per lu/s: one landing at 2.1 m/s is enough), 5 boulders there and 5 in the
  Mines (40, 5 per lu/s), 4 in Alwarren and 1 in Islands Night (50). The pieces bring an `explosion_radius` that does 35 damage close by.
- "LifeTime" (0x10043ed0): fades over the last 2 s and is removed, with NO explosion. Wartok's `barrel_explode_pushable` (generator 888) therefore
  does not blow up by itself; timer 979 fires the explosion 980 one second later, and that one has no damage in its list.
- Until 24 Dec 2026 the remake had none of this: no boulder could break.

### River currents: class 0x6F [handler 0x10034cc0]

- 0 "Speed (lu/s)", 1 "Usage" (0 = only while swimming, 0x100741a0; all 112 placed ones have 0). The water runs along the box's local -z.
- Which one acts (0x10064530): touching a single box makes it hers and her "home". While she touches several, the last that is not her home acts.
  That hands her on from box to box down the river.
- Her pull changes evenly to the new one in 0.8 s (0x10085450: rate = difference x 1.25 per second).
- Rotations are written for R = Rx Ry Rz. The remake read currents and sound zones as YXZ: only 27 of 61 currents of Level 1 led into another one,
  read correctly it is 39.
- Checked: from current 1225 she drifts 51 m over the falls into death zone 1847 in 6.3 s, from 1291 72 m into 1849 in 11.1 s.

### Shooters

100 generators in Volcano, Rift Crystal, Mines and Islands let loose something that hurts (darts 10, lightning 10 to 100, falling bricks 75, lava balls 20 to 40,
sanctum arrows 10000, tornado 100 a second, gas 15 a second, trap boulders 500 per lu/s). Each was run with a body standing in its way: all 100 hit.
Wartok (28 of 29; 1903 throws its rocks past the place the test stood), Alwarren (1), Grotto (1) and Islands Night (1) were run the same way.

## The end of the game: credits

`End Sequence` (Riftworld, scene 115) sends "on" to node 144 `gui_changer` (class 0x8D, "Launch What?": 0 main menu, 1 map, 2 credits)
at 31.988 s. The page is code 0x10136450: frame 640 x 480; pictures 0x2267 and 0x2268 side by side, text resource 0x2264 (type 0x401, 63
lines), picture 0x2266, text 0x2265; starts 500 px down, climbs 15 px/s (constant 0x1016c790), starts over at its end, a click pauses. Song 7
("Credits Music ID"). Exported as `menu/credits.json`, also behind the menu's Credits gem. Line height (font height - 5) is estimated as 15 px.

## Added 25 Dec 2026

| What | Where |
|---|---|
| Ground clip chooser, diagonal | 0x10069500 |
| Slope limits | 0x100826f0 (land), 0x100089c0 (objects), slide 0x1005b310 |
| Damage to a creature (back stab, armour, piercing, bleeding) | 0x101148e0 |
| Damage to Rynn (piercing) | 0x10082db0 |
| Death, bursting | 0x10118100, 0x10087f20 |
| Sounds of creatures | 0x10110810, 0x100f6590 |
| Extra idles | 0x1011a530 |
| Rynn and Arokh meet again | 0x1006be70 |
| Hard landing | 0x1005ce40 |
| Fader with a model | 0x10093200 |
| Way points: choose, next, arrive, act, leave | 0x1011c6b0, 0x1011cf10 / 0x1011d130, 0x1011c8b0, 0x1011cc20, 0x10117890 |
| Walking to a way point | 0x10117490, 0x101175d0 |
| Messages to a creature | 0x101164a0 (0x1161 "Move to WayPoint") |
| Sleep | 0x10119ef0, 0x10119fa0, 0x1011a0f0 |
| Hearing; what it does then | 0x101169e0; 0x10112560 |
| Making a noise | 0x100e2680 (quiet), 0x100e2580 (loud) |
| Fleeing; she cannot be reached | 0x1010f550; 0x1011ab20 |
| Creature set onto the ground, deadly fall | 0x1011afc0 |
| "Push Object Sounds" | 0x1006c488 (a throwing axe out of use), not the push blocks |
| CORRECTION 26 Dec 2026: "Push Object Sounds" (slot 0xd9) | 0x100796a0, at the push blocks, after 0.2 s; 0x1006c488 is "Can't Use Sound" (0xd3) |
| "Can't Reach Sound" (0xd2) | 0x1006c190, 0x1006d330, 0x1006d560 |
| A shot: speed, step, making one | 0x100cc8a0; 0x100cba10; 0x100e1bc0 (callers 0x10048640 Arokh, 0x10123f30 dragons, 0x100f0390 other fliers) |
| Panic: cower, run, cover | 0x1010f2e0 |
| Fire on a thing: made, step, colours, asks | 0x100b2420; 0x100b4290, 0x100b3680; 0x100b34b0; message 0x1087 |
| Loose thing: messages, contact, health, new speed | 0x10045a90; 0x10044b40; 0x10046080; 0x10021940 |
| Thrown axe: step, contact | 0x100d9650; 0x100dabd0 |
| Rynn is put next to what she takes | 0x1006c190 (from 0x1006c4cd), 0x1006e180 |
| Creature: onto the land, against things, past others | 0x1011afc0; 0x10115780; 0x10115ca0 |

Way point fields (class 0x70, by slot): 0 when, 1 by, 2 idling %, 3 ignore player, 4 ignore collisions (not built), 5 ignore damage, 6 stay until seen, 7 seconds after that, 8 sleep, 9 clips,
0xa sounds, 0xb choice, 0xc seconds, 0xd plus or minus, 0xe times, 0xf sequence, 0x10 message.
Added 25 Dec 2026, night: no read of slot 4 "Ignore Collisions?" was found; the function at 0x1011b8d5 belongs to another class (guide 4.71).

| Rule (25 Dec 2026, night) | Address |
|---|---|
| Hanging spider: set-up, ceiling walk, let go, sink, land, strike | 0x100e5020, 0x100e58f0, 0x100e6030, 0x100e6480, 0x100e6890, 0x100e6ce0 |
| Hanging spider struck, killed | 0x100e7a20, 0x100e7bc0 |
| Losing nerve: when, the roll, cower, run, cover | 0x1010f070, 0x1010f2e0, 0x1010f3e0, 0x1010f550 / 0x1010f8c0, 0x10113390 (not built) |
| Running from dragon breath | 0x100f5580, 0x1010ef90, list filled at 0x10048640 |
| Turning on whoever struck it, and back | 0x101148e0, 0x101184f0, 0x100ead80 |
| Burning cry, lost limb cry | 0x100b4290 -> 0x101164a0, 0x101148e0 |
| Drops its weapon with a limb | 0x1010ffb0 (not built) |
| Listens while walking | 0x101175d0 -> 0x1010f070 -> 0x10116d30 |
Added 25 Dec 2026, late night. Correction: slot 4 "Ignore Collisions?" of a way point IS read, at 0x10113390 (guide 4.72). Correction: 0x100fc2c0 belongs to the goblins, not the giants. "Not built" above no longer holds.

| Rule (25 Dec 2026, late night) | Address |
|---|---|
| Way point "Ignore Collisions?" | 0x10113390 (states 0x18, 0x19), height 0x1011afc0 |
| Weapon falls: orcs, goblins, knights | 0x1010ffb0, 0x100fc2c0 -> 0x100fe250, 0x10103110 |
| The drop, the fall, on the ground | 0x1011d780 -> 0x100c2290, 0x100c2670, 0x100c27c0 |
| What Rynn may take | 0x10070680 (slot 0x19 "Player Weapon") |
| Own volume, choice of cover, running to it | 0x10110810, 0x10113390, 0x1010f8c0 |
## Additions, 26 Dec 2026

| What | Where in dragon.rfl |
|---|---|
| Enemy dragons: choice, flight, attack, dodge, death | 0x100ec270; 0x100efb90, 0x100f0d90; 0x100ef190, 0x100ef630; 0x100f09c0; 0x100eea10 |
| Arokh without a rider: fight, follow, bite, messages | 0x1004b650, 0x1004cf60; 0x1004b9c0; 0x100494e0; 0x10056550 |
| Giants throw: search, lift, throw, flight, landing | 0x100f7be0; 0x100f90d0; 0x100f9550; 0x100f9f30; 0x100fa2f0 |
| Ice: states, struck, burst, colour | 0x100b9090; 0x100b9b50; 0x100ba5e0; 0x100ba4d0 |
| Shields; eyes; second blade | 0x10110370, 0x1010ffb0; 0x10118240; 0x101016c0 |
| Force field contact; sparks | 0x10099630; 0x100a8640 |
| Blows by body parts | 0x10117c40 |
| Movers and their sounds; ships | 0x10038ef0, 0x10039e70; 0x1011b570 |
| Correction: reaction to noises; tempo of walking clips | 0x10112560; 0x101131f0 |
| Rynn's swing by movement; when the blade hurts | 0x1005d990; 0x100691f0, 0x100de0d0, 0x100de1a0 |
| Weapon speed; swoosh; cry | 0x100e12d0; 0x100e04d0, 0x10049dc0; 0x1005f6f0 |
| Hit sound by material; blade against ground and walls | 0x100df770; 0x100dfb70 |
| Arokh lands: start, sinking, down | 0x1004a630; 0x10051370; 0x1004a7b0 |
### Scavenger's meal, queen, succubus on the ground, bow view (26 Dec 2026)

Rules and addresses in guide 4.83. Engine: `EnemyAI.stepMeal`, `EnemyDragons.bodyAct`, `OnFootMode.lookAlong`. Checks: `feeding.js`, `queenmoves.js`, `bowview.js`.
Later the same day: cave entrances (Detector Task 7), breaking floors (0x2C) and bleeding: rules and addresses in guide 4.84. Checks: `caves.js`, `floors.js`, `bleeding.js`.

### Ways round and burning (26 Dec 2026, fifth round)

Rules and addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, fifth round"; guide 4.95. "Player Unreachable" (occasion 4) comes when the planner finds no way, not after a time. Message 0x1087 asks "do you burn?", 0x1086 is the yes. Engine: `WayPlanner`, `Scorch`, `Engine.setAlight`.

### Bow, rest and Arokh's footing (26 Dec 2026, sixth round)

Rules and addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, sixth round"; guide 4.96. Engine: `AnimationSystem.setLook` and `drawBow`, `OnFootMode.lookAndHold`, `EnemyAI.getsUp`, `FlightMode.stepFooting` and `pushOut`, `AtmospherePlayer.ambience`.

### Scene figures (26 Dec 2026, seventh round)

Rules and addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, seventh round"; guide 4.97. Engine: `KeyPath.ts`, `ScenePlayer.moveByClip`; exporter: `characters.close_loop`.

### Her height and the view along the bow (27 Dec 2026, eighth round)

Rules and addresses: ORIGINAL_ENGINE_NOTES.md, rows "27 Dec 2026, eighth round"; guide 4.98. Engine: `rynnBody.ts`, `OnFootMode.stepBody`, `atTheString`, `AnimationSystem.aimAlong`.
Evening of 27 Dec 2026: no script changed. Weapons room of Wartok Canyons (240, 55, 884): axe, two swords, bow and key are reached standing; the low opening there runs under furniture.
