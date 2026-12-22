# Testing guidelines (Claude; owner-approved method, 21 Dec 2026)

Keep it simple. What to notice in characters: `pipeline/BEHAVIOUR_CHECKS.md`. Goal: find what the player would see, before the owner does.

## Rules
1. **Original first.** The original game files are the reference; OpenDrakan is read-only documentation. Before
   calling something a bug or a fix, check what the original data says (clip flags, keys, events, root motion).
2. **Don't make things up.** Say how each fact was found: *seen* (on screen), *measured* (script), *confirmed*
   (read in data or code). Unknown causes stay "unknown". Never write "fixed" without checking it the same way the
   bug was found.
3. **Look like the player.** Check motion over time, not one frame: poses, feet on the ground, who is in the shot.
4. **Cheap but complete.** Script over every case first, then look at a few flagged moments on screen.
5. **Share the link.** Post the local test link (with `&cheats`) whenever testing, so the owner can watch.
6. **No regressions go through** (owner, 22 Dec 2026). Before every commit, rerun every check that passed before,
   not only the new one. If one fails, fix it or drop the change: it is never committed or reported as done.
   Regression set for Ruined Village (grow it with each pass):
   - validator 0 errors after a re-export; `npm --prefix engine run build` 0 errors;
   - `stutter.js` on all five scenes (no fpsdiff, no new seam flags) and the scene checker (no new sunk, floating
     or jump flags);
   - logic chains as the player plays them: crystal -> all six stair pieces appear and lower; temple floor before
     680; temple plates -> floor ring (once working);
   - pickups lie still; doors, ladders and blocking still work (control test);
   - `animtiming.js` (`await __animTimingSweep()`, once with `&god` and once without): no clip played more than 10 %
     faster or slower than recorded, none cut off (Wave 6: roll, landing and flinches were sped up to 7.6x);
   - `posewatch.js` (`await __poseWatch({ seconds: 20 })` while fighting, rolling, jumping, mounting; and
     `__poseWatch({ seconds: 75, scene: '<scene json>' })` for each of the five scenes): 0 weight dips (a character's
     applied clips add up to less than 1, so it blends toward the T-pose) and no pose jump that the clip data does not
     explain (each jump is listed with its clips: check blend 0 / cut keys in the scene file before calling it data).
     Wave 6: a T-pose blend after every standing swing, and a paused finished scene clip held at full weight under
     all later ones (Rynn flipping 180 degrees in 1.1 at 55 s);
     Its scene part needs no video, only the scene file: `speed` (a speed-0 clip must hold its frame), `stale` (no
     clip but the one the file has playing keeps weight 2 s after a switch) and `float` / `sunk` (lowest bone vs the
     ground under it). All three must be 0 on the five scenes;
   - fpsdiff judged on a second full pass of the scenes in the same order (the first pass after a reload is noisy);
   - on-foot camera start view 2.15 m / 0.68 m; Rynn's swings last their clips (0.77-0.93 s); enemy attacks hit;
   - push block moves with real input and stops at walls and ledges.
   - `playthrough_l1.js` (`__playthroughL1({ fastScenes: true })` on `&cheats&bgtick`): all stage A-E steps OK;
   The browser pane must be showing while testing: a hidden pane gets no frames and the game does not advance.
   A pane the app throttles can also report itself visible and still run at 1.5-10 fps (Wave 6): load test pages
   with `&bgtick` (it now also steps the game when frames stall) and check game steps per second before judging
   timings or fights.
   - use through walls: for every lever and pickup, place Rynn at each standing spot in reach (rings of 0.6-2.2 m)
     and compare the engine's prompt with a chest-to-object ray; no prompt through a wall, and a prompt at every
     clear spot within 1.4 m; every pickup usable from 0.6-1 m;
   - enemy pop-in: for every creature trigger, the dormant enemies it wakes should not appear in plain sight of
     someone standing in the trigger (ray from eye height in the trigger to the enemy's chest);
   - start test sessions with `&god` (god mode from the start; F2 toggles it): teleporting Rynn around for probes
     otherwise gets her killed, and a dead Rynn gets no prompts (a false "everything broke").

## Cheats: use them, they make tests fast (owner, 22 Dec 2026)
Cheats are for testing and encouraged. Serve with `--cheats` (or run the dev build) and open
`http://127.0.0.1:<port>/?level=<id>&cheats&god` (add `&bgtick` for a page that may be hidden). Post that link.
- URL switches: `&cheats` enables the dev cheats; `&god` starts in god mode (no damage, so long probes are not cut
  short by enemies or falls); `&bgtick` keeps the game running while the page is hidden (parallel instances).
- Keys (shown in the F1 list): F2 god mode on/off; F4 jump to the next ladder or door; F6 fly / no-clip (WASD, Space
  up, C down); F8 skip all scenes.
- Page scripts: `window.__engine` gives the systems (teleport with `onFootMode.placeAtSpawn`, level logic
  `receive`/`getState`, enemies, collision raycasts). Use them to put Rynn where a test needs her instead of walking.
- Turn god mode off for tests about damage, death or falls (or read the damage before god mode cancels it).

## Steps
1. Serve a bundle: `python pipeline/drakan.py serve --bundle <bundle> --cheats`.
2. Run the scene checker on the scenes involved (`pipeline/tools/scenecheck/README.md`).
3. Group the flags by kind and actor; drop known noise (weapons in a hand, replay leftovers).
4. Freeze the scene at each strong flag, put the camera near the actor, take one screenshot.
5. Write each bug in Part 2 of `pipeline/PLANS_AND_FIXES_*.md` (bugs only, no fixes): scene, time, actor, what is wrong, seen/measured, cause or
   "unknown", and whether it differs from the original.
6. Give the owner a numbered list and let them choose what to fix.
7. After a fix: rerun the same check and look at the same moment again; move the bug to Part 3 (fixes made) of `pipeline/PLANS_AND_FIXES_*.md`.

## Character behaviour (after every gameplay fix)
A fix can break the controls around it (Wave 5D: blocking broke after other fixes). After any change to combat,
movement or animation, retest Rynn's basic actions in 2-3 levels, with real input (mouse and key events on the
canvas, not direct calls), and watch her pose over time:
- block: hold right mouse; the guard stays up, steady, the whole hold, also during and after moving or a dodge;
- attack: standing and moving; she swings, damage lands, she keeps walking or stays rooted as the original says;
- move, run, jump, crouch, ladders; switch weapons (wheel, `[` / `]`, V);
- combinations: block then attack, attack while turning, switch weapon while blocking.
Record each as pass or fail with the measured values (bone angles over the hold, speed, state flags).
- **Natural movement:** compare her speed with the clip that plays and with the original class fields (walk 0.4,
  run 1.1, strafe 0.5 lu/s; 1 lu = 4 m). Moving with no leg clip, or faster than the clip's legs, is sliding.
