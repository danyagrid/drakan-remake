# pipeline/ — asset pipeline & reverse-engineering scripts (owned by Claude Code) 🥞

**New here? `START_HERE.md`.** **Safeguards (binding): `SAFEGUARDS.md`.** Handbook of the game's mechanics: `REPORT_FOR_GEMINI.md`. Code health and safety: `REFACTORING_NOTES.md`.

## Quick start: build and export by hand

You need **Python 3.8+** (standard library only) and, for the engine, **Node.js 18+**. Run everything from the
project folder. All commands work the same on Windows, Linux and macOS (write `python3` where `python` is Python 2).

1. Put your own copy of the game disc image at `Drakan/DRAKAN.mdx` (or pass `--mdx <file>`, or set the environment
   variable `DRAKAN_MDX`). It must lie inside the project folder; game files are never committed.
2. Export, check and build in one go:

   ```
   python pipeline/drakan.py all
   ```
3. Play it locally, then open the link it prints (Ctrl+C stops the server):

   ```
   python pipeline/drakan.py serve --cheats
   ```

### Ready-to-play build for PC and Android (one command)

```
python pipeline/drakan.py release
```

Exports and checks all levels, builds the engine, then writes a new folder named after the game's version from
`engine/package.json` (the one the menu shows), e.g. `pipeline/dist/drakan_remake_v0.1.0-pre-alpha/`:

- `drakan_remake_v<version>.html`: the whole game in one page. The same file runs on PC (Windows, Linux, macOS) and on
  phones: open it in Chrome, Edge or Firefox. No internet, no install, no server.
- `drakan_remake_v<version>.apk`: the same page as an Android app (Android 7.0+), version name = the game version.
- `README.txt`: how to play on each device.

Options: `--zip` also packs the folder into one zip for sharing; `--no-export` reuses the newest export (faster);
`--level mines --level alwarren` puts only these levels in (smaller, for older phones). The data inside is the
phone-sized bundle (`android/slim_bundle.py`): no music yet, which the engine does not play anyway.

- **Version:** `--game-version current` (the default) takes the version from `engine/package.json`, which the game menu
  shows. `--game-version 0.2.0` (or `0.2.0-alpha`) names the folder, page and Android app after another version; the menu
  still shows the `package.json` one until the engine side raises it there, and the helper prints a note. A second
  build of the same version goes to `..._b2`, `..._b3`: an earlier release is never replaced.
- **Export version** is a separate number (`--export-version`, default 9): the format of the exported game data.
- **Android updates:** the app is signed with `pipeline/tmp/apk_signing_key.json` (made on first use). Keep it
  private and never delete it, or phones refuse to update the app. Its version code grows with the version and the
  export version, so a newer release installs over an older one and keeps the saves. A release with a lower version than
  the installed app does not install over it.
- **Privacy:** a release contains the original game files. Keep it private; never commit or upload it publicly.

### All helper commands (`pipeline/drakan.py`)

| Command | What it does | Result |
|---|---|---|
| `export` | exports all 13 levels, then validates them | `pipeline/dist/export_v9/` and `export_v9_report.json` |
| `export --level mines --level alwarren` | only these levels (ids as in the table below) | same folder |
| `export --export-version 10 --out pipeline/tmp/try` | another export version or folder | that folder |
| `export --zip` | also packs a checked zip | `pipeline/dist/export_v9.zip` |
| `check [--bundle <dir>]` | validates a bundle (default: the newest in `pipeline/dist`) | `VALID ... 0 errors` |
| `pack [--no-audio]` | packs a checked bundle into a new zip; `--no-audio` is about 81 MB | `pipeline/dist/<bundle>[_no_audio].zip` |
| `engine` | `npm ci` the first time (downloads packages into `engine/node_modules`), then tsc + vite build | `engine/dist/` |
| `serve [--bundle <dir>] [--port 5191] [--level mines] [--cheats]` | runs the engine with that bundle at `/export/` | `http://127.0.0.1:5191/?level=...` |
| `all` | `export` + `check` + `engine` (takes the `export` options) | all of the above |
| `release [--game-version current\|0.2.0] [--zip] [--no-export] [--level ...]` | everything above, then one page for PC and phones + Android app | `pipeline/dist/drakan_remake_v<version>/` |

