# Original engine notes: what reading the retail game taught us

Every script, class, enemy, weapon and move of the original is in
[ORIGINAL_SCRIPTS_REFERENCE.md](ORIGINAL_SCRIPTS_REFERENCE.md), with the addresses. This file holds the notes about the engine.

Findings from read-only inspection of the retail game's files (class data, clips and the class library
`dragon.rfl`), written in our own words for other models and humans. No code, bytes or dumps from the binaries are
kept here or anywhere in git. How this work is done (clean-room rules, original data first) is a guideline and lives
in [`handbook/TESTING_GUIDE.txt`](handbook/TESTING_GUIDE.txt), Part 8 "Reading the original binaries".

Each entry: what we learned, where it came from, and what the remake does with it. "Confirmed in binary" means read
in the class library; "game data" means read from the exported class fields or clips.

## How the class library reads its fields
- Every class reads its editable fields by index through one accessor; the index is the field's position in that
  class's own field list. Confirmed in binary.
- Indices are **per class**: index 42 is a channel in Rynn's class, a sound in several others, "Attack Speed" in the
  Wartok class. A search for one index across the whole library finds unrelated fields, so a rule must be traced
  inside one class's handler. Confirmed in binary (Wave 6, A2).
- Field lists (names, types, values per class) are produced by our exporter's logic probe from the game data and
  are the map for such a search.

## Rynn (player class)
Game data unless noted.
- Clip fields include Noncombat Crouched (crouch), Crouched Block, Flip Forward / Flip Back, Sheathe, Block and
  ten attack variants. All are exported (`characters.py` `PLAYER_CLIPS`).
- Block Damage Reduction % = 75: a blocked hit does a quarter of its damage. Exported as verified, checked live.
- Re-attack Window = 0.06 s.
- Fall Start Dmg Speed and Fall Death Speed give fall damage and the fatal fall (about 19 m/s). Used by the engine.
- No field pushes Rynn back when she blocks or is hit. The fields with "Push" in the name (Push Rollable,
  Push Slidable, Push Object Sounds) are about Rynn pushing objects. Searched all classes (Wave 6): the only
  related strings in the library are "Knock Down Range (0-1)" and "Knock Down %(1-100)", and no class in the
  game data has these fields. So the remake's knockback on a blocked hit (2.2 m/s) and on an unblocked hit
  (4.2 m/s) are **estimates with no source**. See the plans file for the open decision.
- The roll clip's own root travel is 3.15 m over 0.857 s (3.675 m/s). Since Wave 6 the roll uses these values
  (exported as verified `dodgeDuration` / `dodgeSpeed`) instead of an estimate of 11.5 m/s for 0.3 s.
- Recorded clip lengths: roll 0.857 s, landing 0.50 s, hit 1.03 s. Gameplay plays them at recorded speed.
- The airborne death clips have 50 joint tracks, Rynn's skeleton has 33. They need a retarget before use (A14).

## Wartok (class 0x31, Orc Plate) and other enemies
Game data.
- Fields include Attack Radius, Running Attack Radius, Attack Speed and its Perturbation, Damage To Inflict,
  Defense Speed, Missile Reaction Dist (1.5 LU) and Hit Reaction Cutoff. Spiders have a Hit Reaction Cutoff of 0.
- Flinch clips: Wartok 1.525 s, Scavenger 0.80 s. Since Wave 6 an enemy stays staggered for its clip's length, and
  a hit during a flinch does not restart it.
- **Corrected 24 Dec 2026:** "Attack Speed" is the playing speed of the attack clip, changed at random by up to "Attack
  Speed Perturbation"; it is read at `0x10118640`. An earlier note here said there was no read. The pause between swings is
  not a field: see "Striking" in [ORIGINAL_SCRIPTS_REFERENCE.md](ORIGINAL_SCRIPTS_REFERENCE.md).
- Class fields the engine now reads (Wave 6, Phase 3), all in lu or rotations: Break Off Radius (chase give-up:
  Wartok and Scavenger 25 lu, Spider 13), Walk Speed (patrol: Wartok 0.41 lu/s, Scavenger 0.40, Spider 0.5), Max
  Turn Speed (leather 1.5 rot/s, plate 2.0, Scavenger 1.0), Armor % (plate 40, others 0), and the list of Attack
  Animations (Wartok attackLow, attackMed, attack2; Spider jumpattack, groundattack). Both Wartok classes have the
  same Max Speed (1.15 lu/s).
- In the data but not used yet (meaning not certain, to inspect): Defense % (leather 50, plate 100) with a "duck"
  clip and Defense Attack %, Hit Reaction Cutoff (2), Flee Time Limit (leather 10 s, plate 5), Flee / Cower
  Percentage (5), Seek Cover %, Taunt %, Retaliate, Back Stab % (leather 100, plate 80, Scavenger 20), Bleeding
  Damage, Turn Acceleration, Approach / Defend Radius.
- Placed objects can override class fields: Ruined Village's Battle Hammer has Damage Maximum 15 (class 30).

## Scripted waypoints and boulders (Wave 6, Phase 4 logic audit)
Game data.
- A waypoint linked to other objects is a scripted stop: the walker plays the waypoint's "Anim to Play" clips, then
  sends "Message to send" to the linked objects. Ruined Village has nine: Wartoks waving others over (message 7,
  Move to WayPoint), creatures acting out attacks for others (message 5), a Wartok starting a timer, and one
  pounding a boulder loose (clip 1_2b, message 1). A waypoint's "Ignore Player?" lets it walk without turning on Rynn.
- Boulders are pushables with Push Mode 1 (push blocks have 0). Fields: Friction (0.125-0.2), Elasticity (1.5),
  Wait For Trigger? (held until a message), Damage (per lu/s) (50; the Wartok's boulder 100), Damage Player, Health
  (40: breakable), Bounce and Looped Roll sounds. Rolling, bounce and hit rules are the engine's own (estimates).

## Scene actors' skeletons (A12)
Game data.
- Julian's model pivots lie far inside his mesh (T-pose; elbow pivot 0.21 m from the middle, mesh elbow about
  0.45 m), while his scene clips move the joints along the mesh's real lengths. The clips are right as stored; the
  original skins each vertex with the clip's matrices, so the pivots do not matter. All 16 scene actors were checked.

