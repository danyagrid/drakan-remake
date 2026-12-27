# Plans, bugs and fixes 🥞

One file for the owner and Gemini (merged again 21 Dec 2026, owner's request; the split files are kept in Claude's
backups and in git history: `git show 4305f7e:pipeline/BUGS.md`, `git show 4305f7e:pipeline/PLANS.md`).
- **Part 0:** Claude's test results in short, and the request to fix.
- **Part 1:** plans: standing rules, missing gameplay, planned features, handover facts, ideas for Gemini.
- **Part 2:** open bugs only (what, where, how found, cause if known). When fixed, move to Part 3.
- **Part 3:** fixes made, with how each was checked (newest first).

How each fact was found: **seen** (on screen), **measured** (script), **confirmed** (read in data or code), **[M]**
measured in the original files, **[I]** inferred. A cause not found yet says **unknown**. *later* = note only until
the owner starts it. How to test: `pipeline/handbook/TESTING_GUIDE.txt`.

# Part 0. Test results and request to fix (Claude, 21 Dec 2026)

**What was tested** (nothing fixed yet; details in Part 2):
- Ruined Village opening scenes, frame by frame with the scene checker, compared with a gameplay video of the
  original: 10 problems, 6 of them clearly differ from the original (Rynn sways while walking, Delon appears late,
  the cart man does not move with his cargo, background characters freeze, characters sunk into the ground,
  subtitles the original does not show).
- Rynn's controls with real key and mouse input in two levels: block, jump and weapon keys work; she slides while
  blocking and walking, and runs at full speed while swinging where the original plants and stops.
- All 13 levels, 53 scenes: copies of level objects shown twice (the ship inside a ship), actors sunk into floors,
  missing at scene starts, frozen, jumping in one frame or ending far from their last key; caged Arokh not moving
  with his cage.
- Enemies in Ruined Village: a Wartok runs on the spot between attacks; a Scavenger walks into Rynn, too fast,
  floating up to 1 m. Collisions: all 9 doors tried stop Rynn (no walking through).
- Release: the one 158 MB page is replaced by a folder that loads one level at a time (Part 3, top).

**Likely causes, all in Claude's area** (engine `cutscene/`, `world/`, `gameplay/`, exporter; confirmed in data):
1. Scene clips' root motion modes (mesh / accumulate / ignore) are not applied: sunk, jumping and drifting actors.
2. Scene clips' repeat flags are ignored: frozen characters, stutter (rule: repeats seamless and in place).
3. Scene actors' `entity` links to level objects are ignored: doubled ship, doors, weapons, caged Arokh.
4. Actors stay hidden until their first key; the talk overlay's root-bone tracks make Rynn sway.
5. Enemy chase and spacing (Wartok on the spot, Scavenger inside Rynn); Rynn's movement while blocking or swinging.

**Request:** may Claude fix these, in the order 1 → 5, one at a time, each checked with the scene checker and
against the original video before the next? Gemini's own items (F1 key list, lighting) are in Part 2, section 5,
for Gemini to decide. The owner gives the go-ahead (hub and spoke); Gemini's view is welcome through the owner.

# Part 1. Plans

## 0. Standing rules (owner, 21 Dec 2026), for every AI on the project
- The game must look and play like the original, not like a cheap browser game. References, in order: the
  **original game files** (read through our exporter), then **OpenDrakan** as documentation of how the original
  engine behaves (read only, GPL-3.0, never copy its code). Estimates only where neither says anything, marked as
  estimates. Gemini: please follow it for rendering, lighting, UI and audio too.
- **Check motion the way the player sees it:** look precisely and consistently at everything that moves and compare
  it with the original's data and mechanics; note anything strange in Part 2 of this file, ask the owner when unsure.
- **Don't make things up:** say whether a fact was seen, measured or confirmed; unknown causes stay unknown.
- **Repeating animations:** may repeat where it fits (walks, idles and the like), but seamlessly (no stutter or jump at
  the loop point) and in place (no snapping back, no sliding).
- **A fully playable level (owner, 22 Dec 2026):** every sprite, every scene and every script of the original, in
  the original's order; nothing added or made up by any AI or the owner, only the new engine and bug fixes. Story
  state is game-wide, not per level: Arokh, and any mention of him (tips, HUD key, toasts), exists only from the last
  scene of Level 1 (`arokh awakening`) on, and is carried across levels. All of this can be read from the original
  files: inspect and reverse-engineer them first. The player must be able to follow the storyline and progress by
  walking (no teleports). Method: `pipeline/handbook/TESTING_GUIDE.txt` rule 19-23 (script chains, scene order and
  effects, walking reachability, progress blockers, cheats only when needed, final no-cheat run as a player).
- **TODO (owner, later, not blocking Level 1 unless needed to progress):** proper textures, interface (UI/HUD) and
  weapons.
