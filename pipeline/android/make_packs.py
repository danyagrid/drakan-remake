"""Split a checked bundle into data packs that the release page loads on demand, one level at a time.

python pipeline/android/make_packs.py --bundle <export dir> --out-dir <release>/data [--level ruined_village ...]

Writes into --out-dir (which must not exist yet, or be empty):
  index.js           window.__drakanPackIndex: which pack holds each file, plus pack sizes
  shared.js          files every level uses (manifest, classes, balance, menu, fx, Rynn, swooshes, ...)
  music.js           the songs and their instrument samples, loaded with the first song
  levels/<id>.js     one pack per level: its whole levels/<id>/ folder and the models and sounds only it names
Each pack is a zip (deflate) as base64 inside a <script> file: script tags load from file:// (double-click on PC),
from the Android app's assets and over HTTP alike, where fetch() of neighbouring files is blocked on file://.
The engine side is engine/src/assets/EmbeddedBundle.ts (installPackedBundle). Reads the bundle only.
"""
import argparse
import base64
import io
import json
import os
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slim_bundle import base_files, strings  # noqa: E402  (same folder)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--level", action="append", help="repeatable; default: every level in the manifest (story order)")
    a = ap.parse_args()

    out = os.path.abspath(a.out_dir)
    if os.path.exists(out) and (not os.path.isdir(out) or os.listdir(out)):
        raise SystemExit("--out-dir must be a new or empty folder; nothing is ever replaced")

    def load(rel):
        with open(os.path.join(a.bundle, *rel.split("/")), encoding="utf-8") as f:
            return json.load(f)

    files = set()
    for folder, _, names in os.walk(a.bundle):
        files |= {os.path.relpath(os.path.join(folder, n), a.bundle).replace(os.sep, "/") for n in names}
    manifest = load("manifest.json")
    levels = a.level or manifest["levels"]
    unknown = [l for l in levels if l not in manifest["levels"] or "levels/%s/level.json" % l not in files]
    if unknown:
        ap.error("not in the bundle: " + ", ".join(unknown))

    # Files any level may need: the phone bundle's base list, plus every menu and effect file.
    base = base_files(files, load) | {f for f in files if f.startswith(("menu/", "fx/"))}
    base |= {"balance.json", "classes.json"}
    music = {f for f in files if f.startswith("music/")}

    # A level names a generator, its class names the shot, the shot's class the explosion: follow the classes to the end.
    classes = load("classes.json")["classes"]
    refs = {k: {w for w in strings(c) if w in classes and w != k} for k, c in classes.items()}

    def with_classes(words):
        todo, seen = [w for w in words if w in classes], set()
        while todo:
            k = todo.pop()
            if k not in seen:
                seen.add(k)
                todo += refs[k]
        return words.union(seen, *(set(strings(classes[k])) for k in seen))

    per_level = {}
    for level in levels:
        own = {f for f in files if f.startswith("levels/%s/" % level)}
        words = set()
        for rel in own:
            if rel.endswith(".json"):
                words |= set(strings(load(rel)))
        words = with_classes(words)
        named = {w for w in words if w in files}
        named |= {f for f in files if f.startswith("models/") and os.path.basename(f)[:-4] in words}
        per_level[level] = own | named

    count = {}
    for s in per_level.values():
        for f in s - base:
            count[f] = count.get(f, 0) + 1
    shared = base | {f for f, n in count.items() if n > 1}
    # Sounds and models no level names: the game itself does (grunts, swooshes, spells, Arokh's powers), so any level may.
    shared |= {f for f in files if f.startswith(("audio/", "models/"))} - set().union(*per_level.values())
    packs = {"shared": sorted((shared & files) - music), "music": sorted(music)}
    for level in levels:
        packs["levels/" + level] = sorted((per_level[level] - shared - music) & files)
    # Nothing may be missing from a release without a word (the first ones had no music and 330 sounds too few).
    packed = {f for rels in packs.values() for f in rels} | {"manifest.json"}
    partial = set(levels) != set(manifest["levels"])
    left = sorted(f for f in files - packed if not (partial and f.startswith(("levels/", "models/", "audio/"))))
    if left:
        raise SystemExit("in no pack: %d files, e.g. %s" % (len(left), ", ".join(left[:5])))

    m = dict(manifest, levels=levels, defaultLevel=levels[0],
             stats={k: v for k, v in manifest.get("stats", {}).items() if k in levels})
    m.pop("extras", None)

    os.makedirs(os.path.join(out, "levels"), exist_ok=True)
    index = {"format": 1, "packs": {}, "files": {}}
    for name, rels in packs.items():
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            if name == "shared":
                z.writestr("manifest.json", json.dumps(m))
                index["files"]["manifest.json"] = name
            for rel in rels:
                z.write(os.path.join(a.bundle, *rel.split("/")), rel)
                index["files"][rel] = name
        data = buf.getvalue()
        target = os.path.join(out, *(name + ".js").split("/"))
        with open(target, "w", encoding="ascii", newline="\n") as f:
            f.write('window.__drakanPack(%s,"' % json.dumps(name))
            f.write(base64.b64encode(data).decode("ascii"))
            f.write('");\n')
        index["packs"][name] = {"src": "data/%s.js" % name, "bytes": len(data), "files": len(rels)}
        print("  %-28s %5d files  %7.2f MB" % (name, len(rels), len(data) / 1e6))
    with open(os.path.join(out, "index.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("window.__drakanPackIndex=%s;\n" % json.dumps(index, separators=(",", ":")))
    total = sum(p["bytes"] for p in index["packs"].values())
    print("%s: %d packs, %d files, %.2f MB (zip)" % (out, len(packs), len(index["files"]), total / 1e6))


if __name__ == "__main__":
    main()
