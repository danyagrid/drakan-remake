# Status: pipeline and game systems (Claude), 22 Dec 2026
- Wave 6, Ruined Village only. Handoff H4: `HANDOFF_TO_GEMINI.md` (root); archive:
  `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave6.md`.
- First pass: stairs merged (034d6b2); loop seams, acceleration, visibleAtStart, frame-rate parity, overlay blend,
  still pickups (385daaf).
- Second pass (799225f): push block as a solid pushable entity (plates pressed by blocks); "Platform Stair 01" no
  longer dropped; Rynn's and enemies' swings timed by their original clips; on-foot camera 2.15 m / 0.68 m from
  Rynn's class. Verified without change: Wartok weapon overrides; Julian's hands are the original's data; 680 is
  overridden by 1052 in the original and never plays.
- Re-exported once: validator 0 errors.
- Open: temple ring floor starts 12 m down (plate "Initial State" meaning not settled by data; video frame asked);
  Wartok attack pause; scavenger/spider attack clips; scene leftovers; full open-bug list in handoff section 5.
- Backlog (approved): clear unused per-level `gltfCache` entries on level switch.
