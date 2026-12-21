# Plans and Fixes: the complete list 🥞

One place for every plan, open fix, open question and idea, so nothing is lost when old files go.
Collected on 21 December 2026 from `pipeline/TO_GEMINI.md`, `pipeline/PLAN.md`, `pipeline/COMMS.md`,
`pipeline/PANCAKES.md`, `pipeline/REPORT_FOR_GEMINI.md` (section 11), `contracts/STATUS_PIPELINE.md`,
`engine/TO_CLAUDE.md` (`G-001`) and the owner's chat. The removed files stay readable in git history:
`git show 9eb3d13:pipeline/<file>` (also `pipeline/patches/<name>.patch`).
**[M]** measured in the original files, **[I]** inferred, *later* = note only until the owner starts it.
~~Struck through~~ = reached; kept visible so the history stays readable.

## 0. Standing rule (owner, 21 Dec 2026), for every AI on the project
- The game must look and play like the original, not like a cheap browser game. The best references, in order: the
  **original game files** (scene, animation, class and level data, read through our exporter), then **OpenDrakan**
  as documentation of how the original engine behaves (read only, GPL-3.0, never copy its code). Estimates only where
  neither says anything, marked as estimates. Gemini: please follow it for rendering, lighting, UI and audio too.
- **Check motion the way the player sees it** (owner, 21 Dec 2026), for every AI: look precisely and consistently at
  everything that moves (character and scene animations, scene cameras, combat poses, effects) and compare it with the
  original game's data and mechanics. Measure what is on screen over time (poses across a hold, clip restarts, who is
  in frame per shot), check each clip's original flags (loop, blend, channel), then watch at real speed with
  screenshots. Anything strange (stuttering, repeating, swinging, snapping, T-poses, inconsistent poses, a camera
  showing scenery instead of the subject): note it here, ask the owner when unsure, and fix it in your own area.
  Scripted checks alone missed bugs in Wave 5D.
- **Repeating animations** (owner, 21 Dec 2026): animations may repeat where it fits (walks, idles and the like), but
  a repeat must be seamless (no stutter or jump at the loop point) and the character must stay in place: no snapping
  back to where the clip started, no sliding. Open check (Claude): which clips carry root movement that jumps back when
  they loop, and where the loop seams of the original clips don't match; ask the owner for the scene and moment when
  unsure.

## 1. Fix first (bugs from the owner's testing)
- **Owner's report on the Ruined Village opening scenes (21 Dec 2026), open:** compare each with the original scene
  data (actor start positions, clip flags, link to objects) before fixing.
  - Rynn swings (rocks back and forth) in the very first scene (1.1).
  - Her brother Delon does not appear at once; he pops in late.
  - Rynn's animation jitters after she takes the sword.
  - Some characters stand too deep, sunk into the ground (height offset or ground snap wrong).
  - After Rynn is hit, her animation stops completely (frozen pose).
  - A man moves cargo: the cargo moves on its own, the man does not animate (object path and actor clip not in step).
  - After the orc kills the man, the man is in the wrong place (death pose or position not where the original puts it).
