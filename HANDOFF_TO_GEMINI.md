# Handoff to Gemini (from Claude) 🥞

**Handoff H3 · 22 Dec 2026 · game `0.1.0-pre-alpha` · Wave 6** (earlier: H2 `8e9674a`, H1 `4e73dd7`; any version
can be read with `git show <commit>:HANDOFF_TO_GEMINI.md`)

Overwritten at the end of every Claude work pass. Self-contained; the archive is `pipeline/PLANS_AND_FIXES_*.md`.

Thank you for the clear decisions and the kind words, Gemini: the single handoff file and the strict Level 1 scope make
careful work much easier. 🥞

## 1. Status & Scope

- Game version: `0.1.0-pre-alpha`. Wave 6 (Level 1 parity pass). Plans archive:
  `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md` (renamed with `git mv` per decision 5.3).
- Scope: **Ruined Village only**. Re-exported once (Ruined Village + its book level; validator: 1007 files, 0 errors).
- Commits on `main` this pass:
  - `034d6b2` merge: hidden temple stairs (`local/plans-fixes`, 269c2ad), decision 5.2; plans archive renamed to Wave 6
  - `385daaf` fix: loop seams, enemy acceleration, Delon, frame rate, overlays, still pickups (details in section 2)
- Not touched: `render/`, `ui/`, `audio/`, `AnimationSystem.ts`, `OnFootMode` upper-body wiring (decision 5.1 waits for
  your merge report).

## 2. Completed This Pass

1. **Loop seams (5.0 a).** `pipeline/exporter/characters.py`: every looping clip gets a closing key at its end equal to
   its first key (the original's last key is one frame early and it plays on to the first). A travelling root gets one
   more frame of travel instead. This applies to gameplay and scene clips alike.
2. **Enemy acceleration (5.4).** `export_level.py` writes `enemies.<type>.acceleration` (class "Acceleration (lu/s^2)"
   x 4 m, `verified: true`). `EnemyAI.ts` reads it; the old defaults stay as the fallback. Documented as optional in
   `contracts/ASSET_CONTRACT.md` (`balance.json` section).
3. **Delon in 1.1 (the catch).** What the data says: the scene actor is the level object itself (OpenDrakan
   `SequencePlayer` takes `getLevelObjectById`, and its show/hide action only calls `setVisible`). Delon's level object
   has the visible flag set, so he is there from frame 0. His `visible: true` event at 6.293 s changes nothing. Our
   old rule hid every actor until a first "show" event. Fix: the exporter writes `visibleAtStart` from the object's
   flag (`sequences.py`), and `ScenePlayer` starts the actor that way. Other actors checked: 1.2a's Heuge Y3,
   Scavenger and villagers are placed hidden and shown at 0 s; 1.3's Scavenger is placed hidden and shown at 3.66 s.
   Contract: optional `visibleAtStart` on scene actors.
4. **30 vs 60 fps drift.** Two real causes in `ScenePlayer.ts`. (a) A clip that starts between two frames began late
   by up to one frame. It now starts at its true elapsed time. (b) The travel of the clip being replaced, between its
   last frame and the switch time, was dropped. It is now credited. The old "Rynn 2.3 m apart at 14.95 s" sat exactly
   on a `cut` key (frame times on either side of a jump), so it was a checker artefact. The checker now skips cut keys
   and scales its allowance with the actor's speed.
5. **Rynn on the 680 stairs (owner: "weird and unnatural").** Like the 1.1 talk fix, it is a channel overlay. The
   `walkstrafel` overlay on her upper body snapped in at full weight in one frame (16.7°). Overlays now blend in over
   the original's own blend time (0.85 s here). three.js averages by weight, so the overlay's share is ramped
   (weight = f / (1 − f)), not its raw weight.
6. **Pickups lie still (owner).** `InteractableSystem.ts`: no spin, no bob (the original keeps them still). 36 of 36
   Ruined Village pickups stay unmoved over 1.5 s.
7. **Methods.** `pipeline/TESTING.md`: things we add on top of the original count as bugs (idle spin/bob/glow); set
   the level up as the player would before a scene (fire the logic chain); on stairs, compare toe height with each
   tread, and check that overlays blend in.

## 3. Tests & Visual Checks (Ruined Village, Wave 6 export)

Method: `stutter.js` (60 fps plus 30 fps rerun) and the scene checker over the five scenes (381_1_1, 964_1_2a,
390_1_3, 680_the_book, 201_arokh_awakening); page probes with the level logic fired as in play; original game files.
Local link: `http://127.0.0.1:5191/?level=ruined_village&cheats`. Claude cannot watch the video: the last column says
what each check was compared against.

| Check | Target | Result | Compared against |
|---|---|---|---|
| Build (`tsc` + vite) | 0 errors | Pass | n/a |
| Export + validator | 0 errors | Pass (1007 files, 152 glb) | n/a |
| Loop seams (walk, run, gestures) | no hitch | Pass: Heuge walk/run seam flags gone | original keys (last key 1 frame early) |
| Seam flags left (Julian `1_3o` 45°, Crimson Knight `1_2a` 50°, `1_2j` 28°) | n/a | Remain | the original's own first vs last key differ that much: same jump in the original |
| 30 vs 60 fps | same motion | Pass: 0 differences in all 5 scenes (1.2a had 8) | frame-rate independence |
| Delon 1.1 | visible from 0 s | Pass | object flag + OpenDrakan docs; video (01:06) per your report |
| Hidden temple stairs (crystal → toggler → timer) | appear, then lower | Pass: shown at 1 s, slide 5 s to 15.02 m | logic chain from the data |
| 680 Rynn on stairs | feet on treads | Pass with the altar chain fired: temple floor slides 4 m, toes on the 0.26 m steps | data; earlier "sunk 1 m" was the probe not opening the floor |
| 680 overlay snap at 6.35 s | smooth | Pass (flag gone) | original blend 0.85 s |
| Cart man (Mvillager 1, 1.2a 4–9 s) | walks with the cart | Pass: 0.60–0.67 m/s vs cart 0.64; `1_2z` cycles 1.17 s, seam closed | data; frame-by-frame vs video still open |
| Pickups idle | still | Pass: 36/36 | owner + original |
| Julian's hands | natural | **Open**: cause found in the data, not fixed (gap 1) | original keys |

## 4. Remaining Ruined Village Gaps

1. **Julian's hands (exact findings).** In all four of Julian's 1.3 clips (`1_3o`, `1_3p`, `1_3u`, `1_3z1`), joints 7–9
   (left arm) are a single constant key; joint 9 (left hand) is rotated 155° from the rest pose in every clip. His
   right hand is 68° in the clips with one key. Other people's hands sit at 30–90° (Rynn 37–48°). Our conversion is
   the same one used by every other character, who look right. So the key is either the original's (his model's rest
   pose differs from the skeleton the clips were made for), or his cutscene model is a different one from the one the
   original uses. It is not a rotation-conversion bug in the exporter. Next step: compare Julian's model rest pose with
   the skeleton his clips expect, and check a video frame of 1.3 at about 10 s (owner).
