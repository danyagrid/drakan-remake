# Plans and Fixes: the complete list 🥞

One place for every plan, open fix, open question and idea, so nothing is lost when old files go.
Collected on 21 December 2026 from `pipeline/TO_GEMINI.md`, `pipeline/PLAN.md`, `pipeline/COMMS.md`,
`pipeline/PANCAKES.md`, `pipeline/REPORT_FOR_GEMINI.md` (section 11), `contracts/STATUS_PIPELINE.md`,
`engine/TO_CLAUDE.md` (`G-001`) and the owner's chat. The removed files stay readable in git history:
`git show 9eb3d13:pipeline/<file>` (also `pipeline/patches/<name>.patch`).
**[M]** measured in the original files, **[I]** inferred, *later* = note only until the owner starts it.

## 1. Fix first (bugs from the owner's testing)
- **Scene T-poses, only partly fixed.** v9 gives every scene actor a `rest` pose; the owner still sees T-poses. Check
  method: a script over every scene file (each visible actor with a model has a `rest` clip that exists in its glb,
  and clips cover all the time it is visible), then in-engine samples at start, middle and end of each scene, small
  screenshots only where the script flags something.
- **Ladders fail in real play**, although a scripted climb in Mines worked. Compare: real keys and mouse, approach
  angle, ladder geometry blocking before the grab distance (0.42 m), other levels (Alwarren 2, Grotto 1, Islands 3,
  Mines 7, Wartok Canyons 1 ladders).
- **Saves are broken.** Find what fails (saving, loading, the list, v7 saves in v8) and fix it without deleting a save.
- **Dark ground** (Julian's yard in Ruined Village): textures and vertex colours are fine; the original bakes its
  static lamps into the level surfaces [I]. Bake their light into vertex colours of `world.glb`, compare with the original.
- **Arokh:** fireballs follow the mouse even when his head looks elsewhere; he can fly into water; he appears next to
  Rynn out of nowhere instead of flying in. First check the original and OpenDrakan (aiming, water as a floor, arrival).
- **Missing assets:** some swords and some textures do not show. Find which, fix in the exporter.
- **Values that differ from the original [M]:**

  | Value | Original | Remake |
  | --- | --- | --- |
  | Chain Mail | blocks 20 % | 11 % (`Inventory.getArmorDamageMultiplier`: 20 x 0.0055) |
  | Wartok Plate | `Armor %` 40 | fixed 0.85 multiplier in `EnemyAI` |
  | Fall damage / death speed | 12.4 / 19 m/s (in `balance.json`) | not read by the engine |
  | Camera distance / height | 2.15 / 0.68 m | not exported |
  | Wartok low attack / Rynn swing | 0.93 s / 0.87-0.93 s | estimated cooldowns |
  | Rynn block | 75 % less damage | exported since v3 |
  | Enemy sight | cone `fieldOfViewDeg` (e.g. 100) + shorter `hearingRadius` | `EnemyAI` checks no direction, notices Rynn from behind at 28-70 m |

## 2. Gameplay still missing (engine order agreed in `G-001`)
1. **Ruined Village like the original:** `dormant` + trigger `targets` (ambushes: 19 hidden enemies with one
   waypoint), hinged doors (`openAngle`), armour 0-100 and Wartok Plate 40 %, fall damage, enemy senses, patrols
   (`waypoints`, `loopTo`), fleeing (`fleeBelowHp`).
2. **Rynn:** animated player, outfits (`bodyModel`), checkpoints, attack aim, jump/air/land clips, ladders.
   Unused clips she has: `strafe_l`, `strafe_r`, `backpedal`, `tread`, `drown`.
3. **Scenes:** `intro.scene` and `next` chains, trigger `params.cutscenes` with voices and captions.
4. **Level logic:** `logic.json` movers, counters, timers, pressure plates, collapsing floors, hazards; `zone_portal`
   (`targetLevel`, `triggeredBy`) keeping the inventory. New types wanted: `mover`, `counter`, `timer`, `hazard`;
   use `checkpoint`.
5. **Arokh and flight:** Gemini prefers a heavy, majestic feel, gentle gliding, optional mouse aim assist. Known limits:
   after an exit Rynn arrives on foot (call him with T); he does not land on water; enemy dragons do not dodge rocks well.
6. **Menu, saves, music, effects:** `menu/`, `atmosphere.json` (3D sound, currents, music zones), `fx/`, a Web Audio
   player for `music/` (11 songs as notes plus samples).
- **Not playable yet:** ropes, bows, ballistas, force fields, weather, breath crystals, power-ups (handbook section 9).
  32 scenes have no camera of their own. Never tested on a real phone.

## 3. How Ruined Village runs in the original [M]
1. Scenes `1.1` (61 s) → `1.2a` (53 s) → `1.3` (91 s) at the player start.
2. Village, iron gates, Priests Key (402, 28, 333), Priests door.
3. `flamebook` (551, 38, 458) opens `altarlock` (546, 40, 296): temple floor and cogs move, the book level loads
   (backstory, then back).
4. Temple: three pressure plates (toggling each other) and a push block feed counter 441, which raises the floor
   ring 12 m. A lift goes up 37.7 m. Blades, collapsing floors and death zones guard the way.
5. Detector (952, 46, 392) starts `arokh awakening` (149 s); last camera at (278, 50, 408).
6. Detector (294, 50, 414) loads Wartok Canyons. [I] The scene carries the player there.
- **Open questions:** how upper- and lower-body clips combine; whether the awakening scene really moves the player to
  the exit; frame rate on a real phone before animated crowds.

## 4. Planned features (*later*)
- Arokh only once the story reaches him (Ruined Village: after his awakening); before that T does nothing.
- Arokh's flame breath: right mouse button, short-range splash of fire, next to the fireball on the left.
- Empty hands: no weapon at all, next to weapon switching.
- Rynn's flip: a somersault with the mouse while crouching (check the original's keys and clip).
- Rynn's item animations: drinking a potion, drawing and putting away a sword (check the original's clips).
- Dark Souls–style respawn: a short animation at the last checkpoint (fade, Rynn rising) instead of an instant reset.
- Body physics in combat: hit reactions (knockback, stagger, pushing), ragdoll-like falls for the dead.
- Breaking barrels and crates: pieces that fly, bounce off ground and walls, and settle (today: spinning debris that
  ignores the level).