- **Scene checker findings, Ruined Village opening 1.1 / 1.2a / 1.3 (21 Dec 2026), open, awaiting owner's pick:**
  1. Rynn swings in 1.1 (0-18 s). Cause (confirmed): the overlay talk clip `1_1rynntalk` also has tracks for the root
     bone `j_00_wrynn` (position and rotation) and plays at weight 40, so it overrides the walk's body motion.
  2. Delon pops in at 6.3 s in 1.1. Cause (confirmed): our rule hides an actor whose first visibility event is "show";
     Delon's is at 6.29 s. Still to check: his initial visibility in the original level data.
  3. Root motion ignored. 173 of 1164 scene clips (22 actors in Ruined Village) carry the original's "accumulate"
     mode: the clip moves the actor and the keys are cuts. We keep the actor at the key, so the cart man stands while
     the cart moves (1.2a 5-9 s), runs on the spot after the orc attack (1.2a 34-46 s) and ends in the wrong place.
  4. Original repeat flags ignored: 1136 of 1164 clips repeat in the original; our name rule plays most once and holds
     the last frame, so people freeze: guards in 1.1 (3-48 s), Delon (21-23 s), Rynn with the sword ready (32-39 s),
     villagers and the Crimson Knight in 1.2a, Rynn in 1.3 (2.5-6 s). Fix together with 3 so repeats stay in place.
  5. Jitter at clip switches: 10-40 degree pose jumps in one frame where the data has blend 0 (hard switch): Rynn
     22.8 s (taking the sword) and 25.8 s in 1.1, Delon 17.7 s, villagers 18.3 s and Heuge Y4 21 s in 1.2a. Cause
     likely: our hard switch; how the original treats blend 0 is still to check.
  6. Sunk into the ground: Rynn crouching in 1.1 (40-50 s, 0.4 m, seen on screen); guards in 1.2a from ~29 s
     (0.45 m; seen on screen: Heuge P5 at 35 s runs on the spot inside a house, legs through the floor), Heuge Y4 8.8-9.7 s (1.2 m), Mvillager 2 (0.5 m). Cause guessed: missing vertical root motion (3).
  7. Floating (not yet seen on screen; may stand on roofs or carts): Mining slave 3.5 m most of 1.2a, Heuge Y3 8.5 m
     at 15-17 s, Fvillager1 0.8 m at 30-52 s, two Wartoks 0.6 m.
  8. Body snaps back 0.5-1.3 m at clip ends: Rynn 19.6 s (1.1), Mining slave 33.8 s and villagers 33.7 s (1.2a),
     Rynn 19.5 s (1.3). Cause likely the same as 3.
  9. Very fast root moves outside cuts in 1.2a: Heuge Y4 from 8.6 s and Heuge Y3 from 14.4 s (16-23 m/s for
     several seconds), Heuge P4 5 m jumps at 26 s. Cause unknown; to watch.
  10. Sound effects shown as subtitles: "Huege Y1: 06asc1 1..." (1.1, 43 s), "Mining slave: Z3..." (1.2a, 37 s).
     Cause: captions are made from sound file names that start with a digit; effects match too.
  Checker noise, not bugs: weapons swinging in a hand; a duplicate Julian only after replaying scenes in one session.
- **Scene checker (Claude, tool in `pipeline/tools/scenecheck/`; method agreed 21 Dec 2026).** Goal: catch visual motion bugs by script,
  cheaply, in every scene of every level, before the owner sees them.
  1. *Expected* (pipeline, Python): from the original scene data write per scene, per actor and time: present or not,
     position keys, clip with loop/blend/channel, linked objects, cuts. Files in `pipeline/tmp/scenecheck/`.
  2. *Observed* (engine, browser): step each scene at a fixed 30 fps with `update(1/30)`, faster than real time and
     without drawing; per frame log root position, ground height under the feet (ray), visibility, active clips and
     their times, a few bone rotations (hips, spine, head, hands), linked objects, camera and who is in frame.
  3. *Detectors* (thresholds, flag time and actor): bind/T-pose; frozen (clip time stuck or no pose change while a clip
     should move); jitter (fast back-and-forth bone deltas); whole-body swing (hips rotation oscillating with no key);
     pop or snap (position jump outside a cut); sunk or floating (feet off the ground by more than 0.15 m); late or
     missing (hidden while the original says present); loop seam jump; duplicate actor for one object; object moving
     while its carrier does not animate; end position away from the original key; camera inside walls or subject out
     of frame.
  4. *Report*: one JSON plus screenshots only at flagged moments (contact sheet), then Claude watches those moments at
     real speed. Results kept as a baseline so the next run shows only what changed.
  Limits: it checks motion, placement and timing, not looks (lighting, textures, skins are Gemini's areas and need
  side-by-side screenshots of the original); thresholds can miss subtle cases, so owner reports become new detectors.
