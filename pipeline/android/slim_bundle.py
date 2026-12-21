"""Make a small bundle for phones: some levels and only the files the engine reads today.

python pipeline/android/slim_bundle.py --bundle <export dir> --level ruined_village --level wartok_canyons --zip-out <out.zip>

Kept besides the levels: fireball effects and surface sounds (fx/), swing and grunt sounds, the menu crystals, the HUD
pictures, and the scenes that the chosen levels' triggers start, with their actors and voices.
Left out: other cutscenes (kept: trigger scenes and the opening story), logic, atmosphere, music, unused sounds and models, other menu textures.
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


def base_files(files, load):
    """Files the engine reads whatever the level (also used by make_packs.py for the shared pack)."""
    menu = load("menu/menu.json")
    keep = {"balance.json", "classes.json", "menu/menu.json", menu["picture"], "models/rynn.glb", "audio/original/newfireball_8.wav",
            "audio/original/fire_ball_explosion.wav"}
    keep |= {f for f in files if re.fullmatch(r"audio/[^/]+", f)}
    classes = load("classes.json")["classes"]
    keep |= set(strings(menu["sounds"])) | set(strings(classes["dragon"]["fields"]))
    # Sword swooshes of every weapon and Rynn's attack grunts (engine: Engine.loadOriginalSounds).
    keep |= {v for c in classes.values() for k in ("Swoosh Sounds", "Attack Grunts") for v in strings(c["fields"].get(k, []))}
    # Fireball sprites and values, and the footstep sounds of every surface.
    if "fx/fx.json" in files:
        keep |= {"fx/fx.json"} | set(strings(load("fx/fx.json")))
    # Spinning menu crystals and the retro HUD pictures (engine: MenuCrystals, RetroHud).
    keep |= {v for v in strings({k: menu.get(k) for k in ("innerRing", "outerRing", "buttons")}) if v.endswith(".glb")}
    keep |= {"menu/icons/1021.png", "menu/icons/1015.png"}
    return keep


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

    keep = base_files(files, load)
    words = set()
    for level in args.level:
        doc = load("levels/%s/level.json" % level)
        words |= set(strings(doc))
        keep |= {"levels/%s/level.json" % level, doc["intro"]["cutscene"]} | {c["mesh"] for c in doc["chunks"]}
        keep |= set(strings(menu["maps"].get(level, {}).get("map", "")))
        # NPC scenes that this level's triggers start, and the opening story (intro.scene and the scenes it chains to
        # with "next"), with everything they name (models, voices).
        todo = ["levels/%s/cutscenes/%s.json" % (level, scene)
                for entity in doc["entities"] for scene in entity["params"].get("cutscenes") or []]
        todo += [doc["intro"]["scene"]] if doc["intro"].get("scene") else []
        while todo:
            rel = todo.pop()
            if rel in files and rel not in keep:
                scene = load(rel)
                keep |= {rel} | set(strings(scene))
                if scene.get("next"):
                    todo.append("levels/%s/cutscenes/%s.json" % (level, scene["next"]))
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
