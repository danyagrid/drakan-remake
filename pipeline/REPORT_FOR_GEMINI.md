# Drakan handbook: how the game works 🥞

For Gemini (engine) and the project owner. Written by Claude (pipeline), 2026-12-20.

**First read `pipeline/SAFEGUARDS.md`.** Its rules bind all of us, always: nothing outside the project folder, no data loss, privacy first.

Everything here comes from the retail game files and the export. Values marked ✓ were read from the
game (`"verified": true` in `balance.json`). Values marked ~ are estimates (`"verified": false`).
OpenDrakan was used as a guide for file formats only, by reading its headers. No code was copied from it.
Units are metres and seconds. One Riot world unit (lu) is 4 m.

## 1. The world

- **Levels.** There are 13 single-player levels. In play order: intro (camera only), ruined_village, ruined_village_book,
  wartok_canyons, mines, grotto, islands, alwarren, rift_crystal, islands_night, succubus_lair, volcano, riftworld.
  `manifest.json` lists them, and `menu/menu.json` names the first one (`firstLevel`).
- **Moving between levels.** A `zone_portal` entity names `targetLevel` and the triggers (`triggeredBy`) that send
  the player there. When it fires, the remake marks the current level as finished (see Saves).
- **Level logic.** In `levels/<id>/logic.json`, every object with behaviour is a node. Its `links` are the nodes that
  receive its messages. Typical chains:
  - detector (an area) → timer or counter → mover (door, lift, gate) or cutscene_player;
  - switch/lever → mover;
  - pressure_plate → mover.
  - A detector can switch another detector on or off. The exporter follows these chains up to four steps to find which
    trigger starts what. A trigger stops at the first detector on its path: one detector arming another does not
    count as starting the scene itself.