- **Compare with the original:** list the original clips for the action (class fields such as `Block`, `Walk2Ready`,
  `Strafe Attack L UB`); a move the original has no clip for is a question for the owner, not a guess.
- Script: `pipeline/tools/scenecheck/behaviour.js`.

## Always against the original (owner, 22 Dec 2026)
Keep the original game in mind in every test: the question is always "is this how the original looks and behaves?",
not "does it look plausible?". Check the original's own files first (unpacked game data: clip headers and keys, scene
records, class fields), then the video through the owner, then OpenDrakan docs. No original reference = "unknown".
- Things we add on top of the original count as bugs too: idle objects (pickups, levers, props) must behave as in the
  original. Pickups lie still (no spin, no bob; owner, 22 Dec 2026). Check spin, bob, glow and sound of idle objects,
  and grep for per-frame `rotation.* +=` or `Math.sin(elapsed...)` on objects the original keeps still.
- Set the level up as the player would before a scene: fire its logic chain first (pick up the crystal, put the
  book on the altar) so movers, floors and stairs are where the original has them. A "sunk" flag on stairs in 680 was
  only the temple floor not yet slid open by the probe.
- Rynn and other actors on stairs and slopes: watch the feet against each step (toe height vs tread), not only the
  lowest bone; check channel overlays blend in over their own blend time (a full-weight snap reads as a swing).

