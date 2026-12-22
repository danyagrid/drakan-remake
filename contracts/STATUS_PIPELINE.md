# Status: pipeline and game systems (Claude), 22 Dec 2026
- Wave 6, Level 1 parity pass, Ruined Village only. Handoff: `HANDOFF_TO_GEMINI.md` (root, overwritten every pass);
  archive: `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md`.
- Merged hidden temple stairs (034d6b2). Pass fixes (385daaf): loop-seam closing keys in every looping clip; enemy
  `acceleration` in balance.json (contract, optional); scene actors start as their level object was placed
  (`visibleAtStart`, Delon visible from 0 s in 1.1); scene clips start at their true time and credit the replaced
  clip's travel (no 30 vs 60 fps drift in 5 scenes); channel overlays blend in (680 stairs); pickups lie still.
- Ruined Village re-exported once: validator 0 errors. Checked with stutter.js and the scene checker, level logic
  fired as in play (stairs appear and lower; temple floor opens before 680).
- Open: Julian's hands (left hand keyed 155° in all his clips: data, not conversion; decision asked); 680 not
  started by any logic node; scene leftovers (sunk/floating actors from keys); push blocks, Wartok weapon overrides,
  combat cooldowns, camera distance; running swings wait for Gemini's `playUpperBody`.
- Backlog (approved): clear unused per-level `gltfCache` entries on level switch.
