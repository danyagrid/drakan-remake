"""Make a small bundle for phones: some levels and only the files the engine reads today.

python pipeline/android/slim_bundle.py --bundle <export dir> --level ruined_village --level wartok_canyons --zip-out <out.zip>

Left out: original cutscenes, logic, atmosphere, music, unused sounds and models, menu textures other than the main picture and maps.
"""
import argparse
import json
import os
import re
import zipfile


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--level", action="append", required=True, help="repeatable; the first one is the default level")
    ap.add_argument("--zip-out", required=True)
    args = ap.parse_args()

    def load(rel):
        with open(os.path.join(args.bundle, *rel.split("/")), encoding="utf-8") as f:
            return json.load(f)

    everything = []
    for folder, _, names in os.walk(args.bundle):
        everything += [os.path.relpath(os.path.join(folder, n), args.bundle).replace(os.sep, "/") for n in names]
    files = set(everything)
    manifest, menu = load("manifest.json"), load("menu/menu.json")
    unknown = [l for l in args.level if l not in manifest["levels"]]
    if unknown:
        ap.error("not in the bundle: " + ", ".join(unknown))

    keep = {"balance.json", "classes.json", "menu/menu.json", menu["picture"], "models/rynn.glb", "audio/original/newfireball_8.wav",
            "audio/original/fire_ball_explosion.wav"}
    keep |= {f for f in files if re.fullmatch(r"audio/[^/]+", f)}
    keep |= set(strings(menu["sounds"])) | set(strings(load("classes.json")["classes"]["dragon"]["fields"]))
    words = set()
    for level in args.level:
        doc = load("levels/%s/level.json" % level)
        words |= set(strings(doc))
        keep |= {"levels/%s/level.json" % level, doc["intro"]["cutscene"]} | {c["mesh"] for c in doc["chunks"]}
        keep |= set(strings(menu["maps"].get(level, {}).get("map", "")))
    keep |= {f for f in files if f.startswith("models/") and (f in words or os.path.basename(f)[:-4] in words)}
    keep &= files

    manifest.update(defaultLevel=args.level[0], levels=args.level,
                    stats={k: v for k, v in manifest.get("stats", {}).items() if k in args.level})
    manifest.pop("extras", None)
    if not args.zip_out.lower().endswith(".zip") or (os.path.exists(args.zip_out) and not os.path.isfile(args.zip_out)):
        raise SystemExit("--zip-out must be a .zip file; an existing folder or other file is never replaced")
    with zipfile.ZipFile(args.zip_out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr("manifest.json", json.dumps(manifest))
        for rel in sorted(keep):
            z.write(os.path.join(args.bundle, *rel.split("/")), rel)
    print("%s: %d of %d files, %.2f MB" % (args.zip_out, len(keep) + 1, len(files), os.path.getsize(args.zip_out) / 1e6))


if __name__ == "__main__":
    main()