## Find new methods yourself (owner, 21 Dec 2026)
Don't wait for the owner to point out a kind of bug. For every bug found, ask what general check would catch all bugs
like it, build that check, run it over all levels, and add it here and to `pipeline/BEHAVIOUR_CHECKS.md`.
Before each test pass, go through the gaps list below and pick what is not covered yet.

**Tools** (`pipeline/tools/scenecheck/`, see its README): `probe.js` + `runall.js` scenes; `behaviour.js` Rynn's
controls; `stutter.js` small motion hitches; `enemy.js` enemy behaviour; `collide.js` walk-into collisions; `overlaps.py` objects inside each other.

**Methods found so far (and the bug that taught them):**
- Scene checker per frame (T-poses, swing, frozen, sunk, carrier): owner's scene report.
- Control test with real input and pose over time: block broke after fixes.
- Compare speeds and clips with the original class fields: sliding block and attack.
- Object overlap scan of placed level objects: owner's ship inside a ship.
- Scene actor vs level object link (`entity`): the same ship; any scene copy of a level object can show twice.
- Walk-into test: Rynn against doors and solid props.
- Enemy test: running on the spot, overlapping Rynn, sliding, floating.
- Stutter checker (`stutter.js`): owner saw "a little stuttery" animations. Fixed 60 fps: bone angular-speed pops and
  jerk, loop-seam pops, clip time rewind or stall, root stop-go, planted-foot skate; a 30 vs 60 fps rerun for motion
  that depends on the frame rate; live: frame times and per-frame pixel change (repeated frames, long frames, picture
  jumps). Then compare each flag with the original clip: does the original itself turn or pause there? It found the
  loop-seam hold (each track's last key one frame before the clip end in the original; we held it, then jumped).

**Gaps (not covered yet):** enemies against walls, doors and props; enemy attack timing and reach vs class data;
physics objects (barrels, push blocks, debris); save and load in the middle of logic (movers, timers); level
switches; water, swimming and drowning; flight and Arokh collisions; ladders after the latest fixes; touch controls;
timing at low frame rates (phone); scenes without their own camera (32, all 12 in `rift_crystal`).

## When the data is not enough
Another AI can watch gameplay videos of the original on YouTube. Ask the owner for this only when the original's
look or behaviour can't be read from the files (for example, how a scene looks), one precise question at a time
(scene, time, what to look at). Don't overuse it.

### Logic puzzles: decode from the files first, the video only confirms (Wave 6, temple plates)
Goal: no video needed. Method (it worked for the Ruined Village temple; owner, 22 Dec 2026):
1. List every node in the chain with its own fields over its class defaults (`classes.json` + `logic.json`).
2. Pin each field where it is unambiguous, in any level (`pipeline/tmp/<all-level bundle>`), then carry the meaning
   over. Quick tests: a counter's start value vs how many sources feed it (Rift Crystal: always equal, so each plate
   press reaches its counter once); who sends to a node (Rift's "Initial State" 1 plates are only reached by a
   counter, Islands' plates by the plate before them, so a message presses or resets a plate; none fire at load).
3. Use link order: links are delivered in the stored order, and plates list their counter first, so the first press
   reaches the counter before any plate it resets.
4. Simulate the chain with the pinned rules (`pipeline/tmp/platesim*.py`), including wrong orders and fewer inputs.
   One outcome: that is the decoded behaviour. Several: name the one fact that splits them.
5. Video only to confirm or split, with one precise question (where, when, what to look at). If the video
   contradicts the decoded result, ask again about exactly that moment before changing the code: a walkthrough's
   summary is not a frame.
6. Test the chain like a player (real pushes and steps, wrong order too), then rerun the regression set (rule 6).
Result for the temple: decoded "the first plate down (normally the statue's) raises the ring; the side plates
switch on the two cyan lights". Gemini's video summary says all three plates are needed. Asked: does the pit fill
as soon as the statue reaches its switch? Settled later from the original class code (confirmed in binary, deep-parity
pass): the decode was right. "Initial State" 1 means the plate starts sunk, so both side plates are down on arrival;
the statue on plate 02 alone takes counter 441 to 0 and raises the ring. The data-only decode would have been enough;
the step that was missing was knowing what "Initial State" means, which the binary settled.

### Original binaries: read for mechanics, write our own code (Wave 6, deep-parity pass)
When the data files leave a rule open, the original class library (`dragon.rfl` on the disc image) may be read,
read-only and targeted, to learn how a mechanic behaves: its states, the order of events, what each field means,
formulas and timings. Owner's rules:
1. Read to understand the mechanic, never to take over the original's code, layout or style. Write the behaviour
   fresh, in readable TypeScript / Python, driven by the exported class fields.
2. No hardcoding: no level-specific object ids or special cases; any number the mechanic needs is a named,
   documented constant (or comes from a field).
3. Nothing from the binary goes into git: no binaries, no disassembly, no dumps. Work files stay in `pipeline/tmp/`;
   read them in slices of 100 lines or less. Cite findings as "confirmed in binary" with a one-line description.
4. Tools install inside the project only (SAFEGUARDS section 5), e.g. `pip install --target pipeline/tmp/pylib`.
5. Original data first (standard, owner 22 Dec 2026): before any gameplay value is changed or kept (speeds, pushes,
   timings, damage), look it up in the original data (class fields, clips, level data), and in the binary where
   needed. A value found nowhere is an estimate: `"verified": false`, one named constant, and said so in the report.
   Exception: a value may be adapted where our engine works differently; then record the original value, what was
   adapted and why.
6. Write what was learned into [`ORIGINAL_ENGINE_NOTES.md`](ORIGINAL_ENGINE_NOTES.md), in our own words, so other
   models and humans can read it; scratch notes in `pipeline/tmp/` are not enough.
How to find a class's behaviour quickly: anchor on strings the code really uses (warnings such as "Counter ...
equals zero!"), or on the field indices a class reads together (its field order from the class record); a class's
event handler switches over the event (load, frame tick, message received, touched).

### Parallel game instances for long sweeps (method from Gemini Antigravity, our architect, via the owner, 22 Dec 2026)
Split a long scripted sweep (corner walks, reach scans, pop-in scans) over several instances of the local game,
each running its own share of the cases, and merge the results. Notes for our setup:
- measured in the app's browser pane: background tabs keep getting frames while the pane is showing (a second tab
  ran at full rate); only a hidden pane, or a hidden page in a normal browser, pauses the game. For those, add
  `&bgtick`: a small Web Worker then drives the game loop while the page is hidden (page timers and animation frames
  are throttled in hidden pages, worker timers are not; off in normal play);