## Weapons (player weapon classes)
Game data (Wave 6 bug hunt).
| Weapon | Weapon Speed | Weapon Range (index) | Damage Maximum | Durability | Heavy hit % | Type |
|---|---|---|---|---|---|---|
| Short Sword | 1.1 | 0 | 5 | 100 | 0 | 0 |
| Magic Short Sword | 1.1 | 0 | 10 | 100 | 0 | 0 |
| Atimar Blade | 1.1 | 0 | 5 | 0 (none) | 0 | 0 |
| Mace | 1.0 | 1 | 10 | 100 | 0 | 0 |
| Long Sword | 0.9 | 1 | 15 | 150 | 0 | 0 |
| Battle Axe | 0.89 | 1 | 25 | 150 | 0 | 1 |
| 2-Handed | 0.89 | 2 | 20 | 150 | 25 | 1 |
| Battle Hammer | 0.8 | 2 | 30 | 150 | 0 | 1 |
- Damage is used as verified. Reach (from the range index: 2.2 / 2.6 / 3.0 m) and the cooldown (0.5 s / speed) are
  estimates. What "Weapon Speed" scales in the original (most likely the swing clip's playback rate) and the metres
  behind each range index are to inspect.
- Durability and the heavy-hit chance: read and built on 24 Dec 2026, see "Heavy hits, wear, reactions" below.

## Level atmosphere
Game data. Sound objects (class 0x06: Sounds, Play Mode, Average Period, Period random deviation, Location) are
exported into `atmosphere.json`, with `triggered` set when logic links to them (all 30 in Ruined Village are
linked from detectors). The remake does not play any of them yet (plans file, F1).

## Pressure plates and counters
Confirmed in binary (A1, temple).
- A plate's "Initial State" 1 means it starts pressed down. The decode from the data alone was right once this
  was known.
- A counter (0x10092b60) does **not** react message by message: every message changes the count and starts a wait of two steps; only then
  it looks, and exactly zero sends "Message To Send". Of a burst of messages just the final count matters (found 25 Dec 2026: the Rift
  Crystal's six counters; the temple of the Ruined Village needs its plates in the order statue on 2, then 3, then 1).
- A plate (0x10048050) that gets **On** and is not stood on lifts ("When Triggered" 0 or 2) and, if set so, sends Off to its links.

## Cutscenes
Game data.
- Scene keys are absolute positions. A "cut" key is a jump: the pose holds until its time comes.
- Keys move walking actors in straight lines between points, often over dips and hills, so the remake keeps their
  feet on the terrain itself (A6, A7, Wave 6).
- Some limb snaps (A8) and visible actors sliding between cut keys (A9) are in the original data as written.

## Scene clip rules found in part 5 (22 Dec 2026)
- **Speed 0** on a scene clip is a held pose: the clip stays on its start frame for its whole stretch (10 clips in the
  Ruined Village scenes: Rynn kneeling by Julian in 1.3, Arokh waiting in the awakening, the Crimson Knight in 1.2a).
- **Vertical "accumulate"** moves the actor itself: a fall clip (Rynn's `deathhsh01` in 1.1, root 1 m down) leaves her
  at the height it reached, and the lying pose after it (root at 0) rests there (video 2:00-2:02: she lies on the
  ground). Horizontal accumulate was already carried; vertical is now carried into the next body clip.
- **A one-off clip that has ended** holds its last frame only until the next clip on its channel starts; it does not
  stay mixed under it.
- **Push clips** ("Push Rollable", "Push Slidable") have no root travel (0.0 m measured): the push speed is not in the
  clips. It is in the class library (next section).
- **Air-death clips** (Air Death Start / Loop / Impact) belong to Arokh (50-joint skeleton); Rynn has "Ground Death" and "Drown". No code in the retail
  program reads the three air-death clips; the remake plays them in their named order.
- **"Move To When... Player Seen"** waypoints (value 1): the creature walks that chain on first sight before it fights
  (Ruined Village waypoints 1183 -> 1184 -> 1186; 1184 calls two other Wartoks with "Move to WayPoint").
- **Floor contact at any frame rate (A16, remake rule):** our scene floor rule takes a floor-height change at once only
  up to a limit, else eases it in. The limit was 60 m/s x frame time, so a 1-2 m drop (the end of a fall, a ridge
  edge) snapped at 30 fps and eased at 60 fps: Rynn's body popped 0.86 m up for one frame at 56.3 s in 1.1 (60 fps
  only), Heuge Y3 hung 1.1 m over lower ground at 15.3 s in 1.2a. Drops now take at most 2 m at once at every rate;
  climbs keep the old per-frame limit (a fixed 2 m let a 78 m/s off-camera runner climb roofs; a fixed 0.5 m step-up
  caused new differences). Not from the original: its keys carry no floor rule (see restrule.py).

## Pushing objects (A4, deep-parity marathon, 22 Dec 2026)
Confirmed in binary (class library, read-only).
- Rynn's push contact handler (the function that also picks the "Push Rollable" / "Push Slidable" clips, around
  library address 0x10079380) moves a pushed object with Rynn's own velocity scaled by **0.2** (a constant stored near
  0x1016c5b4). So a push block moves at a fifth of the speed she is trying to move at: walking 1.6 m/s gives 0.32 m/s,
  running 4.4 m/s gives 0.88 m/s. The remake does the same (`PUSH_VELOCITY_SCALE` in `LevelLogicSystem.ts`, commit
  8a3dee1); before, it used a flat 2.0 m/s estimate.
- The pushable class's setup reads its "Friction" field and multiplies it by 0.001 for its drag. For the temple statue
  (Friction 0.15) that is far too small to change the push speed, so the remake does not divide by it.
- What happens at a ledge (does the original let a block fall?) was not found; the remake stops it (inferred).

## Blocking (A5)
Confirmed in binary.

*Correction, 25 Dec 2026: the guard is also read for melee, see "Guard, slopes, running" at the end of this file. The lines below stay as they were written.*
- The only read of Rynn's "Block" clip field is in the bow code: pressing Block while aiming the bow plays the Block
  clip (blend 0.3) and drops the aim. That aiming state is set by code that reads the Archer Medium / Low and GunCam
  fields.
- No rule was found that keeps or drops the guard during a melee swing, and "Block Damage Reduction %" has no direct
  read that could be traced. The remake keeps its behaviour (a swing lowers the guard for the swing; blocked hits do
  a quarter of their damage, verified live).

## Checkpoints and saves (remake decision, 22 Dec 2026)
- Not from the original: after loading a save, the loaded spot is the checkpoint until a newer one is taken (before,
  dying within two seconds of a load restarted the whole level). Commit 41dfb8e.

## Picking things up (remake rules checked against the level data, 22 Dec 2026)
- Seven Ruined Village potions lie inside barrels (barrel -> potion links in the level data). The remake now offers
  them only once the barrel is broken, and decides "in reach" by a ray to the object's whole box instead of one point,
  so a mace behind a stone wall is no longer offered (commit a47a051). Whether the original checks walls at all is not
  known; reaching through a wall is treated as a bug.

