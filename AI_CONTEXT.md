# AI_CONTEXT: Drakan Remake (read this first, any agent)

Fan remake of Drakan: Order of the Flame (1999). Python exporter turns the original game files into an open
bundle (glTF, JSON, WAV); a TypeScript + three.js engine (Vite) plays it in any browser and in an Android WebView.
Status: v0.1.0-pre-alpha, 13 levels exported (export v9). Hub and spoke: the owner assigns every task; agents don't
message each other; commit directly to `main`, only in your own folders.

## 1. Repo map and ownership
```
engine/                 TypeScript + Vite (npm)          index.html, vite.config.ts
  src/core/             Engine wiring, input, saves       Claude: saves + wiring; rest shared, edit minimally
  src/world/ gameplay/ modes/ cutscene/                   Claude
  src/render/ ui/ audio/ (incl. AnimationSystem, HUD, F1 legend, lighting, skins)   Gemini / Antigravity
  src/assets/           asset loading (IAssetProvider, LayeredAssetProvider, EmbeddedBundle)   unassigned; Claude edited
                        EmbeddedBundle.ts for the release packs with the owner's OK (21 Dec 2026)
  public/export/        dev copy of a bundle (ignored, never read or commit)
pipeline/               Claude
  drakan.py             one CLI: export, check, pack, engine, serve, release, all
  exporter/ validator/ android/ tools/ (tools/scenecheck = test tools)
  PLANS_AND_FIXES_v<ver>_wave<wave>.md (plans, open bugs, fixes; renamed every wave/version) PLAYTEST.txt SAFEGUARDS.md REFACTORING_NOTES.md ORIGINAL_ENGINE_NOTES.md
  handbook/              TESTING_GUIDE.txt (the one testing guide), WORK_LOG_REMAKE_GUIDE.txt, GAME_MECHANICS_AND_DECISIONS.txt,
                         EXTERNAL_REFERENCE_NOTES.txt, CODE_DOCUMENTATION_PLAN.txt
contracts/              ASSET_CONTRACT.md (export <-> engine), STATUS_PIPELINE.md (Claude), STATUS_ENGINE.md (Gemini)
docs/ GEMINI.md         Gemini        CLAUDE.md  Claude's rules
Drakan/                 the owner's game disc image (never read raw, never commit)
opendrakan-master/      OpenDrakan source, GPL-3.0: documentation only, never copy code, not ours to commit
```

## 2. Commands (Python 3 standard library + Node 18+; all paths stay inside the project)
- Engine dev server: `npm --prefix engine run dev` (reads `engine/public/export/`)
- Serve any bundle: `python pipeline/drakan.py serve --bundle <dir> [--cheats]` -> http://127.0.0.1:5191/?level=<id>
- Export all: `python pipeline/drakan.py export` -> `pipeline/dist/export_v9` (+ validation)
- Export some: `python pipeline/drakan.py export --level ruined_village --level mines --out <dir>`
- Validate: `python pipeline/drakan.py check --bundle <dir>`
- Engine build: `python pipeline/drakan.py engine` (= `npm --prefix engine run build`: `tsc --noEmit && vite build`)
- Release (PC + Android): `python pipeline/drakan.py release [--game-version 0.2.0] [--no-export --bundle <dir>] [--zip]`
  (a bundle with only some levels: add `--level <id>` for each, or the release stops at the missing ones)
  -> `pipeline/dist/drakan_remake_v<version>/`: index.html, assets/, data/ packs, APK, README (section 4).
- Packs only: `python pipeline/android/make_packs.py --bundle <dir> --out-dir <new folder> [--level <id> ...]`
- Android only: `python pipeline/android/build_apk.py --site <release folder> --key pipeline/tmp/apk_signing_key.json --out <apk>`
  (or `--html <page>` for a single page)

## 3. Never read, never commit
- `engine/public/export/`, `engine/public/overrides/`, `engine/dist/`, `node_modules/`, `pipeline/dist/`,
  `pipeline/tmp/`, `release/`, `Drakan/`, `opendrakan-master/`; `*.zip`, `*.apk`, `drakan-data-*.js`,
  `drakan-web.html`, release `.html` pages, original game files (`*.lvl *.mod *.rrc *.rfl ...`). List: `.claudeignore`.
