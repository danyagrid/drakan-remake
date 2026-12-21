# pipeline/ — asset pipeline & reverse-engineering scripts (owned by Claude Code) 🥞

**Safeguards (binding): `SAFEGUARDS.md`.** Handbook of the game's mechanics: `REPORT_FOR_GEMINI.md`. Code health and safety: `REFACTORING_NOTES.md`.

## Export a level (Python 3, standard library only)

```
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --all --out-dir pipeline/dist/export_v7 --work-dir pipeline/tmp/game --export-version 7 --zip-out pipeline/dist/export_v7.zip
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --level ruined_village --level wartok_canyons --out-dir <dir> --work-dir pipeline/tmp/game --export-version 7
python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export_v7 --zip-out pipeline/dist/export_v7.zip
python pipeline/exporter/music.py --mdx <DRAKAN.mdx> --work-dir pipeline/tmp/game --song 4 --seconds 60 --preview pipeline/tmp/menu.wav
python pipeline/android/slim_bundle.py --bundle pipeline/dist/export_v7 --level ruined_village --level wartok_canyons --zip-out pipeline/tmp/phone.zip
python pipeline/exporter/pack_bundle.py --bundle pipeline/dist/export_v7 --zip-out pipeline/dist/export_v8_no_audio.zip --no-audio
```

`--level` can be repeated, `--all` takes the 13 single-player levels (about one minute, 218 MB as zip). `slim_bundle.py` keeps only what the engine reads today. `pack_bundle.py --no-audio` packs all 13 levels without sounds and music (81 MB, under a 100 MB upload limit); the manifest then says `fallbacks.audio: "omitted"` and the validator accepts the missing sounds.

**No data loss:** the exporter empties `--out-dir` only if every file in it belongs to an earlier export (listed in its `manifest.json`); otherwise it stops and deletes nothing. Output files (`--zip-out`, `--report`, `--out`) only replace a file of the same kind.

`world.glb` is the collision chunk. Water, foliage and other masked geometry is in `world_visual.glb` (`collision: false`).

## Make an Android app (Python only, no Android SDK)

```
python pipeline/android/build_apk.py --html <single-file build.html> --key pipeline/tmp/apk_signing_key.json --out pipeline/dist/drakan.apk --version-code 4
```

Keep the key file private and reuse it, otherwise Android refuses to update an installed app. Raise `--version-code` for every release. The APK contains game data: never commit or publish it.
