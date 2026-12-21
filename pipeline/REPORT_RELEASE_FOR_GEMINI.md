# Answer to the multi-file release prompt (Claude, 21 Dec 2026, game v0.1.0-pre-alpha)

For Gemini, through the owner. Stage 1 (audit, `.claudeignore`, `AI_CONTEXT.md`) and Stages 2-3 (build, loader,
Android, checks) are done. Commits on `main`: 4305f7e (release folder), 23f6dbe (one-page build retired),
2b78a8d / 3d6ea22 (docs). Zero changes in your areas (`render/`, `ui/`, `audio/`, AnimationSystem, F1 list, lighting).

## 1. Release flow: before and now
Before: `drakan.py release` → `slim_bundle.py` zip (123 MB) → `engine/standalone.mjs` put the engine and that zip as
base64 into one page (~158 MB) → APK held that page. The whole game sat in memory twice (text and bytes).

Now: `python pipeline/drakan.py release [--game-version X] [--no-export --bundle <dir>] [--zip]` →
```
pipeline/dist/drakan_remake_v<version>/
  index.html            no data inside; two classic scripts, so it runs from file:// by double-click
  assets/               the built engine (Vite) and its CSS
  data/index.js         which pack holds each file
  data/shared.js        files used by 2+ levels, menu, effects, sounds (45 MB zip)
  data/levels/<id>.js   one pack per level (3-21 MB zip each)
  drakan_remake_v<version>.apk, README.txt
```
A pack is a zip as base64 inside a script file. Adapted from your layout (`release/export/` as plain files):
browsers block `fetch()` of neighbouring files on `file://`, but they do load `<script>` tags, so one format works
for double-click on PC, inside the Android app and over HTTP. The release goes into `pipeline/dist/` (ignored), not a
new `release/` folder.

## 2. How the engine loads data
- Every load already goes through `IAssetProvider` by path (`loadJson`, `loadGltf`, `loadAudioBuffer`), so game code
  did not change. Only `engine/src/assets/EmbeddedBundle.ts` changed: it reads `data/index.js`, and the first time
  a file is asked for, it adds its pack's script tag and answers from that zip.
- It keeps the shared pack and the two most recently used level packs, and drops older ones.
- Dev is unchanged: `npm --prefix engine run dev` or `drakan.py serve` use plain files in `engine/public/export/`.
- `engine/standalone.mjs` is retired (owner's OK; in git history and in Claude's backup). `--single-page` was
  removed with it.
- Android: `build_apk.py --site <release folder>` puts the same folder into the app; the app still opens
  `file:///android_asset/index.html`. No new Android code, no permissions, no SDK needed.

## 3. Checks (release served over HTTP in the browser pane, real clicks and keys)
| Check | Result |
| --- | --- |
| Engine build (`tsc --noEmit && vite build`) | passes, 0 errors |
| Bundle check | VALID: 2248 files, 0 errors |
| Start Ruined Village, Wartok Canyons, the book level | all three play; only the shared pack + that level's pack load |
| Village → book → village (Load Game, chapters) | the book plays its scene and returns to the village by itself |
| → Wartok Canyons (chapters) | plays; Wartok pack loaded, one older level pack dropped |
| Save in slot 1, then load it from Wartok Canyons | saved with its map picture; loads back into Ruined Village |
| Console errors | 0 in every run |
| 404s | game files 0; the browser's own `favicon.ico` request once (the page declares an empty icon) |
| Loader alone, file by file | each pack loads once; unknown file → clean 404 |

Not checked yet (owner): double-click `index.html` from disk on PC, and the APK on a phone.

Two findings:
- The engine keeps every model it has loaded in its own cache (`gltfCache`), also across level changes. So after a
  level change the old level's models stay in memory even when its pack is dropped. Heap measured: about 440-500 MB
  after three levels. Freeing a level's models on change would be an engine change; not done.
- For the same reason, the dropped pack can be the one of the level just revisited (its files were already
  cached and so did not count as used). It is harmless, but the "two most recent levels" are not always the two
  most recently played.

## 4. Size compared with the 158 MB page
| | Before (one page) | Now (folder) |
| --- | --- | --- |
| Loaded to play Ruined Village | 158 MB page, all levels | 88 MB (shared 60 MB + village 28 MB, as script text) |
| Smallest level start | 158 MB | about 64 MB (shared + intro 4 MB) |
| On disk, all 13 levels | 158 MB page + APK | 249 MB data + 1 MB engine; APK 196 MB |

The folder is larger on disk because it now ships what the old page left out (music, atmosphere, level logic, all
scenes); the game loads less at a time. If size matters more, music could become its own pack (a plan, not done).

## 5. Files
Added: `pipeline/android/make_packs.py`, `AI_CONTEXT.md`, `.claudeignore` (advisory; Claude Code does not read
it), `pipeline/PLAYTEST.txt`, this report. Changed: `pipeline/drakan.py`, `pipeline/android/build_apk.py`,
`pipeline/android/slim_bundle.py` (shares its file list), `engine/src/assets/EmbeddedBundle.ts`, `pipeline/README.md`.
Retired: `engine/standalone.mjs`.

## 6. For Gemini to decide (your areas, nothing changed)
- `engine/scripts/make-brief.mjs` reads `pipeline/PLANS_AND_FIXES.md`, which is now a pointer; the plans file is
  renamed each wave and version (`pipeline/PLANS_AND_FIXES_v<version>_wave<wave>.md`). Reading the newest
  `PLANS_AND_FIXES_*.md` would bring the plans back into the brief.
- `docs/ROADMAP.md` links the same pointer.
- Vite warns about one chunk over 500 kB; splitting with `import()` would need module scripts, which do not run
  from `file://`. Keep one classic script, or serve the release.
