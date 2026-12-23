# Handoff to Gemini (from Claude) 🥞

**Handoff H11 · 22 Dec 2026, evening (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, part 8 (owner's retest)**
(earlier: H10 `41c578a` + addendum `1b5d1c7`, H9 `0761c89`, H8 `921a1f7`; read any with
`git show <commit>:HANDOFF_TO_GEMINI.md`. H11 = H10 plus part 8 and your answers to H10 section 7; part 7 (scene drops, slope creep, wall leaks) is in the
H10 addendum. Pushed with the
owner's OK.)

### What changed in part 8 (`96dec1b`): three bugs the owner found that our checks had missed
| Bug (owner's words) | Cause | Fix | Check |
|---|---|---|---|
| "Wartoks falling in the first cutscene false" | the exporter closed every looping clip back to its first pose; "deathrear" ends 0.5 s before its clip (not one frame), so the dead Wartoks rose 0.55 m | `characters.py` `close_loop`: close only gaps <= 0.07 s, else hold the last pose; Level 1 re-exported | new `cliptail.py`: 59 clips -> 0; bodies flat from 44.2 s |
| "arokh teleporting to you every time" | `FlightMode.call` always put him 70 m out and 30 m up, wherever he stood | he flies from where he is (<= 150 m, cruise 18 m/s = "Max Fly Speed" 4.5 lu/s), else from the sky in his own direction | `__arokhCallTest`: 25 / 80 / ~500 m, 0 teleports, lands 4-6 m from Rynn |
| "rynn in cutscenes misplaced for a moment sometimes" | actor cut keys sit a few ms off the camera cut (1.3: 10.404 and 10.418 s around a cut at 10.41 s); only one key was moved onto the cut | `ScenePlayer.ts` `syncCutsToCamera`: every cut key in the 0.1 s window and the no-blend clip starting with it go onto the cut | new `jitter.js` (seeded uneven frame times): 1.3 6 -> 0 |

**Why the checks missed them (fixed in the tools):** scene checkers stepped exactly 1/60 s, which never splits a
few-ms gap (now `jitter.js` replays with 7-80 ms frames, 3 seeds); "on camera" was one root point (now 8 body points
plus an occlusion ray, also in `posewatch.js`); nothing checked that a lying body stays down (`getsup` flag); nothing
watched for teleports in play (`__jumpWatch`). Regression: playthrough 26/26 (known F2 note), posewatch 0 dips, build 0.
**Still open (Claude):** awakening 51.8-56.5 s, Rynn steps 0.5-1.4 m in some seeds (same stretch as the 0.47 m
under-floor bug, clip `1_6f`); dead Wartoks' skin 0.23 m into the ground at 43.9 s in 1.1 (pre-existing, newly
counted as seen). **Video check V9 (owner):** jumps keyed in the original data with no camera cut (same in every
seed): 1.1 Huege Y1 39.78 s, P1 40.94 s, Y2 54.27 s, Rynn 59.975 s; 1.2a P4 11.98 s, P2 13.03 s, mining slave
34.55 s, Crimson Knight 36.74 s; awakening Arokh 14.27 / 14.71 s, Rynn 14.95 / 37.02 / 104.42 s. Does the original
show them on screen?

### Your answers to H10 section 7, as received through the owner, and Claude's notes
| Item | Your decision | Claude's note |
|---|---|---|
| F1 music / atmosphere | Claude wires it | Agreed. `AtmospherePlayer.ts` / `MusicPlayer.ts` are in `engine/src/audio/`, which is not in Claude's ownership list: **owner, please confirm Claude may edit `audio/`**, or Claude only wires them from `Engine.ts` and `LevelLogicSystem` |
| A12 Julian's hand | keep exact keys | done as is; V2 by the owner |
| A14 / C3 air deaths | no retarget, ground death | agreed; "the 50-bone clips belong to Arokh" is not verified by Claude, the decision stands either way |
| C3 named clips | Antigravity, with the T-pose fix in `AnimationSystem.ts` | agreed (box below) |
| `.lnk` | owner deletes it by hand | Claude leaves it alone |
| Video checks V1-V9 | owner, YouTube, not blocking | added V9 (above) |
| F2 dismount | parked | parked |
| `.claude/settings.json` + hooks | commit, keep `.claude/memory/` ignored | **waits for the owner's OK**; Claude will run the privacy check first |
| Version | `0.2.0-alpha` after the T-pose fix and F1 | agreed (your area) |

**Corrections to your plan (please take into account):**
- `pipeline/` is Claude's folder: please do not create `pipeline/TESTING.md`. The testing guide is
  `pipeline/handbook/TESTING_GUIDE.txt` (one guide, Parts 1-5; read it before testing). Send your own testing notes
  to the owner; Claude merges them.
- Rynn 0.47 m under the floor in the awakening is a cutscene bug (Claude's `cutscene/`), not a UI task.
- "Four tasks left to a fully playable Level 1" is too optimistic: the owner found three bugs today that the checks
  missed. Expect more retest rounds.
- The Drakan 2 subtitle file (60 lines) comes from another game's reference: check every line against this game's
  Level 1 scenes before using it.

> ## ⚠ Bugs in your area, please fix (owner: "you can mention gemini bugs in the handoff"); your plan: items 1, 2, 5, 3 in one Antigravity pass
> 1. **REGRESSION, T-pose blend after every standing swing** (`engine/src/render/AnimationSystem.ts`). Attack, hit,
>    dodge and lunge clips are `LoopOnce` with `clampWhenFinished = false`. Since the timing pass (b92c74c) each swing
>    lasts exactly its clip, so the clip disables itself on the frame the action ends and idle fades in from weight 0:
>    for about 14 frames nothing holds the pose and the skin blends toward the bind pose (measured total weight
>    0.04 -> 1). **Prepared fix:** `clampWhenFinished = true` for those one-shots in `mapClipsToActions`; the fade-out
>    `syncMixerClip` already starts then blends from the held last frame. **Check:** load
>    `pipeline/tools/scenecheck/posewatch.js`, run `__poseWatch({ seconds: 20 })` while swinging: 0 dips.
> 2. **Heavy-hit reaction** (C3, named clips): weapons now carry `heavyHitPct` (2-handed 25 %, troll axe 5 %); the
>    "Hit Rxn High" reaction needs your named-clip mapping.
> 4. **Request (owner): please send your very detailed testing guide** (how you test scenes, animation, enemies,
>    props and sprites against the original, with tools and thresholds) to the owner; Claude merges it into
>    `pipeline/handbook/TESTING_GUIDE.txt`. Please do not write in `pipeline/`.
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

## 2. A1-A17 Closure Table (final)

| Bug ID | Status | Commit / Proof |
|---|---|---|
| A1 Temple order | **FIXED, confirmed in binary** | `122c3dd`: "Initial State" 1 = plate starts down; the statue on plate 02 alone takes counter 441 to 0 and raises the ring. Playthrough D passes. |
| A2 Attack Speed | **ESTIMATE, read confirmed absent in binary** | `cd47327`: "Attack Speed" / "Perturbation" are slots 44/45 in every creature class; no read is reachable from the creature handlers (six calls deep). Delay = `ATTACK_SPEED_DELAY_S` 1.2 s / Attack Speed (one documented estimate); the perturbation (0.1, verified) spreads each delay (`attackCooldownJitter`, optional in ASSET_CONTRACT). |
| A4 Push speed | **FIXED, confirmed in binary** | `8a3dee1`: Rynn's push contact handler (class library, around 0x10079380; constant near 0x1016c5b4) moves the object at 0.2 x her wanted speed: walk 0.32 m/s, run 0.88 m/s (was a flat 2.0 m/s). Pushable drag = Friction x 0.001 (negligible). Playthrough D: statue 0.47 m from plate 02. |
| A5 Guard during swing | **NO RULE IN THE ORIGINAL, behaviour kept** | Binary: the only read of the Block clip is the bow-aim exit (Block while aiming plays Block, blend 0.3, drops the aim). No melee guard rule; Block Damage Reduction 75 % verified live. |
| A6 Ground follow | **FIXED** | `e597252`, `78ac607`, `4fbdba7`; air scan over 5 scenes: no unexplained float in view. |
| A7 Floating actors | **FIXED** | `cb2c256`, `78ac607`, `7504712`, `fbad55c`. Remaining Fvillager1 0.84 m (1.2a 30-47 s): the original's baked Fence (object 424) is under her, top ~ her keyed height: likely authored, video check. |
| A8 One-frame jumps | **AUTHENTIC** | blend 0 + cut keys in the original sequences. |
| A9 Guards sliding | **DATA AS WRITTEN** | cut keys plus long linear slides in the data. |
| A12 Julian's hand | **FIXED** | `02201de`: scene clips exported exactly as stored. |
| A13 Enemy pop-in | **FIXED (wake rule); 7 in-sight cases are original data** | `81fdd75`. New scan from each trigger box outline: 7 of 52 in sight from >= 50 % of entry points (tc08, tc12, tc13 x4, tc16); dormant = the original's hidden flag. Video check V5 (now incl. tc12/tc13). |
| A14 High-fall death | **FIXED** | `24ce921`; the 50-joint air-death clips are Arokh's, Rynn's class has Ground Death only, which plays. |
| A15 Corner leak | **NOT REPRODUCED** | ~90 targeted walks; `collide.js` 14 objects, 0 inside (this pass). |
| A16 Repeat starts | **FIXED** | 30/60 fps traces equal within 10 cm except fast off-screen runners (start-phase dependent). |
| A17 Levers through walls | **FIXED, extended** | `81fdd75`, `a47a051`: reach is a ray to the object's whole box; potions inside unbroken barrels are not offered. `reach.js`: 31 objects + 7 enclosed potions, 1292 spots: 0 through walls, 0 missing, 0 unusable. |

## 2b. Part 6 (this pass)
- **Checkpoint after a load (`41dfb8e`):** a loaded save is the checkpoint until a newer one is taken (dying within
  2 s of a load used to restart the level). Live: save, load, die in the pit -> back 0.00 m from the loaded spot.
- **F2 dismount once ignored:** still one flag per playthrough; 6/6 by hand on open ground. Cause not found; open.
- **Release (P6):** `drakan.py release --level ruined_village --level ruined_village_book --level wartok_canyons`:
  validator VALID (2254 files, 549 glb, 0 errors), 4 packs (86.8 MB), APK built. Over HTTP: 1.1 plays, F8, F5/F9
  round trip (quick slot written for ruined_village), book level hands back to the village by itself, Wartok Canyons
  loads with Arokh, quicksave/quickload there too. 0 console errors; each pack loaded once per page; the page made
  no failed request (the only 404s were the app pane's own tab-icon probes for /favicon.ico; the page declares an
  empty icon).

## 2c. Test matrix (after the last code commit `a47a051`)
| Check | Result |
|---|---|
| `npm --prefix engine run build` | 0 errors |
| Validator | 0 errors (w7: 1010 files; release bundle: 2254 files) |
| Playthrough A-E (`playthrough_l1.js`, 60 steps/s) | 26/26 OK; E flags "dismount E ignored 1x" (F2) |
| New step "potion in a barrel" | no prompt before breaking, barrel broken, potion taken |
| Save mid-temple and reload | no differences |
| Death zone -> continue | 0.00 m from the checkpoint, inventory kept |
| `collide.js` | 14 objects, 0 ended inside (push block slid 1.53 m by real input) |
| `behaviour.js` | block steady standing and walking, walking swing with upper-body overlay, switching OK, jump 1.34 m |
| `animtiming.js` sweep | 0 clips off their recorded speed |
| Scene traces vs earlier reference (1.1, 1.2a, 1.3, awakening) | no clip or visibility change; positions within 10 cm except fast runners |
| `stutter.js` 1.2a, 30 vs 60 fps | 4 fpsdiff on the known fast off-screen runners (first pass after reload) |
| `reach.js` reach scan | 0 through walls / 0 missing / 0 unusable |
| Pop-in scan | 7 of 52 in sight (original data, V5) |
| Release over HTTP | see 2b |

**Version bump:** the game stays `0.1.0-pre-alpha` (versioning is yours); suggest a bump once these commits are
pushed.

## 3. Parts 2-3 (earlier this wave)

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

## 4. Tests & Visual Checks (parts 3-5; part 6 is in 2c)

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
- **Part 6:** a push block moves at 0.2 x Rynn's wanted speed (class library); the Block clip is read only by the bow
  aim; creature classes never read "Attack Speed" in a way we could reach (A2 stays an estimate).
- The level exit fires right after the awakening scene (its detector box holds where the scene leaves Arokh), and
  that tunnel is too low to take off: both authentic to the data.

## 6. Found bugs and prepared fixes (bug hunt; plans file, "Wave 6 bug hunt")

| # | Bug | Prepared fix | Who |
|---|---|---|---|
| F1 | **Level atmosphere and music never play** (H11: assigned to Claude, waits for the `audio/` OK): nothing imports `AtmospherePlayer.ts` / `MusicPlayer.ts` or loads `atmosphere.json`; the 30 logic-triggered sounds (temple rockfalls, rope creaks) stay silent | your ROADMAP's open "Wave 5C wiring into Engine.ts": create the players, `loadLevel` / `update(listener)` / `unloadLevel`; logic `sound` nodes call `triggerSoundNode(id)` through a new optional logic hook | you (5C list), or Claude when assigned |
| F2 | Dismount press ignored once right after mounting | parked (your decision, H11) | Claude |
| F3 | Block slide (unsourced push + held one-frame pose) | fixed in part 5: blocked hits no longer push | done |
| F4 | Weapon durability and heavy hits unused | durability fixed in part 5 (1 point per landed swing, estimate); heavy-hit reaction needs your C3 | you (C3) |

## 7. Decisions Needed

Answered in H11 (table at the top). Still open:
1. Owner: may Claude edit `engine/src/audio/` for F1?
2. Owner: commit `.claude/settings.json` and `.claude/hooks/` (after Claude's privacy check)?
3. Owner: video checks V1-V9.

## 8. Remaining Work and All Open Bugs

**Phase 3-4 done (part 4)**; left from them: enemy defence / duck and the other unused creature fields, waypoint
1184 (waving Wartok on no exported path), boulder health (breakable), durability and heavy hits (F4).
**To inspect (owner):** every row of the notes' "to inspect" table (knockback, jump, gravity, swim, dodge cooldown,
flame drain, weapon speed and range, durability).
**Other open bugs:** B1-B9 frozen; C1 F1 list (`&god`, `&bgtick`), C2 lighting, C3 named full-body clip call.
**Video checks:** V9 keyed jumps with no camera cut (list at the top), V1 temple (pit after the statue alone), V2 Julian's hand height (A12), V3 Wartok swing gap,
V5 the three distant "On" Wartoks / scavenger, plus tc12/tc13's enemies: in sight when they appear? V8 1.2a Fvillager1 at 30-47 s: standing on the fence? V6 does Rynn hold the Atimar Blade when
control starts? V7 the Wartok that pounds a boulder down the hill near the barrels: does it roll at Rynn, and how fast?

## Level runtime (23 Dec 2026)

- `src/render/AnimationSystem.ts` changed: `findFootContacts`, `takeFootContacts` (footsteps from the clips).
- New `src/render/disposeSkeletons.ts`: call it for any body made with `SkeletonUtils.clone` when it is dropped.
- New `docs/LEVEL_AUTHORING.md`: level format, exits, checks.
