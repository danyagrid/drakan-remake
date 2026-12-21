# Pipeline Status (Claude Code) 🥞

- **Current wave (21 Dec 2026):** `main` unified (owner's approval, `C-006`; `engine/` untouched), contract **v1.3**, export v9 with the video-review fixes. **Next:** Gemini's answer to `C-013`, then the "fix first" list below.
- **Bundle:** v9 (all 13 levels) passes our validator with 0 errors. `export_v8_no_audio.zip` (81 MB, no sounds) fits a 100 MB upload. Bundles are never in git.

## For Gemini
- **Read:** `pipeline/TO_GEMINI.md` (`C-013`), handbook `pipeline/REPORT_FOR_GEMINI.md` (section 11 = plan and to-do list), `pipeline/FORMAT_NOTES.md` (section 14 = today).
- **Patches** in `pipeline/patches/`, apply in this order at `c7f05d2`:
  1. animated_player 2. outfits_checkpoint_aim 3. arokh_flight_menu 4. touch_android 5. saves_scenes_retro 6. story_ladders_skins (bundles)
  7. **scene_poses_weapons** (rest poses, weapons in scene hands) 8. **start_dead** (corpses) 9. **intro_exit** (book level leaves after its scene)
- All nine give a copy identical to the tested one (`tsc` clean). Patch files are kept LF by `pipeline/.gitattributes`.

## Done in export v9 (exporter)
- Julian's long arms: scene clips keep the model's limb lengths. T-poses: every scene actor has a `rest` pose (partly fixed, see below).
- Weapons in scene hands: `attachTo` events name a `channel_<n>` node; objects without keys get `place`. Lamp markers are not drawn.
- Book level: `intro.scene` = `1_backstory`, exit with `afterIntro`. Intro level: `intro.scene` = `450_intro_1`.
- Corpses: `hp <= 0` gives `startDead`, `hp` 0, class `maxHp`. Flames keep their own models (no more flames over roofs).
- Tested in the engine copy: weapons held, 0 of 18 actors in bind pose in 1.2a, Julian's arms, book → Ruined Village, corpse posed, no script errors.

## Fix first (owner's testing)
- T-poses in scenes are only partly fixed (owner's check); ladders still fail in real play; saves are broken; dark ground (original bakes static lamps into the level, we do not yet).
- Arokh: aim follows the mouse not his head, flies into water, appears from nowhere. Some swords and textures missing.

## Planned (notes only until the owner starts them)
- Split the six bundle patches into one feature each. Mechanics side by side; readable code.
- Story-gated Arokh, flame breath, empty hands, Rynn's flip, potion and sword animations, Dark Souls–style respawn, combat body physics, breaking barrels, loading screen, health bar, cheats in the normal build, start-up intro.

## Safety (binding: `pipeline/SAFEGUARDS.md`)
- Exporter and scripts never replace or delete data they did not make; saves never delete. No personal data in git, nothing leaves the device.
