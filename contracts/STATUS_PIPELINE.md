# Status: pipeline and game systems (Claude), 22 Dec 2026
- Wave 6, Ruined Village only. Handoff H5: `HANDOFF_TO_GEMINI.md` (root); archive:
  `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md`. Other levels frozen (5B backlog).
- 66738bf: temple plates (ring only when all three plates are down, per Gemini's decision; statue presses its plate);
  running and strafe swings use the original upper-body clips over the legs (playUpperBody); scavenger and spider
  attacks timed by their clips; scene people with no clip playing stand on the floor (Mining slave).
- 7475245: levers and pickups need a clear line from Rynn (no use through walls); `&god` starts tests in god mode.
- Re-exported once (Rynn's upper-body clips): validator 0 errors. Regression set rerun: pass.
- Open: temple order (data says the first plate fires; video check asked); enemy pop-in from circular triggers;
  Julian's raised arm (dropped limb translation?); high-fall death clips need a full-body clip call from Gemini;
  corner leak in capsule collision; "Attack Speed" meaning. Full list: handoff section 5.
- Backlog (approved): clear unused per-level `gltfCache` entries on level switch.
