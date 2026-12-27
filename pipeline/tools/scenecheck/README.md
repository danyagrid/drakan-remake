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

The owner's finds of 25 Dec 2026 (most need `moves.js`):
- `climb.js`: tries to climb whatever is steep near many places. `slopeways.js` (`__slopeWays()`): which things stay reachable under the slope rule.
- `guard.js`: block with every other move. `mash.js` (`await __mash({ rounds: 300, must: 'KeyD' })`): random keys; errors, bad numbers, stuck states.
- `heights.js`: Rynn's height over the floor in a scene. `limbs.js` (`await __limbs(id, { who, min })`): joints that turn too far in one frame.
- `flywalls.js` (`await __flyWalls({ secs })`): how deep and how long dragons are inside rock.
- `film.js` (`await __film([{ name, keys, side, warm, secs, every }], { w, h })`): rows of pictures of a movement, `side` in radians round her.
- `texcheck.py` (`python -I -X utf8 texcheck.py --bundle <export> --game <game files>`): every model picture against the original's.
- `doorhits.js` (`await __doorHits({ rounds: 40 })`): every door and gate against her body. `goto.js` (`await __goto('mines')`): next level in the same page.
- `boot.js` (`await __boot('moves', 'film')`): loads check scripts, waits for the level and skips its scenes. `clipstrip.js` (`await __clipStrip([{ clip, file, from, to, times, side }])`): a clip alone.
- `soulfilm.js` (`await __soulFilm({ side: 1.57 })`): death and return in pictures, with W held. `corpses.js` (`await __corpses({ max: 12 })`): bodies solid, crossable, bursting.
- `swimlook.js` (`await __swimLook()`): way through the water against the look, 60 degrees down to 60 degrees up.
- `safespot.js` (`await __safeSpots()`, `await __safeMovers()`, `await __safeLoads()`): does she fall after a respawn or a load; also with the lift gone from under her place.
- `stairs.js` (`await __stairs()`): real steps up and down. `rampfeet.js` (`await __rampFeet({ max: 12 })`): feet over slopes; both need `moves.js`, `safespot.js`.
- `neck.js` (`await __neck({ rounds: 200 })`): joints the running clip has no data for stay straight whatever she did before. `headangle.js` (`await __headAngle()`): where the head points per clip.
- `opening.js` (`await __opening({ skip: [0, 1, 2, 'title'] })` on a page without `?level=`): logos, title, menu, New Game.
- `../re/unused_fields.py --export <export>`: fields of the original's classes that no code of ours names.
- `soak.js` (`__soak(['mines', ...], { places: 40, secs: 6, seed: 1 })`, result in `window.__soakOut`, `__soakDone`; needs `goto.js`): random play with the whole game step.
- `../re/field_readers.py --rfl <file> --decomp <file> --from 0x55 --to 0x72`: which functions read a class field.
- `regress.js` (`__regress()`, results in `window.__reg`, `__regDone`; needs `boot.js`): moves, guard, stairs, owner bugs, reactions, levers, walls, pieces, bodies, doors, levels 2 to 4 in one go.
- `title.js` (`__title(sec)`, `__guest(name, at)`): the title scene at a given second, with the guest on the branch (`geralt_swords`, `geralt`, `owl`).
- `autosave.js` (`__autosave()`, needs `goto.js`): the autosave of each level start, restart, early death, the book. Puts the browser's autosave back at the end.
- `memory.js` (`__memory([...levels])`, rows in `window.__mem`; needs `goto.js`): what stays in memory from level to level.
- `routes.js` (`await __routes({ seconds: 60, message: false })`, `__senses(20)`, `__routesAll([...levels])`, rows in `window.__ra`; needs `goto.js`): creatures on their way points, by message, and what they hear.
- `routefilm.js` (`await __routeFilm([[id, pointId]], { cols, every, w, h })`): a creature at its way point in pictures.
- `onfloor.js` (`await __onFloor([...levels])`, rows in `window.__of`; needs `goto.js`): who falls or dies in the first five seconds.
- `overlays.js` (`await __overlays(level, [...scenes])`, rows in `window.__ov`): head, neck and arm clips of scenes that never show.
- `headless.mjs` (Node 22; usage at the top of the file): one check in a hidden browser of its own, with memory and time limit; `stalls` holds the call stack of a page that does not answer. Two at a time at most.
- Disk space: keep the browser profile of every run (saved games, settings). When space is short, empty only its `Default/Cache`, never while its browser runs (rule 25 of `pipeline/handbook/TESTING_GUIDE.txt`, `pipeline/SAFEGUARDS.md` section 2).
- `freeze.js` (`await __freeze()` in the first tab, `__frozenAt()` in a second one): which code ran when a page stopped answering.
- `hanging.js` (`await __hanging()`, needs `goto.js`, Wartok Canyons): every hanging spider: hangs, lets go, sinks, strikes, lands; one struck and one killed on its thread.
- `nerves.js` (`await __nerves('mines')`, needs `goto.js`): running from dragon breath inside and outside 6 m, share that cowers, turning on another creature and back, the two cries.
- `dropped.js` (`await __dropped(['mines', 'volcano'])`, `await __covers('mines')`, needs `goto.js`): weapons that fall with a limb or at death, where they lie, their sound, what Rynn is offered, what a saved game keeps; orcs
  behind cover (`side` -1: right behind it, seen from Rynn).
