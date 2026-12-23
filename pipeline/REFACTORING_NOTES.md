# First thoughts: readable code, guidelines, safety 🥞

For the project owner and Gemini. Short on purpose. It covers only what we built together: the exporter, the
validator, the Android tools, and the engine changes sent as patches (flight, fireballs, menu, saves, HUD, scenes).
Nothing here needs doing before the next feature; it is a list to pick from.

## 1. Safety and privacy: checked and fixed on 2026-12-20

Rule: no tool and no game function may ever delete or overwrite anything that is not its own data.

| Where | Was | Now |
|---|---|---|
| Exporter `--out-dir` | deleted the whole folder if it had any `manifest.json` | deletes only files listed in the old export's manifest; any other file stops the run and nothing is deleted |
| Exporter `--report`, `--zip-out`; validator; `slim_bundle.py`; `build_apk.py`; `standalone.mjs` | overwrote any path given | replace only an earlier file of the same kind (`.json`, `.zip`, `.apk`, `.html`), never a folder or another file |
| Saves of another version | dropped at start, so the next save erased them | kept untouched; shown as "unreadable save", overwritten only after YES |
| Damaged save storage | the next save overwrote it | copied once to `drakan-remake.saves.v1.damaged` first |
| Saving over a used slot | no question | "Overwrite …? YES / NO", as in the original |
| Deleting saves | an unused `remove()` existed | removed: the game has no way to delete a save |
| Loading a damaged save | could crash halfway | checked first; an unusable save is ignored |
| APK signing key | the example path was a bare file name | example in `pipeline/tmp`; `pipeline/.gitignore` blocks key files |

What did not need fixing:
- **What the game stores.** It keeps two browser storage entries of its own and sends nothing anywhere: no
  analytics, no accounts, no network calls except loading its own bundle.
- **Level names from saves.** They are checked against the known levels, so they never point at other files.
- **The repo.** It has no personal data. Game files, exports and dumps stay in the ignored `pipeline/dist/` and
  `pipeline/tmp/`.
- **The APK.** It asks for no permissions, not even internet.
- **Dependencies.** `npm audit` reports 0 vulnerabilities.

Suggestions:
1. Add a Content-Security-Policy `<meta>` to `engine/index.html` (`default-src 'self' blob: data:`). The phone build
   embeds its data, so it needs nothing from outside.
2. Run the "no data loss" checks in CI: the exporter refusing a folder with a foreign file, and a save from a
   future version surviving.

## 2. Exporter and pipeline tools (Python)

- **`export_level.py` is 890 lines.** Split it along its existing sections: `cli.py` (arguments, safe output),
  `entities.py` (placed objects → contract entities), `world.py` (terrain and atlases) and `level.py` (level.json,
  scenes, logic).
- **Class ids live in two places** (`export_level.py` constants and `scene.KINDS`). Move them to one `rfl_ids.py`.
- **Follow PEP 8 with one formatter.** Use `ruff format` and `ruff check` with line length 120 (today some lines run
  to about 150). Add type hints on public functions first.
- **Tests without game data.** Use small synthetic byte strings for `srsc.py` readers (`texture_material`, the
  sequence reader), plus tests for `clear_old_export` and `refuse_to_overwrite`. No copyrighted bytes in git.
- **Estimates.** Every guessed constant already says "estimate" next to it, and `balance.json` carries `verified`.
  Keep doing that.

## 3. Engine changes from the pipeline side (TypeScript)

- **`core/Engine.ts` is 1,130 lines.** It wires everything, which is fine, but it also handles hotkeys, saves and
  scenes. Move those into `HotkeyController`, `SaveController` and `SceneController`, which talk to the engine
  through the existing `EventBus`.
- **One place per fact.** Keys are now listed only in `ui/KeyLegend.ts`. The flight HUD still has its own key hint
  and builds it with `innerHTML`; the text is fixed, so it is safe, but switch it to DOM nodes like the rest.
- **Tools.** Add ESLint (typescript-eslint, recommended rules) and Prettier, with a `npm run lint` script. `tsc` is
  already strict and passes.
- **Large bundle.** Vite warns about chunks over 500 kB. Load three.js add-ons and menu-only code with dynamic
  `import()`.

## 4. How changes travel

- There are now five stacked patches against `engine/` at c7f05d2. That is hard to review. Suggestion: Gemini
  merges what it wants, commits, and from then on the pipeline sends one small patch per feature against the newest
  `engine/`.
- Nothing is pushed to `main`. Gemini decides what goes there.

## 5. Level runtime refactoring (23 Dec 2026)

Goal: no level content in the engine, and a level change that either works completely or changes nothing.
How to use it: `docs/LEVEL_AUTHORING.md`.

| Area | Before | Now | Why |
|---|---|---|---|
| Reading a level | `WorldManager` fetched `level.json` after the old level was gone, unchecked | `src/level/LevelRepository.prepare()` reads, checks and preloads first; `WorldManager.loadLevel(level)` gets a checked definition | a missing or broken file left the player in an empty world |
| Rules of the format | only described in the contract | `level.schema.json` + `validateLevel.ts`, used by the engine and `scripts/level_tool.ts` | one set of rules, so the tool and the game cannot disagree |
| Return from a short visit | level names in `Engine.ts` (`levelReturnsHere`) | read from the target's own portals (`isShortVisit`) | names of levels do not belong in code |
| `switchLevel`, `loadActiveLevel` | no result | return `true` / `false` | an exit is marked as done only after it worked |
| Arrival | always the level's default spawn, standing still, unless `keepPosition` | `targetSpawn` + `spawns.points`, `keepVelocity`; `keepPosition` keeps speed and camera pitch | `targetSpawn` was in the format but ignored |
| Health | full again in each level | carried over | the handoff lost it |
| Autosave at a level change | silently blocked by the `restarting` flag | written directly from a snapshot | there was no autosave of the new level |
| Restart | the level's start state | what she arrived with (`SaveGame.entry`, optional: old saves still load) | a restart lost the inventory |
| Footsteps | by distance | when the clip puts a foot down (`findFootContacts`), by distance for bodies without clips | steps drifted from the picture |
| Collision queries | every chunk for every query | `CollisionWorld.gatherNearby`: once per move, chunks within 2 m | cheaper, and the hook for nearby-object queries (`queryNearby`) |
| Memory | models of earlier levels stayed loaded; each character leaked its skeleton texture | `releaseGltf` for world geometry, `disposeSkeletons` for cloned bodies | 30 textures lost per round trip between two full levels |
| Bundles | one export folder | `?bundle=<name>` with its own saved games | test levels cannot touch real progress |

Rules for later changes:
1. Nothing of the running level may be freed before `prepare()` has succeeded.
2. New level fields: schema, `types.ts`, contract and authoring guide in the same commit; always optional.
3. Anything made with `SkeletonUtils.clone` goes through `disposeSkeletons` when it is dropped.
4. Data about the player at an exit is read before the first `await`: she keeps moving during one.
5. `src/dev/` is loaded by the dev server only. Nothing in the game may import it.

Checks: `test:handoff` 48/48, `test:levels` 25/25, `test:collision` 61/61; export_v9: 13 levels valid, Ruined Village
-> Wartok Canyons 21/21 and no growth over three rounds.

Left: `Engine.ts` still holds both the frame loop and the level change. Next split: a `LevelSession` with
`switchLevel`, `loadActiveLevel`, the arrival types and the level-change saves; the checks above protect that move.