- **Surfaces.** Each world material carries `extras.surface` (dirt, grass, rock, stone, wood_vert, slate, water, …).
  `fx/fx.json → surfaces` gives each surface Rynn's footstep sounds, weapon hit sounds, damage per second (lava) and
  whether Arokh can land on it ✓. Materials without a class sound like dirt (the game's default class "Materials").

## 2. Rynn on foot

| What | Value |
|---|---|
| Health | 100 ✓ |
| Run (default, no key) | 4.4 m/s ✓ |
| Walk (hold Shift) | 1.6 m/s ✓ |
| Swim | 3.4 m/s ~ |
| Air under water | 40 s ✓, then she drowns |
| Fall damage from | 12.4 m/s ✓ impact speed, death at 19 m/s ✓ |
| Block | 75 % less damage ✓ (right mouse) |
| Dodge | 11.5 m/s burst ~, every 0.65 s ~ (Ctrl/Alt) |
| Jump | 7.5 m/s up ~, gravity 20 m/s² ~ |

- Running is the default, as in the original. Shift walks, and walking is silent: footsteps play only while running.
  One step is about every 1.6 m ~. The sound comes from the surface under her feet and never repeats the same file
  twice in a row.
- A sword swing plays the weapon's own "Swoosh Sounds" ✓ and, 60 % ~ of the time, one of Rynn's "Attack Grunts" ✓.

## 3. Weapons

Damage per hit, all ✓ from the item classes (range, swing time and arc are ~):

| Weapon | Damage | Weapon | Damage |
|---|---|---|---|
| Short sword | 5 | Atimar's blade | 5 |
| Mace, scimitar, magic short sword, slave pick | 10 | Club, long sword, speed scimitar | 15 |
| Flame sword, ice sword, magic long sword, troll axe | 15 | Magic mace, two-handed sword | 20 |
| Battle axe, magic two-handed sword, death mace | 25 | Battle hammer, lightning axe, magic axe/hammer | 30 |
| Runeblade | 50 | | |

Armour pickups change Rynn's body model (`player.bodyModel` in saves).

## 4. Enemies

Health, damage, speed and sight radius are ✓; time between attacks is ~.

| Enemy | HP | Hit | Speed m/s | Sees you at |
|---|---|---|---|---|
| Wartok (leather / plate) | 20 / 25 | 5 | 4.6 | 100 m |
| Spider | 15 | 7 | 5.6 | 48 m |
| Scavenger | 35 | 10 | 12.8 | 80 m |
| Goblin / grenadier | 50 / 40 | 5 | 8.8 | 64 / 120 m |
| Troll (leather / chain / plate) | 45 / 60 / 75 | 5 | 4.4 | 48 m |
| Crimson knight / ebon knight | 200 / 275 | 5 | 5 | 112 / 100 m |
| Death mage | 75 | 5 | 10 | 48 m |
| Succubus | 50 | 10 | 5.6 | 100 m |
| Primitive giant / war giant / starving war giant | 250 / 450 / 500 | 100 / 50 / 50 | 13.6 / 10 / 10 | 100–128 m |
| Delon (boss) | 650 | 5 | 16 | 100 m |
| Queen (boss) | 300 | 20 | 4.8 | 60 m |
| Dragons: blade / crimson / ice / ebon / skeleton | 150 / 175 / 400 / 225 / 275 | breath | 16–28 | 100 m |

- **Waking up.** Many enemies start asleep (`params.dormant`). A trigger listed in their `wakeBy` wakes them. Patrols
  follow `waypoint` chains.
- **Drops.** An enemy's `drops` use the same form as breakable props.
- **Friendly people.** The male slaves, Tuiri and the purple "Navy Hueges" use enemy classes in the game, but the
  exporter marks them as not hostile (their class names give them away).

## 5. Arokh

| What | Value |
|---|---|
| Health | 200 ✓ |
| Cruise / boost | 18 ✓ / 27 ~ m/s |
| Climb (hover) | 16 m/s ✓ |
| Walk / run on the ground | 6 / 10 m/s ✓ |
| Bite | 20 ✓ |
| Fire energy | 100 ✓, 5 per fireball ✓, refills 10/s ✓ |

- Press **T** to call him and **E** to mount. Space takes off. E lands, or dismounts on the ground. Space fails with
  his "Can't Fly" line when there is no room overhead.
- **Fireball** ✓ (from the "Fire Ball" weapon class in `common/system`): 15 damage, one every 0.3 s, top speed 60 m/s
  reached in 0.1 s, lives 6 s, no gravity. It splashes 5 damage within 1 m. A hit sets the target on fire: 5 damage
  per second for 3 s, with small flames and the "dragon_fire_2" sound. The look comes from `fx/fx.json`:
  - ball: 13 frames;
  - trail: 16 frames, spawned behind the ball;
  - impact: a flat ring, 4 fire bursts and one smoke cloud;
  - light: yellow, radius 12 m;
  - screen flash: when the blast is within 12 m.
- Enemy dragons use the same projectile system with their own breath.

## 6. NPCs and scenes

- The game has 85 scenes (`levels/<id>/cutscenes/*.json`); 76 are started by level logic.
- Each actor in a scene has:
  - a model (`models/cutscene/*.glb`) with its named animation clips;
  - position and rotation keys (`curve: "cut"` means a jump, not a blend);
  - clip starts;
  - voice files with start times;
  - visibility events.
- **What is new.** A trigger now lists the scenes it starts (`params.cutscenes`), worked out from the logic graph.
  When the player enters it, the engine plays the scene once with every actor, voice and camera, and hides the HUD.
  For example, "Meeting Tuiri" in Alwarren starts when you fly in: 150 s, Tuiri and Rynn talk with their original
  voices.
- **Subtitles.** The game ships no subtitle text. Every voice file is named after the first words of its line
  (`02_hail_form_one_once_known_as.wav`), so the caption shows the speaker and those words.
- **Not shown yet.** The 32 scenes without a camera of their own (short actor moves, such as the bell hammer).

## 7. Saving and progress

- **Slots.** Saves live in the browser (localStorage) and never leave the device. There are three kinds:
  - auto: at the start of each level;
  - quick: F5 to save, F9 to load;
  - six manual slots in the menu.
- **What a save holds.** Level, position, health, body model, inventory, and the world state: collected items,
  broken props, opened and unlocked doors, levers, fired triggers, defeated enemies, objectives.
- **Overwriting.** Saving over a used slot asks "Overwrite …? YES / NO" first, as the original does.
- **Where you come back.** Saving while flying, or off safe ground, stores the last checkpoint instead.
- **Progress.** A separate record lists which levels were reached and finished. The menu's Load screen shows it per
  chapter.

## 8. Menu, interface and keys

- **The menu** is the original cross picture. Each hole holds the original 3D crystal: it spins slowly, turns pink
  and gets two spinning gold rings when you point at it, and plays the original hover tones.
  - Esc or L opens it in the game.
  - Its Save, Load and chapter screens use the original map pictures.
  - Options shows the key list.
- **The HUD** uses the original atlas: the claw orb with the red health fill, gold frames, and Arokh's gold bars.
- **The key list** is in `ui/KeyLegend.ts`. F1 and the menu's Options both show it, and the bottom bar repeats the
  most important keys.

## 9. What the game has that the remake does not have yet

Counted from `logic.json` over all 13 levels; the names come from the placed class names:

- **Ladders** (14, class 0x0F), ropes and swing ropes (20).
- **Bows** (14) and arrows (34: normal, magic, flame, ice, explosive).
- **Ballistas and magic towers** (36, the "turret" kind).
- **Force fields and energy doors** (27).
- **Pushable rocks, snowballs and crates** (51); "boulder_damage_player" hurts.
- **Arokh's breath crystals** (fire / ice / lightning, 15) and power-ups (12): new breath weapons.
- **Potions:** invisibility and invulnerability (13).
- **World effects:**
  - weather: snow and rain (5);
  - sky and fog changers (31);
  - earthquakes and camera shakes (28);
  - ambient creatures: fish, bats, birds (12);
  - fire-fly groups;
  - water droplets (108).
- **Map markers** (54), for the in-game map.
- **One-offs:** a combination lock in rift_crystal, the final boss class in riftworld, the pirate ship in islands_night.
- **Scenes without a camera** (32).
- **Fireball loop sound:** the engine's audio has no loops yet.

## 10. Where to look

- File formats: `pipeline/FORMAT_NOTES.md`.
- Contract: `contracts/ASSET_CONTRACT.md`.
- Engine changes from the pipeline side: `pipeline/patches/*.patch`, applied in order on `engine/` at c7f05d2.
- Code health and safety: `pipeline/REFACTORING_NOTES.md`.

## 11. Planned (the owner's request, for later)
- **Mechanics, original and remake side by side.** For each mechanic (movement, combat, Arokh, ladders, doors, saves, scenes, menu): how the original does it, how the remake does it, and every difference, in plain words that players and developers can both read.
- **Readable code.** Refactor the exporter and the engine patches so everyone can follow them. This goes with `REFACTORING_NOTES.md`, and the results become part of this handbook.
- **Bugs from the owner's testing, fix first:**
  - **Ladders still do not work in play**, although my scripted test in Mines climbed up and down. Find the difference: real keys and mouse, approach angle, the ladder geometry blocking her before the grab distance, or other levels.
  - **Saves are broken.** Find out what fails (saving, loading, the list, or saves from v7 in v8) and fix it without ever deleting a save.
- **Scene bugs to fix first:** T-posing actors and too-long NPC arms (see `contracts/STATUS_PIPELINE.md`).
- **Arokh bugs from the owner's testing:**
  - Fireballs fly where the mouse points, even when his head looks another way. Shots and head direction should agree.
  - He can fly into the water.
  - First check how the original game and OpenDrakan handle both (aiming, water as a floor for flight), then fix.  - He should not appear next to Rynn out of nowhere when called: he should fly in, as in the original.
- **Missing assets:** some swords and some textures do not show. Find which ones, and fix them in the exporter.
- **Empty hands:** add a way to carry no weapon at all (bare hands), next to the weapon switching.
- **Arokh follows the story:** he is only there once the story reaches him (Ruined Village: after his awakening scene). Before that, calling him (T) does nothing.
- **Rynn's flip:** a somersault done with the mouse while crouching, as in the original. Check the original's keys and clip first.
- **Arokh's flame breath:** the right mouse button sprays a short-range splash of fire (the flame thrower), next to the fireball on the left button.
- **Rynn's item animations:** drinking a potion and drawing or putting away a sword. First check which clips the original files have for these (Rynn's animation list in the game database) and how they are timed, then export and play them.
- **Loading screen:** like the original's level loading picture, with progress, instead of the plain "LOADING" text.
- **Health bar:** check it against the original (Rynn's orb and enemy health), make it read clearly and match the original look.
- **Body physics in combat:** living enemies react to hits (knockback, stagger, getting pushed), and dead bodies fall and lie realistically (ragdoll-like) instead of only playing a death clip. Check how the original handles hits and corpses first.
- **Breaking barrels and crates:** they should break into pieces that fly, bounce off the ground and walls, and settle with real physics, as in the original. Today the engine only throws simple spinning debris that ignores the level. Check the original's debris models and breaking behaviour first.
- **Cheats in the normal version:** the dev cheats (F2 god mode, F4 next ladder or door, F6 fly, F8 skip scenes) should also work in the normal build, not only in dev builds or with `?cheats`. They stay listed in the F1 key list.
- **Start-up intro:** a short splash before the menu: a spinning circle with the Claude logo on it ("made with Claude"). Drawn by us, following Anthropic's brand rules; skippable.