`python pipeline/drakan.py <command> --help` lists every option. Level ids: `intro`, `ruined_village`,
`ruined_village_book`, `wartok_canyons`, `alwarren`, `mines`, `grotto`, `islands`, `islands_night`, `riftworld`,
`rift_crystal`, `volcano`, `succubus_lair`.

**Safe by design:**
- every path you give must lie inside the project folder, or the helper stops;
- it never deletes anything: an existing zip is never replaced, a second report gets a new name, and the exporter
  empties an output folder only if every file in it belongs to its own earlier export;
- the test server reads the bundle in place (no copies, no links) and never serves a file outside it.

**Common problems:**
- `no game disc image`: see step 1.
- `npm not found`: install Node.js 18+ from nodejs.org.
- `port is already in use`: another server runs; stop it or pass `--port 5192`.
- `INVALID`: the listed errors name the file; the export report (`*_report.json`) lists dropped and skipped objects.
- Changed exporter code but the game looks the same: export again, then reload the page (the server serves files
  as they are on disk).

Unpacked game files are cached in `pipeline/tmp/game` and reused, so the second export is faster.

## Export a level by hand (Python 3, standard library only)

The helper above calls these scripts; use them directly for options it does not offer.

```
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --all --out-dir pipeline/dist/export_v9 --work-dir pipeline/tmp/game --export-version 9 --zip-out pipeline/dist/export_v9.zip
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --level ruined_village --level wartok_canyons --out-dir <dir> --work-dir pipeline/tmp/game --export-version 9
python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export_v9 --zip-out pipeline/dist/export_v9.zip
python pipeline/exporter/music.py --mdx <DRAKAN.mdx> --work-dir pipeline/tmp/game --song 4 --seconds 60 --preview pipeline/tmp/menu.wav
python pipeline/android/slim_bundle.py --bundle pipeline/dist/export_v9 --level ruined_village --level wartok_canyons --zip-out pipeline/tmp/phone.zip
python pipeline/exporter/pack_bundle.py --bundle pipeline/dist/export_v9 --zip-out pipeline/dist/export_v9_no_audio.zip --no-audio
```

`--level` can be repeated, `--all` takes the 13 single-player levels (about one minute, 218 MB as zip). `slim_bundle.py` keeps only what the engine reads today. `pack_bundle.py --no-audio` packs all 13 levels without sounds and music (81 MB, under a 100 MB upload limit); the manifest then says `fallbacks.audio: "omitted"` and the validator accepts the missing sounds.

**No data loss:** the exporter empties `--out-dir` only if every file in it belongs to an earlier export (listed in its `manifest.json`); otherwise it stops and deletes nothing. Output files (`--zip-out`, `--report`, `--out`) only replace a file of the same kind.

`world.glb` is the collision chunk. Water, foliage and other masked geometry is in `world_visual.glb` (`collision: false`).

## Make an Android app by hand (Python only, no Android SDK)

`drakan.py release` does these steps; by hand, after `npm --prefix engine run build`: make the release folder with
`drakan.py release` (or the data packs alone with `make_packs.py --bundle <dir> --out-dir <new folder>`), then:

```
python pipeline/android/build_apk.py --site <release folder> --key pipeline/tmp/apk_signing_key.json --out pipeline/dist/drakan.apk --version-code 4
```

The old one-page build (`engine/standalone.mjs`) was retired on 21 Dec 2026; it is in git history.

Keep the key file private and reuse it, otherwise Android refuses to update an installed app. Raise `--version-code` for every release. The APK contains game data: never commit or publish it.
