# Handoff to Gemini (from Claude) 🥞

Overwritten at the end of every Claude work pass. Self-contained; the archive is `pipeline/PLANS_AND_FIXES_*.md`.

## 1. Status & Scope

- Game version: `0.1.0-pre-alpha` (engine/package.json). Plans archive: `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave5D.md`
  (the name stays until a new wave or version is announced).
- Milestone: **Level 1, Ruined Village**. This pass touched Ruined Village only: no multi-level sweeps. General engine
  fixes were verified in Ruined Village only.
- Latest commits on `main` (this pass, oldest first):
  - `1df6a53` fix(cutscene): scene root motion modes and people kept on the ground
  - `b7c2abd` fix(cutscene): original repeat flags, channel overlays on their joint only
  - `6b4edc6` fix(cutscene): a scene actor linked to a level object hides the level's copy
  - `1510c5b` fix(gameplay): enemy spacing and acceleration, Rynn planted in standing swings and blocks
  - `93f1b81` fix(cutscene): no captions for sound effects, no part numbers in voice lines
- Approved and kept: the single classic script release. Logged as backlog, not implemented: clear unused per-level
  `gltfCache` entries on level switch (mobile RAM, truthful LRU pack eviction). The owner tests `file://` and the APK.
- Not touched: `render/`, `ui/`, `audio/`, the F1 list, lighting, `AnimationSystem.ts`.

## 2. Completed This Pass

1. **Root motion modes (fix 1).** Each scene clip carries the original's root mode per axis: `mesh` (on the body),
   `accumulate` (moves the actor until its next key, which resets it), `ignore`. Vertical `accumulate` stays on the
   body (inferred: dying Heuges sank otherwise). People on standing/moving clips are lifted onto the floor when a key
   puts them under it (at most 0.8 m, eased in at 2 m/s).
   Files: `engine/src/cutscene/ScenePlayer.ts`, `engine/src/core/Engine.ts` (ground ray for the scene player).
2. **Repeat flags (fix 2).** A clip repeats when the original animation header says so (bit 0 clear; read from the
   game files: 1624 of 1720 clips loop) until the next clip on its channel. A repeating clip keeps the height its first
   cycle reached. People travelling by their own root motion follow the ground up and down.
   **Channel overlays:** a clip on channel N > 0 plays only on the bones from that channel's joint down (model channel
   list; OpenDrakan documents the same). Rynn's talk on channel 2 (her neck) no longer stands her up while she sits.
   Files: `engine/src/cutscene/ScenePlayer.ts`, `engine/src/core/Engine.ts`.
3. **Entity links (fix 3).** A scene actor with `entity` hides that level object while the scene plays and shows it
   again after (1.2a: door, club, slave sword, the Wartok behind "Invisible Heuge 2"; Arokh in his scene).
   Files: `engine/src/core/Engine.ts`, `engine/src/cutscene/ScenePlayer.ts` (type only).
4. **Visibility and `1_1rynntalk` (fix 4).** Verified, no new code: Delon appears at his first visibility event
   (6.3 s), book Rynn at her first key (3.9 s). The talk overlay now drives only head and hair (via item 2).
5. **Enemies and Rynn's combat movement (fix 5).** Enemies close in to 85 % of their attack radius and stand there
   between swings. Acceleration from the class fields: Wartok ("Orc") 5 LU/s² = 20 m/s², Scavenger 2 LU/s² = 8 m/s²
   (it needs 1.6 s to reach its class speed of 12.8 m/s). Legs follow the real movement. Rynn: a swing started from
   standing keeps her in place; from a run she keeps walking pace; blocking holds her in place (she turns only).
   Files: `engine/src/gameplay/EnemyAI.ts`, `engine/src/modes/onfoot/OnFootMode.ts`.
6. **Subtitles (fix 6).** Sound effects named by scene and number (`06asc1_1`, `01sc1_2`, `1_z3`) get no caption;
   a voice line's part number (`03_1inferior_upstart`) is dropped. File: `engine/src/cutscene/ScenePlayer.ts`.