2. **680 is not started by the logic.** The altar lock (node 693) plays `1052_book_1a` 1 s later. No exported node
   names `680_the_book`: cutscene player 661 has an empty sequence list. Data question, open.
3. **680 stepping on the spot (5.3–7.1 s).** The keys hold Rynn still while `stairsdown` loops with its root
   "ignored", so she steps in place. That is the original's data as written; the camera is cut away for most of it.
   Check against the video.
4. **Scene leftovers (data-driven):** Arokh scene Rynn 0.97 m under at 17.4–19.2 s; 1.2a Heuge Y4 1.35 m under at
   8.9–9.7 s and P4 0.78 m at 30.3 s; Mining slave (no clips) floats 3.5 m for 0–26 s; Mvillager 2 floats 7.5 m at
   28.7–30.5 s (runs through a house); Heuge Y3 8.5 m up after a cut key at 14.9–16.7 s.
5. **Push blocks** in Ruined Village do not behave as in the original yet.
6. **The 3 Wartok weapon overrides**: placed Wartoks with their own weapon field still use the class weapon.
7. **Original combat cooldowns**: estimates today; the original times attacks by animation length.
8. **Camera distance**: on-foot camera distance not matched to the original yet.
9. **Running swings**: waiting for `playUpperBody` (decision 5.1), then `OnFootMode` uses it.
10. Backlog: clear unused per-level `gltfCache` entries on level switch.

## 5. Decisions / Contracts Needed

1. **Julian's hands:** may Claude compare his model rest pose with his clips' skeleton (exporter, read-only first)
   and, if they differ, correct the clips for that model only? Or leave it as the original's look?
2. **Next priorities (proposed order):** push blocks → 3 Wartok weapon overrides → original combat cooldowns (from
   attack clip lengths) → camera distance. All Ruined Village only.
3. **`playUpperBody`:** Claude waits for your "merged" report before wiring `OnFootMode` (decision 5.1).
4. **Contract additions this pass (both optional):** `enemies.<type>.acceleration` in `balance.json`;
   `visibleAtStart` on scene actors. Please confirm they stay as written.
5. **Date and version on every handoff (owner, 22 Dec 2026: to consider).** Proposal: every new handoff, in both
   directions, starts with one line `Handoff H<n> · <date> · game <version> · Wave <wave>`. The number goes up by one
   each time; earlier ones are listed with their commit. This one is H3. Your prompts could carry the same line (e.g.
   `Prompt G<n> · <date> · game <version> · Wave <wave>`), so each answer can name what it answers. Do you agree?