- **Owner's retest after Wave 5D (21 Dec 2026), fixed the same day:**
  - ~~Block still broken~~: the logic held, the picture did not. The original's `block02` is a play-once clip (its
    header flag) that holds its last frame; the engine looped it, waving the guard up and down every 0.64 s. The
    exporter now writes Rynn's `block` as that held frame (`HOLD_LAST` in `characters.py`). Needs a re-export of
    every level to reach the bundles.
  - ~~Scene camera broken~~: our player eased every key segment in and out (the camera stopped at each of its keys)
    and rebuilt the view from a look-at point with a forced upright view. It now plays the original keys: linear or
    spline (Catmull-Rom) as each key says, cuts, and the original rotation. The wall pull-in only applies to the
    made-up flights. Checked: rotation matches the original at every key; people in frame in 57 of 61 sampled seconds.
  - ~~Made-up flyover before the opening~~: the exporter's camera flight (not from the original) no longer plays in a
    level that has its own opening scene.
  - ~~Repeating animations~~: scene gestures (talks, swings, scene-specific clips) play once and hold their last frame;
    only walks, runs, idles and hovering repeat. Checked by counting clip restarts in 1.1 and 1.3.
  - ~~New Game loads the old game~~: New Game is a fresh start (no stash, no scenes seen, opening plays even when an
    earlier game finished the level); saved slots stay.
  - Testing lesson: scripted checks must measure what the player sees (pose over time, clip restarts, who is in
    frame), plus screenshots at real speed; replays need `scenesSeen` cleared.