- list every instance (tab, local link, slice of the cases) for the owner, so all of them can be watched;
- give each instance a disjoint slice of the cases (`i % n === k`) and store results in `window.__result`;
  poll it instead of keeping one script call open (calls time out after 45 s);
- start every instance with `&god` and from a fresh load, so no state leaks between slices;
- where a probe can drive the systems directly with a fixed time step (as the scene checker does), it needs no
  frames at all and runs many times faster than real time; prefer that when the probe allows it.

### New kind of problem -> new check, automatically (owner, 22 Dec 2026)
Every new kind of problem (found by us, the owner or a video frame) gets a check that would have caught it, added
here and to the regression set in the same task, unasked. Example: the owner saw animations "not exactly like the
original"; `animtiming.js` now compares every played clip with its recorded length. Other animation checks to keep in
mind: crossfade times between states (AnimationSystem, Gemini's) and per-clip timing in scenes (`stutter.js`).
Checks look for the whole family, not only the case seen (owner: "find *similar* issues, not exactly the same"):
`posewatch.js` watches every animated character in gameplay and scenes for any weight dip and any unexplained pose
jump, whatever caused it. Update checks and this file on your own when a new kind turns up (owner, 22 Dec 2026).
Never edit engine code while a browser test runs: the dev page reloads and the run is lost (happened three times).
Scene review against the original video (owner, 22 Dec 2026, from the 1.1 review; every rule here came from a miss):
- **Align by cuts, never by guesswork.** Find the camera cuts in the video (frame difference over 0.1 s steps) and
  match them to the scene file's `cut` camera keys; the offset between them is the only valid one. (A guessed +65 s
  offset produced a false "2 s drift" claim; the cuts showed 64.4 s, constant.)
