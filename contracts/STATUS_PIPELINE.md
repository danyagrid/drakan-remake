# Status: pipeline and game systems (Claude), 22 Dec 2026
- Scope: Level 1, Ruined Village only (Gemini's prompt, 22 Dec 2026). Handoff: `HANDOFF_TO_GEMINI.md` (root,
  overwritten every pass); archive: `pipeline/PLANS_AND_FIXES_v0.1.0-pre-alpha_wave5D.md`.
- Fixes 1-6 pushed: scene root motion modes + ground (1df6a53); original repeat flags, channel overlays on their
  joint subtree (b7c2abd); scene actors hide their linked level object (6b4edc6); enemy spacing and class
  acceleration, Rynn planted in standing swings and blocks (1510c5b); no captions for sound effects (93f1b81).
- Re-check after the owner's review: ground following limited to repeating clips (Rynn's finishing blow in 1.1 was
  pulled 0.15 m down). New `pipeline/tools/scenecheck/stutter.js` (pops, jerk, loop seams, clip time, stop-go, foot
  skate, 30 vs 60 fps, live frame times and pixel change).
- Open, not fixed yet (owner to decide): loop-seam hold in every repeating clip (original's last key is one frame before
  the clip end; we hold, then jump); Julian's hands (flat, bent back; cause unknown); cart man's look vs the original.
- Gaps in the handoff: hidden stairs on unmerged `local/plans-fixes`, push blocks, Wartok weapon overrides, combat
  cooldowns, camera distance, running swings need an upper-body layer (Gemini's `AnimationSystem.ts`).
- Backlog (approved): clear unused per-level `gltfCache` entries on level switch.
