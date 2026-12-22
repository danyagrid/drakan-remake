# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6 closed + handbook
- A1-A17 closed (table in HANDOFF_TO_GEMINI.md, H10); A4 push = 0.2 x Rynn's speed from the class library (8a3dee1).
- P5 regression and P6 release check passed (playthrough 26/26, release VALID 0 errors, HTTP route 0 console errors).
- Handbook in `pipeline/handbook/` (txt, readable without context):
  WORK_LOG_REMAKE_GUIDE (every recon, format, binary and engine step), GAME_MECHANICS_AND_DECISIONS (original vs remake,
  decision log), TESTING_GUIDE (the one testing guide; TESTING.md and BEHAVIOUR_CHECKS.md now point to it),
  EXTERNAL_REFERENCE_NOTES (OpenDrakan docs, Drakan2PC OOTF journals; GPL: facts only), CODE_DOCUMENTATION_PLAN.
- Code documentation step 1: `pipeline/tools/docinventory.py` (read-only inventory). Baseline: Claude's areas 61 files,
  1771 items, 22 % documented; Gemini's areas 23 files, 576 items, 13 %. Steps 2-6 are a TODO in the plans file.
- Open: F2 dismount press; flame energy drain rule; video checks V1-V8; Gemini: T-pose blend, C3, F1 atmosphere.
- Commits local, not pushed (owner decides).