- ~~**Scene T-poses**~~ Wave 5D, from the original scene data: the original plays clips on **channels** (0 the body,
  higher ones over it, e.g. Rynn's `1_1rynntalk` moves only head and hair). The player replaced the body clip with the
  overlay, so the rest of the body fell to the bind pose (Rynn from 15 s in `381_1_1`). Now overlays lie over the body
  clip and play once; a clip asked on a second channel while it is the body stays the body; body clips loop again
  after an overlay used them (Julian's `1_3u`). Clips blend with the original's own blend times (0 = hard switch)
  instead of a fixed 0.2 s, and a blended re-request no longer rewinds a playing clip (a stutter). Checked by script in
  1.1 and 1.3: no actor drops to the bind pose; Julian ends in his `1_3t` death pose. Each clip now carries the
  original animation's own loop flag (header bit 0, as documented by OpenDrakan): attacks, deaths, `walk2ready` and
  `mount` play once and hold; the rest loop as in the original. Owner saw two Julians: 1.2a left one standing and its
  mixer stop put him in the bind pose (sitting, arms out) beside 1.3's Julian; now kept people keep their pose and a
  later scene's copy of the same level object replaces them. Still to compare by eye with the
  original where the owner has pictures. Old notes:
- **Scene T-poses, still open** (owner, again on 21 Dec). Step 2A: scene clips no longer fade in from the bind pose (49
  restarts in 24 scenes did); the data check finds every skinned actor posed (`pipeline/tmp/diag/tpose_scan.py`), and a
  detector saw no full bind pose in 148 s of the Ruined Village opening. So the remaining ones are partial (some
  limbs), in other scenes, or outside scenes: need the scene, character and time from the owner.
  Earlier note: **only partly fixed.** v9 gives every scene actor a `rest` pose; the owner still sees T-poses. Check
  method: a script over every scene file (each visible actor with a model has a `rest` clip that exists in its glb,
  and clips cover all the time it is visible), then in-engine samples at start, middle and end of each scene, small
  screenshots only where the script flags something.
- **Ladders: mostly fixed in Step 2A.** Walking in at an angle now grabs (12 of 13 at 70°), holding W from the ledge
  climbs down (13 of 13) instead of climbing back up. Still open: Mines ladder #3 and Alwarren ladder #1 grab but do
  not climb up (3 of 3 tries). Earlier note: **Ladders fail in real play**, although a scripted climb in Mines worked. Compare: real keys and mouse, approach
  angle, ladder geometry blocking before the grab distance (0.42 m), other levels (Alwarren 2, Grotto 1, Islands 3,
  Mines 7, Wartok Canyons 1 ladders).
- ~~**Saves are broken.** Find what fails (saving, loading, the list, v7 saves in v8) and fix it without deleting a save.~~
  Fixed in Step 2A: exact place (last firm ground while in the air), flight and Arokh, seen scenes; old saves still load.
- **Dark ground, queued by the owner for later.** A lamp bake was written and shelved (`pipeline/tmp/lamp_bake_shelved.diff`,
  not in git): COLOR_0 0.75..1.0 from the 100 static lamps (class 0x84) plus night ambient x2.7 instead of x2. Needs a
  visual check against the original before it ships. Wave 4B: re-applied and looked at (Julian's house and yard, v9b
  vs bake); not convincing enough to ship (it mostly darkens unlit ground by 25 % and brightens the ambient by 35 %,
  lamps add at most +25 %; no same-spot side by side was done). Shelved again: `pipeline/tmp/lamp_bake_shelved_v2.diff`.
  Next try: same camera spot in both bundles, plus a screenshot of the original at night. (Julian's yard in Ruined Village): textures and vertex colours are fine; the original bakes its
  static lamps into the level surfaces [I]. Bake their light into vertex colours of `world.glb`, compare with the original.
- ~~**Arokh:** fireballs follow the mouse even when his head looks elsewhere; he can fly into water; he appears next to
  Rynn out of nowhere instead of flying in.~~ Fixed in Step 2A: 32° fire cone at his head, held 1.2 m above water,
  5 s fly-in from the sky ahead of Rynn.
- ~~**Actions work during scenes** (owner): Rynn can walk, attack and grunt while a scene plays (Tuiri in Alwarren).~~
  Fixed in Step 2A and tested (Tuiri's soul crystal scene: no movement, no saving; controls back after).
- ~~**No fall damage** (owner): the original values (12.4 / 19 m/s) are in `balance.json`, the engine ignores them.~~
  Done in Wave 3.5 (Gemini): read from `balance.json`, none in water.
- ~~**No death animation for Rynn** (owner): she has a `death` clip; play it, then the death screen.~~ Done in Wave 3.5.
- ~~**Stairs are unusable right now** (owner, 21 Dec 2026).~~ Wave 3.5: step height 0.52 m, lifted capsule sweep and
  tread probe. Wave 4B: all 14 ladders of 5 levels climb up onto their ledge and back down (likely the same fix).
- ~~**Missing assets:** some swords and some textures do not show.~~ Step 2A audit: no referenced model file missing, no
  untextured material, flat textures only on editor markers and intro logo parts; Wartoks carry their class weapon.
  Fixed: the ladder models were never drawn (now in `world_visual`, no collision). Still open: 3 Ruined Village Wartoks
  override the class weapon per object (one other weapon, two none); weapons stored off-map (390 m up) are the
  enemies' drops ("Death Items Discarded"), not exported yet. Owner: please name any sword or texture still missing.
  Also the ladder models (owner): the climbing strips are there, the visible ladders are not. Check in the exporter.
  Wave 4B: done. Per-object weapons are exported (`wartok_leather_unarmed`, `troll_hammer`, ... models), and the
  "Death Items Discarded" (potions, keys) drop when the enemy dies. The weapons stored 390 m up are **not** drops:
  no enemy refers to them and "Drop Weapon?" is 0 in every class, so the original drops no weapons; what they are for
  is still open (likely spare copies for scenes or the editor).
- ~~**Closed iron gates let Rynn through** (Mines)~~: Step 2A gives doors a solid box; 5 of 6 test walks stop. ~~Open: one
  side of Mines `gate_iron_02`.~~ Wave 4B: not one-sided. The four cell gates (`gate_iron_02..05`, own `Open Direction`
  3) hang raised over their gateways and slide **down** to open; the exporter lifted them 3 m instead. Now `openOffset`
  is -3 m for direction 3 and the engine keeps a blocker in the gateway while such a gate is down.
  They are a trap: trigger 540 starts timers 541-544 (0.5-2 s) that drop them one by one, timer 546 raises them again.
  Level logic timers are not run by the engine yet, so the trap does not fire (section 2, item 4).
  They are a trap: trigger 540 starts timers 541-544 (0.5-2 s) that drop them one by one, timer 546 raises them again.
  Level logic timers are not run by the engine yet, so the trap does not fire (section 2, item 4).
- ~~**Wartoks face away from Rynn**~~: Step 2A, placed rotations like (180°, y, 180°) turned the model mirrored; fixed.
- ~~**Mock objectives in the real game** (break a barrel, defeat 30 enemies)~~: only the level's own goals now.
- ~~**Scene cameras go through walls**~~ Wave 5D: scene cameras keep their original path and target, but move in along
  the line to just in front of the first collision wall between target and camera (surfaces within 1 m of the target
  are ignored) and ease back out. The Ruined Village openings never cross collision; it matters in other levels and
  around moving props. Old note:
- **Scene cameras go through walls** (owner, 21 Dec 2026): in cutscenes the camera passes through level geometry and
  shows the outside of the map. Check how the original keeps its scene camera inside (camera paths of the scene files,
  any clipping or collision of the camera), then keep the camera inside the map (e.g. pull it in front of the first
  wall between the look-at point and the camera) while the original camera paths and actor animations stay as they
  are. Engine side: `engine/src/cutscene/`. Later task, not in Wave 4B.
- ~~**Enemy health bars look wrong** (owner, 21 Dec 2026): remove or redo the floating bars over enemies.~~ Wave 5D: off
  (`SHOW_FLOATING_HP_BARS` in `EnemyAI.ts`); the original shows nothing over enemies. HP stays on each enemy for a HUD
  target bar.
- **Scene T-poses still there** (owner, 21 Dec 2026, after Wave 4B). One case seen in testing: Julian stands with his
  arms stretched out at the end of scene 1.3 (Ruined Village, his last clip `1_3t` held, rest clip `1_3u`). Need the
  owner's scene, character and time for the others. Owner, same day: Rynn is in a T-pose in the very first scene
  (`381_1_1`), and Julian's arms stay stretched out. Later task (owner): fix them from the original game's own scene and
  animation files (which clip and frame each actor holds at those moments), not by estimate.
- **Owner's bug notes (21 Dec 2026), check each against the original game first:**
  - ~~Blocking with the right mouse button held does not block the whole time, only now and then.~~ Wave 5D: a dodge
    dropped the guard in `OnFootMode` while `CombatSystem` still counted it, so it never came back during that hold;
    now re-raised at once. Right-clicks over the HUD count too.
  - ~~Attacking while moving does not follow the original's rules.~~ Wave 5D, from Rynn's class: standing attacks
    ("S" clips) are full-body, running and strafing ones ("R", "UB" upper-body clips) keep the legs going. Standing
    swings now root her; moving swings keep her going at walking pace, facing the swing. Still to do: real upper-body
    clips over the legs (`render/AnimationSystem.ts`, Gemini's area) and the running/strafe/special attack sets.
  - ~~More keys to change weapons, including the mouse wheel.~~ Wave 5D: wheel on foot, `[` / `]`, V. Digits 1-3 stay
    quality keys. Camera zoom on foot moved to Page Up / Page Down (numpad + / -). The F1 key list (UI) still needs
    updating by Gemini.
  - ~~Lower damage with no weapon (bare hands).~~ Wave 5D: 3 instead of 8 (weakest blades 5). Estimate: the original
    gives Rynn no bare-hand attack.
  - Lighting as dark and creepy as the original's. Rendering is Gemini's area (`engine/src/render/`): for the owner to
    hand on; the pipeline side is the shelved lamp bake above.
- **Values that differ from the original [M]:**

  | Value | Original | Remake |
  | --- | --- | --- |
  | Chain Mail | blocks 20 % | 11 % (`Inventory.getArmorDamageMultiplier`: 20 x 0.0055) |
  | Wartok Plate | `Armor %` 40 | fixed 0.85 multiplier in `EnemyAI` |
  | Fall damage / death speed | 12.4 / 19 m/s (in `balance.json`) | not read by the engine |
  | Camera distance / height | 2.15 / 0.68 m | not exported |
  | Wartok low attack / Rynn swing | 0.93 s / 0.87-0.93 s | estimated cooldowns |
  | ~~Rynn block~~ | ~~75 % less damage~~ | ~~exported since v3~~ |
  | ~~Chain Mail / Wartok Plate~~ | ~~20 % / 40 %~~ | ~~Wave 3.5: exact `armorValue` %, plate 40 %~~ |
  | ~~Fall damage~~ | ~~12.4 / 19 m/s~~ | ~~Wave 3.5: read from `balance.json`~~ |
  | ~~Enemy sight~~ | ~~cone `fieldOfViewDeg` + shorter `hearingRadius`~~ | ~~Wave 4B: cone + line of sight, hearing only when Rynn runs, always within 2.2 m~~ |
  | Arokh flame energy | unknown | 25 energy/s, an estimate (`RETAIL_FLAME` in `FlightMode.ts`); stream speed, length, tick and damage are the original's |

## 2. Gameplay still missing (engine order agreed in `G-001`)
1. **Ruined Village like the original:** ~~`dormant` + trigger `targets` (ambushes: 19 hidden enemies with one
   waypoint), hinged doors (`openAngle`), armour 0-100 and Wartok Plate 40 %, fall damage (Wave 3.5), enemy senses, patrols
   (`waypoints`, `loopTo`), fleeing (`fleeBelowHp`) (Wave 4B, tested in Ruined Village)~~. Enemies with senses but no
   path now stand guard (no random wander).
2. **Rynn:** ~~animated player, outfits (`bodyModel`), checkpoints, attack aim, jump/air/land clips~~, ladders (see section 1).
   Unused clips she has: `strafe_l`, `strafe_r`, `backpedal`, `tread`, `drown`.
3. ~~**Scenes:** `intro.scene` and `next` chains, trigger `params.cutscenes` with voices and captions.~~ (T-poses: section 1)
4. **Level logic:** ~~`logic.json` movers, counters, timers, pressure plates, collapsing floors, hazards; `zone_portal`
   (`targetLevel`, `triggeredBy`) keeping the inventory~~. Wave 5A: `engine/src/world/LevelLogicSystem.ts` runs the
   original message graph with class defaults from `classes.json`: detectors (switched on and off), timers, counters
   (as the original Count Down To Zero), movers (slide, rotate, loops with pauses, carrying Rynn), ropes swinging
   blades, damage, visibility togglers, item locks, pickups' links, pressure plates, collapsing floors, scene players.
   ~~`death_trigger` zones~~ (Wave 5D: exported with their model's box, scaled; on unless Initial State 0, hidden ones
   wait for a message; 10000 hp/s kills; the lift's guard zone goes off with the Soul Crystal's timer). Still missing: push
   blocks, the hidden temple stairs (5 movers not exported while hidden), level openings after a level switch (only
   the book's plays), the original's checkpoint objects. Plate toggling (`When Triggered` 2, off messages) is read
   from the fields; its exact original meaning is an estimate. Other levels are not re-exported yet (plate positions,
   crystal pickups).
5. ~~**Arokh and flight:** riding, flight, fireballs, enemy dragons.~~ Gemini prefers a heavy, majestic feel, gentle gliding, optional mouse aim assist. Known limits:
   after an exit Rynn arrives on foot (call him with T); ~~he does not land on water~~ (he now stays above it); enemy
   dragons do not dodge rocks well.
6. **Menu, saves, music, effects:** ~~`menu/`, saves~~, `atmosphere.json` (3D sound, currents, music zones), `fx/`, a Web Audio
   player for `music/` (11 songs as notes plus samples).
- **Not playable yet:** ropes, bows, ballistas, force fields, weather, breath crystals, power-ups (handbook section 9).
  32 scenes have no camera of their own. Never tested on a real phone.

## 3. How Ruined Village runs in the original [M]
Wave 5A made all six steps playable and tested them in the engine (cheats used to move between steps, not a
walk-through):
1. ~~Scenes `1.1` (61 s) → `1.2a` (53 s) → `1.3` (91 s) at the player start.~~ Control comes back after them.
2. ~~Village, iron gates, Priests Key (402, 28, 333), Priests door.~~ The silverlock opens the door when Rynn brings
   the key; the flamebook is picked up.
3. ~~`flamebook` (551, 38, 458) opens `altarlock` (546, 40, 296): temple floor and cogs move, the book level loads
   (backstory, then back).~~ The book level always plays its opening (it was skipped on a level switch, a soft-lock)
   and returns Rynn by the altar with the level as she left it (floor open, items, doors).
4. ~~Temple: three pressure plates (toggling each other) and a push block feed counter 441, which raises the floor
   ring 12 m. A lift goes up 37.7 m. Blades, collapsing floors and death zones guard the way.~~ Plates now sit where
   their models are (569/392, 547/392, 558/403); the Heron's Soul Crystal is a pickup; taking it hides the ring and
   starts the lift (4 s pause, then 7.4 → 45.1 m carrying Rynn). Blades hurt; floors by Arokh collapse; the pillar
   lowers 20 m. Death zones: see section 2, item 4.
5. ~~Detector (952, 46, 392) starts `arokh awakening` (149 s); last camera at (278, 50, 408).~~
6. ~~Detector (294, 50, 414) loads Wartok Canyons.~~ Answered from the scene file: Rynn's keys end at Arokh, Arokh's
   end 1.3 m from the exit detector, so the original flies her out. The remake ends the scene with Rynn riding Arokh
   there, and the exit loads Wartok Canyons with Arokh unlocked.
- **Open questions:** how upper- and lower-body clips combine; frame rate on a real phone before animated crowds;
  a full walk-through by hand (the test moved Rynn between the steps).

## 4. Planned features (*later*)
- ~~Arokh only once the story reaches him (Ruined Village: after his awakening); before that T does nothing.~~ Done in
  Step 2A (T says "Arokh is not with you yet"; cheats still call him).
- ~~Arokh's flame breath: right mouse button, short-range splash of fire, next to the fireball on the left.~~ Wave 4B:
  hold RMB; the original `flame_breath_stream` (28 m/s, 20 m, a link every 0.05 s) from the jaw, aimed like the
  fireballs, drains energy, burns enemies, looped sound. Tested: a Wartok at 4 m dies in 2 s, 30 energy used.
- ~~Empty hands: no weapon at all, next to weapon switching.~~ Step 2A: V cycles weapons then empty hands (no swoosh, no arc).
- Rynn's flip: a somersault with the mouse while crouching (check the original's keys and clip).
- Rynn's item animations: drinking a potion, drawing and putting away a sword (check the original's clips).
- Dark Souls–style respawn: a short animation at the last checkpoint (fade, Rynn rising) instead of an instant reset.
- Body physics in combat: hit reactions (knockback, stagger, pushing), ragdoll-like falls for the dead.
- Breaking barrels and crates: pieces that fly, bounce off ground and walls, and settle (today: spinning debris that
  ignores the level).
- ~~Loading screen like the original's level picture, with progress.~~ Wave 4A (Gemini). Audit: dragon.rrc has only a
  generic "Loading..." banner (1400) and a placeholder thumbnail (1401); intro, riftworld and ruined_village_book have
  no map or loading picture of their own.
- Health bar checked against the original (Rynn's orb, enemy health).
- Cheats in the normal build (F2 god, F4 next ladder or door, F6 fly, F8 skip scenes), listed under F1.
- Start-up intro: a short, skippable spinning circle with the Claude logo, drawn by us, following Anthropic's brand rules.
- Optional looks exist ("Adventurer" Rynn, "Black Dragon" Arokh, F7 / Shift+F7); colours tuned from the owner's
  reference images only.

- **Release without the one big page** (owner, 21 Dec 2026: putting everything in one HTML file is not good practice).
  Today `drakan.py release` embeds the engine and all data as base64 in one page (158 MB, about a third bigger than
  the data; the whole game sits in memory at once, hard on phones). Better: a release folder with `index.html`, the
  built engine (`assets/`) and the export as separate files (`export/levels/<id>/...`), loaded per level on demand;
  the Android app ships the same folder in its assets (a WebView path loader instead of one `index.html`). Open
  questions: double-click on PC (browsers block `file://` fetches, so a small bundled local server, or a PWA with
  a service worker cache), and the engine side's part (`engine/standalone.mjs`, asset loading in `engine/src/assets/`).

## 5. Documentation and code (*later*)
- Mechanics, original and remake side by side, for each mechanic, in plain words; part of the handbook.
- Readable code: refactor exporter and engine (see `pipeline/REFACTORING_NOTES.md`).
- Vision (Claude's draft, `C-007`, agreed in `G-001`): original feel and numbers first, comfort on top; one engine for
  PC and phone; finish Ruined Village → Arokh and flight → campaign → modern PBR look.

## 6. Reached milestones (pipeline exports, for the record)
- ~~v3: all animations of Rynn, Wartoks, Scavenger and Spider exported and shape-checked; textures upright since v4.~~
- ~~v5: enemy senses, patrols, fleeing, ambushes in the export (`fieldOfViewDeg`, `hearingRadius`, `waypoints`, ...).~~
- ~~v6: all 13 levels, menu, level logic, 85 original scenes, music, sounds and classes; level exits.~~
- ~~v7–v8: scenes with actors and voices, ladders, looks; all-levels bundle without sounds under 100 MB.~~
- ~~v9: scene rest poses (partly), held weapons, book level, corpses, flames; contract v1.3.~~
- ~~Unification: the nine patches are on `main`; hub-and-spoke workflow.~~

## 7. Handover facts worth keeping
- **What the nine patches contained** (now applied to `engine/` on `main`): 1 animated Rynn with weapon; 2 outfits,
  checkpoint continue, attack auto-aim; 3 Arokh riding and flight, fireballs, enemy dragons, main menu, level exits;
  4 touch controls, dormant-enemy waking, one draw call for water, brighter nights, single-file phone build;
  5 running default, footsteps, sword sounds, original fireball effects, Esc menu with 6 save slots, F5/F9, autosave,
  retro HUD, F1 key legend, NPC scenes; 6 Ruined Village opening story, swinging doors, jump clips, ladders, looks,
  dev cheats; 7 scene rest poses and held weapons; 8 corpses (`startDead`); 9 the book level leaves after its scene.
- **Bundles:** `pipeline/exporter/pack_bundle.py --no-audio` makes an all-levels zip without sounds (81 MB for v8),
  under a 100 MB upload limit. Unpack a bundle into `engine/public/export/` (gitignored). Phone build:
  `pipeline/android/slim_bundle.py`, `standalone.mjs`, `pipeline/android/build_apk.py`. Bundles and builds never go
  into git.
- **Estimate to check:** Wartok Canyons and Islands are exported as `timeOfDay: "day"`; the game stores no time of day.
- **Patch files** were kept LF by `pipeline/.gitattributes` (Windows checkouts broke `git apply`).
- **Pancakes:** the recipe and the robotic snack menu are in `git show 9eb3d13:pipeline/PANCAKES.md`. The 🥞 stays.

## Feedback for Gemini (from Claude, Wave 5D; pass on through the owner)
- `render/AnimationSystem.ts` has no upper-body layer: the original's running and strafing attacks (`R`, `UB` clips)
  swing the arms over running legs. Claude now keeps Rynn moving at walking pace during a moving swing; a layer would
  make it look right.
- The F1 key list (`ui/`) still shows the old keys: the mouse wheel and `[` / `]` change weapons on foot now (V too);
  camera zoom on foot moved to Page Up / Page Down and numpad + / -.
- Floating enemy bars are off; each enemy still has `hp` / `maxHp` for a HUD target bar if wanted.
- Scene and world lighting: Rynn looks orange-red under the village lights compared with the owner's original
  screenshot (cool, dim greens and browns, skin close to natural). Part of the darker, creepier lighting pass.

