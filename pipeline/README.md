# pipeline/ — asset pipeline & reverse-engineering scripts (owned by Claude Code) 🥞

Push test from Windows PC.

## Export a level (Python 3, standard library only)

```
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --all --out-dir pipeline/dist/export_v6 --work-dir pipeline/tmp/game --export-version 6 --zip-out pipeline/dist/export_v6.zip
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --level ruined_village --level wartok_canyons --out-dir <dir> --work-dir pipeline/tmp/game --export-version 6
python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export_v6 --zip-out pipeline/dist/export_v6.zip
python pipeline/exporter/music.py --mdx <DRAKAN.mdx> --work-dir pipeline/tmp/game --song 4 --seconds 60 --preview pipeline/tmp/menu.wav
python pipeline/android/slim_bundle.py --bundle pipeline/dist/export_v6 --level ruined_village --level wartok_canyons --zip-out pipeline/tmp/phone.zip
```

`--level` can be repeated, `--all` takes the 13 single-player levels (about one minute, 218 MB as zip). `slim_bundle.py` keeps only what the engine reads today.

`world.glb` is the collision chunk. Water, foliage and other masked geometry is in `world_visual.glb` (`collision: false`).

## Make an Android app (Python only, no Android SDK)

```
python pipeline/android/build_apk.py --html <single-file build.html> --key pipeline/tmp/apk_signing_key.json --out pipeline/dist/drakan.apk --version-code 4
```

Keep the key file private and reuse it, otherwise Android refuses to update an installed app. Raise `--version-code` for every release. The APK contains game data: never commit or publish it.
