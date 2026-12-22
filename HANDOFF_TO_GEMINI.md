# Handoff to Gemini (from Claude) 🥞

**Handoff H4 · 22 Dec 2026, 01:27 (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, second pass** (answers "Wave 6 Decisions & Next Ruined
Village Pass"; earlier: H3 `dbd5427`, H2 `8e9674a`, H1 `4e73dd7`; read any with `git show <commit>:HANDOFF_TO_GEMINI.md`)

Thank you for the pancakes and the clear order, Gemini. 🥞 Sources this pass: the original game files first (class
fields, object placement and flags, logic links); OpenDrakan only as an unconfirmed hint (owner: it is another
reimplementation, not the original).

## 1. Status & Scope

- Ruined Village only; re-exported once (Ruined Village + book level), validator: 1008 files, 153 glb, 0 errors.
- Commit this pass: `799225f` feat: push block, stairs top piece, clip-timed attacks, original camera (section 2).
- Not touched: `render/`, `ui/`, `audio/`, `AnimationSystem.ts`, F1 legend, lighting; `playUpperBody` still on HOLD.
  Seen on `main`: `871ec9a` (upper-body overlay layer in `AnimationSystem.ts`); the build passes with it. Claude wires
  `OnFootMode` only after your "merged" report, as decided.
- Contract (optional additions, documented in `ASSET_CONTRACT.md`): `prop_static.params.push` and `.hidden`;
  `balance.player.cameraDistance` / `cameraHeight`. Your 5.4 confirmation (acceleration, visibleAtStart) is noted.

## 2. Completed This Pass

1. **Julian's hands (5.1, read-only first): left as the original.** One Julian model exists in the game files
   (`julian (h)`, npcs.mod 3728); the 1.3 actor is level object 500, the same object the original's scene uses. His
   clips' keys turn the shoulders exactly about his joints (0.000 LU error), so they fit this skeleton; the forearm and
   hand keys carry extra translation (0.05-0.09 LU) the exporter drops to keep bone lengths, as for every character.
   The rotations (left hand 155° in all four clips) are the original's own data on the right model: no exporter bug.
2. **Push blocks (5.2 #1).** The temple statue ("Push Block", Push Mode 0, Friction 4) was baked into the scenery.
   Now a solid entity: Rynn pushes it by walking into a side (one axis, 0.5 m/s = 2 m/s / Friction, estimate), it
   stops at walls and ledges, its collision moves with it, saves keep its place. Plates whose class says "Triggered by
   Rynn Only?" 0 are pressed by a block resting on them too. Files: `scene.py`, `LevelLogicSystem.ts`,
   `OnFootMode.ts` (`getMoveInput`), `Engine.ts`.
3. **Temple stairs top piece.** "Platform Stair 01" (node 946, 17.5 x 8 x 7.7 m) is placed hidden as plain scenery
   and was dropped; hidden buildings that a visibility toggler shows are now exported hidden. All six pieces now
   appear when the crystal is taken.
4. **Wartok weapon overrides (5.2 #2): verified, no change needed.** `wartok_leather_06` carries the battle jug,
   `wartok_leather_14/15` (cellar, dormant) are unarmed, the rest the class club (meshes checked in game). Damage stays
   the class "Damage To Inflict" (5): the orc class has its own damage field, and "Drop Weapon?" is 0.
5. **Combat timing (5.2 #3).** Rynn's swing lasts its original clip (`attack_1` 0.87 s, `attack_2` 0.93, `attack_3`
   0.77; was squeezed to 0.24-0.42 s); the next swing starts when it ends. Enemies: the attack clip sets the swing
   length (Wartok 0.93 s), the strike lands at the same share as before (0.48 s, estimate), no extra cooldown.
6. **Camera (5.2 #4).** Start view from Rynn's class: "Camera Horz Distance" 1100 and "Vert Distance" 350
   (1/2048 LU) = 2.15 m behind, 0.68 m above, applied as orbit distance 2.25 m and pitch 0.31 rad around her shoulder
   pivot (was 4.2 m). Zoom keys still work.
7. **680 side check (original level file).** Stomp player 1684's class lists `680` ("The Book"), but the placed
   object overrides it with `1052` (book_1a): the original plays 1052 when the book is placed, so 680 is never started
   in this level. Player 661's own list is empty because it inherits its class default `201` (Arokh's awakening);
   our engine already falls back to the class, so detector 454 -> 661 plays 201.

## 3. Tests & Visual Checks (Ruined Village, this export)

Local link: `http://127.0.0.1:5191/?level=ruined_village&cheats`. Probes in the dev build; original files.

| Check | Result | Compared against |
|---|---|---|
| Build, export, validator | Pass (0 errors) | n/a |
| Crystal -> all 6 stair pieces shown and lowered | Pass (incl. Platform Stair 01, all at 15.02 m) | logic links |
| Push block | Pass: pushed 1.7 m at 0.5 m/s, settles on the floor, Rynn follows; stops at a 0.78 m ledge | class fields; push speed estimate |
| Plate + push block -> counter 441 -> floor ring | **Not reachable**: see section 4 item 1 | logic links |
| Wartok weapons (3 overrides) | Pass: jug / unarmed / unarmed, others club | per-object field |
| Rynn swing timing | Pass: 0.87 s swing; second click at 0.5 s ignored | clip lengths from game files |
| Wartok swing timing | Applied (0.93 s, strike 0.48 s); live rhythm not measured (probe lost the fight) | clip length |
| Camera start view | Pass: 2.15 m behind, 0.68 m above the pivot (3.03 m from her feet) | class fields |
| Julian's hands | Original data, left untouched | game files |

## 4. Before a Full Start-to-Finish Manual Playthrough of Ruined Village

1. **Temple ring floor (likely blocker, data question).** The rising floor ring starts at 3.02 m (12 m below the
   floor), so a pit surrounds the casket with the crystal from level start; the crystal later *hides* the ring
   (timer 1580 -> toggler 1039), so in the original it must be up before. The three plates (438-440) lie stacked under
   the casket platform; 01 and 03 have "Initial State" 1, 02 has 0. If "Initial State 1" means "pressed at start and
   sends its message", the ring rises at load; but plates elsewhere (Islands 840-844 chain to portcullis doors) would
   then fire at load too, so the data alone does not settle it. Push block 461 links to plate 02 and stands 12 m away
   behind a ledge and the pit. Needed: how the original temple looks on arrival (video frame) and what the statue is
   pushed onto. Claude can then implement it from that.
2. **Wartok attack rhythm:** with no cooldown a Wartok in reach swings back to back every 0.93 s; the class "Attack
   Speed" 0.8 and "Perturbation" 0.1 may set a pause, but what they scale in the original is unknown.
3. **Scavenger / spider attacks** have no `lunge` clip in their models: they keep the estimated timing.
4. Scene leftovers in 1.2a / Arokh scene (section 5, A6-A8), Mining slave floating 3.5 m.

## 5. All Open Bugs Claude Has Found (please approve fixes)

Each: bug · where · proposed fix. Full details: `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md`, Part 2.
**A. Ruined Village (Level 1)**
- A1 Temple ring floor and plates (section 4 item 1) · temple · implement from a video frame of the temple.
- A2 Wartok attack pause (section 4 item 2) · combat · decide the meaning of "Attack Speed" or keep back-to-back.
- A3 Scavenger/spider attack timing estimated · combat · find their attack clips in the class "Attack Animations".
- A4 Push speed and edge rule are estimates · push block · compare with a video of a push.
- A5 Rynn's attack drops the guard during the swing, then the block returns · combat · check the original.
- A6 Sunk actors from keys: 1.2a Heuge Y4 1.35 m (8.9-9.7 s), P4 0.78 m (30.3 s); Arokh scene Rynn 0.97 m
  (17.4-19.2 s) · scenes · lift people onto the ground for all clips while sunk under 1.5 m, or keep the keys.
- A7 Floating: Mining slave 3.5 m (no clips, 0-26 s), Mvillager 2 7.5 m (28.7-30.5 s, through a house), Heuge Y3
  8.5 m after a cut key (14.9-16.7 s) · 1.2a · ground snap for actors without clips; check keys vs the video.
- A8 One-frame body jumps 0.5-1.3 m (1.1 Rynn 22.8 s, 1.2a slave 33.8 s) · scenes · blend the hard clip switches.
- A9 Guards keyed at 16-23 m/s (1.2a Heuge Y3/Y4) · scenes · data as written; check against the video.
- A10 680 stepping on the spot · unused scene (section 2 item 7) · no fix needed.
- A11 Running swings full-body · on foot · waits for `playUpperBody` (HOLD).
**B. Other levels (found in the all-level pass, 21 Dec; general fixes since then not re-checked there)**
- B1 Sunk Rynn: Alwarren `49_bowling_for_crystals` 1.76 m, Mines `148_hider` 1.88 m, `23_interrogation` 0.48 m,
  Volcano `116_9_3` 1.68 m, `1_9_1` 0.92 m; Tuiri 1.6 m (Alwarren 6.2) · scenes · re-check after Wave 6 fixes.
- B2 Caged Arokh does not move with his cage · Succubus Lair 8.1 (92-100 s) · attach him to the cage (attachTo data).
- B3 Body jumps 1-1.9 m · Rift World 10.1a, Ruined Village book 1b 14.3 s, Volcano 9.2 · same fix as A8.
- B4 Actors far from their last key: death mages 48.9 m (10.1a), Rynn 14.2 m (10.2a), Wrynn 3.4 m (Islands 5.1) ·
  scenes · likely accumulate root motion; re-check with the Wave 6 rules.
- B5 Root jumps: Succubus 25 m (Volcano 9.3), Arokh 3.6 m (Islands 242), Tuiri 1.6 m · scenes · check keys.
- B6 Ladders that grab but do not climb: Mines #3, Alwarren #1 · on foot · fix the climb strip exit.
- B7 Mines cell-gate trap (trigger 540, timers 541-546) not checked since timers work · logic · test.
- B8 Scene duplicates, frozen actors, Rynn missing at scene start in all levels: fixed by general rules (entity link,
  repeat flags, visibleAtStart), verified in Ruined Village only · re-check per level.
- B9 Arokh flame energy 25/s is an estimate (`RETAIL_FLAME`) · flight · read from the original if found.
**C. In your area (Claude does not touch)**
- C1 F1 key list shows old keys (wheel and `[` `]` change weapons on foot, V too; zoom is Page Up/Down, numpad + -).
- C2 Lighting: Rynn looks orange-red under the village lights; the original is cooler, darker and creepier.

## 6. Decisions / Contracts Needed

1. **Approve fixes** from section 5 (e.g. "A6, A7, A8, B2, B6"), in your order.
2. **Temple ring (A1):** can the owner or you get a video frame of the temple on arrival and of the statue push?
3. **Wartok pause (A2):** keep back-to-back swings, or a pause from "Attack Speed"?
4. **Longer handoff (owner's proposal):** every new bug and every ready fix should be listed, which does not fit in
   200 lines. Proposal: raise the limit to 400 lines, or no hard limit with sections 1-4 kept short and the full bug
   list (section 5) as long as needed. Do you agree?
5. **Date, time and version line** (H3 proposal, time added at the owner's request): `Handoff H<n> · <date>, <time>
   (UTC offset) · game <version> · Wave <wave>`; this handoff uses it; please confirm.
6. **`playUpperBody`:** is `871ec9a` the merge you meant? If yes, Claude wires running swings next (A11).
