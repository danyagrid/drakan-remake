# Open bugs 🐞

Only bugs that are still open. When one is fixed, move it to `pipeline/FIXES.md`. Plans and features are in
`pipeline/PLANS.md`; how to test is in `pipeline/TESTING.md`.
How each fact was found: **seen** (on screen), **measured** (script), **confirmed** (read in data or code).
A cause not found yet says **unknown**.

## 1. Ruined Village opening scenes (1.1, 1.2a, 1.3), 21 Dec 2026, awaiting the owner's pick
Owner's report: Rynn swings in the first scene; Delon appears late; Rynn jitters after taking the sword; some
characters stand too deep in the ground; after Rynn is hit her animation stops completely; a man moves cargo, the cargo
moves but the man does not; after the orc kills the man he is in the wrong place. The scene checker
(`pipeline/tools/scenecheck/`) found these:

1. **Rynn swings while walking** (1.1, 0-18 s). Owner saw it; the checker did not flag it. Cause (confirmed): the
   talk overlay `1_1rynntalk` also has tracks for the root bone `j_00_wrynn` and plays at weight 40, so it replaces the
   walk's body movement.
2. **Delon appears late** (1.1). Measured: not visible at 0.1 s, Rynn is. Cause (confirmed): his first event is
   "show" at 6.29 s and the engine hides him until then. Not checked: whether the original shows him from the start.
3. **The cart man does not move with the cart** (1.2a). Measured: 5.4-8.7 s cart and wheels move about 0.6 m/s, his
   pose does not change. Seen: at 37 s he is in a running pose at a fixed spot. Cause (confirmed in data): his
   position keys are all cuts; his clips are in the original's "accumulate" mode (the clip moves the actor), which the
   engine ignores. 173 of 1164 scene clips in all levels use it. Not checked: where he ends up after the orc kills him.
4. **Characters stand completely still for long stretches.** Measured (no pose change for over 1 s while the data's
   clip repeats): guards in 1.1 (about 3-48 s), Delon 21-23 s, Rynn 32-39 s, villagers and the Crimson Knight in 1.2a,
   Rynn in 1.3 at 2.5-6 s. Cause (confirmed): 1136 of 1164 scene clips are marked repeating in the original; the
   engine plays most once and holds the last frame (the name rule added after the owner said they repeated too much).
   Not watched on screen.
5. **Pose jumps of 10-40 degrees in one frame** (measured): Rynn 22.8 s (taking the sword) and 25.8 s in 1.1, where
   the data switches clips instantly (blend 0); Delon 17.7 s; villagers 18.3 s; Heuge Y4 21 s in 1.2a, inside one clip.
   Cause: only Rynn's two are tied to an instant switch; the rest unknown. Not watched on screen.
6. **Sunk into the ground or floor.** Seen: Rynn crouching in 1.1 at 43 s, legs partly in the ground; Heuge P5 at
   35 s in 1.2a inside a house, legs through the wooden floor, running on the spot. Measured only: Heuge P4, Y3, Y1
   about 0.45 m under from about 29 s; Heuge Y4 1.2 m under at 8.8-9.7 s; Mvillager 2 0.5 m under. Cause unknown.
7. **Floating** (measured only; the ground check can be fooled by roofs and carts): Mining slave 3.5 m up for most of
   1.2a, Heuge Y3 8.5 m at 15-17 s, Fvillager1 0.8 m at 30-52 s, two Wartoks 0.6 m.
8. **Body jumps 0.5-1.3 m in one frame while the actor stays put** (measured only): Rynn 19.6 s in 1.1 and 19.5 s in
   1.3; Mining slave 33.8 s and villagers 33.7 s in 1.2a. Cause unknown.
9. **Guards moving far too fast** (1.2a, measured only): Heuge Y4 0.78 m per frame (about 23 m/s) on 140 frames from
   8.6 s; Heuge Y3 0.53 m per frame (about 16 m/s) on 199 frames from 14.4 s; Heuge P4 5 m jumps around 26 s. Cause
   unknown.
10. **Sound-effect file names shown as subtitles.** Seen: "Huege Y1: 06asc1 1..." (1.1, 43 s), "Mining slave: Z3..."
    (1.2a, 37 s), "Fvillager1: 01sc1 2..." (1.2a, 35 s). Cause (confirmed): a subtitle is made from any sound file
    whose name starts with a digit; these effect files match.

Checker noise, not bugs: weapons swinging in a hand; a second Julian only after replaying scenes in one session.

## 2. Other open bugs
- **Ladders:** Mines ladder #3 and Alwarren ladder #1 grab but do not climb up (3 of 3 tries, Step 2A).
- **Scene T-poses elsewhere:** none found in the Ruined Village opening after Wave 5D; other levels' scenes not checked
  yet.
- **Mines cell-gate trap:** trigger 540 should drop gates `gate_iron_02..05` through timers 541-544 and raise them with
  timer 546. Level timers run since Wave 5A; not checked whether the trap now fires.
- **3 Ruined Village Wartoks** override their class weapon per object (one other weapon, two none): not checked whether
  they show right.
- **Values that differ from the original [M]:**

  | Value | Original | Remake |
  | --- | --- | --- |
  | Camera distance / height | 2.15 / 0.68 m | not exported |
  | Wartok low attack / Rynn swing | 0.93 s / 0.87-0.93 s | estimated cooldowns |
  | Arokh flame energy | unknown | 25 energy/s, an estimate (`RETAIL_FLAME` in `FlightMode.ts`) |

## 3. In Gemini's area (for the owner to pass on; Claude does not fix these)
- The F1 key list (`ui/`) shows old keys: mouse wheel and `[` / `]` change weapons on foot (V too); camera zoom on
  foot is Page Up / Page Down and numpad + / -.
- Lighting: Rynn looks orange-red under the village lights compared with the owner's original screenshot (cool, dim
  greens and browns); the original is darker and creepier.