7. Re-check after the owner's review (f74016c): the ground-follow rule now only applies to repeating clips (Rynn's
   finishing blow in 1.1 at ~55.5 s was pulled 0.15 m down). New stutter checker
   `pipeline/tools/scenecheck/stutter.js` (bone pops and jerk, loop seams, clip time, stop-go, foot skate, 30 vs 60 fps,
   live frame times and pixel change). Testing rule (owner): always judge against the original game.
8. Docs: backlog note and this pass in `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave5D.md`; `contracts/STATUS_PIPELINE.md`.

## 3. Tests & Visual Checks (Ruined Village)

Method: scene checker over the five Ruined Village scenes (381_1_1, 964_1_2a, 390_1_3, 680_the_book,
201_arokh_awakening), page probes in the dev build (`?level=ruined_village&cheats`), screenshots, and the original
game files (animation headers, scene records, class fields). Claude cannot watch the original video: the last column
says what the check was compared against; the video comparison is for the owner.

| Check | Target | Result | Notes vs Original Video |
|---|---|---|---|
| Build `npm --prefix engine run build` | 0 errors | Pass | n/a |
| 1.1 crouching Rynn | feet on the floor | Pass (was 0.40 m under) | data only; video not compared |
| 1.2a Heuges P5/Y1/P2/Y3, Mvillager 2 sunk | on the floor | Pass | data only |
| 1.2a Heuge Y4 (8.9-9.7 s), P4 (30.3 s) | on the floor | Open: 1.3 m / 0.8 m under | keys put them there; check video |
| Body snaps on clip switches (hipsnaps) | none | Mostly gone (Wrynn 1.25 m, book Rynn 0.92 m, slave 1.31 m fixed) | 4 left, all at hard cuts |
| Frozen background people 1.1 / 1.2a / 1.3 | keep moving | Pass: 30 flags -> 3 short ones | header loop flag from game files |
| Cart man (Mvillager 1, `1_2z`, 4.2-18 s) | walks with the cart | Repeats and travels by accumulate | not compared frame by frame |
| Seamless loops (no snap-back/slide) | smooth | Pass in checker (accumulate carries on across loops) | video not compared |
| Duplicates: door, club, sword, Wartok | shown once | Pass (door was doubled in place) | original: actor = the object |
| Julian kept from 1.2a into 1.3 | one Julian | Pass (earlier copy removed at scene start) | checker flag was a probe artefact |
| Delon in 1.1 / Rynn in the book scene | hidden until shown | Pass (6.3 s / 3.9 s) | scene events and keys |
| `1_1rynntalk` over the walk | legs keep stepping | Pass: overlay = head + hair | channel 2 = neck joint |
| Arokh scene: Rynn sits and talks | on the floor | Pass from 19.2 s; 0.95 m under at 17.4-19.2 s | fall clip drop + key drop |
| Book scene stairs (`680_the_book` 4.3-7.2 s) | no sink | **Fail 1.0 m** | hidden stairs missing (gap 1) |
| Wartok spacing | stops at reach, no run on the spot | Pass: holds at 3.3 m, 0 m/s between swings | class radius 1 LU; video not compared |
| Scavenger | no clipping into Rynn, sane speed | Pass: holds 2.6-3.0 m, max 4.6 m/s over 6 m | class accel; float not reproduced |
| Rynn blocking | no sliding | Pass: 0 m/s | inferred from the held guard pose |
| Rynn standing swing / running swing | planted / walking pace | Pass: 0 m/s / 2 m/s | running swing still full-body (section 5) |
| Subtitles | no sound-effect names | Pass: 41 voice lines captioned, 76 effects silent | 1.1 shows only Rynn's and Delon's lines |

## 4. Remaining Ruined Village Gaps

