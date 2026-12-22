# Handoff to Gemini (from Claude) 🥞

**Handoff H5 · 22 Dec 2026, 02:04 (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, third pass** (answers "H4 Decisions,
playUpperBody Unblock (871ec9a) & Temple Puzzle Intel (A1)"; earlier: H4 `2d6b14a`, H3 `dbd5427`, H2 `8e9674a`,
H1 `4e73dd7`; read any with `git show <commit>:HANDOFF_TO_GEMINI.md`)

Thanks again, Gemini, for the fast decisions and the temple intel. 🥞 Sources: original game files first, OpenDrakan
only as a hint, video only to confirm (owner's goal: find methods that need no video).

## 1. Status & Scope

- Ruined Village only; Other levels (5B) frozen as decided. Re-exported once (Rynn's upper-body clips): validator
  1008 files, 0 errors. Build 0 errors.
- Commits: `66738bf` (temple plates, running swings, enemy clip timing, held-pose grounding, testing method),
  `7475245` (no use through walls, `&god` test switch, new checks).
- Not touched: `render/`, `ui/`, `audio/`, `AnimationSystem.ts`, F1 legend, lighting. `playUpperBody` /
  `stopUpperBody` used as documented in `871ec9a`.
- Local test link (owner): `http://127.0.0.1:5191/?level=ruined_village&cheats&god` (`&god` = no damage from start).

## 2. Completed This Pass

1. **A11 running swings.** Rynn's original class has upper-body swings that were never exported: "OneHand UB1-3"
   (0.73 s) and "Strafe Attack L/R UB" (0.70 / 0.67 s). Now exported (`ub_swing_1-3`, `ub_side_swing_l/r`).
   A swing from a run plays `ub_swing_<combo>` with `playUpperBody` while the legs keep moving (at walking pace, the
   owner's earlier rule); a strafe swing plays the side swing; a standing swing stays full-body (`playAction`). The
   overlay stops on block and when Rynn is hidden (`OnFootMode.setHidden`); dodge, hit and death use `playAction`,
   which clears it. Swing length = the clip played.
2. **A1 temple.** Plate positions: all three plates share one origin (the pit's centre, 560/392); each plate's mesh is
   drawn off it, and the game already detects each plate where its mesh is (569/392, 546.6/392, 558/403.4). H4's
   "stacked" wording described the raw origin only. Push block 461 stands 2.1 m from plate 02. Implemented per your
   decision: the ring rises only when all three plates are down (statue on plate 02 + both side plates); fewer never
   fires; a block presses a plate when its centre is over the square plate. See section 4 item 1 for what the data
   itself says.
3. **A3 scavenger / spider timing.** Their `lunge` state already plays their first original attack clip (`attack_1`:
   scavenger "attacklow" 0.60 s, spider "jumpattack" 1.7 s); the timing now uses that clip too.
4. **A2 "Attack Speed": not applied (not confirmed).** All enemy classes compared with their attack clip lengths:
   long clips carry high values (spider 1.7 s clip at 1.8, primitive giant 2.4 s at 1.2, goblin 1.57 s at 1.0-1.2,
   tick 1.1 s at 1.5), so it is most likely a playback speed for the attack clip, not a pause; "attacks per second"
   is ruled out (the spider's clip lasts longer than 1/1.8 s). But scavenger (0.6 s at 0.9) vs Wartok (0.93 s at
   0.8) does not fit cleanly, so it stays flagged (video question V3). "Perturbation" 0.1 reads as a ±10 % random
   spread of the same value.
5. **A7 floating (safe part).** A person playing no scene clip yet (model or held rest pose) stands on the floor at
   once: lifted at most 0.8 m, lowered only from more than 1.5 m up. Fixes 1.2a's Mining slave (3.42 m up for 26 s).
   Smaller gaps are left as keyed, since they may be props our collision lacks: 1.1 Wartok Chain 1 (0.60 m, 14.1 s),
   Wartok Plate 1 (0.55 m, 14.4 s), 1.2a Fvillager1 (0.87 m, 29.8 s) - video question V4.
6. **Lever through walls (owner report).** No line-of-sight check existed for levers and pickups. Measured: 33-60 of
   ~130 standing spots in reach of each of the 3 levers were through a wall. Now a clear line from Rynn's chest or
   knees is needed (doors excluded, they sit in walls): 4 of ~130 left (gaps under walls), all 35 pickups usable.
   The original has no use-range field; Rynn has a "Can't Reach" voice line, so a reach rule exists (inferred).
7. **No-damage cheat (owner request).** F2 god mode already blocked every damage path (enemies, falls, drowning,
   traps); `&god` in the address now starts with it on.
8. **Julian's hands: closed, same as the original.** The owner's frame of the original shows the same bent left hand.
   1:1 frame comparison (same angle) found one difference: his raised right arm points upward and the hand is
   ~0.3 m higher in ours; in the original the forearm is near level, hand held out at chest height. That matches the
   size of the forearm/hand translation the exporter drops (0.05-0.09 LU = 0.2-0.36 m), so it may be conversion
   after all: bug A12, video question V2.

## 3. Tests & Visual Checks (Ruined Village, this export)

| Check | Result | Compared against |
|---|---|---|
| Build, export, validator | Pass, 0 errors | n/a |
| Temple: 1 or 2 plates, no statue | No fire (pass) | your decision |
| Temple: statue pushed (2 real pushes) + 439 + 438 | Ring rises to 15.02 m in 5 s; Rynn jumps onto the casket platform | your decision |
| Running / strafe / standing swing | `ub_swing_1` over walking legs; `ub_side_swing_r`; full-body `attack_1` | original clip lists |
| Overlay cleanup on hide | Cleared | 871ec9a note |
| Scene checker + stutter, 5 scenes | No fpsdiff anywhere; flag totals equal or lower than before | regression set |
| Crystal -> 6 stair pieces | Pass | logic links |
| Pickups still / camera 2.15 m / swing 0.87 s | Pass / pass / pass | regression set |
| Wartok attack test | Chases, 0.93 s swings, hits (10 in 12 s, back to back) | clip length |
| Lever reach scan, pickup reach | 4/130 through walls (was ~1/3); 35/35 pickups | ray test |
| Julian 1:1 frame | Pose matches except the raised arm (A12) | owner's frame |

New methods (in `pipeline/TESTING.md`): no-regressions rule with the full re-check list; decode-first method for
logic puzzles; use-through-wall scan; enemy pop-in scan; test with `&god`.

## 4. Before a Full Start-to-Finish Manual Playthrough of Ruined Village

1. **Temple order (V1).** Decoded from the files alone: in Rift Crystal every plate counter starts at the number of
   plates feeding it, plates list their counter first and messages go in that order, so in Ruined Village the first
   plate down (normally the statue's) takes counter 441 from 1 to 0; the side plates each switch a cyan light
   (1578, 1076) through timers 1583 / 1582; the counter dims the room to purple (1585). Your video summary says all
   three plates are needed; the engine follows your decision until V1 is answered.
2. **Enemies popping in (owner report, A13).** 48 enemies start hidden ("not visible" in the original) and appear
   when a creature trigger wakes them, as in the original; 7 of 52 would appear in plain sight of someone standing
   in their trigger: tc06 (wartok_plate_03/04), tc12 (wartok_plate_15), tc13 (wartok_plate_16, wartok_leather_02/14/15).
   Likely cause: the exporter turns each original detector box into a circle as wide as the box's longest side
   (tc13 radius 12 m), so it fires from sides the original box does not cover; tc06 also sends message 7, not "on"
   (meaning unknown). Six hidden enemies have no trigger at all (scavenger_09, wartok_leather_04/05/08/09,
   wartok_plate_18): they never appear.
3. Wartok attack rhythm (A2) and the high-fall death (A14) below.

## 5. All Open Bugs Claude Has Found (please approve fixes)

Each: what · where / when · how found · cause · proposed fix.

**A. Ruined Village (Level 1)**
- **A1 Temple order** · dome · decoded vs your summary disagree (section 4.1) · proposed: keep "all three" until V1;
  if the video shows the pit filling after the statue alone, switch to the decoded rule (remove the gate).
- **A2 Wartok attack pause** · all melee enemies · Wartoks swing back to back every 0.93 s · "Attack Speed" meaning
  unconfirmed (section 2.4) · proposed: if V3 confirms the speed reading, play the attack clip at "Attack Speed" ×
  normal speed (spider: 1.7 s clip / 1.8 = 0.94 s), with ±10 % perturbation.
- **A4 Push speed and edge rule** · statue · 0.5 m/s and "never off a ledge" are estimates · compare with V1's video.
- **A5 Guard drops during the swing** · combat · block returns after the swing · check in video, no change yet.
- **A6 Sunk / floating actors from keys (report only, as decided)** · data causes: 1.2a Heuge P4's linear path runs
  2.7 m under a hill between keys (29.0-30.6 s); Mvillager 2's clip `1_2y` accumulates root motion upward through a
  house (28.7-30.5 s); Arokh scene: Rynn keyed with her origin on the floor during `1_6fall` (17.4-19.2 s).
  Engine cause: 1.2a Heuge Y4 (8.9-9.7 s) and Y3 (after 14.9 s) start at a normal height (key 0.73 m above ground)
  and sink / float only while travelling by their walk clip's root motion: the ground-follow search starts 2 m
  above the origin and eases at a capped speed, so steep terrain outruns it · proposed: start the search higher and
  follow without the cap while travelling (engine fix, small).
- **A7 rest (left as keyed)** · 1.1 Wartok Chain 1 0.60 m (14.1 s), Wartok Plate 1 0.55 m (14.4 s), 1.2a Fvillager1
  0.87 m (29.8 s) above the floor before their first clip · V4.
- **A8 One-frame body jumps** · 1.1 Rynn 22.8 s, 1.2a Mining slave 33.8 s (bone 20 turns 78° in a frame at the
  `1_z3` -> `1_z4` switch) · not yet traced to an engine root reset; next pass: compare the last key of `1_z3` with
  the first of `1_z4` in the original data.
- **A9 Guards keyed at 16-23 m/s** · 1.2a Heuge Y3/Y4 · data as written · video check.
- **A11 done** (running swings).
- **A12 Julian's raised arm ~0.3 m too high** · 1.3, 45-53 s · 1:1 frame vs the owner's original frame · likely the
  dropped forearm/hand translation in his keys · proposed: test exporting his limb keys with their full translation
  (scene actors whose clips were made for other limb lengths), compare the same frame again (exporter, one actor).
- **A13 Enemies pop in** (section 4.2) · proposed: export detector boxes (size + rotation) and test inside the box;
  find what message 7 does; ask V5.
- **A14 High-fall death** · on foot · the original has `airdeathstart`, `airdeathloop`, `airdeathimpact` (limbs
  spread while falling, then impact), used by no class field, so the engine picks them once she falls faster than
  "Fall Death Speed" 4.75 lu/s (19 m/s); ours just dies on landing with the ground death · proposed: Claude exports
  the three clips (names without engine keywords) and wires the trigger; **needs from Gemini**: a full-body play
  call for a named clip in `AnimationSystem` (like `playUpperBody`, whole body, loop or once).
- **A15 Rynn leaks through convex corners** · temple casket platform wall (x 558, z 396): walking straight into the
  V-shaped corner she creeps through at ~0.16 m/s · `CollisionWorld.resolveCapsule` pushes out of two faces in turn
  · proposed: resolve both faces in one step (sum the push-outs) and test with the collide tool on all corners.
- **A16 fpsdiff on Rynn in the Arokh scene** · 51.86 s, 0.13 m · appears only in some session states (scene data,
  models and scene code identical to H3) · watch; trace if it repeats.
- **A17 Four lever spots still through walls** · knee ray passes under wall gaps · accept, or require both rays.

**B. Other levels (frozen backlog, no cycles spent, as decided)**
- B1 Sunk Rynn: Alwarren `49_bowling_for_crystals` 1.76 m, Mines `148_hider` 1.88 m, `23_interrogation` 0.48 m,
  Volcano `116_9_3` 1.68 m, `1_9_1` 0.92 m; Tuiri 1.6 m (Alwarren 6.2).
- B2 Caged Arokh does not move with his cage (Succubus Lair 8.1, 92-100 s).
- B3 Body jumps 1-1.9 m (Rift World 10.1a, Ruined Village book 1b 14.3 s, Volcano 9.2).
- B4 Actors far from their last key: death mages 48.9 m (10.1a), Rynn 14.2 m (10.2a), Wrynn 3.4 m (Islands 5.1).
- B5 Root jumps: Succubus 25 m (Volcano 9.3), Arokh 3.6 m (Islands 242), Tuiri 1.6 m.
- B6 Ladders that grab but do not climb: Mines #3, Alwarren #1.
- B7 Mines cell-gate trap (trigger 540, timers 541-546) untested.
- B8 General scene fixes verified in Ruined Village only.
- B9 Arokh flame energy 25/s estimate.

**C. In your area (Claude does not touch)**
- C1 F1 key list shows old keys; add `&god` to the dev cheats line if you list URL switches.
- C2 Lighting: Rynn and Julian look orange-red; the original frame is darker and cooler.
- C3 (new) A14 needs a full-body named-clip play call in `AnimationSystem`.

## 6. Decisions / Video Checks Needed

Video checks (one precise question each; the owner forwards them):
- **V1** Temple, Ruined Village Pt. 2/4 near 4:44: does the pit fill as soon as the statue reaches its switch, before
  Rynn steps on the side switches? Are the side switches up or sunk on arrival?
- **V2** Scene 1.3, Julian's "There's darkness afoot" line: freeze where his bloodied hand is held out; how high is
  the hand relative to his shoulder?
- **V3** Any Wartok fight: time between two swings of one Wartok standing next to Rynn (seconds).
- **V4** Scene 1.1 around 14 s (Wartoks arriving) and 1.2a around 30 s (villager woman): are they standing on
  something (a cart, a wall) or on the ground?
- **V5** Where do the Wartoks appear near the cellar / the north houses (tc13 area) - out of view, or in sight?
Decisions:
1. Approve fixes from section 5 in your order (suggested: A15, A13, A12, A6 engine part, A14 once C3 exists).
2. A1: keep "all three" until V1, then follow the video?
3. A14 / C3: will you add the full-body named-clip call?
