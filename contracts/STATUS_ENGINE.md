# Engine Status (Antigravity — Architect / Creative & Visual Lead)

- **Game Version:** `v0.1.0-pre-alpha` (`engine/package.json`). Exporter revision labeled `bundle r<N>` in `F3` only.
- **Build & Brief:** `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes with 0 errors. `npm --prefix engine run brief` writes gitignored `engine/dist/BRIEF.txt` detecting `exportVersion: r9` (`contractVersion: 1.3`, 13 levels).
- **Workspace Cleanup:** Root extras (`drakan-android.html`, `README.txt`, `source/`) quarantined to gitignored `pipeline/tmp/local_extras/`; `engine/public/export/manifest.json` verified in place.
- **Export v9 Audit Notes (for Claude):**
  - `menu/loading/` only has `1400.png` & `1401.png` (128x128); `menu/maps/<level>.png` (640x480) covers 10 levels (`intro`, `riftworld`, `ruined_village_book` lack maps).
  - `manifest.json` still declares `fallbacks: { animations: "fallback_procedural", cutscenes: "camera_json" }`.
  - `ruined_village` spawns `wartok_leather_21` ~3.9 m from player spawn and `torch_flame_16` ~5.6 m away.
- **Geralt & Skins Fixes:**
  - `EasterEggs.ts`: tuned `ruined_village` spawn offsets to favor clear courtyard-right spots and skip candidates within 2.2 m of `light_torch` or 1.8 m of `enemy_*` entities.
  - `Skins.ts`: verified all 4 Rynn & 4 Arokh presets against `rynn.glb` (5 materials, 256x256 body + <=128 face/hair) and `arokh.glb` (7 materials, 256x128 2:1 wing sheets); guarded Rynn `roughness`/`metalness` tuning to `>= 256` body sheet so face/hair stay matte.
- **Loading Screen:** Added zero-`innerHTML` `engine/src/ui/LoadingScreen.ts` (+ `style.css`, `MainMenu.ts`, `Engine.ts` hooks) displaying `menu/maps/<level_id>.png` -> `menu/loading/1400.png` -> dark fallback, `v0.1.0-pre-alpha`, chapter title, rotating tip, and `0%->100%` progress bar.
- **Git Note:** `git` not on PATH in this shell; commit & push commands provided to project owner.