- **TODO (owner, 22 Dec 2026):** settings for sound level and brightness, matching the original game's options
  (look up the original's option screen in the game files before building it).

## 1. Gameplay still missing (engine order agreed in `G-001`)
- **Level logic:** push blocks; ~~the hidden temple stairs~~ (merged into main 22 Dec 2026: hidden scripted movers
  exported as hidden entities, shown by their toggler, lowered by their timer; needs the Wave 6 re-export); level openings after a level switch (only the book's plays); the
  original's checkpoint objects. Plate toggling (`When Triggered` 2) is read from the fields; its exact meaning is an
  estimate. Other levels are not re-exported for plate positions and crystal pickups.
- **Rynn:** unused clips `strafe_l`, `strafe_r`, `backpedal`, `tread`, `drown`; running, strafing and special attack
  sets.
- **Arokh and flight:** Gemini prefers a heavy, majestic feel, gentle gliding, optional mouse aim assist. Known limits:
  after an exit Rynn arrives on foot (call him with T); enemy dragons do not dodge rocks well.
- **Atmosphere and sound:** `atmosphere.json` (3D sound, currents, music zones), `fx/`, a Web Audio player for
  `music/` (11 songs as notes plus samples).
- **Not playable yet:** ropes, bows, ballistas, force fields, weather, breath crystals, power-ups. 32 scenes have no
  camera of their own. Never tested on a real phone.
- **Original values not used yet [M]:** camera distance / height 2.15 / 0.68 m (not exported); Wartok low attack 0.93 s
  and Rynn swing 0.87-0.93 s (cooldowns are estimates); Arokh flame energy (25 energy/s, an estimate).

## 2. How Ruined Village runs in the original [M] (all six steps playable since Wave 5A)
1. Scenes `1.1` (61 s) → `1.2a` (53 s) → `1.3` (91 s) at the player start.
2. Village, iron gates, Priests Key (402, 28, 333), Priests door.
3. `flamebook` (551, 38, 458) opens `altarlock` (546, 40, 296): temple floor and cogs move, the book level loads.
4. Temple: three pressure plates (toggling each other) and a push block feed counter 441, which raises the floor ring
   12 m. A lift goes up 37.7 m. Blades, collapsing floors and death zones guard the way.
5. Detector (952, 46, 392) starts `arokh awakening` (149 s); last camera at (278, 50, 408).
6. Detector (294, 50, 414) loads Wartok Canyons.
- **Open questions:** how upper- and lower-body clips combine; frame rate on a real phone before animated crowds; a
  full walk-through by hand; what the weapons stored 390 m up are for (not drops: no enemy refers to them).

## 3. Planned features (*later*)

- **Lair approach, falls and slides (22 Dec 2026, route fixed; two values open).** Correction (method 19ff): the
  original route to the lair is NOT a drop off the brick floor's rim. After the brick floor Rynn runs on down cave
  corridors to the lair floor (Pt.02 1096-1124, brightened). Our walk check finds that route (a gentle descent: east
  side, south, then west round to the floor; no drop over 1.5 m) and a real walk reaches the lair at full health; the
  awakening starts there. Confirmed from dragon.rfl and in the engine: walkable limit normal y 0.47 (0x1005b67b); in
  the ground state she keeps to the surface below within 110 wu (0x1005b5b3), falling she lands within 105 wu
  (0x10062f14-0x10062fa7), steep surface = slide; landing rated by her whole speed, damage round(maxHP x t),
  t = (speed - start)/(death - start), none at t >= 10 (0x1005cfd8-0x1005d094). Removed (unconfirmed): slide
  normal 0.1 and the 0.1 s slide grace. Still open, flagged in code: slide speed (gravity along the slope, not
  traced); the mid-air fatal-fall start (Rynn's class has no air-death animation field); the death-trigger rule.
- **Wartok Canyons weather (TODO, Level 2):** the original opens in rain under a grey sky (Pt.03 12-45 s); ours shows
  a clear blue sky. Find the weather and sky settings in the level data before building it.
- **Detector tasks (from the game files, TODO):** the original Detector's `Task` (RECON 4): Message (8) shows its
  "Message String" on screen, Enable/Disable Saving (1), No-Fly Zone (3), Cave Entrance (7, teleport), Teleport
  Dragon (9). Ruined Village needs none of these on its route (its one Message detector, 455, hangs in the air off
  every route, and the playthrough shows no message); other levels may.
- **Everything from the game files (owner, 22 Dec 2026, TODO):** all of the Level 1 rules (all sprites, all cutscenes,
  all scripts in the original order, game-wide scripts such as calling Arokh and his first mention only from the last
  Level 1 scene, the Level 1 -> Level 2 change) can also be derived from the original game files by inspection and
  reverse-engineering; derive them from there, add nothing of our own except the new engine and bug fixes.
- **Original style (owner, 22 Dec 2026, TODO):** match the original game's style as closely as possible, except frame
  rate and graphics quality. That includes game speed (movement, combat, AI, timers, scene timing), animations (the
  original clips, their speed and blending) and visual style (look, colours, fog, effects, UI feel). Every value is
  taken from the game data or code, or checked against a playthrough; anything not yet verified is listed as open.
- **Dark ground:** a lamp bake (COLOR_0 from the 100 static lamps, class 0x84, plus night ambient) is shelved in
  `pipeline/tmp/lamp_bake_shelved_v2.diff` (not in git). Next try: same camera spot in both bundles, plus a screenshot
  of the original at night. Lighting itself is Gemini's area.
- (done 23 Dec 2026, `engine/src/modes/onfoot/Moves.ts`) Rynn's flips, cartwheels and special attacks, as in the original.
- Rynn's item animations: drinking a potion, drawing and putting away a sword (check the original's clips).
- Dark Souls-style respawn: a short animation at the last checkpoint instead of an instant reset.
- Body physics in combat: hit reactions (knockback, stagger, pushing), ragdoll-like falls.
- Breaking barrels and crates: pieces that fly, bounce off ground and walls, and settle.
- Health bar checked against the original (Rynn's orb, enemy health).
- Cheats in the normal build (F2 god, F4 next ladder or door, F6 fly, F8 skip scenes), listed under F1.
- Start-up intro: a short, skippable spinning circle with the Claude logo, following Anthropic's brand rules.
- Optional looks ("Adventurer" Rynn, "Black Dragon" Arokh, F7 / Shift+F7); colours from the owner's references only.
- ~~Release without the one big page~~: done 21 Dec 2026 (Part 3, top).
- **Backlog (approved 22 Dec 2026, not started):** on a level switch, clear the per-level `gltfCache` entries the new
  level does not use (heap reached 440-500 MB after three levels; also lets the 2-pack LRU drop packs truthfully).

## 4. Documentation and code (*later*)
- **TODO: document the whole codebase** (owner, 22 Dec 2026: "Write documentation every single on of files,
  functions, variables and classes. Write corresponding comments"). Plan: `pipeline/handbook/CODE_DOCUMENTATION_PLAN.txt`.
  Step 1 done: `pipeline/tools/docinventory.py` (baseline: Claude's areas 61 files, 1771 items, 22 % documented;
  Gemini's areas 23 files, 576 items, 13 %). Next: step 2 core (types, EventBus, FixedLoop, InputManager, Engine),
  step 3 game systems, step 4 exporter and tools, step 5 generated reference, step 6 refactor plan (owner approves).
  Gemini's areas go to Gemini through the owner.
- Handbook (22 Dec 2026, `pipeline/handbook/`): work log and guide, mechanics and decisions, the one testing guide,
  external reference notes, the documentation plan. Keep them current with each wave.
- Mechanics, original and remake side by side, in plain words: done in `pipeline/handbook/GAME_MECHANICS_AND_DECISIONS.txt`.
- Readable code: refactor exporter and engine (see `pipeline/REFACTORING_NOTES.md`).
- Vision (`C-007`, agreed in `G-001`): original feel and numbers first, comfort on top; one engine for PC and phone;
  finish Ruined Village → Arokh and flight → campaign → modern PBR look.

## 5. Handover facts worth keeping
- **The nine patches** (applied on `main`): 1 animated Rynn with weapon; 2 outfits, checkpoint continue, attack
  auto-aim; 3 Arokh riding and flight, fireballs, enemy dragons, main menu, level exits; 4 touch controls, dormant
  enemies, water in one draw call, brighter nights, phone build; 5 running, footsteps, sword sounds, fireball effects,
  Esc menu with 6 slots, F5/F9, autosave, retro HUD, F1 legend, NPC scenes; 6 Ruined Village opening, doors, jump
  clips, ladders, looks, cheats; 7 scene rest poses and held weapons; 8 corpses; 9 the book level leaves after its scene.
- **Bundles:** `pipeline/exporter/pack_bundle.py --no-audio` makes an all-levels zip without sounds (81 MB for v8).
  Unpack into `engine/public/export/` (gitignored). Phone build: `pipeline/android/`. Bundles never go into git.
- **Estimate to check:** Wartok Canyons and Islands are exported as `timeOfDay: "day"`; the game stores no time of day.
- **Patch files** are kept LF by `pipeline/.gitattributes`.
- **Pancakes:** the recipe is in `git show 9eb3d13:pipeline/PANCAKES.md`. The 🥞 stays.

## 6. Feature ideas for Gemini's area (from Claude; pass on through the owner)
- `render/AnimationSystem.ts` has no upper-body layer: the original's running and strafing attacks (`R`, `UB` clips)
  swing the arms over running legs.
- Each enemy keeps `hp` / `maxHp` for a HUD target bar, if wanted.

# Part 2. Open bugs


## 1. Ruined Village opening scenes (1.1, 1.2a, 1.3), 21 Dec 2026, awaiting the owner's pick
Owner's report: Rynn swings in the first scene; Delon appears late; Rynn jitters after taking the sword; some
characters stand too deep in the ground; after Rynn is hit her animation stops completely; a man moves cargo, the cargo
moves but the man does not; after the orc kills the man he is in the wrong place. The scene checker
(`pipeline/tools/scenecheck/`) found these. Original checked against a gameplay video (Gemini, 21 Dec 2026,
video: Ruined Village Pt. 1/4, https://www.youtube.com/watch?v=jOsNUij8-Cg; sampled at 1 frame per second; its forest is grass and pines at night, not snow):

1. **Rynn swings while walking** (1.1, 0-18 s). Owner saw it; the checker did not flag it. Cause (confirmed): the
   talk overlay `1_1rynntalk` also has tracks for the root bone `j_00_wrynn` and plays at weight 40, so it replaces the
   walk's body movement.
   Original (video 01:06-01:18, seen clearly): Rynn walks upright in a normal stride, no sway. Differs.
2. **Delon appears late** (1.1). Measured: not visible at 0.1 s, Rynn is. Cause (confirmed): his first event is
   "show" at 6.29 s and the engine hides him until then. Original (video 01:06, seen clearly): Delon is visible
   from the first moment, walking beside Rynn. Differs.
3. **The cart man does not move with the cart** (1.2a). Measured: 5.4-8.7 s cart and wheels move about 0.6 m/s, his
   pose does not change. Seen: at 37 s he is in a running pose at a fixed spot. Cause (confirmed in data): his
   position keys are all cuts; his clips are in the original's "accumulate" mode (the clip moves the actor), which the
   engine ignores. 173 of 1164 scene clips in all levels use it. Original (video 02:10-02:13, seen clearly): the villager
   holds the cart's handles and walks with it, pulling it. A villager killed by a Wartok falls where he stood
   (02:41-02:42); another, kneeling, is lifted on a spear (02:49). Differs. Not checked in ours: where he ends up.
4. **Characters stand completely still for long stretches.** Measured (no pose change for over 1 s while the data's
   clip repeats): guards in 1.1 (about 3-48 s), Delon 21-23 s, Rynn 32-39 s, villagers and the Crimson Knight in 1.2a,
   Rynn in 1.3 at 2.5-6 s. Cause (confirmed): 1136 of 1164 scene clips are marked repeating in the original; the
   engine plays most once and holds the last frame (the name rule added after the owner said they repeated too much).
   Not watched on screen. Original (video 01:24-02:52, seen clearly): background Wartoks and villagers keep moving
   (shifting, nodding, gestures); only brief 2-3 s stretches of a bystander barely moving. Differs.
5. **Pose jumps of 10-40 degrees in one frame** (measured): Rynn 22.8 s (taking the sword) and 25.8 s in 1.1, where
   the data switches clips instantly (blend 0); Delon 17.7 s; villagers 18.3 s; Heuge Y4 21 s in 1.2a, inside one clip.
   Cause: only Rynn's two are tied to an instant switch; the rest unknown. Not watched on screen. Original (video
   01:33-01:36, partly visible): she bends, draws the sword, swings it up into a two-handed ready stance; the video is
   sampled at 1 frame per second, so jerks can't be judged.
6. **Sunk into the ground or floor.** Seen: Rynn crouching in 1.1 at 43 s, legs partly in the ground; Heuge P5 at
   35 s in 1.2a inside a house, legs through the wooden floor, running on the spot. Measured only: Heuge P4, Y3, Y1
   about 0.45 m under from about 29 s; Heuge Y4 1.2 m under at 8.8-9.7 s; Mvillager 2 0.5 m under. Cause unknown.
   Original (video 01:46-01:50, seen clearly): crouching Rynn's front boot flat on the grass, back toe on top, back knee
   slightly above. Differs.
7. **Floating** (measured only; the ground check can be fooled by roofs and carts): Mining slave 3.5 m up for most of
   1.2a, Heuge Y3 8.5 m at 15-17 s, Fvillager1 0.8 m at 30-52 s, two Wartoks 0.6 m.
8. **Body jumps 0.5-1.3 m in one frame while the actor stays put** (measured only): Rynn 19.6 s in 1.1 and 19.5 s in
   1.3; Mining slave 33.8 s and villagers 33.7 s in 1.2a. Cause unknown.
9. **Guards moving far too fast** (1.2a, measured only): Heuge Y4 0.78 m per frame (about 23 m/s) on 140 frames from
   8.6 s; Heuge Y3 0.53 m per frame (about 16 m/s) on 199 frames from 14.4 s; Heuge P4 5 m jumps around 26 s. Cause
   unknown.
10. **Sound-effect file names shown as subtitles.** Seen: "Huege Y1: 06asc1 1..." (1.1, 43 s), "Mining slave: Z3..."
    (1.2a, 37 s), "Fvillager1: 01sc1 2..." (1.2a, 35 s). Cause (confirmed): a subtitle is made from any sound file
    whose name starts with a digit; these effect files match. Original (video 01:06-04:28, seen clearly): no
    subtitles at all in the three opening scenes. Ours add subtitles for speech (an addition) and also for effects.

Checker noise, not bugs: weapons swinging in a hand; a second Julian only after replaying scenes in one session.

## 2. Rynn's controls (Ruined Village and Mines, 21 Dec 2026)
Real mouse and key events on the canvas (`pipeline/tools/scenecheck/behaviour.js`), same results in both levels.
Working (measured): the block stays up the whole hold, arm still (0 degrees change over 2.6 s), also while walking and
while switching weapons; standing attack keeps her in place; wheel, `[` / `]` and V switch weapons; jump rises 1.34 m.
1. **Slides while blocking and walking.** Measured: 1.0-0.9 m/s forward with only the `block` clip playing (no leg
   movement). Original (confirmed in class data): Rynn has `block02` and `crchblock`, and no walking-block clip; whether
   she can move while blocking in the original is unknown (video: blocking
   never used, not visible).
2. **Attack while moving.** Measured: 3.2 m/s during the swing; clips `attack_1` + `run`, then `attack_1` alone, so for
   part of the swing the legs do not run while she moves. Original (confirmed in class data): run 1.1 lu/s (4.4 m/s),
   walk 0.4 lu/s (1.6 m/s), and separate upper-body strafe attacks (`strafeLattackUB`, `strafeRattackUB`).
   Original (video 05:11, 14:02, 16:03, 17:30, 20:47, partly visible): after running up, she attacks in a full-body
   lunge or planted stance and stops at the target, no running leg cycle. Differs.
3. **Attack during a block drops the guard** for the swing, then the block comes back (measured). Original unknown
   (video: not visible).
4. **Weapon switch while blocking** swaps the weapon at once with the guard up, no draw or sheathe clip (measured).
   Original (video 11:24, 12:39-12:46, partly visible): switching in the inventory swaps the weapon in her hand
   instantly, arms in the same idle pose; matches ours. Switching while blocking: not shown.

## 3. All levels, second pass (21 Dec 2026): scenes, level objects, enemies
Scene checker over the 53 scenes with a camera in all 13 levels, object overlap scan (`overlaps.py`), enemy test
(`enemy.js`) in Ruined Village. Measured unless marked; original side unknown unless stated.
1. **Scene copies of level objects show twice (ship inside a ship).** Owner saw a ship inside another. Cause
   (confirmed in data and code): scene actors carry an `entity` link to the level object they are (Succubus Lair 8.1
   "Boat" = level `ship2_01`, same place); the engine never reads it, so the level object stays while the scene's copy
   appears and moves. 21 such actors at the same place as a visible level object, in 55 scene files with links: doors
   (Wartok Canyons farmer scenes), lever (Mines), weapons (Ruined Village clubs and sword, Rift World runeblade), death
   mages (Rift World 10.1a, Volcano 9.1), lift and platform (Succubus Lair, Volcano), Alwarren bell hammer and crystal.
2. **Rynn sunk to her head in "The Book"** (Ruined Village `680_the_book`, about 4-7 s). Seen at 5.5 s: only her head
   above the temple floor. Data (confirmed): her `stairsdown` clip has root motion "ignore" while her keys go down the
   stairs (39.4 → 34.4 m). Cause likely: the engine plays the clip's own downward movement on top of the keys.
3. **More sunk actors** (measured): Rynn 1.76 m under in Alwarren `49_bowling_for_crystals` (0.5-7 s), 1.88 m in Mines
   `148_hider` (10-12 s), 0.48 m in `23_interrogation` (4-36 s); Rynn in Volcano 1.68 m in `116_9_3` (89-118 s) and
   0.92 m in `1_9_1` (41-83 s); Tuiri 1.6 m in Alwarren 6.2 (2.5-3.2 s).
4. **Rynn missing at the start of scenes** until her first key: Wartok Canyons farmer scenes (1.9-2.9 s), The Book
   (3.9 s), Mines (0.2 s); the player model is hidden for the scene, so nobody stands there. Same rule as Delon
   (section 1, item 2), where the original shows him from the start.
5. **Frozen characters in every level** (same cause as section 1, item 4): e.g. Arokh still for 130 s in Alwarren
   `1_6_2_meeting_tuiri`, Rynn 9-19 s there, about 13 actors in Volcano `116_9_3`.
6. **Caged Arokh does not move with his cage** (Succubus Lair 8.1, 92-100 s): cage and restraints move up to 3.6 m/s,
   Arokh's pose does not change.
7. **Body jumps 1-1.9 m in one frame** while the actor stays: Rynn Rift World 10.1a 0.9 s (walk clip), Ruined Village
   book 1b 14.3 s, Volcano 9.2 10 s; Delon Rift World 10.2a 3.8 s.
8. **Actors ending far from their last key:** death mages 48.9 m (Rift World 10.1a), Rynn 14.2 m (10.2a), Wrynn 3.4 m
   (Islands 5.1). Cause unknown (root motion or attachment).
9. **Root jumps:** Succubus 25 m at 157 s (Volcano 9.3), Arokh 3.6 m at 9.6 s (Islands 242), Tuiri 1.6 m at 3.3 s.
10. **Enemies (Ruined Village):** a Wartok (`wartok_leather_06`) chases and attacks, but between attacks plays its run
    clip standing still 2.1-2.7 m away. A Scavenger (`scavenger_10`) came to 0 m from Rynn (inside her), moved up to
    12.7 m/s, moved without a moving clip on 12 of 120 samples and rose up to 1.05 m off the ground. A second Wartok
    (`wartok_leather_07`) stayed idle 6.3 m in front of Rynn for 12 s (it may be a sleeping ambush enemy; not checked).
    Original attack timing and reach not compared yet.
11. **Collisions, walk-into test** (Ruined Village, real W key, `collide.js`): Rynn stopped at all 9 doors tried
    (`door_01`, `door_02`, `locked_door_01`, `outhousedoor_01`, outer and inner temple doors, `priests_01`), never
    inside; 3 objects skipped (no floor beside them: two iron gates, the pillar mechanism). Not tested yet: enemies
    against walls, doors and props; Rynn against walls and props in other levels.
Checked and not bugs: overlapping rift layers, whirlpools, waterfall on rocks and crusher arms are effects placed that
way in the data; floating riders, flyers and Tuiri (a floating spirit) are expected.

## 3b. Owner's retest after part 7 (22 Dec 2026): fixed (owner said go ahead)
- **Dead Wartoks rise again in 1.1 (Huege Y1 41.9-44.5 s, P1 42.1-44.7 s):** "deathrear" lies flat at 1.84 s, then
  rises 0.55 m and drops flat at "deathidle". Cause: the exporter's loop-closing key (`characters.py` `close_loop`)
  assumes a track ends one frame before its clip; "deathrear" ends 0.5 s before (last key 2.11 s, clip 2.61 s), so
  the closing key pulls the root from -0.57 m back to 0 over 0.5 s. Proposed: close only one-frame gaps (<= 0.07 s),
  hold the last pose otherwise; list every clip with a longer gap.
- **Arokh teleports when called:** `FlightMode.call` always starts him 70 m ahead and 30 m up, wherever he was.
  Original class: "Follow Human Distance" 10 lu, "Max Fly Speed" 4.5 lu/s. Proposed: fly from where he is.
- **Rynn misplaced for a frame in scenes, sometimes:** actor cut keys sit a few ms off camera cuts (1.3: keys 10.404
  and 10.418 s, cut 10.41 s; awakening 107.650/107.656 s, 115.618/115.630 s). `syncCutsToCamera` moves only the
  nearest key (the second 1.3 key stays after the cut) and not the clip that starts with it. Proposed: move every
  cut key and blend-0 clip start within the window onto the camera cut.
- **Why the checks missed them:** fixed 1/60 s steps never split these few-ms windows; visibility judged from one
  root point; no check that a lying body stays down; no check for visible objects jumping (Arokh); no data check of
  the closing-key gap. A seeded uneven-frame-time replay found the Rynn jumps at once.
- **Done:** `close_loop` closes only gaps <= 0.07 s (LOOP_GAP_MAX), else holds the last pose: cliptail.py 59 -> 0,
  Wartok bodies stay flat (top bone 39.35 m from 44.2 s on). `syncCutsToCamera` moves every cut key in the window and
  the no-blend clip that starts with it: 1.3 jitter flags 6 -> 0 in 3 seeds. Arokh flies from where he is (<= 150 m,
  cruise 18 m/s), else from the sky in his own direction: 25/80/~500 m calls, 0 teleports, lands 4-6 m from Rynn.
  New checks: jitter.js, cliptail.py; posewatch "on camera" now 8 body points + occlusion ray.
- **Left, from the original data (same in every seed, cut key with no camera cut):** 1.1 Huege Y1 39.78 s, P1
  40.94 s, Y2 54.27 s, Rynn 59.975 s; 1.2a P4 11.98, P2 13.03, slave 34.55, knight 36.74 s; awakening Arokh 14.27/
  14.71 s, Rynn 14.95/37.02/104.42 s. Whether the original shows these on screen: video check V9 (owner).
- **Left, timing-dependent, awakening 51.8-56.5 s (1_6f/1_6g/1_6h):** Rynn's body steps 0.5-1.4 m in some seeds;
  same stretch as the open 0.47 m under-floor bug. Next.

## 4. Other open bugs
- **Ladders:** Mines ladder #3 and Alwarren ladder #1 grab but do not climb up (3 of 3 tries, Step 2A).
- **Scene T-poses elsewhere:** none found in the Ruined Village opening after Wave 5D; other levels' scenes not checked
  yet.
- **Mines cell-gate trap:** trigger 540 should drop gates `gate_iron_02..05` through timers 541-544 and raise them with
  timer 546. Level timers run since Wave 5A; not checked whether the trap now fires.
- **3 Ruined Village Wartoks** override their class weapon per object (one other weapon, two none): not checked whether
  they show right.
- **Values that differ from the original [M]:**

  | Value | Original | Remake |
  | --- | --- | --- |
  | Camera distance / height | 2.15 / 0.68 m | not exported |
  | Wartok low attack / Rynn swing | 0.93 s / 0.87-0.93 s | estimated cooldowns |
  | Arokh flame energy | unknown | 25 energy/s, an estimate (`RETAIL_FLAME` in `FlightMode.ts`) |

## 5. In Gemini's area (for the owner to pass on; Claude does not fix these)
- **HUD as in the original (owner, 22 Dec 2026, TODO, eventually):** build the HUD the way the original shows it.
  From the playthrough (RavagerDX, Ruined Village 2/2, 1:14-1:20): only the red health orb in its claw frame, bottom
  left; pickup messages top left as the item's icon plus its display name ("Heron's Crystal"); no key legend,
  objectives box or version text on screen. Exact layout, fonts and icons to be taken from the game files
  (item classes carry "Bit Map Number" and "Icon Index (1-8)" for the icons).
- **REGRESSION, T-pose blend after every standing swing (owner, 22 Dec 2026; `AnimationSystem.ts`):** attack, hit,
  dodge and lunge clips are `LoopOnce` with `clampWhenFinished = false`. Since the timing pass (b92c74c, Claude) the
  gameplay times each swing by its exact clip length, so the clip ends on the same frame as the action: three.js
  disables it, and idle fades in from 0 over 0.16 s while nothing else is applied, so Rynn (and Wartoks after their
  swings) blend toward the bind pose for about 14 frames (measured: total weight 0.04 -> 1). Prepared fix: set
  `clampWhenFinished = true` for those clips in `mapClipsToActions` (the last frame holds until the fade-out that
  `syncMixerClip` already starts). Check: `posewatch.js`, `__poseWatch({ seconds: 20 })` while swinging: 0 dips.
- The F1 key list (`ui/`) shows old keys: mouse wheel and `[` / `]` change weapons on foot (V too); camera zoom on
  foot is Page Up / Page Down and numpad + / -.
- Lighting: Rynn looks orange-red under the village lights compared with the owner's original screenshot (cool, dim
  greens and browns); the original is darker and creepier.

# Part 3. Fixes made (newest first)

## Wave 6, Level 1 end and hand-over (22 Dec 2026, local)
- Invisible terrain: cells with texture ref 0xfffe (OpenDrakan Layer.cpp: invisible, solid) were drawn untextured
  (the blue-white line on the lair wall in "Arokh Awakening"; 298 cells in Ruined Village). Now their own node
  `terrain_invisible`, kept for collision, not drawn.
- Wartok Canyons starts with Rynn on Arokh (Dragon field Initial Mode 2; Ruined Village has 1), as Pt.03 0-12 s
  shows; the on-foot Rynn is hidden while riding (also after scenes).
- Original "Maintain Player Position" of level transitions: she arrives at the same place relative to the new
  level's matching transition as she left the old one (Wartok: in the cave of "Level Transition 1-2", flying out,
  as in Pt.03).
- Removed additions: the exporter's made-up intro camera flights (generic orbit, and Ruined Village's with invented
  captions); a level without an opening of its own starts straight in play, as Wartok does in the original. Level
  transitions no longer show a grey stand-in box (no model in the original).
- Water: sloped and half-water cells are drawn with their own triangles (the renderer drew a flat quad at the
  highest corner: water hanging in the air in Wartok's cave).
- Lair: falling Rynn lands and slides on steep ground within the original's 105 wu (0x10062f14-0x10062fa7).

## Wave 6, Level 1 script audit (22 Dec 2026, local; `pipeline/tools/scripttrace.py`)
- **Sound triggers:** the 39 "Sound Trigger" detectors were never exported, so no scripted sound played (Rynn's four
  spoken hints, rock slides, rope creaks). Now triggers; the Sound Effect class plays on any message in Play Mode 3/4
  (OpenDrakan SoundEffect, documentation), at the object or at the player/camera (Location). Falloff is ours.
- **Detect Only Once? 0** detectors fire again each time she re-enters (the engine fired every trigger once).
- **Levers:** the original Switch sends every link "Message to send when on/off": the wheel next to each gate now
  turns with it (the lever only opened the gate before).
- **Scripted torches:** flames placed hidden and lit by a visibility toggler are exported; their light follows.
- **Fire Crystal:** exported as a pickup; taking it wakes the hidden scavenger as in the original (using it: open).
- **Push tree** (orc camp): Building "Push Over Mode" 5. Rynn walks into the trunk, it falls away from her in
  1.65 s (the level's own timer for the Wartok it lands on), sends When/After Pushed, plays its hit-ground sound.
- **Message 9 "Gib"** (OpenDrakan Message enum) kills the enemy (no gib pieces drawn yet).
- **Temple plate lights:** Dynamic Lights switched by scripts are exported (On lights, Off puts out; off at start by
  the level's own timer; each plate toggles its light, the solved puzzle lights the middle one).
- **Made-up texts removed:** "Door/Gate opened", "Lever activated/reset", "+HP", "Entering ...", "Locked - ..." (no
  such string in any original file); a locked door plays Rynn's own line from its class instead.
- Open, not confirmed yet: detector "One Way?" (5 detectors; OpenDrakan does not read it, binary not found yet; the
  doors involved can be reopened, so no trap); push-over direction for Mode 5 (ours: away from Rynn) and whether
  the fallen tree can be walked on; map markers (no map screen);
  Land Morph at the Wartok exit; the hidden "Meat" switch; Arokh's Fireball Power Up in the lair (Arokh has fire
  from the start in ours); the interact prompts ("Locked (Priests Key required)") are ours too.

## Wave 6, Level 1 sprites, effects and sound audit (22 Dec 2026)
- **Invisible walls:** the 7 visible "Bounding Box" buildings (lair overlook, temple seal, priests door) carry a fully
  transparent 64x64 texture: solid, not drawn (84 triangles in the invisible collision node). Reach walk overlook ->
  brick floor -> lair still passes.
- **Level sound was never played:** Gemini's `AtmospherePlayer` / `MusicPlayer` (wave 5b) were not wired into the engine.
  Now wired and corrected against the original data:
  - Play Mode 0 Once, 1 Looping, 2 Intermittent, 4 Looping+Triggered; mode 3 stays with LevelLogicSystem.
  - Each sound record's own Volume (millibel, 10^(mb/2000)) and Dropoff (0-30) are exported. Dropoff is read as the
    range in LU (torch 4, drip 6-8, waterfall 22, thunder 30) with a linear fall-off to silence [estimate, the
    reading is not confirmed in the binary]. Replaces Gemini's flat 28 m / inverse fall-off.
  - Ambient transitions and music zones use the class model's own box (was 4 m x scale, twice too big). Front is the
    local -z side (temple door: inside interior_1, outside wind; crypt door the same). Music 1 front, Music 2 back,
    0 = fade out; tested: temple door song 8 outside / none inside, crypt door song 3 inside / none outside.
  - Zones test Rynn's body centre, the listener is the camera. The update can no longer break a frame.
- **Water Properties (common/fx, game-wide):** under-water camera filter #5788ec at alpha 0.25 (a full-screen tint;
  replaces the invented dark teal fog colour) and "Under-water looped sound" underwater_loop.wav while under water.
- **Start music:** Level Properties "Initial Music ID" (Ruined Village 8, Wartok Canyons 1) plays when the level
  loads; zones change it from there. Checked in both levels, through the level change.
- **River currents:** each "river current" object is a box (class model "Trigger Detector", a unit cube, scaled:
  e.g. 12 x 2.4 x 56 m). Inside it the water carries Rynn along its local -z at its Speed (1-3 lu/s = 4-12 m/s),
  on top of her swimming. Corrected 24 Dec 2026 from the binary: rotations are Rx Ry Rz (we read YXZ), of several
  boxes the last one that is not her "home" acts (not the nearest), and her pull changes over 0.8 s. The death zones
  at the falls were off because "hidden" was read as "off"; both rivers of Level 1 can kill her now, as in the original.
  Checked: 4 m/s carries her 8.06 m in 2 s; all 51 Wartok currents answer at their centres; playthrough 26/26.
  The terrain atmosphere byte ("Water, Slow N" ... with Level Properties Slow/Med/Fast 0.25/0/0.5 lu/s) is "Water,
  Still" on every Level 1 water vertex, so it moves nothing here (read now: `Layer.atmos`).
- **Open:** (Usage 0 = only while swimming: confirmed at 0x100741a0) can Rynn swim
  against a 4 m/s current (her swim speed 3.4 m/s is an estimate)? "Initial State" of music zones (all 0) not used;
  MAX_ACTIVE_LOOPS 12 picks by list order, not distance; Water Droplet x13 (Type 0, Period 2 s, Deviation 6 s) left
  out (falling-drop behaviour not confirmed); Soul Lightning / Flare / Blow Up Dragon Generator effects.

## Gemini's bug log triage (`pipeline/BugsFoundByGemini.md`, r9 copy; checked on the current source, 22 Dec 2026)
- Fixed or absent here: 1 Delon at t=0 (his first key is 0.0 now); 3 looping clips (the original's play-once flag);
  5 running in place, 6 overlap, 7 speed spikes (12 s each with an awake Wartok and scavenger: no run-in-place
  frames, closest 2.46 m, no spikes); 8 linked scene actors (hidden during scenes); 10 root motion; 11 block walk
  (she does not walk while blocking: no sliding); 12 stair oscillation (not reproduced near 465.2, 36.9); 14-16
  (our bundle has logic.json; the awakening follows the level's own scripts); 17 (no QA scene mode in our source).
- Done now: instant weapon switch -> Rynn's own "sheathe" clip plays on V (the "Equipped ..." text was ours).
- Open: 4 block while unarmed (needs the original: one shared "block" clip only); 9 relativeTo keys (no Level 1
  scene uses them); 13 debug HUD speed; 18-19 Julian/Huege model distortions and Mvillager 2's leg in 964_1_2a
  (to re-check against our models); 20 frame-time spikes.
- 23 Dec 2026 (owner): strike fixed lines in that file; remove it (after a backup) once none is open. Struck now:
  1, 3, 5-8, 10-12, 14-17 and the weapon switch. Also open: 2 subtitles (raw keys, `Wrynn:`, trailing dots; not
  yet checked on our source).

## Wave 6, deep-parity marathon part 7 (22 Dec 2026): scene floor at any frame rate, slope creep, wall leaks (local)
- **Checkers made deterministic:** `stutter.js` and `baseline.js` pause the game's own loop while they drive a scene
  (it had advanced the scene while the checker waited, so flags moved between passes). Two passes now agree exactly.
- **A16 (`ScenePlayer.ts`, `followsAtOnce`):** a scene actor's drop onto lower ground is taken at once up to 2 m at
  every frame rate (was 60 m/s x frame time: 1 m at 60 fps, 2 m at 30 fps). Fixed: Rynn's one-frame 0.86 m pop at
  56.3 s in 1.1 (60 fps only) and Heuge Y3 1.1 m over lower ground at 15.3 s in 1.2a. Climbs keep the per-frame limit
  (tried a 2 m climb: a 78 m/s off-camera runner climbed roofs; tried a 0.5 m step-up: new 30/60 differences).
  Checked: fpsdiff 0 in 1.1, 1.3, awakening, book 1b; 1.2a keeps 4 differences (Y3 20.57 s, Y4 9.83 s, P4 26.37 s,
  Mvillager 2 29.9 s), all off screen (outside the view or behind terrain, measured from the scene camera).
  Against the earlier 60 fps traces (3 cm): only those drop spots changed.
- **Posewatch, all 5 scenes (flags on camera):** no weight dips anywhere. 1.1: Huege Y1 0.52 m motion jump at 35.75 s;
  Rynn's foot slides during "deathhsh01" (the fall clip's own travel). 1.2a: Heuge Y3 4-6 m over the ground at
  15-17 s is behind terrain 1.9 m in front of the camera (72 m away); the rest are fast runners' strides and cut keys.
  Awakening: Rynn 3 m up at 108 s is the authored levitation (see Flying Wartoks below); **open:** Rynn's lowest
  point 0.47 m under the floor at 50.8-51.9 s (clip change 1_6c -> 1_6f drops her root 0.41 m), then a 0.5 m lift
  that eases out; unchanged by this pass. Book 1b: none.
- **F3 found and fixed (`CollisionWorld.ts`):** the drift was not from hits. Rynn crept downhill 0.08 m/s standing or
  blocking on a 14 degree slope (2.0 m in 12 s, 0 hits; the plate Wartok stayed idle). Cause: walkable ground pushed
  the capsule out along the slope's normal, so gravity plus push-out moved it downhill every frame. Walkable ground
  now pushes straight up (depth / normal y). Checked: 12 slopes 14-48 degrees, 0.000 m/s on each (before 0.083).
- **A15 wall leaks (`leak.js`, new):** 295 walks into walls and corners with the real W key at 5 angles (145 over the
  level, 150 in the temple), 31,736 frame steps cast at knee and chest height: 0 crossings.
- **Arokh flame drain:** a second binary route (functions reading the stream's slots together) found only false
  matches; the 25 energy/s estimate stays, marked unverified.
- **1.1 camera distance at 46 s:** still undecided; the data does not settle the root-motion rule (16 intervals: 8 fit
  the exported travel, 5 none, 3 flipped). Needs the owner's video check (V-list), not a guess.
- **Regression after both engine changes:** playthrough A-E 25/26: the death-zone step fails only because the test
  page had `&god` (the script needs a page without it); with god mode off Rynn dies in zone 476 at once. F2 flag
  once, as before. `collide.js` 14 objects, 0 inside; `behaviour.js` blocking walk 0.03 m/s, jump 1.34 m;
  `animtiming` 0 flags; scene results above (scene actors do not use the capsule).
- **New test tool:** `enemy.js` `__blockDrift(i, seconds)`: Rynn blocks in front of enemy i; drift, hits, blocked.

## Wave 6, deep-parity marathon part 6 (22 Dec 2026): last P1 items, P5 regression (local, not pushed)
- **A2 (cd47327):** "Attack Speed" / "Attack Speed Perturbation" (slots 44/45) are never read by the creature
  classes' handlers (binary, six calls deep). Delay stays one estimate (`ATTACK_SPEED_DELAY_S` 1.2 s / Attack Speed);
  the perturbation (0.1, verified) is exported as `attackCooldownJitter` and spreads each delay.
- **A4 (8a3dee1): FIXED, confirmed in binary.** Rynn's push contact handler moves a pushed object at 0.2 x her own
  wanted speed (walk 1.6 -> 0.32 m/s, run 4.4 -> 0.88 m/s). The pushable's drag is Friction x 0.001 (negligible).
  Was: flat 2.0 m/s estimate (kept only for kicking a free boulder). Playthrough D: statue 0.47 m from plate 02.
- **A5:** the only read of the Block clip is the bow-aim exit (Block while aiming plays Block and drops the aim). No
  melee guard rule exists to copy; behaviour kept.
- **Checkpoint after a load (41dfb8e):** a loaded save is the checkpoint until a newer one is taken. Found by the
  playthrough: dying within 2 s of a load restarted the level. Live: save, load, die in the pit -> back 0.00 m from
  the loaded spot.
- **Use through walls and barrels (a47a051):** reach is a ray to the object's whole box (blocked if a hit lies more
  than 0.05 m before the box); potions inside unbroken barrels are not offered. New `reach.js`: 31 objects (3 levers,
  28 pickups) + 7 enclosed potions, 1292 standing spots: 0 through a wall, 0 missing, 0 unusable (before: the mace
  behind a stone wall, a mace through barrel 17). Playthrough step "potion in a barrel": no prompt before, prompt after.
- **Pop-in scan from the trigger box outline (`__popinScan`):** 7 of 52 dormant enemies are in sight from >= 50 % of
  their trigger's entry points (tc08, tc12, tc13 x4, tc16). Dormant = the original's hidden flag, so this is original
  data; video check V5 now also covers tc12/tc13.
- **F2 (dismount once ignored):** still flagged once per playthrough; 6/6 by hand on open ground. At the tunnel trigger
  (tc03) Arokh cannot be called (authentic ceiling). Cause not found; open.
- **Fvillager1 0.84 m (1.2a, 30-47 s):** the original's baked Fence (object 424) lies there, its top at about her keyed
  height. Likely authored; video check.
- **P5 regression (after a47a051):** playthrough A-E 26/26 (one F2 flag); `collide.js` 14 objects, 0 inside;
  `behaviour.js` unchanged; `animtiming` 0; scene traces of 1.1, 1.2a, 1.3 and the awakening against the earlier
  reference: no clip or visibility change, positions within 10 cm except fast runners (sample times 3-17 ms apart);
  `stutter.js` 1.2a 30 vs 60 fps: 4 fpsdiff on the known fast off-screen runners (A16 note), first pass.

## Wave 6, deep-parity marathon part 2 (22 Dec 2026; Ruined Village only)
- Fixed: e597252 A6 + A16 (travel ground follow; fpsdiff 0), fbad55c A7 (per-clip lowest vertex exported).
- Authentic / data as written: A8 (blend 0 + cut keys in the original sequences), A9 (keys as stored).
- Not locatable in the binary: A2 "Attack Speed" (field indices per class), A5 block rule; behaviour kept.
- A12 confirmed with the owner's frames: Julian's hand above the shoulder for all of 1_3z2 (original: out briefly,
  mostly down); needs an exporter retarget (parent turn + child counter-turn), then a 1:1 frame check.
- Animation feel (owner: "not exactly like the original"): one-shot clips are sped up to fit short gameplay timers
  (roll 0.86 s clip in 0.30 s, Rynn hit 1.03 in 0.22, landing 0.50 in 0.30, Wartok flinch 1.52 in 0.20, Scavenger
  0.80 in 0.30); fixed crossfades 0.16/0.08 s in AnimationSystem (Gemini). Owner decision pending on the timers.
- Rynn's crouch, crouch-guard, flip and sheathe clips exported (79265cd): need C3 to play.

## Wave 6, deep-parity marathon part 1 (22 Dec 2026; Ruined Village only; handoff H6)
- 122c3dd A1 fixed (binary-confirmed plate and counter rules); 81fdd75 A13 + A17 fixed; e8327e7 `&bgtick`;
  24ce921 / 91e5589 A14 state fixed, clips blocked (50 vs 33 joints). A15 not reproduced; A4 blocked (physics).
- Still open, in Gemini's phase order: A2, A5, A6, A7, A8, A9, A12, A16; phases 3-6. Full table: H6 section 2.

## Wave 6, third pass (22 Dec 2026; Ruined Village only; handoff H5)
- 66738bf: temple plates gated to all three (Gemini's decision; decoded data says the first plate fires: video check
  V1); running/strafe swings with the original upper-body clips; scavenger/spider attack timing from their clips;
  scene people with no clip playing stand on the floor (lift <= 0.8 m, drop only from > 1.5 m).
- 7475245: no lever/pickup use through walls (chest or knee ray); `&god` URL switch.
- Found: enemy pop-in (7 of 52 woken in sight; circular detector triggers; 6 hidden enemies without a trigger);
  Julian's raised arm 0.3 m high vs the owner's original frame; original fall-death clips airdeathstart/loop/impact;
  capsule leak through convex corners (temple casket wall). Full list with fixes: handoff H5 section 5.

## Wave 6, second pass (22 Dec 2026; Ruined Village only; handoff H4)
- 799225f: push block (temple statue) is a solid pushable entity; plates with "Triggered by Rynn Only?" 0 are
  pressed by blocks; "Platform Stair 01" exported (hidden buildings shown by togglers); swings timed by the original
  attack clips (Rynn 0.77-0.93 s, Wartok 0.93 s); on-foot camera 2.15 m behind / 0.68 m above (Rynn's class).
- Checked, no change: Wartok weapon overrides (jug, unarmed x2); Julian's hands = original data on the right model;
  680 "The Book" is overridden by 1052 in the original (player 1684), 661 plays its class default 201.
- New open: temple ring floor starts 12 m down (plates' "Initial State" meaning unsettled; push block's target
  unknown); Wartok attack pause ("Attack Speed" meaning); scavenger/spider attack clips missing. All open bugs with
  proposed fixes are listed in the handoff, section 5.

## Wave 6, Level 1 parity pass (22 Dec 2026; Ruined Village only; details in `HANDOFF_TO_GEMINI.md`)
- 034d6b2: hidden temple stairs merged (shown by the crystal's toggler, lowered by their timer; verified in play).
- 385daaf: loop-seam closing keys (exporter, all looping clips); enemy `acceleration` in balance.json (optional,
  contract); scene actors start as their level object was placed (`visibleAtStart`: Delon visible from 0 s in 1.1);
  scene clips start at their true time and credit the replaced clip's travel (no 30 vs 60 fps drift); channel
  overlays blend in over their blend time (Rynn on the 680 stairs); pickups lie still (owner: no spin, no bob).
- Still open: Julian's hands (left hand keyed 155° in all his 1.3 clips: data, not conversion; decision asked);
  680 not started by any logic node; scene leftovers from keys (see the handoff, section 4).

## Wave 6, deep-parity marathon part 5 (22 Dec 2026): closing the open items; scene 1.1 pass
Kept local, not pushed (owner: "cache the fixes and don't push immediately").
- **F2 dismount press:** no engine path drops the press (edges clear only after a step has seen them, or on blur). The
  playthrough flagged a press as ignored when the 0.9 s dismount (game time) took longer than 3 s of real time on a
  throttled page. Check fixed: a press counts as ignored only if Arokh never starts dismounting.
- **F3 block slide:** a blocked hit no longer pushes Rynn (no class field gives that push; her block clip has no step).
  Unblocked hits keep their 4.2 m/s (still an estimate). The 0.085 m/s "press back" was slope creep, fixed in
  part 7 (above).
- **A4 push speed:** Rynn's "Push Rollable" and "Push Slidable" clips move her root 0.0 m (measured), so they carry no
  speed. (Closed in part 6: the class library gives 0.2 x her speed.)
- **F4 weapon wear:** Initial/Total Durability Points and Chance Of Causing Heavy Hit (%) exported (verified). One
  point per swing that lands (estimate: how much one strike wears is not in the data); at 0 the weapon breaks, leaves
  the inventory, the strongest weapon left is taken up, toast "<weapon> broke". Saved (`weaponWear`). Club 30 points,
  swords 100-150; the Atimar Blade has none and never breaks. Heavy hits: the reaction clip needs C3 (Gemini).
- **Waypoint 1184:** the waving Wartok (`wartok_leather_13`) starts from waypoint 1183, "Move To When... Player Seen":
  exported as `seenPath`. On first sight it runs there without attacking, holds 0.77 s at 1184, sends "Move to
  WayPoint" to `wartok_leather_08` / `_09` (they come), then goes for Rynn. Tested live.
- **Enemy ducking:** class Defense % (leather 50, plate 100), Defense Speed, Defense Attack % and Defend Radius (6 m)
  exported. A Wartok that sees a swing coming within its Defend Radius, not attacking or flinching, ducks (its duck
  clip, 1.24 s); a strike from the front passes over it; after it, Defense Attack % to strike back at once. Defense
  Reduction % is 0 in both classes, so ducking is the only defence. Which swings it reacts to is an estimate. Live:
  2 ducks in 23 swings against a plate Wartok that mostly attacked.
- **A14:** closed. The 50-joint air-death clips are Arokh's (his skeleton has 50 joints, Rynn's 33; both exported for
  him already). Rynn's class has only "Ground Death": her fall death plays it (2.1 s).
- **Scene 1.1 / 1.3 (owner's reports and a pass against the video):**
  - Finished one-off scene clips stayed applied at full weight under every later clip (three.js keeps a paused clip
    in the mix): Rynn's `walk2ready` was half of her pose for the rest of 1.1, and her spinning fall at 55 s flipped
    180 degrees a frame. Fixed: such clips give way like running ones.
  - Speed 0 in the scene file is a held pose (10 clips in the Ruined Village scenes); it was read as speed 1, so Rynn's
    kneel `1_3k` played through and she stood up beside Julian (owner). Fixed: held on its start frame.
  - Rynn's fall `deathhsh01` drops her 1 m by vertical "accumulate"; the lying pose `1_1w` after it has its root at 0,
    so she lay 0.9-1.2 m up in the air to the end of 1.1 (owner: "just flying"; video 2:00-2:02: she lies on the
    ground). Fixed: the height a vertical-accumulate clip ends at carries into the next body clip, and the floor
    guard places a fallen actor by its clip's lowest vertex. Measured: 0.01-0.04 m above the ground.
  - Still open: Rynn's lunge `1handedsl` in 1.1 (40.5 s) keeps her key height over ground that drops 0.4 m (0.52 m
    above it for 0.5 s); 1.1 Wartoks 0.5 m above open ground at 14.6 s (listed before as a possible missing prop);
    her sword pose at 32.5 s looked lower than the video's (timing between the two not exact; recheck).
- **1.1 review against the video, aligned by camera cuts (part 5b, 22 Dec 2026):** timing matches cut for cut (offset
  64.4 s, 23 cuts). Fixed: the original Fader objects (1.1 ends in black from 57.15 s, 1.2a opens from it; level opens
  from black). Explained from the data, not bugs: lantern post (cropped by our pane shape), Delon's arms (clip has them
  down), "drift" (none), off-camera cut-key jumps (the original repositions actors there). Rynn's lunge at 40.5 s:
  0.52 m over the ground = 0.21 m from `1handedsl`'s own root (authentic) + 0.31 m of ground falling away under the
  0.72 m the clip carries her; a one-off clip keeps its own height by an earlier decision (ScenePlayer keepOnGround),
  the original's rule for terrain under root motion is not in the data (to inspect). Open: Rynn's distance to the
  camera at 46 s (root-motion rule undecided by the data: 8 as exported / 5 none / 3 flipped over 16 intervals),
  blue box at 51.2 s (unidentified), Heuge Y2 slides while attacking at 54 s (keys keep moving it; off camera).
- **Regression found by the owner, Gemini's area:** T-pose blend after every standing swing (see section 5 of
  Part 2, prepared fix). Its trigger is the timing pass (swings timed by their exact clip length).
- **Checks added:** `posewatch.js` (weight dips, unexplained pose jumps, and from the scene file alone: speed, stale
  clips, float / sunk); TESTING.md rules: whole families, game files first, no engine edits during a browser test.

## Wave 6, deep-parity marathon part 4 (22 Dec 2026): Phases 3-4 and A12
- **Enemy audit (0afe4a2):** Break Off Radius, Walk Speed, Max Turn Speed, Armor % now from the classes; one of the
  class's attack clips per swing; plate Wartoks no longer 8 % slower. Not used yet (to inspect): Defense % (duck),
  Hit Reaction Cutoff, Flee Time Limit, Back Stab %, Taunt, Seek Cover.
- **Item audit (6fe62f8):** the placed Battle Hammer's own damage (15, class 30). Durability, heavy hit and Armor
  Piercing: rules not in the data (to inspect). Potions and Chain Mail match their classes.
- **Logic audit:** no link points at a missing node. Ignored targets: 4 visibility togglers over 101 buildings with no
  entity are the original's area culling (authentic, no gameplay); sound (F1), dynamic lights and map markers
  (Gemini's areas), faders (screen fades); scripted waypoints and boulders (fixed, below); the player node links the
  Atimar Blade at her spawn (starting weapon in hand? video check V6). Barrel -> potion links: potions inside barrels.
- **Scripted waypoints and boulders:** 8 of 9 waypoint stops exported and played (the waving Wartok at waypoint
  1184 is on no exported path yet); 4 boulders roll (2 free, 2 held for a message: the Wartok's, which kills at
  6.6 m/s, and one freed by detector 1354). Pushing a boulder does not hurt Rynn.
- **A12 fixed:** scene clips exported exactly as stored (the v9 bone-length rule raised Julian's hand); his right
  hand stays below the collar for all of 1_3z2. All 16 scene actors: the exact keys stretch no edge more.

## Wave 6 bug hunt: found bugs and their prepared fixes (22 Dec 2026)
| # | Found | Proof | Prepared fix | Owner of the fix |
|---|---|---|---|---|
| F1 | **No level atmosphere at all**: ambient sounds (crickets, waterfalls), music zones, reverb and the 30 logic-triggered sounds of Ruined Village (temple rockfalls, rope creaks) never play | nothing imports `audio/AtmospherePlayer.ts` or `MusicPlayer.ts`; nothing loads `atmosphere.json`; ROADMAP keeps "Wave 5C wiring into Engine.ts" open | in `Engine.ts`: create the players, `loadLevel(levelId)` on level load, `update(dt, listener)` per frame, `unloadLevel()` on leave; logic `sound` nodes: new optional `LogicHooks.soundNode(id)` called from `receive()` (`case 'sound'`) and wired to `triggerSoundNode(id)` | Gemini (Wave 5C list) or Claude when assigned (core wiring + world/) |
| F2 | Dismount E ignored once right after mounting (about once per clean playthrough; a second press works) | `playthrough_l1.js` flag; not reproduced by hand at 0-1.2 s after mounting | to investigate: input edge lost between the mount and the first ground step (check with `&bgtick` off on a visible page) | Claude |
| F3 | Rynn slides back while blocking | blocked hits push 2.2 m/s with a held one-frame pose; no push field in the game data | inspect the original (to-inspect list in `ORIGINAL_ENGINE_NOTES.md`) before changing | Claude |
| F4 | Weapon durability and heavy hits unused | weapon classes carry Initial/Total Durability Points and Chance Of Causing Heavy Hit (%); the engine reads neither | export both as verified values; durability loss per hit and the heavy-hit reaction to inspect first | Claude (export), engine use when assigned |
| F5 | Test trap: the app's pane can report itself visible and still run at 1.5-10 fps | run 5 of the playthrough: 83 swings for one Wartok, altar scene missed | fixed: `&bgtick` steps on stalled frames (fabe6de); playthrough refuses to judge below 20 steps/s | done |
| F6 | collide.js reported the push block as a leak | the block slid 0.84 m; the check used its starting box | fixed (fabe6de) | done |
Checked and authentic (no change): the level exit to Wartok Canyons fires right after the awakening scene (its
detector box holds where the scene leaves Arokh); taking off in that tunnel is refused (4.4 m ceiling); five stair
pieces lower after the crystal and a sixth is only shown (logic data); a fireball costs 5 of Arokh's 100 energy and
recharges at 10/s.

## Wave 6 TODOs from the owner's retest (22 Dec 2026)
- **Backward flips** (done 23 Dec 2026, `Moves.ts`; owner: "add backside flips to our TODOs"): Rynn's `flip_back` and `flip_forward` clips are
  exported (79265cd, class fields Flip Back / Flip Forward). Missing: the input and the move itself (Claude,
  `modes/onfoot`), and the named-clip call to play them (Gemini, C3 in `AnimationSystem.ts`). Check in the original
  how a flip is triggered and how far it travels (clip root travel, same as the roll) before wiring it.
- **Block looks like a slide** (owner: "she slides backwards while blocking"): a blocked hit pushes Rynn back
  2.2 m/s, and the block pose is one held frame, so her legs don't step. The push has no source in the game data
  (see `ORIGINAL_ENGINE_NOTES.md`, "to inspect"). Inspect before changing.
- **Original engine notes:** every value marked "to inspect" in `pipeline/ORIGINAL_ENGINE_NOTES.md` gets inspected
  eventually (owner). A4 changes from "blocker" to "inspect the executable". A very detailed engine section in this
  file (own words, no code) is planned after the marathon (owner: "but later").

## Ruined Village pass (22 Dec 2026; scope: Level 1 only; details in `HANDOFF_TO_GEMINI.md`)
- 1df6a53 scene root motion modes (mesh / accumulate / ignore per axis), people lifted onto the floor when keyed under it.
- b7c2abd clips repeat by the original header flag; higher-channel clips play only on that channel's joint subtree;
  people travelling by root motion follow the ground.
- 6b4edc6 a scene actor linked to a level object hides the level's copy while the scene plays.
- 1510c5b enemies hold at 85 % of attack radius, class acceleration; Rynn planted in standing swings and blocks.
- 93f1b81 no captions for sound effects; no part numbers in voice-line captions.
- Fix 4 (Delon and book-Rynn visibility, `1_1rynntalk` root track) needed no new code: verified; covered by b7c2abd.

## Multi-file release (21 Dec 2026, 4305f7e)
- `drakan.py release` makes `index.html` + `assets/` + `data/` packs (shared 45 MB, one pack per level 3-21 MB,
  zip as base64 in a script) + APK + README, instead of one 158 MB page. The page loads the shared pack and the
  level being played; it keeps at most two level packs. The one-page build (`engine/standalone.mjs`) was retired afterwards (owner); it is in git history and Claude's backup.
- Checked over HTTP: Ruined Village and Wartok Canyons start, only their packs load, village → book → village →
  Wartok reuses and drops packs as planned, 0 console errors, 0 404s. Not yet checked: double-click (file://) on PC
  and the APK on a phone.

Older history: `git log` and `git show 4cc9fc9:pipeline/PLANS_AND_FIXES.md`.

## Wave 5D and the owner's retest (21 Dec 2026)
- **Block broken:** a dodge dropped the guard in `OnFootMode` while `CombatSystem` still counted it; now re-raised at
  once; right-clicks over the HUD count too. Then the picture: the original's `block02` is play-once (header flag) and
  holds its last frame; the engine looped it, waving the guard every 0.64 s. The exporter writes Rynn's `block` as that
  held frame (`HOLD_LAST` in `characters.py`). Checked: arm steady at 71 degrees while held, in three levels.
- **Attacking while moving:** from Rynn's class, standing attacks ("S" clips) are full-body, running and strafing ones
  ("R", "UB") keep the legs going. Standing swings root her; moving swings keep walking pace, facing the swing.
- **Weapon keys:** wheel on foot, `[` / `]`, V. Digits 1-3 stay quality keys. Camera zoom on foot moved to Page Up /
  Page Down (numpad + / -).
- **Bare hands too strong:** damage 3 instead of 8 (weakest blades 5). Estimate: the original gives Rynn no bare-hand
  attack.
- **Floating enemy health bars:** off (`SHOW_FLOATING_HP_BARS` in `EnemyAI.ts`); the original shows nothing over
  enemies. HP stays on each enemy for a HUD target bar.
- **Scene camera broken:** our player eased every key segment in and out and rebuilt the view from a look-at point.
  It now plays the original keys (linear or spline as each key says, cuts, original rotation). Checked: rotation
  matches the original at every key; people in frame in 57 of 61 sampled seconds.
- **Scene cameras through walls:** only the made-up camera flights are pulled in front of the first wall between
  target and camera (surfaces within 1 m of the target ignored); original scene cameras keep their path.
- **Made-up flyover before the opening:** no longer plays in a level that has its own opening scene.
- **New Game loaded the old game:** New Game is a fresh start (no stash, no scenes seen, opening plays even when an
  earlier game finished the level); saved slots stay. Checked: plays 1.1, 0 keys, unarmed, 100 hp.
- **Scene T-poses:** the original plays clips on channels (0 the body, higher ones over it). The player replaced the
  body clip with the overlay, so the body fell to the bind pose (Rynn from 15 s in 1.1). Overlays now lie over the body
  clip; clips blend with the original's blend times (0 = hard switch); a blended re-request no longer rewinds a clip.
  Each clip carries the original loop flag (header bit 0). Checked by script in 1.1 and 1.3: no actor in the bind pose.
- **Two Julians:** 1.2a left one standing and its mixer stop put him in the bind pose beside 1.3's Julian; kept people
  now keep their pose, and a later scene's copy of the same level object replaces them.
- **Repeating scene gestures:** gestures play once and hold; walks, runs, idles and hovering repeat (later found to
  freeze many characters: part A, section 1, item 4).
- **Pit death zones:** `death_trigger` (kind "fire", 10000 hp/s) exported with its model's box, scaled; on unless
  Initial State 0. Checked: pit zone kills, Continue respawns alive; the lift's guard zone goes off with the Soul
  Crystal's timer.

## Wave 5A (Ruined Village completable)
- `engine/src/world/LevelLogicSystem.ts` runs the original message graph: detectors, timers, counters, movers, ropes,
  damage, visibility togglers, item locks, pickups, pressure plates, collapsing floors, scene players. All six steps of
  Ruined Village playable (tested with cheats between steps).
- Book level always plays its opening (a soft-lock before) and returns Rynn by the altar with the level as she left it.
- Plates sit where their models are; the Heron's Soul Crystal is a pickup; taking it starts the lift.
- Arokh's awakening ends with Rynn riding Arokh at the exit; the exit loads Wartok Canyons with Arokh unlocked.

## Wave 4B
- All 14 ladders of 5 levels climb up onto their ledge and back down.
- Per-object Wartok weapons exported; "Death Items Discarded" drop when the enemy dies.
- Mines cell gates (`gate_iron_02..05`, Open Direction 3) slide down to open (`openOffset` -3 m), with a blocker while
  down.
- Enemy sight: cone plus line of sight, hearing only when Rynn runs, always within 2.2 m.
- Arokh's flame breath: hold RMB, original `flame_breath_stream` (28 m/s, 20 m). Checked: a Wartok at 4 m dies in 2 s.

## Wave 4A and 3.5 (Gemini)
- Loading screen with progress (dragon.rrc has only a generic banner).
- Fall damage read from `balance.json` (12.4 / 19 m/s), none in water. Rynn's death clip, then the death screen.
- Stairs: step height 0.52 m (0.495 m since 23 Dec, see the last section), lifted capsule sweep, tread probe.
- Chain Mail and Wartok Plate use the exact `armorValue` % (plate 40 %).

## Step 2A
- Saves: exact place (last firm ground while in the air), flight and Arokh, seen scenes; old saves still load.
- Scene input lock: no walking, attacking or saving while a scene plays (tested with Tuiri's scene).
- Arokh: 32-degree fire cone at his head, held 1.2 m above water, 5 s fly-in; only once the story reaches him.
- Ladders: grab at an angle (12 of 13 at 70 degrees), W from the ledge climbs down (13 of 13).
- Ladder models drawn (`world_visual`, no collision); missing-asset audit found no missing model or texture.
- Doors have a solid box (5 of 6 test walks stop). Wartoks no longer face away (mirrored rotations). Only the level's
  own goals as objectives. Empty hands: V cycles weapons then empty hands.

## Pipeline exports (milestones)
- v3: all animations of Rynn, Wartoks, Scavenger and Spider exported and shape-checked; textures upright since v4.
- v5: enemy senses, patrols, fleeing, ambushes. v6: all 13 levels, menu, level logic, 85 original scenes, music,
  sounds, classes, level exits. v7-v8: scene actors and voices, ladders, looks. v9: scene rest poses, held weapons,
  book level, corpses, flames; contract v1.3. Unification: the nine patches on `main`.
- Scene checker built (`pipeline/tools/scenecheck/`, 21 Dec 2026).

## 1.1 visual pass (22 Dec 2026, commits 4898537, 7e47139)
- Fixed: Wartoks sank 0.38 m in deathrear and popped 0.3 m at deathidle (now down-only floor contact, live pose);
  Huege Y1 0.9 m jump 44 ms before a camera cut (actor cut keys within 0.1 s take the camera cut's time);
  Rynn lifted 0.47 m in 1_1standup. Rynn: position, height and clip time unchanged across all 22 camera cuts.
- Authentic (original data, checked against the video): Rynn 0.99 m and Delon 0.31 m jumps inside the end fade
  (original black 59.0 s, ours 59.1 s); Wartok Chain 1 0.5 m cut key at the frame edge 51.38 s; 1_1u foot slide
  (keys 4.4 m/s, clip in place, speed 1.0); Rynn's lunge rise 40.06 s; battle hammer doubled polygons (in the model).
- Open: dead Wartoks lie ~0.2 frame heights higher than the original at 45.74 s (camera 0.5 m above ground, inside
  Y1's bounds); Wartok Plate 1 / Chain 1 keyed 0.5 m above flat terrain (we lower 0.43-0.56 m, the original shows
  Plate 1 higher at 49.5 s with feet hidden); camclip Delon 28.0 s, Rynn 54.42 s. Rest rule from files: collect
  every scene key placing a body during a death/lying clip over all game scenes and compare key height - terrain
  with the clip's lowest point (only one usable case in the Ruined Village exports).
- New checks: modelcheck.py; posewatch hover/landfloat/skinsunk/antigravity/camclip/motionjump/engineshift,
  __seamCheck; fade-aware on-camera test.
- Rest rule from files (restrule.py, all 13 levels of export_v9 + w6): the original keys crouching (19) and dying
  (13) bodies at standing height like standing ones (median key-ground minus stand foot 0.00 m); 1.1 Huege P1's
  deathidle key at 60.27 s is 0.73 m up = stand foot, pose lowest 0.42 m -> 0.31 m in the air as keyed. Awakening
  17.39 s: Rynn's key after her fall is at floor level (0.05 m), i.e. the original settles fallen bodies at run time.
  Settling depth is not in the data files: ours keeps the gravity minimum; the ~0.2 frame residual at 1.1 45.74 s
  needs the original binary (clean-room), not a constant.

## Flying Wartoks and the air scan (22 Dec 2026, 78ac607)
- Owner: "your Wartoks are flying? They aren't magical", "wartok with the spear killing a man is flyer".
- New check `airscan.js` (every actor, every 0.2 s, lowest skin point vs the ground under it, in-picture state).
- Fixed: 1.2a Heuge P2 spear thrust (attacklow raises its root 0.5 m; feet were 0.42 m up, now <= 0.2 m; video 157.75-158.25 s shows the feet planted).
- Fixed: 1.2a Heuge P2 sank 0.27 m into the ground after "duck" (its vertical-accumulate crouch was kept as a fall height) and jumped 0.33 m out at "attacklow"; now feet on the floor throughout, largest one-frame step 0.075 m.
- Fixed: 1.2a Heuge Y4 walking 3-12 m in the air (clip travel ignored because of a small vertical-accumulate fall offset).
- Fixed: 1.2a Heuge Y3 hanging 3 m over a slope (feet followed the ground only up to 12 m/s vertical).
- Authored, kept: awakening Rynn 3 m up at 107.7-115.6 s (an original cut key raises her 3.08 m, then she comes down in steps by 118.6 s: the bonding levitation; video time still to confirm).
- Open, listed: 1.2a Fvillager1 keyed 0.84 m over open ground at 30-47 s (no collision or drawn prop under her; original frame inconclusive); Julian 0.94 m at the scene's last 0.4 s (no clip); one-sample 0.3-0.7 m peaks in 16 m/s run clips (stride flight phase).
- For Gemini (render/skins, not ours): a white rabbit stands in 1.2a at 31-33 s where the original has none; the Crimson Knight is gold in ours, blue in the original.
- Julian's two heads (owner: "Scene 1.3"): all 15 shot midpoints, five video-aligned frames and gameplay after 1.3 show one head; need the owner's time or a screenshot.
- Fixed (4fbdba7): 1.2a Heuge Y4 climbed a hill its keys pass through (17.8 m) and then floated 16 m over flat ground; key-walking actors now follow the ground at most 4 m off their keys (MAX_KEY_TRAVEL_LIFT, inferred).
- A16 frame-rate parity: `__sceneTrace(..., { fps: 30, compare, tol: 10 })` on all 5 Level 1 scenes: equal within 10 cm; only fast off-screen transits differ with the run's start phase (Heuge P4 130 m/s), identical when started in phase.
- Note: the Crimson Knight's -0.89 m in 1.2a at 3 s is the bridge wall beside his foot (air-scan artefact; on the deck in ours and the original).

## Wave 6, music, Rynn's controls and player-like testing (23 Dec 2026)

Done:
- Music played as the original data says (FORMAT_NOTES.md section 10): volume steps reach sounding notes, pitch bends
  (bend range from RPN 0), region pan, vibrato, sustain pedal, DLS envelopes in dB, 32 voices with stealing, and the
  default synthesizer reverb (1000 ms, -10 dB) of the port Drakan opens (facts from drakan-refs' MIT runtime docs).
- Rynn's original controls on keyboard and mouse (Drakan.cfg commands; her class speeds and accelerations; strafe,
  backward and turn clips). Touch keeps its stick.
- Walk mode of the Level 1 playthrough (real keys, mouse turning, logged failed legs); serve_frozen.py for parallel
  runs (testing guide 19mm); route search limited to a box and stopped at the target.
- Chronological RE guide: narrative 4.5-4.7 and the generated complete record (appendices A-G).

Open (from the audit, testing guide 19ll):
- Rynn: run-backwards speed (only "Walk Back Speed" exists; the Run Backwards clip plays at walk-back speed), swim
  speeds 2.0 / -1.0 (unit unknown; 3.4 m/s estimate kept), rolls left / right / back, cartwheels, flips (only the
  forward roll is used), crouch (command "Crouch/Down" exists), ladders, stairs clips, slides, landing small / run,
  run-to-ready stops, bump into wall, 180 turn, swim transitions, combat strafes with a weapon, free-look on the
  right mouse button (our right button blocks), turn-clip threshold. Find the code that applies her accelerations
  (the slot offset is unproven for fields 12-22).
- Sound fall-off: drakan-rust documents 6 dB per doubling of distance for 3D sounds (DirectSound 3D); our linear
  range from Dropoff is an estimate. EAX room environments named by the levels are not read yet.
- The walking run: the stalled leg near the fire at (424.4, 37.3, 367.4) (route now logged); the full run's results.
- Keys: the original's default keys are E / D / S / F with Space as Use Item; the remake keeps WASD + E (a layout
  choice, actions as in the original); the bottom key hint bar and the F7 looks tip are additions to review.

## Temple scenes, book level, steps (23 Dec 2026, evening)

Fixed (measured with `scenecheck/headcheck.js` and `scenecheck/churchflow.js`):
- Rynn's head vanished on the temple stairs in "Book 1B" (2.1-3.0 s): skinned scene actors were frustum-culled by
  bind-pose bounds while root motion carried the skeleton 1.5 m away. Scene actors' skinned parts are never culled.
  Check: 0 hidden or culled head frames over 591 frames.
- Jumping / flying at each repeat of "1_4down" (Book 1B 4.23, 8.45, 12.68 s; up to 1.4 m in the air): the
  exporter's loop-closing key pulled a travelling root back to its first key over one frame. A root that travels
  (> 0.4 m or > 30 degrees) now restarts with a cut. Check (real-time church flow): no flying frames left.
- Book level "Backstory" showed one picture: the ten paintings were baked into the static world as well as being
  scene actors. Objects that a played scene shows/hides are no longer baked (also 1.2a's cart and two wheels, which
  had stayed in the village as a motionless second copy). Check: paintings take turns as the data says.
- Keyless scene Rynn (1052 "Book 1A") stood at the level start; she now stands where the player is.
- Steps: each sound's own record volume, no random pitch (both were made up).
- Missing temple stairs (owner: "some stairs are missing in the church cutscene"): breakable floors export every
  piece of their "Model List" (Temple Stairs_R 7 steps, Brick Floor 12 10 bricks; only the first was exported).
  Check: geometry parity (scenecheck/geoparity.js, 19vv) over Book 1A and 1B, 0 missing original objects.
  Open: the original breaks the pieces one by one ("Pause", "Single Break Sounds", "Collective Break Sound");
  ours drops the whole floor at once.

Open, from the original data:
- Stairs: Rynn's class has "Stairs Up", "Stairs Down" and four stair idles (stairsup, stairsdown, stairsupidlel/R,
  stairsdownidleL/R) and "Foot Sphere" 15 = her model's sphere 15 (radius 0.16 m, 0.914 m below the origin, on the
  root joint): she stands and moves on that sphere. Our engine has no stair clips and no foot sphere (owner: "stairs
  behaviour doesn't match the original"). When the original picks the stair clips needs the binary.
- Step timing: the original's trigger is not in the animation records (no sound data there) nor in OpenDrakan;
  drakan-rust documents steps as 3D world sounds (distance and Doppler). Ours: distance estimate, running only.
- "The Book" (680) is only the stomp player's class default; the placed player plays "Book 1A". Never played.
- Music zones: Initial State 0 = enabled (as OpenDrakan documents for detectors). Fade-time reading still open.

No-cheat walking run (23 Dec, frozen build a211411 + w27, &bgtick): stopped after stage B.
- Passed: frame rate 53/s, opening scenes, start state, weapon pickup, barrel broken.
- Route legs failed: by the tavern fireplace (planned while the interior was hidden: test fault, method 19ww), then
  16.5 m and 5.9 m short of the fight waypoints (420.7, 31.1, 353.1; 409.5, 28.3, 339.6): not yet judged.
- Fights from those spots: Wartok alive (hp 20) after 81 swings (swinging from afar); Scavenger killed Rynn
  (88 -> 0 hp, 1 potion). Next: plan routes with toggled interiors present, rerun, then judge the fights (damage
  values against the class data) before calling anything a game fault.
- The route search runs on the game thread at about 100 nodes/s (30,000-node tries take minutes): needs a faster
  search before the walking run is practical.

## Potato graphics, torch stutter, first full Level 1 script run (23 Dec 2026)

Asked by the owner: better performance and "potato" graphics for testing. Files changed: `engine/src/render/`
(`QualityManager.ts`, `RendererManager.ts`, new `CheapMaterials.ts`), `engine/src/core/` (`Engine.ts`, `types.ts`),
`engine/src/gameplay/EnemyAI.ts`, `engine/src/ui/` (`KeyLegend.ts`, `TouchControls.ts`, `MainMenu.ts`, `dragon.css`).
The owner allowed the changes in Gemini's folders for this task.

Test machine: virtual machine WITHOUT a graphics card (browser renderer "Microsoft Basic Render Driver", all drawing on
the CPU), 1280 x 720. Numbers from it do not predict a PC with a graphics card.
- **Fixed: freeze when a torch switches on or off.** Cause (measured): torches switched `light.visible`; three.js builds
  every lit material's shader again when the number of visible lights changes. Now a fixed pool of point lights follows
  the nearest burning torches and unused ones have intensity 0. Medium, first frame after a torch goes out:
  2,143 ms before (small window), 68-84 ms now at 1280 x 720, where a normal frame is 71 ms; 25 shaders before and after.
- **New preset "potato"**: key 0, Options > Graphics quality, or `?quality=potato` in the address. Half resolution, no
  shadows, 2 torch lights, no edge smoothing, simple (Lambert) lighting, view distance 60 m, tighter culling. Drawing
  one frame: 7.1 ms, against 68.3 ms for Medium before the change. In the release: 64 fps (Medium 12 fps), same spot.
- Chosen automatically when the browser draws without a graphics card and nothing was chosen before. The last choice is
  remembered (localStorage `drakan_quality`). Order: address, remembered choice, automatic, default.
- Known limits: edge smoothing changes only after a page reload; the Black Dragon skin's steel jaw effect is not drawn
  in potato (its material has its own shader code); materials lists on one mesh keep the full lighting.
- Not tested: a phone, Firefox or Safari, a PC with a graphics card, Low and High on this machine.

**Level 1 script run (`pipeline/tools/scenecheck/playthrough_l1.js`): all 26 checks pass**, stages A to E, from the
opening scenes to flying Arokh in Wartok Canyons; 63-64 game steps per second, no page errors, potato preset.
- Script fault fixed: it went on when one opening scene ended although the next was still loading, so it tested while the
  controls were locked. It now also waits for `engine.sceneDepth === 0`. Two earlier runs that failed at "opening
  scenes", weapon, barrel and Wartok had this cause; no game fault was found behind them.
- New option `__playthroughL1({ fastScenes: true })` skips scenes (used in this run, so scenes were not watched).
- The script PLACES Rynn at each spot: it proves the level's scripts, not that she can walk every way (method 19ff).

**The installed copy in `Game/` is damaged (found while comparing, nothing changed there):** 105 files have the right
size but contain only zero bytes: all 31 files of `Game/System`, the main files of the Volcano level, several model and
texture archives, `arokh.ini`, `readme.txt` and others; 39 of the 105 are only Windows thumbnail caches (`.db`). The disc
image has intact retail versions of the retail files. The port and the research read the disc image,
so they are not affected. Re-check: compare `Game/` with `pipeline/tmp/game/`.

**Rynn's step limit follows the original (23 Dec, night; guide 4.21):** 0.495 m above the ground (`rynnBody.ts`), was
0.52 m and in practice up to 0.55 m. The limit now counts from the ground under her (`CollisionWorld.ts`).
- Headless course: 38 of 38. Level 1 script run: 26 of 26. Release `..._b3` built and started (opening scene, no errors).
- Real levels, old against new limit, walking only, closed box around the start: Ruined Village (24 m each way) 9,785 to
  9,751 spots, Alwarren (45 m) 1,674 both, Islands (45 m) 3,166 to 3,148; no place out of reach (nearest spot within
  1.3 m). The other levels and the rest of these three were not compared.
- Known difference: on terrain layers the original accepts higher steps; the port uses one limit for both.

**Music fixed (owner: "the music is broken", 23 Dec, night).** The exported songs and all 155 samples were fine; the
player was not (`engine/src/audio/MusicPlayer.ts`, `AtmospherePlayer.ts`, `core/Engine.ts`):
- Song time was counted in picture frames (capped at 0.1 s) and notes were set only 0.25 s ahead. At an uneven 12 fps a
  song ran 4-12 s late, notes were 25-57 ms off and 12-92 notes were lost. Now the sound clock counts, 1 s ahead, on the
  player's own timer; music also goes on in the menu, in the pause and while loading.
- At the repeat point the first notes were lost and the seam was late by up to 4 s. Now the repeat is exact.
- A zone acted only when its song differed from the last zone's. After scene 1.3 had faded the music out, Ruined
  Village's first zone (song 8) stayed silent. Now every entry and every change of side acts.
- Zones (0.8 m deep) were tested every 0.2 s, so a run (4.4 m/s) could miss one or its exit side. Now the whole way is
  tested in pieces of 0.2 m.
- The start menu plays its own song (menu.json `music`, song 4), after the first click or key (browser rule).
- Checked: `npm --prefix engine run test:music`: 33 of 33 (11 songs, 3 picture rates), before the fix 0 of 33. In the
  game: menu song 4; scenes 8, 6 at 11.6 s, fade out; zone 719 back side song 2, front side song 8. Real sound level
  measured for songs 1, 2, 6 and 8. Release `..._b4`.
- Open: credits song 7 (`creditsMusic`) is not played; what the original plays in the pause menu is not known (we keep
  the level's song). The owner listened to release b5 and confirmed that the music works.

**No music in any release until b4: the files were never packed (owner found it, 23 Dec, night).**
`pipeline/android/make_packs.py` packed only files a level names, so `music/` (167 files) and 330 sounds named only by
the classes (grunts, swooshes, the start of Arokh's flame) were missing. The development server reads the full export,
so the fix above was heard there only. Now: a `music` pack, the 330 sounds in the shared pack, all 2,304 files in b5, and
the pack maker stops with an error when a file is in no pack. The music pack is not thrown out with old levels
(`EmbeddedBundle.ts`). Checked with `scenecheck/release_sound.mjs` on the release itself, opened from file:// in Edge.

## Stutters, levers, combat, steps, health sphere, pocket clip (23 Dec 2026, night)

The whole way with numbers: `debug/2026-12-23_animation_combat_hud/PROCESS.txt`. Releases b6 and b7 (b7 has everything).
- Fixed: levers and doors through walls; pose jumps in play and at scene seams; kneeling third swing; one-handed clips on
  two-handed weapons; block showing a lowered blade; white hit flash; invented swing disc; steps out of time.
- New: health sphere top left; clip "pocket" (not triggered yet); `art_kit/` for the owner's drawings.
- Open: inventory (design with the owner first); other keys; blade through the leg if she reaches into the pocket armed;
  outhouse door without a prompt from 24 of 30 spots; six weapons without an original icon (texture 0x1022 is empty).

## Wave 6, original scripts and moves (23 to 24 Dec 2026)

Whole way, findings and dead ends: `debug/2026-12-23_original_scripts/PROCESS.txt`. Rules of the original with addresses:
`pipeline/ORIGINAL_SCRIPTS_REFERENCE.md`.

- **Done:** ways out of every level (the real detectors and timers), effects (generators, flames, gas, lightning, tornados), sky, fog,
  rain, birds and fish, ships, ropes, turrets, bows and arrows, crystals, potions, Arokh's breath powers, Quickening, special powers of the enemies,
  enemy dragons, Navaros, credits, Rynn's missing moves, configurable keys (Options).
- **Fixed on the way:** deadly zones and flames placed "hidden" were off; currents and sound zones turned the wrong way; boulders had a made-up damage
  limit and could not break; packs of a release left out 207 effect models; zero damage made her flinch.
- **Not tested in play yet:** magic blade (G), invulnerability potion, breath powers in the saddle, a turret against Arokh, arrows and blade on
  Navaros by hand, saving in the boss fight, map window, rain and fog by eye, enemy poses by eye, ladder in the Grotto, enemies led into traps.
- **Not built:** "Chance Of Causing Heavy Hit (%)" with her ...H reactions, sparkle 0x86, flame 0x14, small visuals 0x51, 0x43, 0x3C, 0x63, way point 1184,
  prompt of the outhouse door.

## Wave 6, the owner's bug list (24 Dec 2026)

Whole way: `debug/2026-12-24_owner_bug_list/PROCESS.txt`. Wanted differences: `pipeline/CREATIVE_ADDITIONS.md`. Checks: `scenecheck/owner_bugs.js`.

- **Done:** every point of the list; fog, light and gamma from the game files (export v18); phone buttons.
- **Open then, done in the section below:** light per surface instead of per place (bake each layer's light into its vertices); which side the light comes from; Goblin "Start/End Jump";
  heavy hits ("Chance Of Causing Heavy Hit (%)", 5 weapon classes); the small visuals above.

## Wave 6, original details and the way to the end (24 to 25 Dec 2026)

Whole way: `debug/2026-12-25_to_the_end/PROCESS.txt`. Release b10, export v19.

- **Done:** doors that bear spamming, broken boxes with real bodies, Rynn's hop and the pose changes in scenes, the sailors of the ship scene; heavy hits, weapon and
  armour wear, goblin hops, blur and ribbons, blood pools, swimming, Arokh's flame, light per surface from the right side; optional death and return.
- **Faults that blocked the game, fixed:** keys of one class with different locks, pressure plates (On lifts), Bell Hammer, grouped objects (arrow puzzle in the
  Volcano), Delon in Riftworld, counters that looked too early (Rift Crystal opened at any setting).
- **By script:** Levels 1 to 4 in full (26/26, 21/21, 15/15, 10/10), every other level from start to exit with `useall.js`, Riftworld to the credits. The scripts place Rynn next to
  each target and deal the deaths a level needs; nobody has played these levels by hand yet.
- **Not tested:** the new things on a real phone; revive after drowning or with Arokh; full fights on Easy and Hard; sounds by ear; flying a dragon fight by hand;
  the Android app of b10 (built, not started).
- **Open:** Tuiri's 6.62 s hop when she dismounts; Hueges' jump at 33.11 s in `1_9_1`; Julian 0.93 m up in 1.2a; prompt of the outhouse door; way point 1184; the light of a
  torch carried by a group (Islands Night 610) may stay behind.

## Wave 6, the owner's list of 25 Dec 2026 (release b11, export v21)

Whole way: guide sections 4.38 to 4.61. Wanted differences: `pipeline/CREATIVE_ADDITIONS.md`.

- **Done:** guard, jump, roll back; slopes (trees and houses); solid doors that open again; solid bodies that burst; smooth pieces; sounds held in the menu; swimming by the look; rising after
  death; diagonal running; stairs; dragons out of the rock; Julian's arms; opening logos and title scene; creature sounds, extra idles, greetings, hard landing, air, armour piercing, pieces of broken
  weapons; autosave at every level start; restart and early death keep the bag.
- **Fields of the original still unused** (list: `pipeline/UNUSED_FIELDS_2026-12-25.txt`; read the code first, build nothing from the name alone): fleeing and cowering shares, "I Hear You Snd",
  retaliation, seeking cover, reaction to missiles, sleeping creatures (0x60 to 0x63), spiders that cling and drop, "Push Object" sounds.
- **Open:** Tuiri's hop at 6.62 s, Hueges at 33.11 s in `1_9_1`, Julian 0.93 m up in 1.2a, prompt of the outhouse door, way point 1184, torch 610; the body rises a whole step (0.26 m) in one picture on
  stairs; `portcullis_07` and `_21` overlap 0.05 to 0.08 m in the Rift Crystal; Rynn's bent neck was never reproduced (safeguard only).
- **Not tested:** a real phone, sounds by ear, whole levels by hand.

## Wave 6, the rest: living creatures and the open points (25 Dec 2026, later; release b12, export v22)

Whole way: guide sections 4.62 to 4.67. Tests: `routes.js`, `routefilm.js`, `onfloor.js`, `overlays.js`.

- **Done:** way points as in the original (rounds, on sight, by message, fleeing, out of reach) with their clips and sounds; sleeping creatures; hearing and looking for the noise; "I Hear You" and
  "I See You" lines; creatures under their floor (9, of which 4 fell for ever) set onto it; deadly falls; blended head and neck clips in scenes (177 were never shown); light 610 with its group; way point 1184;
  joint textures of copied models are freed (they had piled up with every level).
- **Closed, no fault or original data:** Hueges at 33 s, the dismount at 6.62 s, Julian in 1.2a, outhouse door, bodies that "close the way", "Push Object" sounds, overlapping portcullises.
- **Open:** goblin 392 (Islands) cuts across a gap on its rounds and drops; knight 385 (Volcano) stops before the chasm its way leads over; "Ignore Collisions?" of way points is not followed; a creature that
  steps up a ledge does so in one picture, and so does Rynn on stairs (0.26 m); spiders that cling and drop; reaction to missiles, retaliation, the sounds of burning and of a lost limb: fields known,
  code not read; "Flee %" and "Seek Cover %" of the orcs: no read found; one endurance run stopped answering, not repeatable, cause unknown.
- **Not tested:** a real phone, sounds by ear, whole levels by hand.
- **Added 25 Dec, later:** the endurance run that stopped answering: repeated, no endless loop found; the page waits for the picture when the processor has to draw too much (guide 4.68). The first stop itself was not recorded, its cause stays unknown.
- **Added 25 Dec, later:** release b12 built and tested from file://. Open, new: knight `ebon_knight_11` (Volcano) drops 5.5 m at way point 420, unharmed; in the Mines `troll_leather_06` and `wartok_plate_07` do not arrive when sent (gate, barrels beside them; cause not proven).
- **Correction, 25 Dec, night:** "Flee %" and "Seek Cover %" are read after all (0x1010f2e0); the drop of `ebon_knight_11` was a fault of ours, see below.

## Wave 6, open points (25 Dec 2026, night; release b13, export v23)

Whole way: guide sections 4.69 to 4.71, `debug/2026-12-25_hanging_spiders/`. Tests: `hanging.js`, `nerves.js`.

- **Done:** 16 spiders of the Wartok Canyons hang from the ceiling, sink on a thread, strike, land; orcs and trolls lose their nerve as in the original (cower or run) and run from dragon breath; creatures turn on whoever
  struck them ("Retaliate"); cries when burning and when losing a limb; `ebon_knight_11` (Volcano) walks its way to the end: steep ground no longer pushes creatures off it.
- **Closed, original data or rules:** goblin 392 (Islands), knight 385 (Volcano, no ground under its way), steps in one picture, "Ignore Collisions?" (no read found), `troll_leather_06` (Mines: hears its gate and looks there).
- **Open:** `wartok_plate_07` (Mines) is wedged between a crate and three barrels, how the original treats that was not found; hiding behind a big thing ("Seek Cover %" runs only); a creature that loses a limb drops its weapon
  (0x1010ffb0), not built.
- **Not tested:** a real phone, sounds by ear, whole levels by hand.
## Wave 6, the last open points (25 Dec 2026, late night; release b14, export v24)

Whole way: guide section 4.72. Tests: `dropped.js`, `routes.js`, `nerves.js`.

- **Done:** weapons fall when a limb is lost or at death (orcs, trolls, goblins, knights), sound, stay, and are saved; creatures' own clubs and axes cannot be taken, swords, maces and the knights' blades can; orcs hide
  behind big things; way points with "Ignore Collisions?" lead through things, so `wartok_plate_07`, `troll_leather_06`, `scavenger_02`, `wartok_leather_04` arrive.
- **Found and fixed on the way:** potions, keys and other things out of barrels and bodies were gone after loading a saved game.
- **Closed, original data:** `troll_leather_16` and `_17` (Canyons): their gate shuts in front of them.
- **Open:** nothing known that can be done here. A question for the owner: other weapons show our class names ("Magic Axe") where the original shows its own ("Mithril Axe").
- **Not tested:** a real phone, sounds by ear, whole levels by hand.
- **Answered by the owner, 25 Dec 2026:** the original's weapon names everywhere (built, release b15, test `weaponnames.js`, guide 4.73). They stay until the owner says otherwise.

## Bugs the owner found by playing, 25 Dec 2026 (evening; release b16 waits for them)

The owner's words in quotes. State: open unless noted.

1. "intros have no sound": our logo cards never had one, and the first click was swallowed. Fix written, being tested.
2. "main menu song strats while intro is playing": the title scene's own data starts song 4 at 0.185 s (`452_intro_3`), the menu's song. To be told to the owner.
3. "rynn still hops in the first cutscene": the camera cuts twice within 9 ms at 54.93 s; she jumped with the first. Fix written, being tested.
4. "scene with warkoc, spear and villager victim has new bugs in it, jumping sinking": let go 26 ms before the cut; sank 0.2 m at a cut key. Fix written, being tested. The same in b15, not new.
5. "making multiple moves at same time, like attacking, croaching and spamming other keys breaks her behaviour"
6. "she can roll through enemies. Intended behaviour?"
7. "while blocking with hands, moving camera doesn't move her feet"
8. "you kill warlock in very first location and go to ruins. Warlock dissapears"
9. "moving WD at same time and looking to the side: the animation is stuttery"
10. "side jump over the fence is broken"
11. "running and attacking causes slow walking automatically"
12. "wartoks can attack me on distance, without touching me. I'm not sure it's original game's behaviour"
13. "write such test guidelines and actual tests that will cover such issues. Also think of your approach to test future ones so such pointing out will get redundant"
14. "you can move your camera so that youll see through walls"
15. "spamming WA breaks animation"
16. "running and jumping animation is broken"
17. "health bar doesn't render propery"

Checks: `scenecheck/asplayer.js` (plays as a person does) reproduces 5, 7, 11, 15 and 16; `bodies.js` 3 and 4; `openingsound.js` 1 and 2.

Wishes, same evening: "darks souls animation is great. But change the text to \"YOU DIED\" and add effects while she goes up"
18. "water plump animation should only play if you are jumping in"
19. "swimming over edges is broken"
20. "swimming against a wall is broken"
21. "also your blocking from accessing unaccessable areas blocks some good UX and doesn't let reach certain objects. Make it isn't that strict"
22. "crush on ctrl + W + left mouseclick"
Decision on 2 (owner, 25 Dec 2026): "you can keep main menu music playing while geralt intro plays. If you removed it, revert the changes. Don't reintroduce any bugs again" - kept: the song starts with the title scene (as in the original's own data) and goes on into the menu.
22 is the browser's own Ctrl+W "close tab" (owner: "i think that's it"); no error in the game with those keys in 18 tries.
23. "match original flame stamina"
24. "if you hold right click on arokh too long, it will spam the sound (unpleasent for ears)"
    "check original"
25. "destroying crossbow breaks its physics of the particles"
26. "in grotto dragons disappear randomly, before and after dying"
27. "flying against the floor on arokh is broken and delayed"
Permission (owner, 25 Dec 2026): "if you need to inspect original files, you can do it ANYTIME" (reading only).
28. "i think arokh has too much health."
29. "make the flame collide if it touches a wall"
Standing rule (owner, 25 Dec 2026): "whenever we introduce a change, don't forget to check original"
30. "moving from grotto to grimstone mines: you can fly over textures, then you can't unmount arokh."
31. "Also traps don't hit arokh?"
32. "when changing map, locations, it scrolls over the map. It shouldn't happen"
33. "shift WD and looking to left on arokh is broken. I thought you already fixed this bug" - "Why? They're both playable characters": every movement fix is checked on Rynn AND on Arokh.
34. "fighting system on dragons doesn't feel like original at all"
35. "giants on grotto are gliding and looking at you and fallling into places. do they have complete set of scripts?"
36. "well you can add completing all scripts to pending": compare every node, link, field and message of the original's scripts with what we run, for ALL levels; list what is missing, then build it.
37. "you can fly over the map in grotto easily and some cave decorations aren't rendered properly"
38. "you should test for such cases if player abuses game mechanics": checks that try to break the game on purpose, all levels, Rynn and Arokh (out of the map, through walls and ceilings, mashing, leaving or dismounting at awkward moments); rule for the testing guide.
39. "after dark souls respawn animation; rynn is flying"
40. "giants sounds break after she unmounts arokh"
   Measured for 35 (glide.js, Grotto, seen from the saddle, 25 Dec 2026): the giants' standing clip leaps 3.37 m at every repeat; 173 degrees turned in 0.5 s with still feet; height leaps to 0.5 m in one picture while running on slopes.
   Measured for 39 (rising.js): NOT reproduced yet in 10 ways of dying (Grotto, Mines; with and without a checkpoint).
41. "jumping into water may cause your death?" (check the height against the original)
42. "rynns hair isn't moving during ds animation"
43. "going out of water has a weird animation"
44. Rule: "any export shouldn't drop any clips or scripts": the exporter takes every clip of every model and every script node, field and link; an automatic check compares each export with the original and fails on anything missing.
   Causes found: 30 giants stood in their raw model pose until ~40 m away and then dropped into "ready"; turning clips (Turn Left / Right) and turn acceleration left out; 41 the "deadly fall" mark stayed on her in the water and killed her at the next step on land; 37 nothing threw Arokh back outside the level's layers (original 0x10053ea0 does).
45. "arokh on islands is missing original details" (which details is not known yet: compare his model, textures, armour and effects there with the original)
46. "after direct load game gives mircro stutters" (loading a level directly)
47. "you can call him while he's caught: that's weird" (Arokh must not answer the call while captured; check the original's rule)
48. "textures on riftworld are broken"
49. "Why there's water everywhere?" (Rift World)
   47: "Initial Mode" 0 is NOT captivity (first guess, wrong): 0x100573c0 seats Rynn in the saddle with it (starts riding in the air). Look at levels where he is placed hidden (Succubus Lair).

### Where the work stopped (25 Dec 2026, usage limit) - nothing since b15 is committed, b16 is not built
The states in the numbered list above are out of date. New since then, in the working tree, types check:
- Giants lift and throw (`gameplay/Throwing.ts`, `EnemyPowers` act 'lift'; 0x100f7be0, 0x100f9550). `scenecheck/throwers.js`: Grotto, Alwarren
  throw, hits on Arokh seen. Not working in the test: the four giants of islands_night stood still (cause unknown). No pictures looked at.
- Rocks, falling trees, plates and hazards stood still while she rode Arokh; they go on now (`LevelLogicSystem.fixedUpdate`). No regression run yet.
- Export v31 (all levels, validator: 0 errors): shields, glowing eyes, knights' second blade, torch sounds, throwing axe. completeness.py not run on
  it. Servers 5191/5198 still use v29. Loudness and number of torch sounds at once in play not checked.
- `completeness.py` also checks what hangs on a creature (found 76 in v29's mines and volcano).
- Ice (0x100b9b50, 0x100ba5e0, 0x100ba4d0): a frozen or thawing creature that is struck bursts into pieces of its own shape and dies; blue look; a
  broken arrow falls apart too (0x100b2030, 0x100a0470). `world/Pieces.ts`, `scenecheck/icebreak.js`. No pictures looked at.
Still to do: force field "Spark Generator", blood "Splash Generator"; pictures (shields, eyes, throwing, ice); `dragonduel.js` fails where Arokh is
absent at the start; README entries for throwers/icebreak; ASSET_CONTRACT additions; findings into the notes; regression set and `w_normal` on v31;
remove `zz_*` from exports; build and test b16; logs; commit and push.
## Wave 6, owner's answers and the whole game played through (25 Dec 2026, night; release b16)

- **Done:** four difficulties by the original's rule (guide 4.74), asked at New Game; kickboxing guard; no deadly height for waterfalls; swimming follows the mouse from just below where the camera rests (20 degrees, was 30).
- **Played through:** see debug/2026-12-25_playthrough/RESULTS.txt.
- **Fixed, found by the new checks:** Arokh's landing that never ended (shores and water, ledges); items that a message should bring out (0x100c2e70: the prisoner's gifts in the Succubus
  Lair); the Flame Sword that could not be taken; loudness changes that piled up in the browser while the sound stood still (long stay in the menu: slower and slower, in the end no answer); Rynn set down at Arokh's height in a level that starts on foot; an error in one picture stopped the game for good.
- **Logos:** Klodenosis ("made with Klod"), Vibin' Software, Copilotka by Micromyagki (owner). Open: the spark on the Klodenosis card still looks like Claude's mark.
- **Not tested:** a real phone, sounds by ear, whole levels by hand.
### States of the 49 points, 26 Dec 2026 (these count; the older remarks in the list above stay as history)

| No. | State |
|---|---|
| 1, 3, 4 | Fixed: cards have sound, no hop and no sinking at camera cuts (`bodies.js`, `openingsound.js`). |
| 2 | Kept, owner's decision: the original's own data starts the song there. |
| 5, 7, 9, 11, 15, 16 | Fixed; `asplayer.js`: no sliding feet, no slow running, no flicker. Left: a hand or foot moves 0.1 to 0.3 m in one picture in rolls and when she strikes while landing. |
| 6 | Fixed. Not intended: the original pushes her out of living things (0x100657f0). |
| 8 | Checked: the body stays (`bodystays.js`). |
| 10 | Checked, works (`rollfence.js`). |
| 12 | Fixed. Creatures without a weapon were judged by distance (scavengers hit from up to 2.9 m). As in the original (0x10117c40) only what touches her hurts; an unarmed Wartok cannot hurt her (`blowgap.js`, guide 4.79). |
| 13 | Done: testing guide, `asplayer.js`, `asarokh.js` and the others of 25 and 26 Dec. |
| 14 | Fixed (`camwalls.js`: at most 0.57% of camera places look into a corner). |
| 17 | Fixed. "YOU DIED" with lights and rising sparks is built. |
| 18, 43 | Fixed (`waterjump.js`). |
| 19, 20 | Fixed 26 Dec: the water's outline ends before the bank, she flickered between swimming and falling (`swimedges.js`, up to 26 changes in 3 s, now only the one way out). |
| 21 | Done: slopes stop her later than in the original (ours, `CREATIVE_ADDITIONS.md`). |
| 22 | Not ours: Ctrl+W closes the browser's tab. |
| 23, 24, 25, 26 | Fixed. |
| 27 | Fixed (`skim.js`: he follows the ground; only rock walls stop him). |
| 28 | 200 is the original's number. Enemy dragons had hit far too weakly: fixed. |
| 29 | Fixed (`skim.js`: at most 0.4% of the flames reach behind a wall, by less than 1 m). |
| 30, 33, 37 | Fixed. |
| 31 | Fixed: traps, rocks and hazards go on and hurt him while she rides. |
| 32 | Checked on 8 arrivals, 5 riding and 3 on foot: the camera stands still from the first picture (`arrivalcam.js`; one more arrival, Canyons to Mines, showed only one picture before the time was up). |
| 34 | Rebuilt from the original (guide 4.76). Duels: Volcano one won, one lost; Canyons won in 4 to 8 s. The Rift World's flyers come by script and were not fought in a test. |
| 35, 36 | Done: giants no longer glide or drop, and throw. All scripts were compared with the original; what is left is in `debug/2026-12-25_playthrough/UNUSED.txt`. |
| 38 | Done: `flyout.js`, `highexit.js`, `soak.js`, mashing in `asplayer.js`. |
| 39, 40 | Not seen again in repeated tries (`rising.js`, `soundlog.js`). 39 may have been the hanging in the air of guide 4.78: a guess. Please tell us if either comes back. |
| 41 | As in the original: only the speed of a fall on ground counts. The mark that killed her later on land is fixed. |
| 42 | Fixed. The hair moved, but spun round while she got up (our fault); now it sways. What is left of quick movement is the original clip's own (`arrivalcam.js`, guide 4.79). |
| 44 | Done: `completeness.py` after every export. |
| 45 | OPEN: which details? Compared with the original his model, textures and armour are the same. |
| 46, 47, 48, 49 | Fixed. |
| 50 | "music plays while loading screen". Fixed: nothing of a level sounds before its loading screen is gone (`strikes.js`, `__loadingMusic`). |
| 51 | "rynn still jumps in the very first cutscene". Fixed at last (29.87 s: a clip began again for two pictures); looked for in all scenes (`cliptrace.js`, guide 4.80). |
| 52 | "she attacks only to the left now while running??". Fixed: with A or D held she swings to that side. Straight on it is always the same swing in the original too. |
| 53 | "i think sword attack sound isn't original". Right: one sound for everything. Now by material, at the original's moment, each weapon at its own speed. |
| 54 | "you can mount arokh in vulcano??". As in the original: he waits there from the start, and the way out opens only for him. |
| 55 | "arokhs wings are bugged after landing". Fixed: they never folded (our fault of 25 Dec). He also lands as in the original now (guide 4.81). |
| 56 | "rynn stiiiil jumps in the cutscene", "like the dialog before Rynn and her brother see wartoks". Correction to 51 (26 Dec 2026): that was one hop of several. While walking in a scene the floor was looked for from 1.5 m above her feet, so a rock counted as floor: up 33 cm at 8.7 s on a 144 Hz screen, 3.5 cm at 60 Hz, which is all our checks ran at. Fixed; `scenepops.js`. |
| 57 | "there are clear regressions that weren't detected i.e. wartok just sliding in the first cutscene". Same cause (25.0 to 25.7 s). Fixed; every visible figure is checked now, not only Rynn. |
| 58 | "you can climb on trees again". Our fault: the village hides and shows its trees while she walks about, and a tree that came back had lost its mark "nobody stands on it". Fixed; also for the trees that are part of the land (export v33). `treestand.js`. |
| 59 | "falling through the floor in the cellar". A house that is switched off took its floor with it: she fell 5.8 m from the back room of the village house into its cellar. Fixed: it is on while she is inside. `roomfloor.js`. The fall was set up by hand; that the owner fell at this very place is likely, not proven. |
| 60 | "enemies are running away from you? original?". Half: orcs and trolls do run with little health left. Scavengers, goblins and giants did too in ours since 21 Dec, and never in the original. Fixed; `whoflees.js`. |
| 61 | "how original game handles trees?". As solid things, face by face; no rule of their own. Guide 4.82. Our rule that nobody stands on a tree is stricter (owner's wish, 24 Dec). |
| 62 | "165hz monitor, wartok still gliding, rynns brother dissappears on wide screen and jumps. Her head is bugged now". Fixed: legs go with the path, changes beside the old 4:3 picture wait for a cut, head clips end as in the original (45 figures in 26 scenes). |
| 63 | "health bar is still broken". Fixed: the original's rule for the globe. |
| 64 | "texture not loading". Water and lava: a still stand-in under a plain blue sheet. Now the original's two flowing pictures (export v37, guide 4.87). That the owner meant the water is likely, not confirmed. |
| 65 | "jump animation still doesn't match original". Rebuilt by the original's code; 7 of 7 cases. |
| 66 | "pressing WD and looking left causes stuttery animation". Fixed on Arokh (the check had skipped rates above 60 Hz). On Rynn nothing was found. |
| 67 | "i mean, your test should've detected it, those aren't some specific unreproducable bugs mostly". Testing rules 21cc to 21jj; each new check failed on the old build first. |
| 68 | "arokh looks weirdly if you go like WD, look at the left and use flame". Fixed: the flame leaves along his head. |
| 69 | "if my camera over the water, but rynns head under water, i can still breathe". Fixed: her head counts. |
| 70 | "rynn is still gliding after respawn animation". Fixed. |
| 71 | "\"The original's movement rules are now complete\" do this with other things? Why did you stop that yesterday?". Combat begun (damage, reach of the blade); swimming, falling, Arokh, enemies follow. |
| 72 | "rynns head is broken in the first cutscene". Fixed, see 62. |
| 73 | "some other enemies' animations are broken in the very first cutscene". Heads and gliding fixed. The Wartok without a head has one: he bends forward, seen from behind it is hidden. |
| 74 | "you can still climb 80 degree sides on ruins". Fixed: she hopped up sides of 45 to 62 degrees. An 80 degree wall was never climbed in 450 tries. |
| 75 | "volcano ships are broken and the enemies too / you can ride him after the cutscene and the game bugs. He sits there not right too". Fixed: guide 4.86. |
| 76 | "detect such things in the future". `afterscene.js` over every scene, `nopicture.js`, `blows.js`; in the regression list. |
| 77 | "then fix it everywhere". Done in all levels (export v36). |
| 78 | "\"Battle Axe\" one shots everyone. I'm not sure whether it should". Half: leather Wartoks yes, as in the original. But a swing struck everybody up to 3.4 m away and the third blow did 35% more: both ours, fixed. |

Open after this round: the globe's flash when she is hurt; the bow's own aiming mark; an option for Arokh's mark; falling without a jump keeps our steering; people an earlier scene of a chain leaves standing; the pit cover
`gas_pit_cover_01` in the Canyons can no longer be stepped on. Queue: compare falling, swimming, Arokh and the enemies with the original's code, one after the other.

Update, later on 26 Dec 2026 (guide 4.88): the queue is done: falling, swimming, Arokh's flight, enemies that duck, ladders. Found on the way and fixed: she fell through the lake at a third of the steep walls; two ladders of
the Mines could not be left; Arokh's hand sprang once a step. Still a guess: what "Friction" does to a rolling boulder.
**Update, 26 Dec, afternoon** (owner: "do everything in this regard"): every value marked as an estimate and every field our code never names was held against the original's code.
Found different and built: rolling and pushed rocks, each creature's own pace, the knight's ducking, turrets, Arokh's room to take off, her turning feet (guide 4.89; checks `guesses.js`, `rockroll.js`).
Checked and right already: no pause between blows, how an attack is chosen, goblins' "Reload Every X Rounds" (counted, never used).
**Still ours, because the code read so far does not settle it or it cannot be seen:** how quickly she gets up to speed on foot (the original moves her by her clips; ours needs 0.2 s) and creatures stop;
giants' trampling once a second (the original: every picture, so one step kills on every difficulty); size of claws and feet; a crawler's wait of 1 s; the moment a spell leaves her hand and the width of lightning's search;
Arokh's answer 1.5 s after her call; his flame's cost per second; one second between two hits of a trap; how high she kneels for things; a broken floor gone after 3 s; how long she leans on a tree before it falls;
flicker of torches ("Flicker Rate" 6, "Amount" 0.5: reader not found); dragons that turn on another creature that hit them ("Attack Others", 0x100eea10: found, not built).
**Update, 26 Dec, evening** (owner: "can you fix every difference you found?"). Built, each with a check that fails on the build before (`others.js`):
- A creature's or turret's shot hurts whatever it meets, never the one that fired it (0x100cd2a0). Before, it flew through other creatures.
- Dragons and drones with "Attack Others" 1 (blade, boss blade, crimson, drone) turn on the creature that hit them until Rynn or Arokh hits them or they lose sight of it; the others take no notice.
- Giants hurt in every picture of contact (1/30 s), no longer once a second.
- Near a way point a creature's speed is at most 4 x the way left; in a fight within 1.6 m of her (0x10112c70).
- On foot her speed changes over 0.2 s, the blend of her clips, starting AND stopping (stopping took 0.12 s before).
- Arokh takes off only with room over both wings too. Which spots on the wings the original takes is not known; ours are the outer wing bones.
- Arokh answers 0.2 s after her call has ended (at least 1.2 s after it began) and sets off one second before that (0x1004ca40, 0x1004b650).
- Broken floors fall until they meet the ground and stay lying there (0x10029290); before, they were gone after 3 s. Without ground below they go after 6 s (ours).
- Torch flicker: the three flames' own light is 0, 0, 0 in the data, so their "Flicker" changes a light that is not there. The light and flicker of our torches are an addition of ours.
**Corrects the list above:** still ours are now only: size of claws and feet; the crawler's wait of 1 s; the moment a spell leaves her hand (the original's event is found, 0x1006c130, but not what sends it);
the width of lightning's search; his flame's cost per second; one second between two hits of a trap (no pause was found, nor how often the original reports a contact); kneeling height; how long she leans on a tree;
how sharply creatures stop when they have no goal. A blast (not the shot itself) of a creature still hurts only Rynn and Arokh; a creature on the ground hit by a dragon does not turn on the dragon.
Known and harmless: in the Grotto at 446, 146, 325 Arokh slips past the edge of a thin ledge (1 of 900 flights, the same in older builds; both sides are open cave).
**Update, 26 Dec, later** (owner: "fix these glitches", "all glitches and bugs you found, all differences"). Corrects the two paragraphs above: most of that list is settled and built, the ledge is closed.
- Ledge in the Grotto: every step of more than 0.25 m is looked at from two heights of his body, long or not. 300 flights: none through.
- Scenes, all from our own floor rules, none from the original's data. Succubus Lair 8.1: Rynn rides a lift 9.5 m up and was held on the ground for 3 s; keys that go straight up or down now count alone.
  Volcano 9.1: she leaps off the ship and was drawn 13 m down, out of the shot; over an edge the clip's own leap decides. 8.1: thrown up 1.2 m onto a rock her path leads through. Volcano 9.1: a Wartok sank 0.7 m
  into the deck for half a second after one wrong picture. Awakening: her leap to her feet dipped. Riftworld 10.1: her landing was pressed flat. Whoever moves faster than 12 m/s stood still for one picture after a cut.
  What `__scenePops` still names are hard cuts written in the scenes themselves, and pictures of a few centimetres.
- Blasts hurt every creature within them, whoever caused them (0x100d2fd0). A creature on the ground hit by a dragon, drone or succubus turns on it and can hit it.
- A crystal's power leaves her at 0.8 of the pose, a blade's fire ring at 0.3, its other powers at 0.5 (0x100b5250, 0x1005d990, 0x10069500); it was 0.72 s for all, a guess.
- Lightning searches within a cone whose half angle has "Seek Factor" as its tangent, up to five times as wide within 8 m (0x100c55e0).
- A hanging spider strikes whenever she is within reach, without a pause (0x100e6890).
**Still ours after this** (his flame's cost is settled too: "Energy Cost" a second, 0x100d6f90, as we had it): size of claws and feet; one second between two hits of a trap (how often the original reports a contact is decided in drakan.exe and was not found; many still rocks carry
damage 1, which speaks against "every step"); kneeling height; how long she leans on a tree; how sharply creatures stop without a goal; at what speed a hanging spider's strike runs; the spots on his wings.

Found by our own checks, 26 Dec 2026: she hung in the air at steep faces and shook on slopes (guide 4.78); stones, rocks and traps stood still while she rode; trolls had no shields.
The section "Where the work stopped" above is done, except what this table calls open. Islands at night: the giants stand still because Arokh is not there; no fault.

OPEN, not urgent: `unused_data.py` still lists 223 of 1135 fields of the original that our code never names. Many are for network play, particles or are read nowhere in the original. Looked at and left: Rynn's lines "can't use",
"no room" (need the original's bag), stairs clips (read nowhere). Not looked at yet: the queen's "Butt Attack", the succubus on the ground, the scavenger's feeding and quick bite, bows' zoom, lights' flicker, throwing axes that come back.
NEXT (owner, 26 Dec 2026: "after you are done, you can just find any other inconsistencies and unimplemented features/bugs. If it's 100% complete, start testing"): work off the list above of what was not looked at yet, look for more, then the full testing.
### Gaps against the original, found by searching (26 Dec 2026)

Done: scavengers eat; the queen's drop and belly attacks; the succubus on the ground; the view along the bow; flash of flying bodies at a change of clips (our fault). Guide 4.83.

Open, in this order: throwing axes come back into her hand ("Respawn time") and glance off with a sound; bleeding after a lost limb ("Bleeding Damage"); slaves that run ("Flee Percentage" 30);
torches flicker by the original's numbers (rate 6, amount 0.5); her words "I can't use that", "I can't reach that"; sounds when she pushes things; goblins reload after 10 or 15 shots; Navaros: light hit
sound, turning range by number of heads; loop sound of the tornado; blood pools with several pictures; the Islands (45). The rest of the 212 fields: `pipeline/tools/unused_data.py`.

Update, later on 26 Dec 2026 (guide 4.84): done: bleeding, the tornado's sound, pictures of the blood pools, Arokh at cave entrances, floors that break brick by brick, and our own old fault of the
missing quarter turn (death zones, passage pieces, effects). Settled, nothing to build: throwing axes, slaves that run, torches, goblins' reload, pushing sounds, Navaros's sectors. Not proven: her words
"I can't use that" / "I can't reach that", her clips on stairs, the Ebon Knight's "Defense Reduction" (no reader found). Still open: the Islands (45: which details?).

### Our own values against the original's code (26 Dec 2026, night)

Owner: "Still our own values, because I haven't found the original's  so search them. / did you complete logs?", "any other missing things??", "fix and find new". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, late".

Corrects "Still ours after this" above: traps hurt with every picture (the many rocks with damage 1 do not speak against it); claws and feet are the parts the class names; how creatures speed up and stop is found.

Built: traps 30 times a second; trees, pillars, braces and bricks fall by the original's law; creatures speed up and stop by theirs, turn their heads to whom they hunt, hurt with the parts their class names, go round what stands in
the way; the scavenger's quick bite; blasts weaken with distance and spare who fired; Arokh lands by himself under low rock; she cries once in 0.6 s for the same cause; "I can't use that" at a creature's own weapon.

Looked at, nothing to build (the shipped data switch it off or never use it): "I get the point" (chance 0), spiders and ticks that cling to her (no clip for the leap), storms, power-ups that come back, the wandering Tuiri lady, flicker of torches.

Still open, not settled by the code read so far: how a thrown axe flies on after it glances off rock (ours vanishes); the push of a blast; the highest step a creature climbs (0.42 m, ours); when it gives up on reaching her (2 s, ours);
the spots of Arokh's body that need room for the take-off; how fast heads turn; the size of a body for a blast (half its height, ours); the pause of 1 s for rolling boulders (ours); a limit of the bag ("no room").
Ours on purpose or because it cannot be seen: noises 30 times a second, menu crystals, day and night, the push of a door, 8 m to a cave, call distances, damage of bare hands, landing speed 6 m/s, the timing of Arokh's bite, thickness of Navaros.
Kneeling to pick up is an addition of ours: her class in the original has no clip for it.
Results: debug/2026-12-26_own_values/PROCESS.txt. Open from them: troll_chain_02 in the Grotto does not get round a 5 m wall in 11 s. Not in a release yet: b16 is older than these changes.

### More differences, before the new release (26 Dec 2026, night, third round)

Owner: "Do you want me to build a new release with these changes? - yes, and find and fix any differences". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, third round"; guide 4.93; check `shots.js`.

Built: how fast shots get (41 of 59 kinds were too fast); shots take the speed of who fires along; launch sounds vary in pitch; one roll for panic; slaves do not go round each other; ducking speed varies; snow falls slantwise;
Rynn grunts at a push block and says "I can't reach that".

Corrects above: "Settled, nothing to build: ... pushing sounds" was wrong (a shifted slot number), and "Not proven: her words ... I can't reach that" is proven.

Open from this round: wood and limbs that catch fire ("Burnable?", only for looks); whether the bricks of a blast hurt; the distance creatures keep is ours (the original: 0.85 of the bigger ball, spiders 0.45); she does not walk up to a thing
before she takes it. The open points of the section before this one stay open.

### The five known differences (26 Dec 2026, night, fourth round)

Owner: "These differences are known and still open: find and fix em". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, fourth round"; guide 4.94; check `loose.js`.

Built: burning wood and limbs, and their health; a thrown axe off rock; what blasts throw; Rynn walks up to a thing; creatures' distance; creatures on steep land.

Ours on purpose: she walks instead of being put there; creatures step 0.42 m up things (the original has no such number: things never lift them, bodies pass through).

Still open: creatures give up on reaching her after 2 s (ours); Arokh's take-off spots (table 0x1016c8bc); how fast necks turn; a boulder's pause of 1 s; the limit of her bag; troll_chain_02 at a 5 m wall in the Grotto; living things
do not turn dark while they burn; whether the bricks of a blast hurt. Tested: 136 runs without errors, whole game 81 of 81; released in the new b16. Not tested: by hand, by ear, on a phone, traps on Hard and Impossible.

### What was still open (26 Dec 2026, evening, fifth round)

Owner: "find and fix what's still open". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, fifth round"; guide 4.95; check `lastopen.js`.

Built: creatures plan their way round (out of dead ends too) and see at once when there is none; rocks bounce off what they hit; Arokh needs room over head and tail root; creatures, Rynn and breakable things burn and turn dark. New: fire sets Rynn alight (5 a second for 3 or 6 s).

Settled, ours on purpose: her bag holds everything (owner, 23 Dec); necks turn in a moment instead of at once; creatures go on moving while they plan; 6 s between taunts; one hit per meeting with a rock; water puts Rynn out.

Still open: whether the bricks of a blast hurt (ours do). Results: 146 runs on the final build, no page errors, no failed check; whole game (Normal, by script) 81 of 81 steps with credits; ways round a wall 120 of 120 (before: 118; the check now counts a hit past the edge as arrived).

### The spiders' cave, the bow, the health bar (27 Dec 2026, eighth round)

Owner: "wartok canyons, location with spiders: there's no way out / the bow is still invisible / the health bar is still invisible". Guide 4.98; addresses: ORIGINAL_ENGINE_NOTES.md, rows "27 Dec 2026, eighth round".

| Report | Result |
|---|---|
| "location with spiders: there's no way out" | FIXED: crouched and rolling her body is low now; the hole into the nest (48 to 52, 5, 192) lets her through both ways. Whole way walked: spidercave.js |
| "the bow is still invisible" | FIXED: the view along the bow is the original's; bow, arrow and arms are seen (bowlook.js, bowview.js) |
| found on the way: rain in the caves | FIXED: rain and snow only over ground marked as open to the sky (opensky.js; export v41) |
| "the health bar is still invisible" | OPEN: not seen in any test (Edge, Firefox, release b18, local); the owner means Rynn's red globe; also shown after a real New Game, at 15 health and on Arokh; in the owner's Firefox its two pictures stay away (owner's picture); now painted on canvases, globe.js; cause in that Firefox unknown, the owner, 27 Dec: "Yes, I see it"; in b19 |
| found on the way: sideways slide after landing (also in b18) | FIXED: her pace blends in 0.2 s after a fall or roll (solid.js) |

Ours, not the original's: under a low rock she stays crouched when the key is let go. Also mended: armour put on while the camera was in her head left the old body unseen later (not tested on its own).
Release b18 does NOT have these fixes. Open: low ways in other levels were not searched one by one; the whole-game run (later9.txt). Results: checks that fail on b18 and pass now: spidercave.js (hole into the nest), bowview.js (body hidden along the bow), solid.js (35 degrees of slide after landing, now 0), globe.js, opensky.js (drops drawn in the nest 0 of 197, meadow 185 of 185). bowlook.js with four bows: bow, arrow and arms seen in every pose. The touched older checks (guard, jump, ducking, deaths, bows, footing, W+D, player at 144 Hz) as before; one heavy bow row failed once at 1.57 s between shots and passed when repeated. Random wall play in 10 levels: 0 to 4 places, all seen from below on ladders, one stairway going backwards (gone in the repeat) and OPEN: a wedge of low rock in Wartok Canyons (438, 58, 261), where she trembles and her body stands a few centimetres in the slope; she does not get behind it. The ten levels ran on the build before the last three changes (slide, globe), two of them again on the newest. Whole-game run NOT done yet

### Five faults at 144 Hz (26 Dec 2026, night, seventh round)

Owner: "the big wartok is still gliding / you can go through the wall in the celler behind the unreachable lever if you jump / WD looking left animation is still stuttery / the victim in the 1 cutscene goes under the floor, / others are jumping / note: 144 hz". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, seventh round"; guide 4.97; export v40.

| Report | Result |
|---|---|
| "the big wartok is still gliding" | FIXED: his clip had stopped; feet slide 4.6 -> 0.5 m/s (asdrawn.js, `feet`) |
| "you can go through the wall in the celler" | FIXED: 29 breaks -> 0 in about 360,000 steps of random play; two more holes (Alwarren, Grotto) closed (wallpass.js) |
| "WD looking left ... stuttery", "only jumps to the left" | FIXED: 31 jumps in 8 s -> 0; also W + A, running, backwards; 83 clips (wdleft.js, clipdrift.py) |
| "the victim in the 1 cutscene goes under the floor" | FIXED: stands on the floor to the centimetre |
| "others are jumping" | FIXED: 1.2a 35 findings, up to 3.4 m; all scenes of 10 levels, every figure at 144 Hz (two long ones at 72 Hz): the hops and slides our rules added are gone, among them the end scene (6.4 m), Islands 1_stomp5_1 (3.2 m), Grotto 1_41 (2.8 m), Riftworld 280_10_2a (1.7 m); left over 0.15 m: seven places where the scene itself jumps and SeamSmoother spreads it. NOT compared: Wartok Canyons, the last two groups of Volcano and one group of Succubus Lair (run stopped); four scenes do not start by themselves in the check |

Ours, not the original's: in 1.2a one running villager (Heuge Y4) keeps to the ground where his clip lifts him in the original too (owner: flying figures). A jump of up to 1.8 m the scene itself makes in mid-shot is spread over 0.55 s (SeamSmoother, older; Tuiri in 6.2, 1.1 m). Results: each fault has a check that fails on b17 and passes now (random play in rooms: the cellar, Alwarren and Grotto 0 on the build with the guard; the other levels were 0 on the build just before it). THE WHOLE-GAME RUN (reg_fin9, 183 runs) IS STILL TO DO: the owner stopped the tests to get the release first

STILL TO DO, first thing next: the whole-game run (`bash pipeline/tmp/hl/run2.sh < pipeline/tmp/hl/reg_fin9.txt`, 183 runs, build d48 = b18) and the scenes of Wartok Canyons, Volcano (2 groups), Succubus Lair (1 group) in asdrawn.js. When stopping such a run, end its `xargs` too: stopping the task alone left it running for 8 minutes beside the release build.

### Proving what was not proven, and the owner's new reports (26 Dec 2026, evening, sixth round)

Owner: "Not proven from the original's code then find it / Arokh on the Islands i don't know yet, test is running. But there should be armor yes". Addresses: ORIGINAL_ENGINE_NOTES.md, rows "26 Dec 2026, sixth round"; guide 4.96; export v38.

| Report | Result |
|---|---|
| "using bow is broken" | FIXED: bow held drawn, arms aim ahead, body follows the view (bowdeath.js) |
| "if rynn dies, she'd not fall" | She falls in all 14 situations tried; only a huge blow tears her apart, as in the original. Not reproduced otherwise |
| "wartok canyons" (picture) | FIXED: false shine on every surface; Arokh's claws through the cave's roof (footing.js) |
| "if you go under the lift it should kill you??" | As in the original: the lift does no damage, the death box under it kills. Islands' lift kills by itself (lifts.js) |
| "run forward and move camera tokio drift" | FIXED: her speed turns with her (solid.js) |
| "arokh has no collision" | FIXED: Rynn cannot walk through him, creatures walk round him (solid.js) |
| "rift crystal i hear only fire cracking" | FIXED: song and background noise are kept in saves; older saves are mended on loading (heard.js) |
| "environment sounds is still pretty broken" | FIXED: loudness by distance, rivers and falls from their nearest point, each file its own volume, no overlapping, waiting loops wait, left and right (placed.js, export v39) |
| "there should be armor yes" | The original has no armour for Arokh on any level |
| "why don't wartoks attack dragons?" | They never do unasked; they panic when Arokh flies |

Found by the full list: a low roof over Rynn's head alone kept Arokh on the ground (also in b16). FIXED.

Also built: creatures get up from sitting or sleeping with their own clips before anything else; pulsing lights; 17 creatures with their own resting poses.

Settled too: "Pivot Point" (nothing to build). OPEN FOR THE OWNER: echo in caves (the original had it on sound cards with EAX). Not looked for: whether the original limits how many sounds play at once. Ours, not the original's: 0.6 s looking round after getting up; a creature that fights Arokh does not walk round him. Results: 169 runs on the build before the last two changes, no page errors; one fault found (Arokh's take-off) and mended, one check mended, 2 runs without a value as always. After that, by the owner's wish, only what was touched: take-off, Arokh and dragons again; sounds on 11 levels; saves; whole game (Normal, by script) 81 of 81 steps with credits on the final build.

UPDATE 27 Dec 2026, evening: the whole-game run and the missing scenes are done on b19's code; no new fault (WORK_LOG, end). Open: the wedge of low rock in Wartok Canyons (438, 58, 261); low ways in the other levels, not searched one by one; scenes without a camera are not compared frame by frame.
### The wedge and the low passages (27 Dec 2026, evening)

Owner: "Do both"

| Task | Result |
|---|---|
| Rock wedge in Wartok Canyons (438, 58, 261) | FIXED: she stands still there. Check tremble.js: b19 trembles, new build 0 of 600 |
| The same elsewhere | Grotto (476, 73, 286): the same fault, FIXED. Five rock edges in Volcano, Wartok Canyons and Succubus Lair where she bobbed by 2 cm: FIXED |
| Low passages in the other levels | 261 openings in 11 levels searched and walked: none that a body fits through is blocked by ours |

Not in release b19; in the source since this evening. Open: scenes without a camera are not compared frame by frame; the APK was never started on a phone; why the owner's Firefox drops pictures made from blob addresses.

UPDATE 27 Dec 2026, night: release b20 built from export v41 (owner: "Build b20"). It has the fixes of the evening: rest between rocks and on edges.
