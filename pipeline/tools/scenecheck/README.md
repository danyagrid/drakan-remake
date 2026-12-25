# Scene checker

Full testing method, every tool and the regression set: `pipeline/handbook/TESTING_GUIDE.txt`.

Plays a scene chain frame by frame in the running game and flags motion bugs: late or missing actors, frozen poses,
jitter, whole-body swing, root and body snaps, sunk or floating actors, objects moving while their carrier stands still,
end positions and duplicates. It reads the game only and writes nothing.

1. Serve a bundle with cheats: `python pipeline/drakan.py serve --bundle <bundle> --cheats`.
2. Copy `probe.js` into the bundle folder (it is served under `/export/`), e.g. as `zz_probe.js`; remove it afterwards.
3. In the game page console: `eval(await (await fetch('/export/zz_probe.js')).text())`, then
   `await __sceneCheck('<level>', '<first scene id>')`; full flags are in `window.__sceneCheckResult`.
4. Look at the flagged moments on screen (freeze the scene at that time, screenshot), then note real bugs in
   `pipeline/PLANS_AND_FIXES_*.md` (Part 2).

Known limits: thresholds are rough; the ground ray starts at head height, so actors under low roofs can still read as
sunk; replaying a scene in the same session can leave kept actors and show a false duplicate.

Other tools here (same loading: copy into the bundle folder, `eval` the fetched text, remove afterwards):
- `runall.js`: runs `probe.js` over a list of scenes of the loaded level (`__runAll(level, ids)`).
- `stutter.js`: small hitches the scene checker misses (`__stutterCheck(level, id)`: pops, jerk, loop seams, clip
  time rewind/stall, stop-go, foot skate, 30 vs 60 fps; `__stutterLive(level, id, seconds)`: frame times and pixel
  change per drawn frame). The skate detector is noisy on root-motion clips: read it per actor, not as a count.
- `jitter.js`: scenes with uneven, seeded frame times (`__jitterScene(level, id, {seeds})`): body jumps without a
  camera cut and bodies that get up from a death or fall; `__jumpWatch(s)` and `__arokhCallTest()` in play.
- `cliptail.py` (python, `--bundle <dir>`): clips that end with a long, large move (a loop closed over too long a gap).
- `behaviour.js`: Rynn's controls with real input (`__behav()`).
- `enemy.js`: one enemy's behaviour next to Rynn (`__enemyTest(i)`).
- `collide.js`: walks Rynn at doors and solid props (`__collideTest(n)`).
- `animtiming.js`: every clip the game plays vs its recorded length (`__animTimingStart()`, play, then
  `__animTimingReport()`; or `await __animTimingSweep()`): flags sped-up, slowed or cut-off animations.
- `playthrough_l1.js`: Ruined Village from New Game to the level exit through the real systems, stages A-E
  (`__playthroughL1({ fastScenes: true })`, or `{ from: 'E' }` on a game already that far; poll `window.__pt` and
  `window.__ptDone`). Load the page with `&cheats&bgtick`: the script measures game steps per second first and stops
  below 20. Movement shortcut: Rynn is placed next to each target; every action uses the normal input and systems.
- `overlaps.py` (Python): `--bundle <dir>` lists large level objects inside each other in every level.
- `reach.js`: levers and pickups from rings of standing spots (`__reachScan()`: through-wall, missing, unusable,
  enclosed) and dormant enemies seen from their trigger's outline (`__popinScan()`).
- `baseline.js`, `airscan.js`, `posewatch.js`: scene traces, air scan, pose watch (see the testing guide, Part 3).

- `posejumps.js`: Rynn's and enemies' movements with real key input (`await __poseJumps({})`): bones that jump in one frame,
  poses shown under 0.1 s, enemies standing still for single frames. `reach.js` also has `__leverSides()`: levers usable
  from the wrong side of a wall.

Hazards and moves (24 Dec 2026). Each steps only the systems it needs and restores the level afterwards:
- `traps.js` (`__traps()`): moving traps: do they move, whole damage, the longest safe moment. `hazards.js` (`__hz()`): every deadly zone, and boulders
  on Rynn and an enemy. `boulders.js` (`__boulders()`): bounce, health, breaking, loading. `shooters.js` (`__shooters()`): every generator whose shots hurt.
- `river.js` (`__river()`; set `window.__cur` to the `currents` of `atmosphere.json` first): where each current carries her.
- `moves.js`, `moves_more.js` (`__mv()`, `__sa()` ...): Rynn's moves on a private clock. `moves_arokh.js` (`__ar()`): Arokh's.
- `playthrough_l2_l3.js` (`__playthroughL2()`, `__playthroughL3()`), `navaros.js` (`__navaros()`): the way through, by the real scripts.
- `journey.js` (`__journey([[from, detector, to], ...])`): from level to level through the real exits.

Regressions of the owner's bug list (24 Dec 2026). Run these after every change to Rynn, fights, light or collisions:
- `owner_bugs.js` (needs `moves.js`; `await __ownerBugs()` in Ruined Village): trees, swimming height, flips, drop after a scene, breaking bow,
  weapon keys with sound, fog and light, difficulty.
- `fight.js` (`await __fight('spider', { call: ['spider_01'], weapon: 'long_sword' })`): a real fight; hits, how far a creature gives way, deaths.
- `walls.js` (`await __walls(5)`): a creature on the other side of a wall must not hurt her. Always run a control in the open too.
- `river.js`: also counts waterfalls (`onFootMode.onWaterfall`).
- `scenejumps.js` (`await __sceneJumps(level, ids, { fps: 30, min: 0.05 })`): figures that jump although the camera does not cut.
- `look.js` (`await __look('medium')`): four views of a level side by side with their mean brightness (0 to 255); look at the picture too.
- `levers.js` (`__levers()`): every lever, crank and button can be used from somewhere beside it.

The way through the whole game and the finds of 24 and 25 Dec 2026:
- `useall.js` (needs `playthrough_l2_l3.js`; `__useAll()`, result in `window.__ua`): uses everything in a level and lists what stayed silent, shut or hidden. Run it in
  every level after a change to the logic. "Silent" is a question, not a fault: follow its links in `logic.json`.
- `playthrough_l4.js` (`__playthroughL4()`, Grotto), `arrowpuzzle.js` (`__arrow(1..3)`, Volcano), `riftcrystal.js` (`__rift(1..3)`: all six settings of the
  lock, the plates, taking the crystal), `finale.js` (`__finale()`, Riftworld to the credits; waits for `window.__fin.go = true` before the last fight).
- `everyone.js` (`await __everyone(id)`), `everyone_all.js`: every person of a scene in every frame: over or under the ground, sudden steps, clips that start over.
- `feetabove.js`, `sceneheight.js`, `transitions.js`, `strip.js`, `pair.js`: one actor's feet, hips, pose changes, picture strips, two actors.
- `livescenes.js`: scenes without a camera, which run while the game goes on.
- `doors.js` (`await __doors()`): every hinged door spammed with E. `pieces.js` (`await __pieces({ max: 12 })`): broken boxes and their pieces.
- `reactions.js` (`await __reactions()`): flinches, armour, swimming, blood. `blades.js` (`await __blade('long_sword')`): blur and fire. `surfacelight.js`: light.
