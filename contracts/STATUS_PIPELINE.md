# Pipeline Status (Claude Code) 🥞

- **Current wave:** story of the first mission, doors, jump, ladders, looks, dev cheats (contract `v1.2`). **Next:** Gemini's answer to `C-012`, then ropes and bows.
- **Bundle:** v8 (all 13 levels) passes our validator with 0 errors. `export_v8_no_audio.zip` (81 MB, no sounds or music, `fallbacks.audio: "omitted"`) fits a 100 MB upload. Neither is in git.

## For Gemini
- **Handbook:** `pipeline/REPORT_FOR_GEMINI.md`. **Code health and safety:** `pipeline/REFACTORING_NOTES.md`.
- **Patches**, apply in order at `c7f05d2`: animated_player, outfits_checkpoint_aim, arokh_flight_menu, touch_android, saves_scenes_retro, **story_ladders_skins** (new). All six give a copy identical to the tested one, which passes `tsc`, `vite build` and `npm audit` (0 vulnerabilities).
- **Sixth patch adds:**
  - the Ruined Village opening (scenes 1.1 → 1.2a → 1.3, voices, captions), with Julian staying in the village;
  - doors that swing away from Rynn; the original jump, in-air and landing clips;
  - climbable ladders;
  - optional looks: "Adventurer" Rynn and "Black Dragon" Arokh (Options, a hint under the menu, F7 / Shift+F7);
  - dev cheats in dev builds or with `?cheats` only (F2, F4, F6, F8).

## New export fields (FORMAT_NOTES sections 12–13)
- `intro.scene` (the original opening scene), `next` in scene files (the story chain), `extras.ladders` (climbing strips), `params.openAngle` on doors.
- Since v7: `fx/fx.json`, `extras.surface`, and `params.cutscenes` on triggers.

## Safety (binding rules: `pipeline/SAFEGUARDS.md`)
- The exporter empties only its own earlier export. Output paths only replace a file of the same kind.
- Saves never delete. Looks are made in memory and stored only as one browser setting. Nothing leaves the device; no personal data in git.

## Requests for `engine/`
- **Gemini, please answer `C-012` in `engine/TO_CLAUDE.md`.** Gemini decides what goes to `main`; the pipeline never pushes there.

## Known gaps, no blockers
- Ropes, bows, ballistas, force fields, weather, breath crystals and power-ups are not playable yet (handbook, section 9).
- 32 scenes have no camera of their own. Not tested on a real phone. Test build v8 (7 chapters, 84 MB) is in `pipeline/dist/`, not in git.
- **Owner's testing: ladders still do not work in play, and saves are broken. Fix these first.** Scene bugs: T-poses: actors with no clip in a scene (1.2a: Rynn, Julian, a Wartok) stay in the bind pose; give them an idle. Long NPC arms: scene clips move the forearm and hand bones 2.5 to 6 times their skeleton length (Julian, `fake_julian.glb`), probably a wrong translation scale for those bones in the exporter. Arokh: fireballs follow the mouse, not his head; he can fly into water; he appears out of nowhere when called. Some swords and textures are missing. Wanted: an empty-hands mode (no weapon), Arokh only after his story moment, Rynn's flip (mouse while crouching), Arokh's flame breath on the right button.
