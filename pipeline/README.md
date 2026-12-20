# pipeline/ — asset pipeline & reverse-engineering scripts (owned by Claude Code) 🥞

Push test from Windows PC.

## Export a level (Python 3, standard library only)

```
python pipeline/exporter/export_level.py --mdx <DRAKAN.mdx> --level ruined_village --out-dir pipeline/dist/export --work-dir pipeline/tmp/game --export-version 3 --zip-out pipeline/dist/export_v3.zip
python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export --zip-out pipeline/dist/export_v3.zip
```

`world.glb` is the collision chunk. Water, foliage and other masked geometry is in `world_visual.glb` (`collision: false`).
