# Behaviour checks: Rynn and other characters (Claude's own guidelines)

What to notice and how to inspect it, so characters move and act naturally, the way the original game does.
"Natural" means: what the original does. Where the original is unknown, ask the owner; don't invent.
General testing method: `pipeline/TESTING.md`. Findings go to Part 2 of `pipeline/PLANS_AND_FIXES_*.md` (bugs only).
Add new checks here whenever a bug slips through.

## What to notice

### 1. Movement
- Speed matches the clip that plays and the original class fields (Rynn: walk 0.4, run 1.1, strafe 0.5,
  walk back -0.27 lu/s; 1 lu = 4 m). Moving with no leg clip, or faster or slower than the legs, is sliding.
- Starting and stopping use the original's transition clips where they exist (`walk2ready`, `run2ready`, `NC2run`)
  instead of popping from one pose to the next.
- Turning: smooth, no instant snaps of facing; turning on the spot doesn't slide the feet.
- Strafing and walking backwards use their own clips (`strafeL`, `walkstrafeL`, `runbackwards`...), not a forward run.
- Jumping, falling and landing: take-off, air and landing clips; the original fall damage (3.1 / 4.75 lu/s); no
  floating after landing.
- Slopes, stairs and steps: feet stay on the surface; no bouncing or hovering on stairs.
- Crouching, ladders, swimming, water: right clip, right speed, clean entry and exit.
- Moving platforms and lifts carry the character without sliding or jitter.

### 2. Collisions
- Characters don't pass through walls, doors, gates, props or each other; no jitter while pushing against a wall.
- No sinking into the ground or floors, no floating above them (scenes and gameplay).
- No falling through the level, no getting stuck on edges or small props.
- Weapons and held items stay in the hand (grip), not floating or inside the body.
- The camera stays inside the level and keeps the character in view.
- Pushed objects (push blocks, barrels) move as the original allows, not through walls.

- Level objects don't sit inside each other unless the data places them that way on purpose (effect layers);
  a scene's copy of a level object (`entity` link) must not show next to the level's own object.
- Enemies don't overlap Rynn or each other, and don't run into or through walls.

### 3. Animations
- The clip fits the state (idle, walk, attack, block, hit, death) and the original's choice for that state.
- Repeats are seamless and in place: no stutter at the loop point, no snapping back to where the clip started.
- Switches blend without pops; no single-frame jumps of the whole pose or the body.
- No T-pose or bind pose, no stretched or twisted limbs, no limbs through the body.
- Overlays (talking heads, upper-body attacks) only move their own body part.
- Idle characters keep moving a little (breathing, shifting), as in the original; no long frozen stretches.
- Deaths: the body falls where the character stood and stays lying on the ground.

### 4. Combat
- Block: holds the whole time the button is held; guard steady; 75 % less damage (Rynn's class).
- Attacks: rooted or moving as the original does; the hit lands in range and arc; damage from the balance data.
- Hit reactions: the one being hit reacts (clip, knockback where the original has it); no hits through walls.
- Weapon switching: keys work; the swap looks like the original (instant in the inventory per the video).
- Enemies: attack timing, reach and cooldowns like the original; they don't attack through each other or walls.
- Deaths and drops: death clip, body stays, items dropped as the original's "Death Items Discarded".

### 5. Interaction with the world and NPCs
- Pickups: picked up in a sensible range, once, with feedback.
- Doors, gates, levers, plates, keys and locks: open only as the original allows, block while closed.
- Level logic: triggers fire once (or as the original says), movers move with the player on them.
- NPCs: face the one they talk to, keep their place, react to danger as the original does.
- Enemies: see (sight cone, line of sight), hear (running), patrol, chase, flee and give up as the original.
- Scenes start where the original starts them; controls are locked during scenes and come back after.

### 6. Scenes (cutscenes)
- Every actor present from the moment the original shows them; standing where the original puts them.
- Each actor's animation plays and moves them as the original (including root motion: "accumulate" clips).
- Carried objects move with their carrier (the cart man pulls the cart).
- Camera shots show what the original shows; cuts at the original times.
- Subtitles: the original shows none (video, 21 Dec 2026); ours are an addition and must never show sound effects.

### 7. Sound with motion (Gemini's area: note only)
- Footsteps match the steps and the surface; swooshes match the swing; voices in sync with the talking.

## How to inspect
1. **Know the original first.** Read the class fields, clip flags (loop, blend, channel, root motion) and scene data
   through the exporter; OpenDrakan as documentation only. If that is not enough, ask the owner for a video check
   (one precise question set; cite video, URL and timestamp; videos sampled at 1 frame per second can't show jerks).
2. **Measure with real input.** Mouse and key events on the canvas, not direct calls; `behaviour.js` for Rynn,
   `probe.js` for scenes (`pipeline/tools/scenecheck/`). Log over time: position, speed, clips, bone angles, ground
   gap, state flags.
3. **Look.** Freeze at each flagged moment and take one screenshot near the character; watch a few moments at real
   speed.
4. **Compare.** For each item: matches the original / differs / unknown. Label facts seen, measured or confirmed.
5. **Cover cheaply.** Rynn plus one enemy type plus one NPC, in 2-3 levels; all scenes of a level by script.
6. **After any fix:** rerun the same checks and the controls around it (a fix can break blocking).
7. **Write it down.** Part 2 of `pipeline/PLANS_AND_FIXES_*.md`: what, where, when, how found, cause or "unknown", original or not.
   No fixes in the bug list; don't fix unless the owner says so.