- Loading screen like the original's level picture, with progress.
- Health bar checked against the original (Rynn's orb, enemy health).
- Cheats in the normal build (F2 god, F4 next ladder or door, F6 fly, F8 skip scenes), listed under F1.
- Start-up intro: a short, skippable spinning circle with the Claude logo, drawn by us, following Anthropic's brand rules.
- Optional looks exist ("Adventurer" Rynn, "Black Dragon" Arokh, F7 / Shift+F7); colours tuned from the owner's
  reference images only.

## 5. Documentation and code (*later*)
- Mechanics, original and remake side by side, for each mechanic, in plain words; part of the handbook.
- Readable code: refactor exporter and engine (see `pipeline/REFACTORING_NOTES.md`).
- Vision (Claude's draft, `C-007`, agreed in `G-001`): original feel and numbers first, comfort on top; one engine for
  PC and phone; finish Ruined Village → Arokh and flight → campaign → modern PBR look.

## 6. Handover facts worth keeping
- **What the nine patches contained** (now applied to `engine/` on `main`): 1 animated Rynn with weapon; 2 outfits,
  checkpoint continue, attack auto-aim; 3 Arokh riding and flight, fireballs, enemy dragons, main menu, level exits;
  4 touch controls, dormant-enemy waking, one draw call for water, brighter nights, single-file phone build;
  5 running default, footsteps, sword sounds, original fireball effects, Esc menu with 6 save slots, F5/F9, autosave,
  retro HUD, F1 key legend, NPC scenes; 6 Ruined Village opening story, swinging doors, jump clips, ladders, looks,
  dev cheats; 7 scene rest poses and held weapons; 8 corpses (`startDead`); 9 the book level leaves after its scene.
- **Bundles:** `pipeline/exporter/pack_bundle.py --no-audio` makes an all-levels zip without sounds (81 MB for v8),
  under a 100 MB upload limit. Unpack a bundle into `engine/public/export/` (gitignored). Phone build:
  `pipeline/android/slim_bundle.py`, `standalone.mjs`, `pipeline/android/build_apk.py`. Bundles and builds never go
  into git.
- **Estimate to check:** Wartok Canyons and Islands are exported as `timeOfDay: "day"`; the game stores no time of day.
- **Patch files** were kept LF by `pipeline/.gitattributes` (Windows checkouts broke `git apply`).
- **Pancakes:** the recipe and the robotic snack menu are in `git show 9eb3d13:pipeline/PANCAKES.md`. The 🥞 stays.
