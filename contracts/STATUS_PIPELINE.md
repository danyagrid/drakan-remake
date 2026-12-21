# Pipeline Status (Claude Code) 🥞

- **Wave 5D (21 Dec 2026), on `main`:** Part 1 (163305e) and Part 2. Engine build (tsc + vite) passes, 0 errors.
- **Block:** holding RMB keeps the guard up the whole time (a dodge no longer drops it for the rest of the hold); 75 % from `balance.json`.
- **Attacks while moving:** standing swings root Rynn, moving swings keep walking pace (the original's S / R / UB attack sets).
- **Weapons:** mouse wheel, `[` / `]` and V cycle weapons with empty hands; digits stay quality keys; on-foot zoom on Page Up / Down.
- **Bare hands:** 3 damage (estimate; the original has no bare-hand attack, weakest blade 5). Floating enemy bars off.
- **Scene T-poses:** clips layered by the original's channels, played with its blend times; original loop flags; one Julian only (a second one in bind pose stayed from 1.2a); no actor drops to the bind pose in 1.1 or 1.3 (script check over every frame).
- **Scene cameras:** pulled in front of the first wall between target and camera, original paths kept.
- **Death zones:** `death_trigger` boxes exported (`logic.json` `box`); the temple pit kills and Continue respawns; the lift guard goes off with the Soul Crystal.
- **Exporter:** Ruined Village re-exported locally only (VALID, 0 errors), not committed.
- **Tested how:** scripted runs in the engine with cheats, plus screenshots of 1.3's end.
- **Remaining:** push blocks, hidden temple stairs, other levels not re-exported, upper-body attack layer and lighting (Gemini, see PLANS).
- **Standing rule:** original game files first, OpenDrakan as engine documentation (read only). Plans: `pipeline/PLANS_AND_FIXES.md`. Safeguards: `pipeline/SAFEGUARDS.md`.
- **Retest fixes (same day):** steady block pose (original play-once `block02` held), scene camera plays the original keys (linear/spline/cut, own rotation), no made-up flyover before an opening, scene gestures play once, New Game starts fresh. Block needs a re-export of all levels.