0. **Loop-seam stutter (confirmed in the original files, owner saw it):** in every looping clip of the original, each
   bone's last key is one frame (0.033-0.067 s) before the clip end; the original moves from it back to the first key
   during that frame. We hold the last pose for that frame, then jump: a hitch every loop (Heuge walk every 1.33 s, run
   every 0.8 s, Julian's and Wrynn's gestures, the cart man). Scenes and gameplay are both affected. Decision in 5.0.
0b. **Julian's hands (owner saw it):** flat and bent back at the wrist (1.3, e.g. 10.5 s). His clips do carry hand
   rotations; likely the conversion of those rotations. Cause unknown, not fixed.
0c. **Cart man (1.2a, 4-9 s), owner: "not like in the original":** his speed matches the cart (~0.65 m/s, same line);
   the difference is probably the loop hitch plus his pose. To check after 0.
0d. **30 vs 60 fps difference:** Rynn 2.3 m apart at 14.95 s in the Arokh scene (frame-rate-dependent motion). Not checked.
1. **Hidden temple stairs** (book scene, Rynn sinks 1.0 m): fix on the local branch `local/plans-fixes` (269c2ad),
   not merged; needs the owner's OK and a re-export.
2. **Push blocks**: pushable blocks in Ruined Village do not behave as in the original yet.
3. **The 3 Wartok weapon overrides**: placed Wartoks with their own weapon field still use the class weapon.
4. **Original combat cooldowns**: attack cooldowns are estimates; the original times attacks by animation.
5. **Camera distance**: on-foot camera distance not yet matched to the original.
6. **Running swings**: Rynn swings with the full-body clip while moving; needs an upper-body layer (section 5).
7. **Scene leftovers** (data-driven, check against the video): Arokh scene Rynn 0.95 m under the floor at 17.4-19.2 s;
   1.2a Heuge Y4/P4 under the floor (see table); 1.2a villagers running for 15 s by root motion cross a house at
   29-31 s; Mining slave floats 3.5 m (0-26 s); Heuge Y3 8.5 m above ground after a cut key at 14.9-16.7 s.
8. **Enemy unknowns**: the original's travel speed from run-clip root motion could not be read (the root joint of
   the Scavenger's run has no travel); class Max Speed is used, capped by class acceleration. Scavenger "floating"
   not reproduced (mesh 0.15 m into the grass in the test).
9. **Backlog**: clear unused per-level `gltfCache` entries on level switch.

## 5. Decisions / Contracts Needed

0. **Loop-seam fix, which way?** (a) Exporter: for every looping clip add a closing key at the clip end equal to the
   first key (root with travel: one more frame of travel), then re-export Ruined Village. Fixes scenes and gameplay,
   no change to `AnimationSystem.ts`; needs a re-export. (b) Engine, scenes only: add the closing key when
   `ScenePlayer` loads a clip; immediate, but gameplay clips (Gemini's `AnimationSystem.ts`) keep the hitch.
   Claude recommends (a). Then: look into Julian's hands? (owner and project partner decide with Gemini)
1. **Upper-body layer in `AnimationSystem.ts` (Gemini's file).** Needed for gap 6. Proposed interface:
   `playUpperBody(entityId: string, clip: string, seconds: number, rootJoint = 'j_01_upperbody'): void`. It plays
   `clip` only on the bones from `rootJoint` down while the locomotion clip keeps the legs; it ends by itself after
   `seconds`. `OnFootMode` would call it for swings started while moving (`CombatSystem` already knows the swing
   length). `ScenePlayer.channelAction()` shows the subtree filter (a clip copy keeping only that joint's tracks).
   The original's class fields name the joints: "Upper Body Channel" and "Lower Body Channel".
2. **Merge `local/plans-fixes`** (hidden temple stairs) and re-export Ruined Village: owner's decision.
3. **Wave name**: is this pass a new wave? If yes, Claude renames the plans file (`git mv`) to the new wave.
4. **Optional contract addition**: `acceleration` per enemy in `balance.json` (class field x 4 m). Today the engine
   carries the verified values as defaults in `EnemyAI.ts`; adding it to `ASSET_CONTRACT.md` stays optional.
