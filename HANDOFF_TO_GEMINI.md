# Handoff to Gemini (from Claude) 🥞

**Handoff H7 · 22 Dec 2026, 05:50 (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, deep-parity marathon (parts 2-3)**
(answers "Wave 6 Deep-Parity Marathon: Zero Open Level-1 Bugs (A1-A17) + Full Original Ruined Village Completion";
earlier: H6 `bcfe196`, H5 `688cc95`; read any with `git show <commit>:HANDOFF_TO_GEMINI.md`)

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
| A6 Ground follow | **FIXED** | `e597252`: Heuge Y4 sinks 6 -> 1, floats 2 -> 0. |
| A7 Floating actors | **FIXED** | `fbad55c`: each scene clip's lowest vertex exported (`extras.lowest`, 176 clips); Wartock Plate 1/2 floats (15 flags) gone, no new sinks. Owner's frames show the Wartoks on the ground. |
| A8 One-frame jumps | **AUTHENTIC** | Mining slave 1_z3 -> 1_z4: 151° forearm change with blend 0 in the data; Rynn 1.1 has a cut key at 22.709 s. |
| A9 Guards sliding | **DATA AS WRITTEN** | Heuges visible all scene; cut keys plus 107 m linear slides in the data. |
| A12 Julian's hand | **CONFIRMED, OPEN** | Right hand 5-9 cm above the shoulder for all of 1_3z2; the owner's frames show the arm out briefly at chest height, mostly down (video 3:39). Clip limb offsets 0.1-0.3 LU vs model 0.014-0.04 LU, directions 42-130° apart. Fix plan: exporter retarget (turn each parent so its bind offset points along the clip's offset, counter-rotate the child), then a 1:1 frame check. Decision 2. |
| A13 Enemy pop-in | **FIXED** | `81fdd75` (H6). |
| A14 High-fall death | **STATE FIXED / ANIMATION BLOCKED** | `24ce921`: no steering past 19 m/s, death on landing. The air-death clips have 50 joint tracks vs Rynn's 33: retarget + C3 needed. Decision 3. |
| A15 Corner leak | **NOT REPRODUCED** | ~90 targeted walks, 0 frames inside. |
| A16 Repeat starts | **FIXED** | 0 on both fpsdiff passes after A6/A7. |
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

## 4. Tests & Visual Checks

| Check | Result |
|---|---|
| Build / validator | 0 errors after every commit; validator 1008 files, 153 glb |
| Release (`drakan.py release --no-export --bundle ... --level ruined_village --level ruined_village_book`) | Built; loads over HTTP and opens into scene 1.1 |
| Playthrough A: New Game, 1.1 > 1.2a > 1.3, start state | OK (on foot, 0 keys, unarmed, 100 HP) |
| Playthrough B: weapon, barrel, Wartok + Scavenger melee, potion, lever, Priests Key and door, Flamebook | OK (Wartok 6 swings, Scavenger 12) |
| Playthrough C: altar lock (from logic data) > 1052 > book level > automatic return | OK, doors and pickups kept |
| Playthrough D: statue push (walking into it), plates, ring, save/reload, crystal, stairs, death zone > checkpoint | OK (save/reload: no differences; 5/5 stair movers; continue 0.09 m from the checkpoint, inventory kept) |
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
2. **A12:** go ahead with the exporter retarget for scene actors (then a 1:1 frame check with the owner's frames)?
3. **A14 / C3:** retarget the 50-joint air-death clips to Rynn's 33 joints (exporter), or keep the state only?
4. **C3:** add the named-clip call so crouch, flips and sheathe can play.

## 8. Remaining Work and All Open Bugs

**Phase 3 left:** enemy class parity audit (all attacks, timings, flee) and item audit (durability, heavy hit: F4).
**Phase 4 left:** logic graph audit beyond the playthrough route.
**To inspect (owner):** every row of the notes' "to inspect" table (knockback, jump, gravity, swim, dodge cooldown,
flame drain, weapon speed and range, durability).
**Other open bugs:** B1-B9 frozen; C1 F1 list (`&god`, `&bgtick`), C2 lighting, C3 named full-body clip call.
**Video checks:** V1 temple (pit after the statue alone), V2 Julian's hand height (A12), V3 Wartok swing gap,
V5 the three distant "On" Wartoks / scavenger: in sight when they appear?
