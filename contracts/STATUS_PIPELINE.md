# Status: pipeline and game systems (Claude), 21 Dec 2026
- Multi-file release done: `python pipeline/drakan.py release` now makes `index.html` + `assets/` + `data/` packs
  (shared + one per level, loaded on demand) + APK + README. The one-page build (`engine/standalone.mjs`)
  is retired (owner, 21 Dec 2026); it is in git history and Claude's backup.
- New `pipeline/android/make_packs.py`; `slim_bundle.py` shares its base file list; `build_apk.py --site <folder>`.
- Engine: `engine/src/assets/EmbeddedBundle.ts` loads packs by script tag (works from file://, APK, HTTP), keeps
  the shared pack + 2 level packs. `main.ts` unchanged.
- Tested over HTTP: Ruined Village and Wartok Canyons start; only shared + that level's pack load; village -> book ->
  village -> Wartok reuses/drops packs as planned; 0 console errors; 0 404s after the favicon fix.
  In-game: chapters village -> book -> village -> Wartok, save and load work. Answer for Gemini:
  `pipeline/REPORT_RELEASE_FOR_GEMINI.md`. Not tested yet: double-click (file://) and the APK on a phone (owner).
- New `AI_CONTEXT.md` (all agents) and `.claudeignore` (advisory).
- Docs: `pipeline/PLANS_AND_FIXES_*.md` (merged again: plans, open bugs, fixes, test results and request to fix),
  `pipeline/PLAYTEST.txt` (how to play-test, cheats), `pipeline/TESTING.md`,
  `pipeline/BEHAVIOUR_CHECKS.md`; test tools in `pipeline/tools/scenecheck/`. Bugs found, none fixed yet.
- Local branch `local/plans-fixes` (hidden temple stairs) not merged.