## Not in the data yet: to inspect (owner: "What is not in the data, should be inspected eventually")
These values are estimates today (`verified: false`). Each gets inspected under the clean-room rules, and the
finding replaces the estimate (or is recorded as an adaptation, with the original value).
| Value | Remake estimate today | Where it probably lives | Status |
|---|---|---|---|
| Knockback on a blocked hit | none (was 2.2 m/s; removed, F3: no field gives it, the block clip has no step) | executable or the attacker's hit code | to inspect whether any exists |
| Knockback on an unblocked hit | 4.2 m/s push | same | to inspect |
| Jump velocity | 7.5 m/s | executable (movement physics) | to inspect (A4: was "blocker", now "inspect the executable") |
| Gravity | 20 m/s² | executable | to inspect (A4) |
| UPDATE 22 Dec 2026: jump velocity | 5.47 m/s, verified | confirmed in binary: Rynn's movement code (dragon.rfl, around 0x1005c428) stores 2800.0 wu/s as her vertical speed at take-off; adds (field +0x15c / engine +0x20) when flag +0x118 is set (to inspect) | found |
| UPDATE 22 Dec 2026: gravity | per level, verified | confirmed in binary + data: the same code subtracts (slot 6 of the engine's Level Properties object) x frame time each frame (around 0x1005c784..0x1005c908); slot 6 is "Gravity (wu/s^2)" (6000 in most levels, 4096 intro and book); halved in two states (flag 0x400000, and a value at +0xec over 10) | found |
| Swim speed | 4.98 m/s forward, 2.74 back | swim clips, 0x1007a5e0, 0x1007ba00 | done 24 Dec 2026 |
| Dodge cooldown | 0.65 s (at least the roll's length) | executable or Rynn's class code | to inspect |
| Arokh's flame energy drain | 25 energy/s ("Energy Cost" of Flame Breath Stream read as per second) | dragon class code; the stream class's creator does not lead to its handler by the usual route, and a byte search for functions reading the stream's slots together found only false matches (pattern inside other instructions) | found 24 Dec 2026: 0x100d6f90, 0x100d6af0, 0x10051130: 25/s, starts only at 25 or more, comes back at 10/s |
| What "Weapon Speed" scales; metres per "Weapon Range" index | cooldown 0.5 s / speed; 2.2 / 2.6 / 3.0 m | player attack code (Rynn's class) | to inspect |
| Durability loss per hit; heavy-hit reaction | 1 point per swing that lands (estimate); heavy hit exported, reaction needs C3 | found 24 Dec 2026: 0x100dee50 (1 point per hit, heavy chance in slot 0x14), see "Heavy hits, wear, reactions" | done |
| Armor Piercing (Magic Short Sword 1) vs enemy Armor % | armour always applies | Rynn's attack code | to inspect |
| Enemy Defense % / duck (used since part 5: duck when it sees a swing inside Defend Radius, not attacking or flinching; a duck avoids a strike from the front), Hit Reaction Cutoff, Flee Time Limit, Back Stab % | which swings trigger a duck, and that it avoids the strike whole, are estimates | creature class code | to inspect |
| Boulder rolling: friction meaning, Elasticity 1.5, damage rule | estimates (slowing 0.35 x Friction x g) | pushable class code | to inspect |
| Combo damage steps 1.0 / 1.1 / 1.35, friendly-fire share 0.85 | engine values, no source | Rynn's / creature attack code | to inspect |
| UPDATE 26 Dec 2026: combo steps, friendly-fire share | none: every blow does the full "Damage Maximum" | 0x100dee50 | found, both removed |
| UPDATE 26 Dec 2026: metres per "Weapon Range" index | none: the weapon itself meets the bodies; "Weapon Speed" is the pace of the clip (0x100e12d0) | 0x100deac0 | found; `range` is only an outer limit now |
| UPDATE 26 Dec 2026: knockback on Rynn | none: her speed is not touched; the heavy flinch clips carry her 1.1 to 1.3 m themselves | 0x1006b330, 0x1006b790, 0x10079cb0 | found, our 4.2 m/s removed |
| UPDATE 26 Dec 2026: swimming depth | begins in 700 wu of water, floats 705 wu deep | 0x10073970, 0x1007a5e0 | found, built |
| UPDATE 26 Dec 2026: Arokh's speed and turning | slope: x0.5 up, x3 down, eased 0.5/s; throttle 2.5/s; sideways 18 m/s, up 16 m/s; turns up to 360 degrees/s hovering | 0x10051370, 0x10081380, 0x10081300 | found, built |
| UPDATE 26 Dec 2026: ducking | any swing in "Defend Radius" while they see her, asked every picture; only the blade's way decides whether it hits | 0x10118c30, 0x10119850, 0x10119af0 | found, built |
| UPDATE 26 Dec 2026: jumping off a ladder | 100 wu off the rungs, 307 wu/s away, no push up | 0x10078a14 | found, built |
| UPDATE 26 Dec 2026: pause between rolls | none | 0x10060bd0 | ours (0.65 s) is shorter than every roll: no effect |
| UPDATE 26 Dec 2026: Armor Piercing | ignores "Armor %" altogether | 0x101148e0 | found 25 Dec |
| UPDATE 26 Dec 2026: steering off the ground | the same after a jump and after walking over an edge: forward up to 1.35 of her pace at half the throttle, the mouse at 0.3, nothing sideways | 0x10069500 | found, built |
| UPDATE 26 Dec 2026: rolling rocks | pull g x slope, no share for rolling; drag 6 x Friction x n.y^2 of the speed a second, at most 3.8, on slopes at most 0.8 of the pull; under 500 wu/s after a bounce it lies | 0x10020120 | found, built |
| UPDATE 26 Dec 2026: pushed rocks | a free rock takes her own speed while it is ahead of her (cosine 0.1); blocks 0.2 of it | 0x10079380, 0x100796a0, 0x100459d0 | found, built |
| UPDATE 26 Dec 2026: pace of creatures | "Max Speed" x 0.95 to 1.15, drawn once for each | 0x100f3716 | found, built |
| UPDATE 26 Dec 2026: hit while ducking | "Defense Reduction %" off (75 for ebon_knight.3048, else 0) | 0x10114c3f | found, built |
| UPDATE 26 Dec 2026: pause between a creature's blows | none but the clip | 0x10118640 | same as ours |
| UPDATE 26 Dec 2026: turrets | turning speed closes 3 of its gap a second, stops under cosine 0.9999, fires over 0.999 (level) | 0x100276c0 | found, built |
| UPDATE 26 Dec 2026: Arokh's take-off | needs "No-Fly Headroom" 6000 wu over him (the original looks over both wings too, ours over his back) | 0x10049e30 | found, built |
| UPDATE 26 Dec 2026: turning on the spot | turn clips over 0.1 rad/s; the rate closes "Roll Damping" 8 of its gap a second; "Side Accel" is not read | 0x1006ae47, 0x10069b7e | found, built |
| UPDATE 26 Dec 2026: shots of creatures | hurt whatever they meet, no exception for creatures; the shooter goes along as the attacker | 0x100cd2a0, 0x100d0040 | found, built |
| UPDATE 26 Dec 2026: dragons hit by others | "Attack Others" 1: the attacker becomes the target; 0: ignored | 0x100eea10 | found, built |
| UPDATE 26 Dec 2026: speed near a goal | 4 x the way left a second once that way is shorter than one second of its speed; in a fight only within 819 wu | 0x10112c70 | found, built (never above its own top speed: ours) |
| UPDATE 26 Dec 2026: her speed on foot | from the clips, blended over 0.2 s | 0x10069500 | found, built (even change over the blend: inferred) |
| UPDATE 26 Dec 2026: Arokh's answer | timer = length of her call + 0.2 s, at least 1.2 s; at 1.0 left he sets off, at 0 he speaks | 0x1004ca40, 0x1004b650, 0x1004cbf0, 0x10083230 | found, built |
| UPDATE 26 Dec 2026: broken floors | fall to the ground and lie; over 45 degrees they slide on | 0x10028f00, 0x10029290, 0x1002a400 | found, built |
| UPDATE 26 Dec 2026: flicker of torches | the flames' light is 0, 0, 0 in all three classes: nothing to flicker | class data 0x14 | settled, ours stays as an addition |
| UPDATE 26 Dec 2026: blasts | after "Damage radius" is reached every creature and she inside get the damage; attacker: who caused it, else the blast | 0x100d2fd0 | found, built |
| UPDATE 26 Dec 2026: powers of crystals and blades | the use sets a share of the pose (0.8; blades: 0x5A 0.3, others 0.5); past it message 0x10DA lets the power go. 0x1005d970 only cancels (corrects the guess above) | 0x100b5250, 0x1005d990, 0x10069500 | found, built |
| UPDATE 26 Dec 2026: lightning's search | cos of the angle >= cos(atan(Seek Factor)); within 4096 wu the cosine counts up to 5 times | 0x100c55e0 | found, built |
| UPDATE 26 Dec 2026: hanging spider | strikes when she is inside its attack radius; no timer | 0x100e6890, 0x100e6ce0 | found, built |
| UPDATE 26 Dec 2026: Arokh's flame energy | "Energy Cost" x step, so 25 a second | 0x100d6f90 | confirms the estimate |
| UPDATE 26 Dec 2026: traps | contact event 0x10 deals "Damage" at once, no pause of its own; how often the event comes is not known | 0x10038ef0, 0x100390f0 | open, 1 s is ours |
| UPDATE 26 Dec 2026, late: traps | corrects the row above: the contact comes with every picture and there is no pause; a hit moves only her upper body | 0x10064530, 0x10054370, 0x10117c40, 0x100390f0, 0x1006b330, 0x10082db0, 0x1006b790 | found, built (30 a second; the pause of 1 s stays only for rolling boulders, ours) |
| UPDATE 26 Dec 2026, late: things that are pushed over | first touch is enough; turning speeds up by gravity / height; comes back up with -0.35 of the speed; rests under 0.1 rad/s or after 5 bounces; ways 1, 2, 4 to 7, side with cos > 0.707; only the landscape stops the fall | 0x1002a530 (case 0x10), 0x100917c0, 0x10092330 | found, built |
| UPDATE 26 Dec 2026, late: pace of creatures | gain falls as the top speed comes near: gain x (1 - speed/top); they stop at once; pace varies a little | 0x10112c70, 0x100cc8a0, 0x10028b60, 0x100f42b0, 0x100f32c0 | found, built |
| UPDATE 26 Dec 2026, late: ways round obstacles | a point just past the edge of what was hit, 1.5 to 2 s in state 0x15 | 0x10113db0, 0x10114430, 0x10108a70 | found; built in our own form: the side that is free sooner, as long as the way to the edge |
| UPDATE 26 Dec 2026, late: heads of creatures | neck follows the target within "Up/Down/Side Neck Limit" | 0x100f45d0, 0x100f32c0 | found, built; how fast it follows is ours |
| UPDATE 26 Dec 2026, late: claws and feet that hurt | the parts of "Dmg Inflicting Chans" themselves touch | 0x10117c40 | found, built (boxes round the skin of each part, at least 0.1 m: ours) |
| UPDATE 26 Dec 2026, late: Arokh lands by himself | in no-fly zones and with rock less than 6000 wu over the ground; only landscape counts | 0x10054bd0, 0x10055ab0, 0x1004a630 | found, built; the test spots on his body (parts 12 and 17, 0x10049e30, 0x1016c8bc) are not settled |
| UPDATE 26 Dec 2026, late: blasts, more exactly | damage x (1 - (distance - body radius) / radius); "Damage Owner" 0 spares who fired, else a quarter; its fire and ice never touch the maker; it also pushes (up to 2000 wu/s) | 0x1008e820, 0x1008ee80 | found, built except the push; body radius = half the height, ours |
| UPDATE 26 Dec 2026, late: scavenger, quick bite | 10 % a picture between two blows while the body is inside "Feeding Radius" | 0x1010be50, 0x1010c8d0, 0x1010ad20 | found, built |
| UPDATE 26 Dec 2026, late: "I can't use that" | within 1024 wu of a weapon with "Player Weapon" 0; slot 0xd3 (0xd2 is "Can't Reach": the slot numbers in the guide, 4.56, are one too low) | 0x1006c190 | found, built |
| UPDATE 26 Dec 2026, late: "I get the point" | when Arokh says one of 7 kinds of lines 3 to 5 times within 60 s, by "Get the point Snd Chance"; the shipped chance is 0 | 0x10077540, 0x10069500, 0x10083080 | never said in the original: nothing to build |
| UPDATE 26 Dec 2026, late: full bag | said when the grid of the bag has no room | 0x1006cb80, 0x1006fc70, 0x10070680, 0x1007fb30 | our bag has no limit: not built |
| UPDATE 26 Dec 2026, late: spider and tick: "Cling for?", "Damage per second" | after a leap ("Jump" 0x79) they hang on to her ("Attack" 0x7a) for 2 s and take 5 health a second; but both clips are empty in the classes of both kinds, and without the clip the leap ends at once | 0x100e6ed0, 0x100e7060 (called in 0x100e5ce0) | never happens in the shipped game: nothing to build |
| UPDATE 26 Dec 2026, late: power-ups of Arokh, 10 s until they come back | class 0x39; the ones placed in the story are taken by scenes | 0x100b63d0 | nothing to build |
| UPDATE 26 Dec 2026, late: Tuiri lady (wanders) | class 0x42 is placed in no level | 0x100e2a20 | nothing to build |
| UPDATE 26 Dec 2026, late: storms | every sky has "Effects" 0 | class data | nothing to build |
| UPDATE 26 Dec 2026, late: thrown axe on rock | "Ricochet Or Roll" 1: turned back at the surface with "Bounce/Ricochet Sound", "Fade Time when dropped" 60 s; other weapons stay as they hit | 0x100dabd0, 0x100d9650 | read in part: how it flies on is not settled; ours vanishes, open |
| UPDATE 26 Dec 2026, late: kneeling to pick up | her class has no clip for it | class data 0x9 | ours is an addition; no height to find |
| UPDATE 26 Dec 2026, third round: how fast a shot gets | "Acceleration" for "Acceleration Period", weaker the nearer it is to "Top Speed" (times 1 - speed / top); most never reach it: Arokh's ice 53 m/s, not 72, his fire 48, not 60 | 0x100cc8a0, 0x10028b60, 0x100cba10 | built (EffectSystem, Fireballs) |
| UPDATE 26 Dec 2026, third round: speed of who shoots | what of it lies along the shot stays, the sideways part is lost over "Damping Time" (at once up to 0.05 s); Arokh hands on his flying speed, a dragon its own speed turned into the shot's direction, Rynn's bow and the goblins none | 0x100cb3f0, 0x10048640, 0x10123f30, 0x100e1bc0 | built |
| UPDATE 26 Dec 2026, third round: launch sound | "Launch Snd Freq Shift Range": higher or lower by up to that many notes, evenly spread | 0x100c43c0, 0x100cba10 | built |
| UPDATE 26 Dec 2026, third round: creatures that meet | they pass at "Creature Avoidance Factor" times the bigger ball (0.85; spiders 0.45); slaves have 0: they walk straight on | 0x10115ca0 | the 0 is built; our distance stays the sum of both bodies |
| UPDATE 26 Dec 2026, third round: panic | one roll: "Cower", then "Flee", then "Seek Cover Percentage", added up | 0x1010f2e0 | built (ours rolled twice) |
| UPDATE 26 Dec 2026, third round: Rynn pushes | 0.2 s into pushing a push block (not a boulder) one of "Push Object Sounds" (slot 0xd9) | 0x100796a0 | built; corrects "Nothing is missing at the push blocks": that note took slot 0xd3, "Can't Use" |
| UPDATE 26 Dec 2026, third round: "I can't reach that" | she walks up to the thing before her and gets stuck or falls, or her hand does not get there | 0x1006c190, 0x1006d330, 0x1006d560 | built in our way: E at a thing behind a wall (she does not walk up to things here) |
| UPDATE 26 Dec 2026, third round: snow and rain | sideways "Horizontal Force" times the falling speed along x and z alike; every flake at 0.7 to 1.3 times it | 0x10093c30 | built |
| UPDATE 26 Dec 2026, third round: ducking | "Defense Speed" plus or minus "Defense Speed Perturbation" (0.1) | 0x10119af0 | built |
| UPDATE 26 Dec 2026, third round: "Detect Objects" of shots | 0 switches off the extra look for objects between two steps; the contact itself is reported by the engine | 0x100d0810 | not settled whether bricks of a blast (damage 75, value 0) hurt; ours do |
| UPDATE 26 Dec 2026, fourth round: catching fire | the fire object asks its target (message 0x1087); a loose thing answers only with "Burnable?" 1 (94 of 215 classes). Damage per second, the vertex colours sink with the time left to 0.3 and come back afterwards | 0x100b4290, 0x100b2420, 0x100b3680, 0x100b34b0, 0x10045a90 | built for boards, limbs and gibs (EffectSystem `setAlight`, `stepFire`); living things do not turn darker here |
| UPDATE 26 Dec 2026, fourth round: health of loose things | "Health" minus every damage; at 0 the "Explosion Generator", then gone; -1 never breaks | 0x10046080, 0x10045ca0 | built: fire, blasts and blades burst severed limbs |
| UPDATE 26 Dec 2026, fourth round: what a blast throws | push = 2000 wu/s x (1 - min(1, 489 / ball radius x nearness)), away from it: small and close things stay. It goes out as an ordinary contact (event 0x10). A loose thing takes 0.65 x the larger of push and own speed as its new speed. Creatures and Rynn do not read it | 0x1008f37c to 0x1008f454, drakan.exe 0x00403ff0, 0x10044b40 (type 0xd), 0x10021940, 0x10114680, 0x100657f0 | built (`blastThrow`, `throwPieces`, LevelLogicSystem `blow`) |
| UPDATE 26 Dec 2026, fourth round: thrown axe off rock | mirrored at the surface; steeper than 0.71 it flies on level, else at the mirrored slant x up x 0.5; set 200 wu off; no spin, no push; "Bounce/Ricochet Sound". It goes after "Respawn time" (6 s), or at once when it met a body | 0x100dabd0, 0x100d9650 | built; that its speed stays the same is inferred (only the push terms are set to 0) |
| UPDATE 26 Dec 2026, fourth round: going up to a thing | up to 2 m off and farther than 327.68 wu (0.64 m): she is PUT 0.64 m from it in one step; pushed out by something, she is put back and says "can't reach" | 0x1006c190, 0x1006e180, 0x1016c9c4 | built in our way: she walks there; stopped on the way she takes it from where she stands (owner wants things reachable) |
| UPDATE 26 Dec 2026, fourth round: distance between creatures | only while it goes towards the other, within factor x bigger ball: at least twice as fast as the other it steps past, 2.5 aside for 1 ahead; else it waits (state 0x14, 1.5 s) | 0x10115ca0, 0x1011af30 | built (EnemyAI `addEnemySeparation`, `ballOf`: ball measured from the body's points); it stays behind instead of the 1.5 s |
| UPDATE 26 Dec 2026, fourth round: how high creatures step | there is no such number. A creature is set onto the height of its land layer wherever that is, in every state; things (0x10115780) only push it aside, 8 x depth per second, and never lift it | 0x1011afc0, 0x10113db0, 0x10115780 | built for land: steep land stops nobody. Our 0.42 m stays for things, because bodies here do not pass through them |
| UPDATE 26 Dec 2026, third round: "Burnable?" | message 0x1087 sets such pieces (wood, limbs) on fire | 0x10045a90, 0x100b4290 | not built, open: only for looks |
| UPDATE 26 Dec 2026, fifth round: ways round | A hunting creature that meets an obstacle plans a way: squares of 0.5 m, 8 directions, always on from the square nearest to the goal, (2 x turn)^2 on top, height counts too; 10 squares a step for all classes, 1278 at most, 0.5 m up or down a step, room of 0.875 m, never farther from the start than the goal or its detect radius; done under 8 (1.41 m). Planned anew when the goal moved 8 m | 0x101061d0, 0x101066f0, 0x10106b80, 0x10107280, 0x10107580, 0x101067f0, 0x101170e0 | built (`WayPlanner.ts`). That 0x101170e0 is called on meeting an obstacle is inferred from its place in the function table. Ours: it goes on along the obstacle while it plans (the original stands), and if 0.875 m of room leaves no way it looks once more with its own width and 0.1 m |
| UPDATE 26 Dec 2026, fifth round: no way to her | No time limit exists. No way found: its "Player Unreachable" way point at once (5 creatures have one: 3 in the Ruined Village, 2 in Wartok Canyons), else it taunts and stands | 0x1011ab20, 0x1011c6b0, 0x1011a9f0 | built; replaces our 2 s. Ours: 6 s between two taunts |
| UPDATE 26 Dec 2026, fifth round: rocks and bodies | No pause between hits. A rock that meets a body leaves it with 0.65 x its speed; faster than 1000 wu/s and hardly heading into it (cosine up to 0.1) it rolls on. The hit is by the speed as before | 0x10044b40, 0x10045260, 0x10021940 | built; replaces our 1 s. One hit per meeting (ours). Not built: 650 wu/s of shift for slow ones |
| UPDATE 26 Dec 2026, fifth round: room for take-off | A layer of rock lower than "No-Fly Headroom" over ball 12 (head, joint 21) or 17 (root of the tail, joint 35) of his body: he stays down. Balls 28 and 9 are the outer wings: used in flight only | 0x1016c8bc, 0x10049e30, 0x10054bd0 | built; corrects "over either wing". Trees and things do not count |
| UPDATE 26 Dec 2026, fifth round: necks | Turned at once; there is no speed. With a target the direction is held to the limits, without one it is only written inside them | 0x100f45d0 | nothing to build. Our 9 per second stays on purpose: at once is a jump from one picture to the next |
| UPDATE 26 Dec 2026, fifth round: who burns | Rynn, creatures, loose things with "Burnable?" and every breakable thing (class 0x11) answer the fire. Arokh (0x1c) and the dragons have no answer: they do not burn. All that burn turn dark to 0.3 | 0x100861d0, 0x101164a0, 0x1011ee90, 0x100f1f50, 0x100e30d0, 0x10103c10, 0x1002b0a0, 0x100b34b0 | built (`Scorch.ts`, Engine `setAlight`). NEW: Rynn never burned here before. Ours: water puts her out |
| UPDATE 26 Dec 2026, fifth round: her bag | 8 x 3 squares, each thing 1 to 3 wide and high, equal things stacked, full: "Inventory Full Sound" | 0x1007e9a0, 0x1007eef0, 0x10070680 | not built on purpose: owner decided on 23 Dec 2026 that ours holds everything |
| UPDATE 26 Dec 2026, fifth round: bricks of a blast | The contact handler of a shot (0x100ca570, event 0x10) strikes whatever it is told of and does not ask "Detect Objects" | 0x100ca570, 0x100d0810, drakan.exe 0x00403b00 | NOT SETTLED: which kinds of object the engine reports to whom comes from a table filled at run time. Ours hurt |
| UPDATE 26 Dec 2026, sixth round: bricks of a blast, CORRECTION of the two rows "not settled" | They hurt: the objects reported include bodies, and the handler strikes whatever it is told of | 0x101148e0, 0x101184f0, 0x100d0810 | proven; ours was right |
| UPDATE 26 Dec 2026, sixth round: Arokh alone burns a creature | It answers him like any foe: keeps him if he struck it. A flying foe is dropped after the blow | 0x10013a70, 0x100d0810 | proven, built |
| UPDATE 26 Dec 2026, sixth round: the bow is always drawn | With a bow in her hands Rynn stands on the first picture of "Archer Medium" (crouched "Archer Low") at speed 0, whole body; moving, only from the torso up. A shot leaves from that pose at once, then the clip runs once at "Rate of Fire" | 0x100b1e70, 0x1005e9d0, 0x10069500 | found, built. CORRECTS "a shot plays Archer Medium" (the bow hung at her hip between shots) |
| UPDATE 26 Dec 2026, sixth round: her torso while she moves with the bow | It keeps one direction against her body (its resting turn, 0.18 rad tipped, 0.4 rad aside), whatever the hips do | 0x100b1af0, drakan.exe 0x00418800 | found, built. Ours aimed 40 to 44 degrees to the left |
| UPDATE 26 Dec 2026, sixth round: her body follows the view | Torso by the whole pitch of the view (with a bow 1.5 times, joints together), neck half of it; within 0.7 rad | 0x10084100, 0x10084360, 0x10075cf0 | found, built. This is the "aiming state" that an older row only guessed |
| UPDATE 26 Dec 2026, sixth round: Arokh's body | Every body pushes Rynn out, at most 200 wu; Arokh does not while she mounts or rides (flag bit 4). Creatures are not pushed: they walk round him | 0x100657f0, 0x10115ca0 | found, built with his 24 balls (record 0x0208, model 3471) |
| UPDATE 26 Dec 2026, sixth round: Arokh on a slope | On the ground his upright is the ground's slope right under him, taken on landing and when placed; 0.3 s to get into it | 0x10056270, 0x1004a7b0, 0x1004acc0, 0x10051370 | found, built. Upright, his claws were up to 1.28 m in the ground and showed through the roofs of caves |
| UPDATE 26 Dec 2026, sixth round: out of the resting pose | "Out Of Idle" is played whenever a creature leaves its rest: for a fight, for a path, for a noise. It forgets what it saw, gets up, looks again | 0x10117890, 0x1011a530 | found, built. The 0.6 s it stays up to look again are ours |
| UPDATE 26 Dec 2026, sixth round: who fears whom | Creatures do not attack dragons unasked. Wartoks panic only when the hunted one is Arokh in the air | field object + 0x70 | found, built |
| UPDATE 26 Dec 2026, sixth round: room for take-off, CORRECTION of the row of the fifth round | Only his own head and tail root count. Ours counted Rynn's head on his back too (same joint name) | 0x10049e30 | mended |
| UPDATE 26 Dec 2026, sixth round: Arokh's armour | None on any original level: class 2656, model 3471, 568 faces; ours is the same | levels, dragon.mod | nothing to build |
| UPDATE 26 Dec 2026, sixth round: background noise in saves | The original saves its table of background noises and reads it back; loudness = the record's volume + the set volume; cross-fade by sine and cosine in a passage | 0x10016a80, 0x10017990, 0x10154c60, drakan.exe 0x00430060 | found, built |
| UPDATE 26 Dec 2026, sixth round: sound objects (class 0x06) | A clock each: 2 "single sounds" waits its period plus or minus the deviation (at least 0), draws a sound and keeps it until it was heard to its end; never two at once. A loop out of earshot is taken away and comes back. 3 and 4 wait for On, Triggered, I'm Dead or Taken; Off stops them. Each file has its own Volume and Dropoff | 0x101554a0, 0x10155540, 0x101555d0, 0x10155870, 0x10155a00 | built. Ours used the first file's figures for all, played the waiting loops from the start, let one object overlap itself |
| UPDATE 26 Dec 2026, sixth round: where a sound object is heard from | The nearest point to the camera of a box, 1024 wu to each side times the object's size (Location 0); the player (1); everywhere (2) | 0x10155900, 0x10155b10, 0x100014c0 | built, export v39 (`rotation`, `scale`). Ours: its middle |
| UPDATE 26 Dec 2026, sixth round: a flame's crackling | Its size is the flame's times "Sound Object Scale" (0.1) | 0x100a0290 | exported |
| UPDATE 26 Dec 2026, sixth round: left and right | The ear turned away gets 20 dB x the square of "how much to the right" less; nearer than 11.3 m (2^25 square wu) that share is multiplied by distance squared / 2^25 | drakan.exe 0x00430060, constants 0x00475880 to 0x00475888 | built for every sound with a place. Before only the level's own sounds had sides |
| UPDATE 26 Dec 2026, sixth round: echo rooms | Class 0x74 "EAX" (preset, volume, decay, damping): drakan.exe asks for the EAX 1.0 property set, so only some sound cards had echo | drakan.exe, file offset 481720 | NOT BUILT; ours reads the rooms and does nothing with them. The owner decides |
| UPDATE 26 Dec 2026, sixth round: lifts | A lift hurts by its "Damage" only: 0 for all but the one on the Islands (1000). Under the first level's lift a death box kills (10000 a second) | 0x100390f0, 0x100a3920 | same as ours |
| UPDATE 26 Dec 2026, sixth round: shine | A surface is its colour times the light. Specular is switched on only for objects that carry a flag for it | drakan.exe 0x0043c140, 0x0043c770, 0x00445790 | ours mirrored light on everything from "low" up; removed |
| UPDATE 26 Dec 2026, sixth round: pulsing lights | "Intensity Effect" 1: from full to dark and back, "Effect Time" each way; only Grimstone Mines 01 and 02 and Islands at night 01 | 0x10015a00 | found, built |
| UPDATE 26 Dec 2026, sixth round: "Defense Reduction" | The reader is 0x10114c3f; it was built already | 0x10114c3f | CORRECTS guide 4.58 and the later correction "no reader found" |
| UPDATE 26 Dec 2026, sixth round: her clips 0x63 to 0x68 (stairs) | No code reads them | whole module searched | nothing to build |
| UPDATE 26 Dec 2026, sixth round: "Pivot Point" of pushables | Set: a thing turns round the middle of its model; 0: round its own origin | 0x10043a56, 0x1001ff90 | settled, nothing to build: for all placed things that roll the two are 3 to 5 cm apart, the others only slide |
| UPDATE 26 Dec 2026, seventh round: figures in scenes and the floor | Class 0x11, field "Snap Mode": 0 no floor rule at all, 1 to 3 set him on the ground. Every scene figure of the levels has 0 | 0x1002a530 | found. Our lifting and lowering was a guess and is REMOVED |
| UPDATE 26 Dec 2026, seventh round: Rynn in scenes | A scene puts the camera into state 7; while it lasts her own step (ground, gravity) is passed over | 0x10010bf0, 0x10069500 | found: no floor rule for her either. Arokh's class (0x1c) was not looked at |
| UPDATE 26 Dec 2026, seventh round: a figure on the way to a key | From key to key each picture: straight, or a Catmull-Rom curve through the neighbours when the key's type has bit 0x20 (spline, spline_in) and a further key follows; the turn is eased by (1 - cos)/2 only for spline. A cut key sets him down at once | drakan.exe 0x0042dac0, 0x0042e2f0, 0x0042ce90 | found, built (KeyPath.ts). 258 keys had been played as straight lines |
| UPDATE 26 Dec 2026, seventh round: clips that carry a figure | Between cuts "accumulate" moves the object on all three axes, in its own directions and size; the root joint then rests | drakan.exe 0x0041d9b0, 0x0041d850 | found, built |
| UPDATE 26 Dec 2026, seventh round: the end of a travelling round | A looped clip's root goes on by its last step over the one frame between its last key and its end | drakan.exe 0x0041d9b0 | found, built, export v40. CORRECTS the rule of 22 Dec ("a root that travels holds its last pose") |
| UPDATE 26 Dec 2026, seventh round: tempo of walking and running clips | 1.2 x speed / walking or top speed, at least 0.8; with ONE clip for both gaits speed / walking speed; it comes round by its difference per second | 0x101131f0 | the first part was built; the one clip (spiders and 14 others) and the drift are new |
| UPDATE 27 Dec 2026, eighth round: her height | Her body spheres (record 0x0208) hang on her joints, so her body is as low as her pose: standing 1.61 to 1.66 m, crouched 1.16 to 1.20, in a roll down to 0.3 to 0.7. Measured from her model and clips | record 0x0208, clips noncombat2crouch, waddlefwd, rollforward, rollbkwd, rollleft, rollright | built (rynnBody.ts). Ours stayed 1.65 m high in every pose |
| UPDATE 27 Dec 2026, evening: rest between two rocks | OURS, not looked up in the original: put back by our guard while she stands still, she stays there. The original has no such guard (spheres on her joints) | done 27 Dec 2026 |
| UPDATE 27 Dec 2026, eighth round: the picture along the bow | Camera state 6: at the hand at the string (Right Weapon Channel), 30 wu ahead along the arrow and 40 wu up, looking along the arrow. Nothing of her is hidden | 0x1005d990, 0x1002e850, 0x10031690 | found, built. CORRECTS our view through her eyes, which hid her and the bow. Not known: what the picture does while her hand fetches the next arrow (ours stays) |
| UPDATE 27 Dec 2026, eighth round: where rain and snow fall | Round the camera a grid of 2048 wu squares; for each corner the ground under the camera's height is asked for its vertex, bit 1 (value 2) of the second byte. Marked: drops are drawn there; unmarked, a hole, or ground whose layer starts over 20000 wu higher: not drawn. Also none while the camera's +0x94 is set | 0x10093b00, 0x10093c30, 0x10094280, 0x10094950, 0x10094a80 | found, built (OpenSky.ts, export v41 `open`). It rained and snowed in caves. What +0x94 is, was not looked for (0x1002xxxx sets it; likely under water) |
| UPDATE 26 Dec 2026, third round: already there | eyes of slaves and spiders, holding the key to charge the lightning crystal, Navaros's sectors by number of heads, accuracy of dragons | class data, 0x1011d860 | nothing to build |

## Water (found 22 Dec 2026, dragon.rfl)
- Layer finder `0x10002680(start, x, y, z, mode)`: walks the column's layers; mode bits 0x01 skip holes, 0x02 prefer the
  layer above, 0x04 below-layers must be floors, 0x08 above-layers must be ceilings, 0x10 skip between layers,
  0x20 skip ceilings. `0x10002010(layer, pos)` returns the nearest vertex (10 bytes; byte 0 = atmosphere).
- Rynn (`0x10054fcb`): mode 0x21 (water below, sets +0x558) and mode 0x23 (nearest non-ceiling layer above; kind 2 =
  in water, sets +0x55c); water height from `0x100021d0` into +0x584. The atmosphere byte is not part of this test.
- Atmosphere names (table at 0x10195a80, 76 entries): 0 Normal, 1 Water Still, 2-25 currents (Slow/Med/Fast x 8
  directions), 37-44 Water Phase, 45-49 Shallow Water 92-60%, 53-60 Warping, 61-63 Ceiling Water, 64-71 Underwater,
  72-75 colours. Water effects (shoreline search 0x10024d40) count 1-49 and 61 as water.
- Open: water carried by objects (`0x100540cc`, property 0xd); what the atmosphere does for currents and wading.

## 23 Dec 2026: field slots, Rynn's stair clips

- **Field slot = position in the raw class record** [binary + data]: `push -1; push <slot>; call [vtable + 4]` reads
  a field by its position in the class record's field list (0x0102 record, the def index). classes.json leaves some
  fields out (Rynn's "Huh?", slot 105), so its indices are not slots; the earlier "slot = field + 5" was a guess.
  Rynn's exact slots: Foot Sphere 26, Push Rollable 86, ladder clips 88-98, Stairs Up 99, Stairs Down 100, stair
  idles 101-104, Huh? 105, 180 Turn 106.
- **Rynn's stair clips are never played** [binary, negative search over all forms]: slots 99-104 are read nowhere in
  her code range (0x10070000-0x1007c000, where all her ladder clips 0x58-0x62 are read at 0x10078400-0x10079000).
  Other reads of those slot numbers belong to other classes: 0x10119ef0 reads 0x60 / 0x63 of a class whose fields
  there are "Into Sleep" / "Out Of Sleep" (plays Into Sleep, else Out Of Sleep at speed -1.0); 0x10110ae0 reads 0x66
  and 0x68 as floats. She takes stairs with her normal walk / run.
- **Foot Sphere reads** (slot 26): 0x100397a2, 0x1006b973, 0x1006b9e3, 0x1006ba73, 0x1007c3a4; the last uses the
  value as a 0 / 1 / 2 choice between strings (another class). Which read is Rynn's, and how the original lifts her
  over steps higher than the sphere (0.16 m), is open.

## Object flags, contacts and bounces (24 Dec 2026) [binary]

- Object flag word (+4): bit 1 drawn, bits 4 / 8 active (near the camera / always), 0x600 owner in a network game. Made at drakan.exe 0x00429640, run list
  0x0043fe40 -> 0x0040b010: "visible" is asked after "active". An invisible object can be fully active.
- Contact manager (dragon.rfl host +0x1bc; table drakan.exe 0x00475374): +0 0x00404460, +4 0x00403580 (collects touching objects in the cells round a
  body), +8 0x00403ff0 (tells one or both sides: event 0x10), +0xc 0x00404430. Record of 0x34 bytes: +0x10 vector (velocity change), +0x20 other object or 0.
- Loose bodies (pushables): step 0x10020120, surface 0x10021640 (velocity change = elasticity x speed into the surface, along the normal), ground 0x10021160.
- Rotations in the level file: R = Rx Ry Rz (three.js order 'XYZ' after conversion). Every box of a class follows it, visible or not.
- Rules built on this: `pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`, "Hazards".

## Settings, fog, light, doors, blood (24 Dec 2026)

- **Settings table** 0x1016c2c8 (values in the config object 0x1017aa00) [binary]: Difficulty 0x1017aa84 is stored, no code reads it. Violence
  0x1017aa88, default 2. Gamma 1.2. FogDistance 24 (12 to 30 lu). SoundVolume 100, MusicVolume 60.
- **Fog** [data]: class "Level Properties" (0x36) of every level: Fog Color (0xRRGGBB), Fog Start Ratio, Min / Max Fog Depth. Far = FogDistance inside the
  two limits; near = ratio x far [estimate, the drawing code is not traced]. Ratio 1.5 (Riftworld) = none. Black in Ruined Village, Mines, Volcano,
  Rift Crystal, Riftworld; 0x323c32 Alwarren and Succubus Lair; 0xa68861 Islands; 0x072f6a Islands Night; 0xa9c4d3 Grotto; 0x8c8c8c Wartok.
- **Light** [data]: every terrain layer has a light colour, a direction and a height (radians, usually 3/4 pi and 1/4 pi) and an ambient colour. The
  editor's default 0x909090 + 0x707070 = exactly full, so the colours are not doubled. Ruined Village outdoors: 0x424a62 + 0x15131e, a third of full.
  Heights below 0 exist (Volcano, Riftworld); their sense and the direction's zero are not traced. Static lamps (class 0x84) add to it.
- **Doors** (0x100460d0, 0x100467e0, 0x100470a0, 0x10047470, contact 0x10065450 case 0x13) [binary]: hinged ones open by walking into them, 0.6 rad/s2, up to
  three bounces, "It's Locked". Sliding ones move at a constant speed and only by scripts and switches. Portcullis of the Mines: 0.1 lu/s x 0.8 lu = 8 s.
- **Blood** (messages at 0x100861d0: 0x10d1 / 0x10d2 burst, 0x10d3 blood; test 0x10087f20; 0x10088390, 0x10088920, 0x100890e0, 0x101148e0) [binary]:
  "Got Hit Blood Gen." at most 2 per joint and 4 per body. With a blade at violence 2, "Body Part Percentage" decides whether a choppable joint flies off
  ("Amputation Blood Gen."). At violence 2 and health at or below "Gib Cutoff" the body bursts (Rynn: -40). A flinch needs more than 3 damage.
  Deaths: "Sleep Death", "Idle Death", else one of "Death" or "Forward Death".
- **Weapons**: Rynn's class has a "Sheathe Sound", none for drawing. **Red flash** "Rynn Got Hit Flash": alpha 0.1, 0.1 s.
- Barrels have 5 or 10 health, crates 10 or 20, exploding ones 1. Crawlers wound with the joints in "Dmg Inflicting Chans".

## Light of the surfaces (24 Dec 2026)

[binary: drakan.exe 0x0043dc90, 0x0043d960, 0x0043f060, 0x0043edd0, 0x0043da60 terrain; 0x00443880 objects; 0x00421c30, 0x0043f550 direction]
- Terrain: every corner of a layer gets ambient + light x f, at most full per channel. f = 2s - s^2, s = cos^2 of the angle between the corner's
  normal and the light. Direction and height name the place where the light stands: above 0 it comes from above, below 0 from below (Volcano,
  Riftworld). Until 24 Dec we had it coming from the mirrored side.
- Objects: ambient + light x cos, taken from the layer they stand on. The light does not follow Rynn.
- Engine: `pipeline/exporter/light.py` bakes it into the vertices ("_LIGHT"), `engine/src/render/SurfaceLight.ts` looks up moving things.
- Riftworld is very dark in the files as well; the picture there is not a fault of the light.

## Heavy hits, wear, reactions (24 Dec 2026)

- **Blow** 0x100dee50: the weapon loses 1 point of its health (slot 0x12) per hit; slot 0x14 is the chance (%) of a heavy hit.
- **Rynn hit** 0x1006b790, 0x10079cb0; kind of swing 0x100fe770, 0x100fe700: across / from above / thrust choose the flinch, a heavy one the big
  reel of the whole body. Armour 0x1006b330.
- **No pause between enemy attacks** exists: the length of the swing is the pause.
- **Blood pools** 0x100a49f0, 0x100a4e30, 0x100a4db0, 0x100a5080: a pool grows with each drop that falls on it, then fades.
- **Goblin** 0x100fc920 (chooses), 0x100fca30, 0x100fcfb0, 0x100fca90 (hop), 0x100fcbe0 (gun): beyond its "Fire Range" it comes nearer in hops, 3.5 lu/s^2
  up to its speed +-10%, 0.18 s rest between; the gun is up after 0.3 s.

## Animation blending (24 Dec 2026)

[binary: drakan.exe 0x004167d0, 0x00416cf0, 0x00417f90, 0x00416b90, 0x0042eac0] A new clip takes over the share (0.1 + 0.9 u)^2 per picture; the clip
that gives way stands still. We take 30 pictures per second as reference, because the original's share depends on the frame rate.

## Scenes: what they do to the level (24 to 25 Dec 2026)

[binary: drakan.exe 0x0042ce90] Action 5 = mind on / off, sent to the object as message 0x12 / 0x11. Action 6 = visible flag. Action 7 = any message.
- **A creature that gets 0x11 (mind off) also becomes visible** (dragon.rfl 0x100f5a90). Delon, the last human enemy, is placed hidden and no action
  shows him: only this rule brings him into scene `177_10_1a`. Without it Riftworld could not be finished.
- A scene without a camera of its own does not stop the game: Arokh flies ahead by himself in the Grotto (`58_grotto_fly_through_1`).
  Engine: `engine/src/cutscene/LiveScenes.ts`.

## Guard, slopes, running (25 Dec 2026)

- [binary 0x1005d990, 0x1005ec90, 0x1005f960] Guard: clip fields 160 (standing) and 161 (crouched), speed 1.5, held after 0.3 s (0.45 s crouched), runs out from second 1.0 when let go.
  Not in the air. Guard + back + jump = flip back; guard + crouch + back = roll back. Jump, crouch and roll end a swing and the guard.
- [binary 0x100826f0, 0x100089c0] Slopes she can stand on: land up to normal y 0.83666 (33 degrees), objects up to 0.7 (45 degrees). Steeper: slide (0x1005b310), 0.7 of the speed kept,
  friction 0.6, jump only from 0.47 and more, deadly after 8 m on more than 62 degrees.
- [binary 0x10069500] Left or right held, alone or with forward or back: the sidestep clip. Forward then 2.83 m/s; sideways the clip's own speed less 1.17 m/s.
- [binary 0x1007a5e0] Swimming: turned and tilted by the look, lean smoothed at 3 per second. The limits of 60 degrees are inferred as limits of the tilt.
- Stairs clips (six): in the class, read nowhere.

## Doors, bodies, armour, voices (25 Dec 2026)

- [binary 0x10065450 case 0x13, 0x100467e0] Hinged doors are pushed by her body; a moving door is left out of that contact. No rule for a door that closes on somebody (reopening is the owner's).
- [binary 0x101148e0, 0x10118100, 0x10087f20] Dead creatures still take blows; at or below "Gib Cutoff" they burst. Whether a lying body stops anybody: not found.
- [binary 0x101148e0, 0x10082db0] "Armor Piercing" (weapon field 0x13, missile field 0x1f) not 0: the victim's armour does not count, on either side.
- [binary 0x10110810, 0x100f6590] Creature sounds: type 0 loops while Rynn is in range; others roll "Sound Probability" every period plus or minus deviation, range plus 2 m.
- [binary 0x1011a530] Extra idles: roll 0.1 x step length. [inferred] about once in ten seconds.
- [binary 0x1006be70] Greeting: more than 31.25 m apart for 180 s in all, then closer than 7.8 m: one roll against Arokh's 60 and Rynn's 45; both = a coin.
- [binary 0x1005ce40] A fall that costs health plays "Hard Landing Sound".
- [binary 0x10093200] A fader object with a model fades that model, without one it covers the screen.
- [data] "Air Replenishment Rate" 50 % per second.

## Way points, sleep, hearing, ground (25 Dec 2026, later)

All in the guide, 4.62 to 4.66, with the addresses. In short:
- [binary 0x1011c6b0, 0x1011d130, 0x10117890] A creature follows chains of way points, one kind for each occasion (idle, seen, fleeing, message, out of reach).
- [binary 0x101169e0, 0x10112560] It hears steps, voices, doors, boulders and explosions, more likely the nearer; it walks or runs there and looks for up to 15 s.
- [binary 0x10119fa0] Asleep it hears but does not see.
- [binary 0x1011afc0] Below its ground it is set onto it. Landing faster than 12 m/s costs 100 health.
## Hanging spiders, nerve, steep ground (25 Dec 2026, night)

All in the guide, 4.69 to 4.71, with the addresses. In short:
- [binary 0x100e5020, 0x100e6030, 0x100e6480, 0x100e6890] A spider whose nearest layer is a ceiling hangs there, lets go when Rynn is inside "Drop Radius", sinks on a thread, strikes while hanging, lands.
- [binary 0x1010f2e0] Low health, or Rynn on Arokh: "Cower %", "Flee %", "Seek Cover %" in one roll; the rest runs too.
- [binary 0x10048640, 0x1010ef90] Only dragon breath makes orcs and trolls run, within 6 m.
- [binary 0x101148e0, 0x101184f0] The last striker becomes the target; "Retaliate" is the chance to stay with it after each blow.
- [binary 0x1011afc0] Ground is never too steep for a creature: it is set onto its layer's height.
## Things in the way, fallen weapons, cover (25 Dec 2026, late night)

All in the guide, 4.72, with the addresses. In short:
- [binary 0x10113390] "Ignore Collisions?" of a way point: on the way there and at it a creature walks through everything and is only held by its layer's height.
- [binary 0x1010ffb0, 0x100fc2c0, 0x10103110] Orcs, trolls, goblins and knights drop their weapon when they lose a limb or die; it falls, sounds and stays.
- [binary 0x10070680] Rynn cannot take weapons with "Player Weapon" 0.
- [binary 0x10113390, 0x1010f8c0] Cover: the first object it bumps into whose box is at least 0.354 of its own body's volume; it goes to the side away from Rynn and cowers.
## Difficulty (25 Dec 2026, corrects "stored, no code reads it" above)

- [binary 0x1013a900] Chosen at New Game: 0x1017a978 = "Easy Scale (%)" 75, 100, or "Hard Scale (%)" 128, as a factor.
- [binary 0x100f32c0, 0x10026700] Creatures and turrets: health x factor. [0x100826f0] Rynn and Arokh: health / factor. Fraction cut off. Navaros unscaled (0x1011db20). Damage and speed do not change.
## Enemy dragons, Arokh alone, throwing, ice (26 Dec 2026)

Corrections: 0x10112560 is the reaction to noises and 0x101131f0 the tempo of walking and running clips; earlier notes of 25 Dec that call them "turning" are wrong.

- [binary 0x100ec150] Enemy dragons (class 0x1E): 0x100ec270 chooses, 0x100efb90 and 0x100f0d90 fly, 0x100ef190 and 0x100ef630 attack, 0x100f09c0 dodges, 0x100eea10 dies. `gameplay/EnemyDragons.ts`.
- [binary 0x1004b650] Arokh without a rider: fights (0x1004cf60), follows within "Follow Human Distance" (0x1004b9c0), bites (0x100494e0). `modes/flight/FlightMode.ts`.
- [binary 0x100f7a20] Giants lift and throw; the search compares squared volumes, 0.0002 to 0.09. `gameplay/Throwing.ts`.
- [binary 0x100b9090, 0x100b9b50, 0x100ba5e0] Frozen creatures burst when struck. `world/Pieces.ts`. Pieces cut by 0x100a0470.
- [binary 0x10099630] Force field: sound and sparks at the point of contact every 0.65 s.
- [binary 0x100657f0] Rynn is pushed out of living things.
- [binary 0x10117c40] Blows by body parts: only the joints in "Dmg Inflicting Chans" hurt, and only where they touch. `gameplay/EnemyAI.ts` (`touches`, `harmless`).
- The way there: guide sections 4.76 to 4.79.
## Rynn's swings and the sound of blades (26 Dec 2026)

- [binary 0x1005d990] Swing by movement: 0x77 standing, 0x7e moving, 0x90/0x91 with a strafe key held (also with forward), 0x7a crouched, 0x76/0x99 in the air. `OnFootMode.swingMotion`.
- [binary 0x100691f0, 0x100de0d0, 0x100de1a0] Seconds at which a blade hurts, once per window. `CombatSystem.STRIKES`.
- [binary 0x100e12d0] "Weapon Speed" (0x18) times the clip's speed.
- [binary 0x100e04d0, 0x1005f6f0] Swoosh when the blade goes live; cry up to 0.1 s later, 50 of 101.
- [binary 0x100df770, 0x100dfb70] Hit sound by the material nearest to the blade, also on ground and walls. `gameplay/HitSounds.ts`.
- [binary 0x1004a630, 0x10051370, 0x1004a7b0] Arokh's landing: clip "Landing" from 4 m over the ground on, sinking for 2.2 s, then "Ready". `FlightMode.startLanding`.
## Trees, and who runs away (26 Dec 2026)

- [binary 0x100046e0, 0x100089c0] Things are tested face by face; trees have no rule of their own. Remake: nobody stands on a tree (owner), `WorldManager.hasNoFooting`.
- [binary 0x1010f070] "Flee Health Limit" makes only orcs and trolls run. Goblins, giants, scavengers, mages, knights and crawlers have the number and never read it. `EnemyAI.wantsToFlee`.
## Water, blows and scenes (26 Dec 2026)

- [binary 0x10022c80, 0x100258b0] "Blended Material" (0x72): two pictures added, one sliding sideways (x 0.931), one along. "Direction of Flow" is not read. `world/FlowingSurfaces.ts`.
- [binary 0x100dee50, 0x100e11e0] Damage of a blow = "Damage Maximum" x the special attack's factor, rounded down. [0x100deac0] The weapon itself meets the bodies, each once a swing. `CombatSystem.traceBlade`.
- Scenes move the level's own objects; everything stays where the scene leaves it. `ScenePlayer.stays`, `Engine.settleArokh`.
- [binary 0x1005a6c0, 0x1005a830, 0x1005b310] Her jump. [0x1007a5e0] Air counts from her head. [0x10048c40] The flame leaves along Arokh's head.
