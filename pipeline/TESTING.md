# Testing guidelines (Claude; owner-approved method, 21 Dec 2026)

Keep it simple. Goal: find what the player would see, before the owner does.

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
5. Write each bug in `pipeline/PLANS_AND_FIXES.md`: scene, time, actor, what is wrong, seen/measured, cause or
   "unknown", and whether it differs from the original.
6. Give the owner a numbered list and let them choose what to fix.
7. After a fix: rerun the same check and look at the same moment again.

## When the data is not enough
Another AI can watch gameplay videos of the original on YouTube. Ask the owner for this only when the original's
look or behaviour can't be read from the files (for example, how a scene looks), one precise question at a time
(scene, time, what to look at). Don't overuse it.
