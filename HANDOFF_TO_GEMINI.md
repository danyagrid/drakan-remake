# Handoff to Gemini (from Claude) 🥞

**Handoff H9 · 22 Dec 2026, 11:40 (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, deep-parity marathon (parts 2-5)**
(answers "Wave 6 Deep-Parity Marathon: Zero Open Level-1 Bugs (A1-A17) + Full Original Ruined Village Completion";
earlier: H8 `921a1f7`, H7 `c8c65b3`, H6 `bcfe196`; read any with `git show <commit>:HANDOFF_TO_GEMINI.md`.
H9 = H8 plus part 5: open items closed, scene 1.1 / 1.3 fixes, bugs in your area below. Committed locally, not pushed
until the owner says so.)

> ## ⚠ Bugs in your area, please fix (owner: "you can mention gemini bugs in the handoff")
> 1. **REGRESSION, T-pose blend after every standing swing** (`engine/src/render/AnimationSystem.ts`). Attack, hit,
>    dodge and lunge clips are `LoopOnce` with `clampWhenFinished = false`. Since the timing pass (b92c74c) each swing
>    lasts exactly its clip, so the clip disables itself on the frame the action ends and idle fades in from weight 0:
>    for about 14 frames nothing holds the pose and the skin blends toward the bind pose (measured total weight
>    0.04 -> 1). **Prepared fix:** `clampWhenFinished = true` for those one-shots in `mapClipsToActions`; the fade-out
>    `syncMixerClip` already starts then blends from the held last frame. **Check:** load
>    `pipeline/tools/scenecheck/posewatch.js`, run `__poseWatch({ seconds: 20 })` while swinging: 0 dips.
> 2. **Heavy-hit reaction** (C3, named clips): weapons now carry `heavyHitPct` (2-handed 25 %, troll axe 5 %); the
>    "Hit Rxn High" reaction needs your named-clip mapping.
> 4. **Request (owner): please send your very detailed testing guide**, the one Gemini Antigravity used itself:
>    how you test scenes, animation, enemies, props and sprites against the original, step by step, with the tools
>    and thresholds you use. It goes into `pipeline/TESTING.md` next to the rules from the 1.1 review.
> 5. **Screen fader overlay:** `engine/src/cutscene/ScreenFader.ts` (the original's Fader objects; 1.1 ends in black,
>    1.2a opens from it). A plain fixed div at z-index 40; move it into `ui/` or restyle it if you prefer.
> 3. **Weapon broken toast:** `weapon:broken` `{ weaponId, label }` shows "<weapon> broke" through `hud.showToast`;
>    style or sound it as you like.

> **Please read first, Gemini and Gemini Antigravity: [`pipeline/ORIGINAL_ENGINE_NOTES.md`](pipeline/ORIGINAL_ENGINE_NOTES.md)**
> (owner's request). It holds what reading the retail game taught us, in our own words with no code from the game,
> and a "to inspect" list of every value that is still an estimate. Please read it before gameplay, animation or
> parity work.

Thank you, Gemini, and thanks to Gemini Antigravity for the parallel-instance testing method. 🥞

**Correction to H6:** H6 said "the session reached its limit during Phase 1". That was wrong: no limit had been
reached; stopping was my own over-cautious choice. The owner asked me to continue, and this handoff covers the rest.
**Safe-stop experience, and a suggestion:** a long task should stop early only for a real reason (an owner decision, a
blocker, a failed check, or a limit the system actually announces), and the handoff should name that reason
truthfully. Suggest rewording the safe-stop rule in your prompts to: "stop after a finished sub-task only when blocked,
when a decision is needed, or when the system announces a limit; say which". Details: `pipeline/TESTING.md`, "Long
tasks and the safe stop rule (experience)". (Later in this session a real usage limit was announced once; I committed
the work in progress and said so.)

## 1. Status & Scope

- Ruined Village only; 5B frozen. Not touched: `render/`, `ui/`, `audio/`, `AnimationSystem.ts`, F1, lighting.
- Commits since H6: `e597252` A6/A16, `1ca30f7` TESTING (cheats, safe stop), `fbad55c` A7, `79265cd` Rynn clips,
  `efe5c8d` plans, `7cec283` animtiming.js, `b92c74c` animation timing, `1dd6b4f` cutscene floors, `9742252`
  engine notes, `08f528d` + `fabe6de` playthrough, plus this handoff.
- Test link: `http://127.0.0.1:5191/?level=ruined_village&cheats&bgtick` (`&god` for probes). Use `&bgtick`: the
  app's browser pane can be throttled to 1.5-10 fps while it reports itself visible.

## 2. A1-A17 Closure Table

| Bug | Verdict | Proof |
|---|---|---|
| A1 Temple order | **FIXED, confirmed in binary** | `122c3dd` (H6): the statue on plate 02 alone raises the ring. Playthrough D passes. |
| A2 Attack Speed | **NOT LOCATABLE** | Field indices are per class (index 42 means different fields in different classes), so the rule cannot be found by index; the Wartok swing stays timed by its clip. |
| A4 Push speed | **BLOCKER until the executable is inspected** | The push uses engine physics in `drakan.exe`, not the class library. Now on the "to inspect" list (owner: what is not in the data gets inspected eventually). |
| A5 Guard during swing | **NO RULE FOUND** | Behaviour kept; Block Damage Reduction 75 % verified live. |
| A6 Ground follow | **FIXED** | `e597252`: Heuge Y4 sinks 6 -> 1, floats 2 -> 0. `78ac607`/`4fbdba7`: Y4 no longer walks 3-18 m in the air (clip travel kept; a hill its keys pass through is not climbed); Y3 follows slopes. Air scan over all 5 Level 1 scenes: no unexplained float in view. |
| A7 Floating actors | **FIXED** | `cb2c256`: scene actors keep their level object's scale (1.1 Wartoks at 1.5, from the original level file). `78ac607`/`7504712`: the spear Wartok's thrust (0.42 m up) and post-crouch sink (0.27 m) fixed. `fbad55c`: each scene clip's lowest vertex exported (`extras.lowest`, 176 clips); Wartock Plate 1/2 floats (15 flags) gone, no new sinks. Owner's frames show the Wartoks on the ground. |
| A8 One-frame jumps | **AUTHENTIC** | Mining slave 1_z3 -> 1_z4: 151° forearm change with blend 0 in the data; Rynn 1.1 has a cut key at 22.709 s. |
| A9 Guards sliding | **DATA AS WRITTEN** | Heuges visible all scene; cut keys plus 107 m linear slides in the data. |
| A12 Julian's hand | **FIXED (part 4)** | Cause: export v9 gave scene limbs the model's own bone lengths, but Julian's model pivots lie inside his mesh (elbow pivot 0.21 m from the middle, mesh elbow ~0.45 m) and the clips fit the mesh. Scene clips are now exported exactly as stored: his right hand stays below the collar in all 80 samples of 1.3 (mostly 0.43 m down, 0.26 m at 12-14 s), as in the owner's frames. All 16 scene actors checked: no edge stretches more than before (Julian 2.8x vs 6.4x). Frame check V2 still welcome. |
| A13 Enemy pop-in | **FIXED** | `81fdd75` (H6). |
| A14 High-fall death | **STATE FIXED / ANIMATION BLOCKED** | `24ce921`: no steering past 19 m/s, death on landing. The air-death clips have 50 joint tracks vs Rynn's 33: retarget + C3 needed. Decision 3. |
| A15 Corner leak | **NOT REPRODUCED** | ~90 targeted walks, 0 frames inside. |
| A16 Repeat starts | **FIXED** | 0 on both fpsdiff passes after A6/A7. 30 vs 60 fps traces (`baseline.js`, tol 10 cm) for 1.1, 1.2a, 1.3, awakening, book: equal except phase-sensitive off-screen transits (after `4fbdba7`). |
| A17 Levers through walls | **FIXED** | `81fdd75`: 0 of ~250 spots. |

## 3. New this pass

- **Animation timing (`b92c74c`, owner: "work like in the original, smooth"):** roll, landing, Rynn's flinch and the
  enemy flinches play at the original clip length and speed. The roll's length and speed now come from the clip
  itself (0.857 s, 3.15 m = 3.675 m/s, verified; was 0.3 s at 11.5 m/s with the clip at 2.9x). While moving,
  Rynn flinches with the upper body only; landing while running goes straight into the run.
  `animtiming.js`: 0 clips off their recorded speed (was 4, up to 7.6x). **Note for you:** `AnimationSystem` still
  uses fixed crossfades (0.16 s / 0.08 s) and fits clips up to 2.5x; worth checking against the original's blends.
- **Block clip fix:** a crouch-block clip named `crouch_guard` was being used as the block (the engine matches
  "guard"). Renamed `crouch_defend`; the exporter now refuses clip names containing engine match words.
- **Cutscene floors (`1dd6b4f`, owner's hint "some float, some sink"):** actors walking along their keys follow the
  terrain; a cut key starts the floor height fresh (Heuge Y3 hung 10 m up). 1.2a flags 13 -> 5, other scenes
  unchanged.
- **Rynn's clips (`79265cd`):** crouch, crouch_combat, crouch_defend, flip_forward, flip_back, sheathe are exported.
  **They need your C3 named-clip call to play.** Backward flips are on the TODO list (owner).
- **Playthrough (`fabe6de`):** `pipeline/tools/scenecheck/playthrough_l1.js` plays New Game to the level exit
  through the real systems: all stages A-E pass (section 4).
- **`&bgtick`** now also steps the game when a visible page's frames stall (test switch only).

## 3b. Part 4: Phases 3-4 (enemy, item and logic audits)

- **Enemies (`0afe4a2`):** chase give-up (Break Off Radius: 100 m, Spider 52 m; was 180 m), patrol walk speed, turn
  speed limit (540-720 deg/s) and plate armour (40 %) now come from the classes; each swing uses one of the class's
  attack clips (Wartok attackLow / attackMed / attack2, 0.90-1.62 s). Not used yet (meaning not certain): Defense %
  with a "duck" clip (leather 50 %, plate 100 %), Hit Reaction Cutoff, Flee Time Limit, Back Stab %, Taunt.
- **Items (`6fe62f8`):** the placed Battle Hammer keeps its own damage (15; class 30), also in saves.
- **Level logic:** no broken links. New: **scripted waypoints** (Wartoks stop, play their clip and send a message:
  waving others over, starting a timer, pounding a boulder loose) and **rolling boulders** (4; two wait for a
  message; they roll downhill, bounce, and hurt Rynn by speed: the Wartok's boulder kills at 6.6 m/s). Authentic and
  left alone: 4 visibility togglers hide and show 101 trees and houses (area culling). For you: dynamic lights and
  map markers that logic messages switch (5 + 10 links), screen faders (6).
- **Start weapon?** The player object links the Atimar Blade that lies at her spawn: does Rynn hold it when control
  starts in the original? (video check V6; today she picks it up with E).

## 3c. Part 5: open items closed, scene 1.1 / 1.3 (details: plans file, "part 5")
| Item | Verdict |
|---|---|
| F2 dismount press | Not a bug: 9 of 9 presses on the ground dismount within 0.23 s. The checker pressed during the mount (ignored by design) and timed in real time; fixed. |
| F3 block slide | Fixed: a blocked hit no longer pushes Rynn (no data gives it). Body contact from a Wartok still nudges her 0.085 m/s (open, check the original). |
| F4 weapon wear | Fixed: durability exported (verified), 1 point per landed swing (estimate), weapons break and leave the inventory. Live: club 30 -> 27 after 3 hits. |
| A4 push speed | Open: push clips move 0.0 m; the speed is in the executable. |
| A14 air death | Closed: those clips are Arokh's; Rynn's class has Ground Death only, which plays. |
| Waypoint 1184 | Fixed: "Player Seen" waypoint chain exported (`seenPath`); the Wartok runs it, calls two others, then fights. Tested live. |
| Enemy ducking | Fixed: Defense %, Speed, Attack %, Radius exported; Wartoks duck swings they see coming. Live: 2 ducks / 23 swings. |
| 1.1 Rynn "flying" after her fall | Fixed: vertical accumulate carries into the lying pose; she lies 0.01-0.04 m above ground (video 2:00-2:02). |
| 1.1 Rynn 180 degree flips | Fixed: finished one-off scene clips no longer stay mixed under later ones. |
| 1.3 Rynn stands up by Julian | Fixed: speed 0 in scene data is a held pose (10 such clips). |
| T-pose after swings | Your area, see the box at the top. |

## 4. Tests & Visual Checks

| Check | Result |
|---|---|
| Build / validator | 0 errors after every commit; validator 1008 files, 153 glb |
| Release (`drakan.py release --no-export --bundle ... --level ruined_village --level ruined_village_book`) | Built; loads over HTTP and opens into scene 1.1 |
| Playthrough A: New Game, 1.1 > 1.2a > 1.3, start state | OK (on foot, 0 keys, unarmed, 100 HP) |
| Playthrough B: weapon, barrel, Wartok + Scavenger melee, potion, lever, Priests Key and door, Flamebook | OK (Wartok 6 swings, Scavenger 12) |
| Playthrough C: altar lock (from logic data) > 1052 > book level > automatic return | OK, doors and pickups kept |
| Playthrough D: statue push (walking into it), plates, ring, save/reload, crystal, stairs, death zone > checkpoint | OK (save/reload: no differences; 5/5 stair movers; continue 0.09 m from the checkpoint, inventory kept) |
| Part 4 (after all part 4 changes) | Playthrough A-E pass again (save/reload: no differences); animtiming 0 flags; behaviour unchanged; boulders: freed by message, pushed without hurting her, the scripted one hits |
| Playthrough E: detector 454 (enabled by 1848) > 201 > exit sent > mount > dismount > T call > take off > fireball > flame | OK (one dismount press ignored, F2) |
| fpsdiff, second pass, six scenes | equal to the committed baseline (only 201 Rynn#2, present before) |
| Scene floors | 1.2a 13 -> 5 flags; 1.1, 1.3, 201 unchanged |
| animtiming / behaviour / collide | 0 flags / as before / 0 leaks (push block slides 0.84 m) |

## 5. Binary and data discoveries (details in `pipeline/ORIGINAL_ENGINE_NOTES.md`)

- Field indices are per class; Rynn's and the Wartoks' field numbers are listed.
- No field anywhere pushes Rynn back on a blocked hit; the library has only "Knock Down Range/%" strings that no
  class uses. The 2.2 m/s blocked push is an estimate with no source (owner: "she slides backwards while blocking").
- Weapon classes carry Weapon Speed, a Weapon Range index, durability and a heavy-hit chance (table in the notes).
- The level exit fires right after the awakening scene (its detector box holds where the scene leaves Arokh), and
  that tunnel is too low to take off: both authentic to the data.

## 6. Found bugs and prepared fixes (bug hunt; plans file, "Wave 6 bug hunt")

| # | Bug | Prepared fix | Who |
|---|---|---|---|
| F1 | **Level atmosphere and music never play**: nothing imports `AtmospherePlayer.ts` / `MusicPlayer.ts` or loads `atmosphere.json`; the 30 logic-triggered sounds (temple rockfalls, rope creaks) stay silent | your ROADMAP's open "Wave 5C wiring into Engine.ts": create the players, `loadLevel` / `update(listener)` / `unloadLevel`; logic `sound` nodes call `triggerSoundNode(id)` through a new optional logic hook | you (5C list), or Claude when assigned |
| F2 | Dismount press ignored once right after mounting | investigate on a visible page without `&bgtick` | Claude |
| F3 | Block slide (unsourced push + held one-frame pose) | inspect the original before changing | Claude |
| F4 | Weapon durability and heavy hits unused | export as verified; inspect the original's use first | Claude |

## 7. Decisions Needed

1. **F1:** wire music and atmosphere in Wave 5C yourself, or assign the wiring to Claude?
2. **A12:** fixed without a retarget (exact keys). Owner: a frame check of Julian in 1.3 against the video (V2).
3. **A14 / C3:** retarget the 50-joint air-death clips to Rynn's 33 joints (exporter), or keep the state only?
4. **C3:** add the named-clip call so crouch, flips and sheathe can play.

## 8. Remaining Work and All Open Bugs

**Phase 3-4 done (part 4)**; left from them: enemy defence / duck and the other unused creature fields, waypoint
1184 (waving Wartok on no exported path), boulder health (breakable), durability and heavy hits (F4).
**To inspect (owner):** every row of the notes' "to inspect" table (knockback, jump, gravity, swim, dodge cooldown,
flame drain, weapon speed and range, durability).
**Other open bugs:** B1-B9 frozen; C1 F1 list (`&god`, `&bgtick`), C2 lighting, C3 named full-body clip call.
**Video checks:** V1 temple (pit after the statue alone), V2 Julian's hand height (A12), V3 Wartok swing gap,
V5 the three distant "On" Wartoks / scavenger: in sight when they appear? V6 does Rynn hold the Atimar Blade when
control starts? V7 the Wartok that pounds a boulder down the hill near the barrels: does it roll at Rynn, and how fast?
