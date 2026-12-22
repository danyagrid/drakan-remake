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
