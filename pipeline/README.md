# pipeline/ — asset pipeline & reverse-engineering scripts (owned by Claude Code) 🥞

Push test from Windows PC.

## Export a level (Python 3, standard library only)

```
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --level ruined_village --out-dir pipeline/dist/export --work-dir pipeline/tmp/game --export-version 4 --zip-out pipeline/dist/export_v4.zip
python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export --zip-out pipeline/dist/export_v4.zip
```

`world.glb` is the collision chunk. Water, foliage and other masked geometry is in `world_visual.glb` (`collision: false`).

## Make an Android app (Python only, no Android SDK)

```
python pipeline/android/build_apk.py --html <single-file build.html> --key pipeline/tmp/apk_signing_key.json --out pipeline/dist/drakan.apk --version-code 4
```

Keep the key file private and reuse it, otherwise Android refuses to update an installed app. Raise `--version-code` for every release. The APK contains game data: never commit or publish it.