- Never paste exports, bundles, base64 or binary into context; read small slices of your own diagnostics only
  (`pipeline/tmp/`, at most 100 lines). Never commit keys (`pipeline/tmp/apk_signing_key.json`) or personal data.
- Nothing outside the project folder, ever (`pipeline/SAFEGUARDS.md`). Never delete or overwrite data that isn't
  the tool's own earlier output.

## 4. Asset and release contract
Bundle layout (one folder, lowercase ASCII paths with `/`, 1 unit = 1 m, glTF +Y up; full spec
`contracts/ASSET_CONTRACT.md`):
```
manifest.json            exportVersion, levels[], defaultLevel, stats{level}
balance.json classes.json menu/ fx/ audio/ music/ models/ (shared by all levels)
levels/<id>/             level.json, world.glb, world_visual.glb, logic.json, atmosphere.json, cutscenes/*.json
```
Engine side: every load goes through `IAssetProvider` (`engine/src/assets/`) by relative path:
`loadJson`, `loadGltf`, `loadAudioBuffer`, cached per path. Files are fetched only when first used, so a level's
files load when the level loads. `LayeredAssetProvider` tries `overrides/`, `export/`, `export-mock/` under the
page's base URL (HEAD probe, then GET).
- **Dev:** Vite serves `engine/public/export/` (or `DRAKAN_EXPORT_DIR` via `pipeline/tools/serve.config.mjs`).
- **Release folder** (`drakan.py release`): `index.html` (classic scripts, so it runs from `file://` by
  double-click), `assets/` (built engine), `data/index.js` (which pack holds each file), `data/shared.js` (files
  used by 2+ levels, menu, fx, sounds: 45 MB zip) and `data/levels/<id>.js` (3-21 MB zip each). A pack is a zip as
  base64 in a script file (`window.__drakanPack(name, data)`); `EmbeddedBundle.ts` (`installPackedBundle`) loads a
  pack by script tag the first time a file in it is requested and keeps the shared pack plus the 2 most recent
  level packs. Same folder in the APK (`file:///android_asset/index.html`) and over HTTP.
- **Old single page** (one 158 MB `.html`, `engine/standalone.mjs`): retired 21 Dec 2026; in git history.

## 5. Standing rules (owner, 21 Dec 2026; details `pipeline/PLANS_AND_FIXES_*.md` Part 1, section 0)
- Original first: the original game files are the reference; OpenDrakan is read-only documentation (GPL-3.0,
  never copy its code); estimates only where neither says anything, marked as estimates (`"verified": false`).
- Where the remake differs from the original, the original's natural behaviour wins, except features added on
  purpose (cheats, save menu, touch controls, looks, intro).
- Check motion the way the player sees it, over time, against the original (`pipeline/handbook/TESTING_GUIDE.txt`).
  Don't make things up: label facts seen, measured or confirmed.
- Repeating animations: seamless, in place (no stutter, no snapping back, no sliding).
- Refactors and build work never change gameplay, timings, animations or looks.
- Original data first (owner, 22 Dec 2026): check the game data (and the binary where needed) before changing or
  keeping any gameplay value; record what was learned in `pipeline/ORIGINAL_ENGINE_NOTES.md` (own words, no code),
  which also lists every value still to inspect. Read it before gameplay, animation or parity work.
- Level 1 regression: `pipeline/tools/scenecheck/playthrough_l1.js` plays New Game to the level exit through the real
  systems (load test pages with `&cheats&bgtick`; the app's pane can be throttled while it reports itself visible).

## 6. Agent handoff rules
- Edit the fewest files the task needs, only in your own areas; a change in another agent's area goes to the
  owner as a written note (Gemini feedback lives in `pipeline/PLANS_AND_FIXES_*.md` Part 1, section 6).
- Before each commit: `npm --prefix engine run build` passes when `engine/` changed; stage explicit files only;
  no exports, builds, zips, keys or personal data.
- Plans, open bugs and fixes go to `pipeline/PLANS_AND_FIXES_*.md` (Parts 1, 2, 3); pipeline status to
  `contracts/STATUS_PIPELINE.md` (max 20 lines). Never edit `contracts/STATUS_ENGINE.md` (Gemini).
- Keep this file current when the layout, commands or contracts change (under 150 lines).
