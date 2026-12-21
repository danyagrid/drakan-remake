# Fixes made ✅

Bugs that are fixed, newest first, with how the fix was checked. Open bugs are in `pipeline/BUGS.md`, plans in
`pipeline/PLANS.md`. Older history: `git log` and the old `pipeline/PLANS_AND_FIXES.md` (before 21 Dec 2026 split).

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
  freeze many characters: `BUGS.md` section 1, item 4).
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
- Stairs: step height 0.52 m, lifted capsule sweep, tread probe.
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