- `weaponnames.js` (`await __weaponNames(['ruined_village', 'volcano'])`, needs `goto.js`): every weapon and bow shows the original's name, in her hand, when taken and on the ground.

## Checks that play like a person, and abuse the game (25 Dec 2026, release b16)

Load them like the others (copy to the served export as `zz_<name>.js`, `headless.mjs --load ...`); remove every `zz_*` before a validator run or a release. `goto.js` first where noted.

- `asplayer.js` (`await __asPlayerAll({ fps: [40, 60, 144] })`, needs `moves.js`): Rynn with several keys at once, taps, blows on the run, the mouse turning; every picture looked at for leaps, flicker, jerks, sliding feet.
- `asarokh.js` (`await __asArokhAll({ fps: [40, 60, 144] })`): the same for Arokh, in the air and on the ground.
- `swimedges.js` (`await __swimEdges({ walls: 12, edges: 12 })`, needs `moves.js`): swimming against walls and over edges.
- `waterjump.js` (needs `moves.js`): jumps and falls into water, swimming ashore, walking out.
- `rollfence.js` (`__through(n)`, `__fence(ids)`, needs `moves.js`): passing through living creatures; the side jump over a fence.
- `slopeways.js` (`__slopeWays`, `__slopeLimits`, need `reachwalk.js`; `__steepThings()` alone, a second per level): what a slope limit cuts off.
- `reachwalk.js` (`await __reachWalk({ start, targets })`): can she walk there?
- `camwalls.js` (needs `goto.js`): does the camera look through a wall? `bad`: the middle or two corners of the picture are behind it; `thin`: one corner.
- `flyout.js` (`__flyOut()`, `__flyRam()`, needs `goto.js`) and `highexit.js` (`await __highexit(from, to, places)`): out of the map; arrivals from odd exit places.
- `glide.js` (`await __glide({ only, ride, seconds })`, needs `goto.js`), `turnwatch.js` (`await __turnwatch(/name/, 9)`): creatures that glide, turn on still feet or drop into place.
- `rising.js` (`await __rising()`, needs `goto.js`): dies in every way, looks where she is after getting up.
- `bodies.js`: every person of a scene in every frame: hops and sinking. `bodystays.js`: does a body stay where it fell, through a visit elsewhere and back?
- `insight.js`: can a body vanish while on the screen (its sphere against its joints)?
- `soundlog.js` (`await __soundlog({ near, seconds })`, needs `goto.js`): every sound and loop while riding, landing, dismounting. `openingsound.js`: what is heard while the game opens, by the browser's real rules (`headless.mjs --sound real --press 2.5 --early ...`).
- `moversounds.js` (`await __moverSounds(secs)`, needs `goto.js`): gates, lifts, blades: start, running and stop sound; no loop goes on while the thing stands still.
- `flame.js` (`__flame({ seconds: 30 })`): Arokh's flame with the button held down.
- `crossbow.js` (`__crossbow(n)`): every piece of a broken crossbow. `arrowback.js` (`await __arrowBack(30)`, needs `goto.js`): shot arrows stay, are taken back or break.
- `arokhtraps.js` (`__arokhTraps()`): which traps hurt Arokh.
- `dragonfight.js` (`await __dragonFight({ n, secs, move, kill })`): what each enemy dragon does. `dragonduel.js` (`await __dragonDuel({ n, secs, dodge })`, needs `goto.js`): a real duel on Arokh, both sides shooting.
- `arokhalone.js` (`await __arokhAlone(id)`, `await __arokhBites(id)`, needs `goto.js`): Arokh without his rider: fights, follows, comments; the bite. Islands and Canyons: `--draw 40`.
- `ships.js`, `people.js` (need `goto.js`): the pirate ships; every person and creature of a level in picture sheets.
- `loadhitch.js` (`__loadHitch(seconds)`): hitches in the first seconds after loading.
- `shots.js` (`await __shots([{ at, look, name }], { cols, quality })`), then `python shotsave.py <result.json>`: pictures of any place, for looking at.
- `whatis.js` (`__whatis([{ at, look, px }])`): what is seen at this point of the picture?
- `pipeline/tools/completeness.py`: compares an export with the original: every model, clip and script that is not in it. Run after every export.
- `wholegame.js` (`await __wholeGame({ scale: 1 })`, needs `goto`, the playthroughs, `journey`, `finale`): the whole game in one session, New Game to the credits; `scale: 1.9` is Impossible.
- `decisions.js`: `__healthScale([levels])` (everyone's health on every difficulty), `__bareGuard()` (pose and real blows), `__surfaceDive()` (needs `swimlook.js`).
- `arrivals.js`: `await __arrivals([['mines','grotto','ride'],...])`: through the real exits, on foot and riding, then what a player does first; save, load, back again.
- `allscenes.js`: `await __allScenes()`: every scene of the open level, watched and skipped, with all its figures, clips and sounds, and the state it leaves behind.
- `ears.js`: `await __ears()`: does moving the listener cost more and more, also with the sound suspended?
- `duel.js`: `__duels(list, { scale, rounds })`: a player that blocks and strikes against one creature at a time: can Impossible be won?
- `headless.mjs`: a page that hangs also gets `busy`: which process of its browser works, and its memory.
- `river.js`: `await __river(from, to)`, in slices; one long call blocks the page for minutes.
Added 26 Dec 2026:

- `hover.js` (`await __hover({ places: 25, compare: true })`, needs `moves.js`): she runs on against whatever is there, from places all over the level: hangs in the air, shakes? `compare` runs the old rule too. `shiver.js`
  (`await __shiver([x, y, z, yaw], secs)`): one such place, height by height.
- `swimtrace.js` (`await __swimTrace([x, y, z, yaw, look], secs)`, needs `moves.js`): one place that `swimedges.js` complains about, step by step. Its flags "in and out" 3 and "pose flips" 4 are also what leaving the water looks like: look before judging.
- `blowgap.js` (`await __blowGap({ kinds: /wartok/, n: 6, secs: 6 })`, needs `goto`, `moves`): how far is the weapon or claw from her when a blow hurts her? About 0.4 m between joints is a touch.
- `arrivalcam.js` (`await __arrivalCam([['mines', 'grotto']])`, `await __hairInRise()`, needs `goto`): does the camera travel after an arrival? How far does her hair turn while she gets up?
- `skim.js` (`await __flameWalls()`, `await __skim()`, needs `goto.js`, Arokh ridden): flame behind walls; flying down into the ground and on along it.
- `throwers.js` (`await __throwers({ secs, foot, first })`, needs `goto.js`): do the giants lift and throw, and do they hit? `icebreak.js` (`await __iceBreak({ n })`): frozen creatures burst when struck.
- `looks.js` (`await __looks([/name/])`, needs `goto`, `shots`): pictures of creatures close up with what they hold. `fields.js` (`await __fields()`): force fields are solid, red and spark.
- `strikes.js` (needs `moves.js`): `__strikes([weapon ids])`: which swing for which keys, how long, when the swoosh comes, against the original's table. `__hitSounds()`: what every creature of the level sounds like
  when struck, and of which material. `await __loadingMusic([levels])`: nothing of a level is heard while its loading screen is up (needs `goto`).
- `cliptrace.js` (needs `goto`): `await __startsOver([scene ids])`: clips of a scene that start over just before the next one; `await __clipTrace(scene, person, from, to)`: one person, picture by picture.
- `landing.js` (needs `shots.js`): `__landing({ pictures: true })`: Arokh comes down, clip by clip; `__restPose()`: is his pose of rest clean after every other clip?
- `../unused_data.py --bundle <export>`: original data that is exported and that no source file names. Run it after every new export and before every release.
- `scenepops.js` (needs `goto`): `await __scenePops([scene ids], { rate: 144 })`: every visible figure that leaps up or aside. `footslide.js`: `await __footSlide([ids])`: feet that slide. `bodytrace.js`: one figure, picture by picture.
- `treestand.js` (needs `moves`): `await __treeStand({ toggled: 1 })`: does any surface near a tree hold her, also after hide and show? `treeclimb.js`: `await __treeClimb({ rough: 1 })`: can she get up there by running and jumping?
- `roomfloor.js` (needs `moves`): `await __roomFloor(959, [[x, y, z]])`: does a house that is switched off drop her? `roompush.js`, `fallthrough.js`: pushing at walls, playing at random, does she fall out of the level?
- `whoflees.js` (needs `goto`): `await __whoFlees()`: which kinds of creature run away with 1 health left. Only orcs and trolls (class 49) may.
- `feeding.js`: `await __feeding({ far: 8, secs: 25 })`: does a scavenger go to a dead body and eat, and does it stop when she comes?
- `queenmoves.js`: `await __queenMoves({ species: 'queen' | 'succubus', secs: 40, n: 2 })`: one flyer against a target that stands still: its states, hits, and the longest way its body moves in one step. Levels: succubus_lair, volcano (queen), islands.
- `caves.js`: `await __caves()`: Rynn in and out of every cave entrance of the level, by the same and by the next one: where Arokh waits and whether he comes. `cavesides.js`: which side is outdoors.
- `floors.js`: `__floors()`: every breaking floor: shakes for its pause, tips, falls; floors of several bricks brick by brick, with their sounds.
- `bleeding.js`: `await __bleeding()`: seconds from a lost limb to death against the class's rate.
- `seamturn.js`, `zoneturn.js`: does a passage piece / a death zone fit its place at this turn or at another quarter turn?
- `bowview.js`: `await __bowView({ scene: '381_1_1' })`: the view along the bow, on, off, and everything that must end it; does the arrow go where one looks?
- `afterscene.js`: `await __afterScene({ only, from, to, save })` (`save: true`: also after saving and loading): after every scene of the level: does everybody and everything stand where the scene left it, once, and can what is chained not be ridden?
- `nopicture.js`: `await __noPicture()`: surfaces without a picture and stand-ins that are seen. `watershots.js`: `await __waterShots({ n: 2 })` (`--draw 1`): water and lava twice, half a second apart; `moved` must not be 0.
- `blows.js`: `__blows(['battle_axe'])`: blows each creature takes, really swung; `await __blowReach(['battle_axe'])`: from how far a blow counts, ahead, aside, behind. `bladereach.js`: where the blade is.
- `portraits.js`: close-ups from the front of who stands near a place. `jump.js`: her jumps against the original's rule. `headclips.js`: heads in scenes. `arokhflame.js`: the flame against his mouth (`--draw 1`).
- `widescene.js`, `widefilm.js`: a scene at 21:9 and 165 Hz: jumps, vanishing, sliding feet; and its film.
- `ladders.js` (needs `moves.js`): `await __ladders()`: every ladder: takes hold, climbs, holds still, over the top, lets go without being caught again.
- `duckhits.js` (needs `moves.js`): `await __duckHits(['leather'], ['long_sword'])`: which blows meet a creature that ducks. `swinglog.js`, `bodysize.js`: one swing in numbers; how thick a creature is.
- `flyrules.js`: `await __flyRules()`: Arokh's speeds and turning against the original's; `await __ramWalls()`: 400 flights into walls. `moves_arokh.js`: `__ar()`: his clips.
- `swimtrace.js`, `swimshots.js` (`--draw 1`): where she floats. `stridelist.js`: `await __strideList()`: legs in scenes that do not go with the path, and why they were left. `legpace.js`: one of them in numbers.
- `guesses.js` (`__guesses()`, Volcano and Ruined Village): one line per guess the original's code settled: pushed rocks, pace of creatures, hits while ducking, turrets, Arokh's headroom, turning feet.
  `rockroll.js` (`__rockroll()`): rolling rocks against the original's formula on a made-up plane; `__orcRock()`: the orc's boulder in the Ruined Village.
- `others.js`: `__others()` (Grotto, Wartok Canyons, Alwarren): shots between creatures, "Attack Others", giants' feet, way points, her 0.2 s, room over Arokh's wings; `__duel()`: two dragons fight for 30 s;
  `__floorsLie()`: broken floors stay on the ground; `__answer()`: when Arokh sets off and answers.
- `blasts.js`: `__blasts()` (Grotto, Wartok Canyons, Islands): blasts against creatures, creatures against dragons, when a power leaves her, lightning's cone.
- `scenelifts.js`: `__sceneLifts([ids], 1.2)`: whom our floor rules move further than 1.2 m from the scene's own height. Known and right: people running down slopes, the mining slave of 1.2a.
- `scenetrace.js` / `scenefloor.js`: one figure picture by picture (`__sceneTrace`), or with the floor below and the lowest point of the body (`__sceneFloor`). For every row of `__scenePops` that the scene's keys do not explain.
- `settled.js`: `__settled()` (every level): traps, things pushed over, pace, heads, claws, quick bite, blasts, "I can't use that". `__around({ spots, trace })`: a creature with a wall of 1.5, 3 or 5 m between it and
- `shots.js`: `__shots()` (any level; push block: ruined_village, snow: grotto, slaves: mines): speed every kind of shot reaches, the shooter's speed, pitch of launch sounds, slaves passing each other, the panic roll, the push grunt, "can't reach", snow
- `loose.js`: `__loose()` (any level on foot; a loose rock: mines): what burns, limbs with health, what a blast throws, the axe off rock, walking up to a thing, distance between creatures, creatures on steep land. Fails on the build before it (10 lines).
- `lastopen.js`: `__lastOpen()` (any level with creatures): ways out of a dead end, no way at all, rocks thrown back, who burns and turns dark, Arokh's room for take-off. Fails on the build before it (8a8ce4c).
- `poses.js`: `__poses()`: resting, getting up, settling, sleeping with each creature's own clips; fear of Arokh; pulsing lights.
- `spidercave.js` (`goto.js`, `strides.js`, `hops.js`): `__spiderCave()`: the whole way out of the spiders' cave of Wartok Canyons.
- `strides.js`: `__strides([[x,y,z], ...])`: Rynn goes from place to place, on foot, else waddling, else rolling. `hops.js`: `__hops([[from, to], ...])`: how many of her jumps land there.
- `bowlook.js`: `__bowLook({ bow })`: picture sheet and numbers of the view along the bow in every pose.
- `opensky.js` (`goto.js`): `__openSky([[x,y,z,'name'], ...])`: how many drops are drawn with the camera there.
- `globe.js`: `__globe()`: red, claw and mark painted, nothing in the HUD from blob addresses. `firefox_look.mjs --prefs <json> --clip 300,220`: settings of a player's Firefox, a corner only.
- `start_look.mjs`: starts a new game by clicks and tells when and by what the globe is hidden.
- `release_look.mjs`: pictures of a finished release or an address at several window sizes, with steps. `firefox_look.mjs`: the same idea in Firefox with an own empty profile.
- `asdrawn.js` (needs `goto.js`): `__asDrawn([ids], { rate: 144 })`: every figure, every picture: under the floor, in the air, hops and slides that we add to the scene's path; `{ feet: 1 }`: how fast the carrying foot slides; `{ raw: 'name', from, to }`: one figure.
- `wdleft.js` (`moves.js`): `__wdLeft({ keys, turn, seconds })`: her body picture by picture while keys are held and the view turns. `clipdrift.py --bundle <export>`: clips that creep and snap back, without the game.
- `wallpass.js` (`moves.js`): `__wallAbuse(null | [[x,y,z]], { ms })`: random play in rooms, every face she passes; `__wallPass([[x,y,z]])`: planned jumps at walls. `wallholes.js`: `__wallHoles([[x,y,z]])`: walls that are drawn and not solid.
- `feetplay.js` (`goto.js`): `__feetPlay({ only: /wartok/ })`: the carrying foot of creatures in play. `legs.js`: `__legs(id, name, from, to)`: does a figure's clip still run?
- `bowdeath.js`: `__bowDeath({ part: 'bow' | 'death', bows, only, soul })`: shoots with every bow in every movement and looks at her hands; dies in 14 situations.
- `solid.js`: `__solid({ part: 'drift' | 'arokh' })`: running and turning without drifting; nobody walks through Arokh.
- `heard.js`: `__heard()`: song and background noise, fresh, after a save and from an old save.
- `placed.js`: `__placed()`: every kind of sound the level placed: loudness, silence, messages, left and right, measured at the loudspeakers.
- `lifts.js`: `__lifts({ part: 'lifts' | 'boxes' })`: under every lift and in every death box.
- `footing.js`: `__footing([[x, y, z]])`: Arokh on slopes, claws against the ground.
  Rynn. `__lowRoof()`: Arokh lands by himself under low rock, not under open sky.
- `stops.js`: `__stops()`: seconds until she stands after the key is let go (0.2), running, walking, sideways, after a jump.
- `tremble.js`: `__tremble([[x, y, z]], { trace })`, `__trembleAt([x, y, z], half width, step)`: does she come to rest in tight places (eight sides, on foot and crouched)?
- `lowways.js` (`goto.js`, `strides.js`): `__lowWays({ box, grid, secs, more, walk })`: every low opening of a level between places where she can stand; she walks each, both ways.
- `lowjudge.js` (`reachwalk.js`, `strides.js`): `__lowQuick(ways, { secs, skip })`: does a low body get through at all, and does she? `__lowWhy(quick.stuck)`: slope, rays and body height where she stops. `__lowJudge(ways)`: ways round and what lies behind (slow).
- `edgefall.js`: `__edgeFall([x, y, z])`: can she fall out of the world there? `__airWay([x, y, z], { goal, grid })`: is there an open way through the air? `dropin.js`: `__dropIn([[x, y, z]])`: a fall in real play, with her state.
- `liftride.js`: `__liftRide()`: she stands on every lift while it goes: jerks, height over it.
- `reachwalk.js`: new option `near` (default 1.5 m): how near counts as reached.