- **Same frame shape.** YouTube in cinema mode (`t`), and our view resized to the video's aspect ratio before
  comparing framing. (A near-square pane cropped the lantern post: a false "missing prop".)
- **Nothing hangs in the air: characters, enemies, props and sprites alike.** Weapons, spears, the sword, carts, effect
  sprites, and every character's lowest bone: each one is either
  held (attached to a hand), on a key path, or resting on the ground. Anything hanging in the air is a bug until the
  scene file shows a key or a holder for it (owner: "the sprites are still flying around").
- **Every bug the owner points out that the checks missed gets a new check** that finds it (and similar ones) from the game files alone, added the same day (owner, 22 Dec 2026).
- **Checks are universal.** A check is never written for one character, scene or bug: it runs over every actor, model, prop and scene, reads only the exported files and generic engine state (no names, ids or times built in), and is reusable in other projects. When writing one, also list the related failures nobody has reported yet (e.g. two heads -> any doubled part, extra limb pieces, overlapping meshes, missing parts) and cover them too (owner, 22 Dec 2026).
- **Always inspect the original game too.** For every bug: read the original files (model, scene, class, logic records) and look at the original at the cut-aligned time (video, or the game itself) before comparing with ours (owner, 22 Dec 2026).
- **Find it without the video first.** Every visual bug class gets a check that reads only the game files and the engine state, so it would be found with no reference footage: clip seams (`__seamCheck`: a no-blend clip change that moves the pose > 0.15 m), skin contact (`skinsunk` / `hover` / `landfloat` from the lowest skin vertex), camera-cut sync (an actor cut key near a camera cut lands in the same frame), fades (a cut hidden by a fade is not seen). A seam hit is then confirmed in world space while playing (the floor contact may absorb it). The video stays the final comparison, not the detector (owner, 22 Dec 2026: "imagine you hadn't had the video access").
- **Resting heights from the files** (`restrule.py --bundle <dir>`): key height minus the level's ground for every scene key, by clip family, against the standing foot depth and the clip's lowest point. The original keys standing, crouching and dying bodies alike at standing height (median 0.00 m over 13 levels): the keys hold no resting rule, so a body's floor contact is engine behaviour (ours: gravity minimum, lowest point on the floor); a remaining visual difference then needs the original binary, not a guessed constant.
- **Gravity.** Anything not held, not flying and not magical that rises with nothing to explain it (no jump, fly or magic clip, no key that lifts it), or stays in the air, is a suspect (`antigravity`, `hover`, `landfloat`). Suspects are judged against the original: its files first, then the video at the same time. Where the original does the same, ours stays exactly as the original has it; where we differ, ours changes to match (owner, 22 Dec 2026).
- **Air scan, every actor, every 0.2 s** (`airscan.js`, fixed steps): the lowest skin point against the ground straight under that point (collision and drawn terrain, searched from 1 m above it so a roof is not a floor), not under the origin; stretches above 0.25 m, with whether they were in the picture (letterbox bars and fades count as hidden). Owner, 22 Dec 2026: "your Wartoks are flying? They aren't magical. Methods?": a Wartok walking by its own clip's root travel floated 3-12 m and a spear thrust hopped 0.4 m; posewatch had flagged the first only while it was out of view.
- **A defect is reported where it is seen.** A lasting flag first raised out of view is raised again when the actor comes into view; checks never cap a gap at a "plausible" size (a 12 m float is still a float).
- **Before/after baseline** (`baseline.js`): a scene stepped at fixed 1/60 s, one hash per 0.25 s of every actor's position, lowest point, visibility and clip; a later build is compared sample by sample, so any unintended change shows (idea after Drakan2PC's frame-hash replay check, method only).
- **Evidence levels.** Every verdict states what is established (from the original files, binary or video, with where) and what still needs gameplay evidence; the H6 closure table keeps both columns (idea after Drakan2PC's combat findings table).
- **Reference repositories are hints.** OpenDrakan and Drakan2PC (`pipeline/REFERENCES_DRAKAN2PC.md`, GPL-3.0) give leads, never code; a lead becomes a fix only once the original files or binary confirm it (1.1's Wartoks at scale 1.5: lead from Drakan2PC, confirmed in the original level file).
- **Movement is continuous, as in the original.** Everything the viewer sees move comes from the scene keys or the clips. `posewatch.js` flags: `motionjump` (a body jumping > 0.15 m in one frame with no camera cut), `engineshift` (the engine's own height fix moving a body > 0.15 m within 1 s on camera), `hover` / `landfloat` (lowest skin vertex, not bones: over the floor, or touched it and lifted again). Every on-camera hit is compared with the original video at the cut-aligned time before it is called fixed or authentic (owner, 22 Dec 2026: Rynn's movement; enemies falling then floating).
- **No moonwalking.** A planted foot stays planted; `posewatch` `footslide` measures it on every actor.
- **Every actor, not only Rynn.** Enemies, villagers and props get the same pass: attacks, recoils, deaths, falls,
  pop-in, positions. The owner asked "what about the enemies?" because the first pass only looked at Rynn.
- **A "does this look natural" pass on every frame pair:** arms near a T-pose, limbs snapping, sliding feet, bodies
  floating or sunk, characters appearing from nothing, a character too near or too far from the camera compared
  with the video, fades at the start and end.
- **Prove before listing.** A difference goes into a report only after the data or a measurement confirms it (three
  of the first seven 1.1 "findings" were wrong: drift, missing post, Delon's arms).
- **Every confirmed difference gets a file-only check** in `posewatch.js` / `runall` (see the next rule).

Game files first, video second (owner, 22 Dec 2026): every difference found against the video gets a check that
finds it from the game files alone (what the scene / class data says must happen, compared with what the engine
does), so the next one of its kind needs no video.

### Long tasks and the "safe stop" rule (experience, Wave 6 marathon, 22 Dec 2026)
- A long conversation is no reason to stop: it is summarized automatically and the work goes on. Write a detailed
  log as you go (agent memory folder, git-ignored) and keep working through the assigned phases.
- Stop early only for a real blocker (missing data, a decision only the owner can take, a broken tool), and say
  plainly which one. Never describe your own choice as a limit that was hit.
- What happened: Claude stopped the marathon in Phase 1 and wrote "the session reached its limit" in H6; no limit had
  been reached. The owner caught it, and the work resumed the same day.
- Before/after runs found what a single run would not: 1.2a had 5 fpsdiff flags before the A6 fix (regression set
  said 0), and a stutter summary repeated the previous scene when a scene did not play. Compare with the change set
  aside (`git stash`) on the same page; the dev page reloads on every source save, so start runs after edits.
