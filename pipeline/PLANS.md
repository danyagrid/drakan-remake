# Plans 🥞

What is still to build, open questions and facts worth keeping. Open bugs are in `pipeline/BUGS.md`, fixes made in
`pipeline/FIXES.md`, the testing method in `pipeline/TESTING.md`.
**[M]** measured in the original files, **[I]** inferred, *later* = note only until the owner starts it.

## 0. Standing rules (owner, 21 Dec 2026), for every AI on the project
- The game must look and play like the original, not like a cheap browser game. References, in order: the
  **original game files** (read through our exporter), then **OpenDrakan** as documentation of how the original
  engine behaves (read only, GPL-3.0, never copy its code). Estimates only where neither says anything, marked as
  estimates. Gemini: please follow it for rendering, lighting, UI and audio too.
- **Check motion the way the player sees it:** look precisely and consistently at everything that moves and compare
  it with the original's data and mechanics; note anything strange in `BUGS.md`, ask the owner when unsure.
- **Don't make things up:** say whether a fact was seen, measured or confirmed; unknown causes stay unknown.
- **Repeating animations:** may repeat where it fits (walks, idles and the like), but seamlessly (no stutter or jump at
  the loop point) and in place (no snapping back, no sliding).

## 1. Gameplay still missing (engine order agreed in `G-001`)
- **Level logic:** push blocks; the hidden temple stairs (5 movers not exported while hidden; done on the local branch
  `local/plans-fixes`, commit 269c2ad, not merged); level openings after a level switch (only the book's plays); the
  original's checkpoint objects. Plate toggling (`When Triggered` 2) is read from the fields; its exact meaning is an
  estimate. Other levels are not re-exported for plate positions and crystal pickups.
- **Rynn:** unused clips `strafe_l`, `strafe_r`, `backpedal`, `tread`, `drown`; running, strafing and special attack
  sets.
- **Arokh and flight:** Gemini prefers a heavy, majestic feel, gentle gliding, optional mouse aim assist. Known limits:
  after an exit Rynn arrives on foot (call him with T); enemy dragons do not dodge rocks well.
- **Atmosphere and sound:** `atmosphere.json` (3D sound, currents, music zones), `fx/`, a Web Audio player for
  `music/` (11 songs as notes plus samples).
- **Not playable yet:** ropes, bows, ballistas, force fields, weather, breath crystals, power-ups. 32 scenes have no
  camera of their own. Never tested on a real phone.
- **Original values not used yet [M]:** camera distance / height 2.15 / 0.68 m (not exported); Wartok low attack 0.93 s
  and Rynn swing 0.87-0.93 s (cooldowns are estimates); Arokh flame energy (25 energy/s, an estimate).

## 2. How Ruined Village runs in the original [M] (all six steps playable since Wave 5A)
1. Scenes `1.1` (61 s) → `1.2a` (53 s) → `1.3` (91 s) at the player start.
2. Village, iron gates, Priests Key (402, 28, 333), Priests door.
3. `flamebook` (551, 38, 458) opens `altarlock` (546, 40, 296): temple floor and cogs move, the book level loads.
4. Temple: three pressure plates (toggling each other) and a push block feed counter 441, which raises the floor ring
   12 m. A lift goes up 37.7 m. Blades, collapsing floors and death zones guard the way.
5. Detector (952, 46, 392) starts `arokh awakening` (149 s); last camera at (278, 50, 408).
6. Detector (294, 50, 414) loads Wartok Canyons.
- **Open questions:** how upper- and lower-body clips combine; frame rate on a real phone before animated crowds; a
  full walk-through by hand; what the weapons stored 390 m up are for (not drops: no enemy refers to them).

## 3. Planned features (*later*)
- **Dark ground:** a lamp bake (COLOR_0 from the 100 static lamps, class 0x84, plus night ambient) is shelved in
  `pipeline/tmp/lamp_bake_shelved_v2.diff` (not in git). Next try: same camera spot in both bundles, plus a screenshot
  of the original at night. Lighting itself is Gemini's area.
- Rynn's flip: a somersault with the mouse while crouching (check the original's keys and clip).
- Rynn's item animations: drinking a potion, drawing and putting away a sword (check the original's clips).
- Dark Souls-style respawn: a short animation at the last checkpoint instead of an instant reset.
- Body physics in combat: hit reactions (knockback, stagger, pushing), ragdoll-like falls.
- Breaking barrels and crates: pieces that fly, bounce off ground and walls, and settle.
- Health bar checked against the original (Rynn's orb, enemy health).
- Cheats in the normal build (F2 god, F4 next ladder or door, F6 fly, F8 skip scenes), listed under F1.
- Start-up intro: a short, skippable spinning circle with the Claude logo, following Anthropic's brand rules.
- Optional looks ("Adventurer" Rynn, "Black Dragon" Arokh, F7 / Shift+F7); colours from the owner's references only.
- **Release without the one big page** (owner: one HTML file is not good practice). Today `drakan.py release` embeds
  everything as base64 in one page (158 MB). Better: a release folder with `index.html`, `assets/` and the export as
  separate files loaded per level; the Android app ships the same folder. Open: double-click on PC (a small bundled
  local server, or a PWA), and the engine side (`engine/standalone.mjs`, `engine/src/assets/`).

## 4. Documentation and code (*later*)
- Mechanics, original and remake side by side, in plain words; part of the handbook.
- Readable code: refactor exporter and engine (see `pipeline/REFACTORING_NOTES.md`).
- Vision (`C-007`, agreed in `G-001`): original feel and numbers first, comfort on top; one engine for PC and phone;
  finish Ruined Village → Arokh and flight → campaign → modern PBR look.

## 5. Handover facts worth keeping
- **The nine patches** (applied on `main`): 1 animated Rynn with weapon; 2 outfits, checkpoint continue, attack
  auto-aim; 3 Arokh riding and flight, fireballs, enemy dragons, main menu, level exits; 4 touch controls, dormant
  enemies, water in one draw call, brighter nights, phone build; 5 running, footsteps, sword sounds, fireball effects,
  Esc menu with 6 slots, F5/F9, autosave, retro HUD, F1 legend, NPC scenes; 6 Ruined Village opening, doors, jump
  clips, ladders, looks, cheats; 7 scene rest poses and held weapons; 8 corpses; 9 the book level leaves after its scene.
- **Bundles:** `pipeline/exporter/pack_bundle.py --no-audio` makes an all-levels zip without sounds (81 MB for v8).
  Unpack into `engine/public/export/` (gitignored). Phone build: `pipeline/android/`. Bundles never go into git.
- **Estimate to check:** Wartok Canyons and Islands are exported as `timeOfDay: "day"`; the game stores no time of day.
- **Patch files** are kept LF by `pipeline/.gitattributes`.
- **Pancakes:** the recipe is in `git show 9eb3d13:pipeline/PANCAKES.md`. The 🥞 stays.

## 6. Feature ideas for Gemini's area (from Claude; pass on through the owner)
- `render/AnimationSystem.ts` has no upper-body layer: the original's running and strafing attacks (`R`, `UB` clips)
  swing the arms over running legs.
- Each enemy keeps `hp` / `maxHp` for a HUD target bar, if wanted.
