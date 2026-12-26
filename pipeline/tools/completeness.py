#!/usr/bin/env python3
"""Does an export hold everything the original level holds? (owner's rule, 25 Dec 2026: an export drops nothing)

  python pipeline/tools/completeness.py --mdx Drakan/DRAKAN.mdx --work-dir pipeline/tmp --bundle pipeline/dist/export_vN [--level id] [--out file]

Every object of every .lvl file is looked for in the bundle: as an entity, as a script node, in the baked scenery, or as an actor of a scene.
What is in none of them is listed by class, with the reason if there is a known one. Then every link between two objects, and every clip that
a creature's class or a way point names, against the clips its model file really has. Exit code 1 when something visible is missing."""
import argparse
import json
import re
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "exporter"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import export_level as X  # noqa: E402
import scene  # noqa: E402
import srsc  # noqa: E402


def clips_of(path):
    with open(path, "rb") as f:
        f.seek(12)
        n = struct.unpack("<I4s", f.read(8))[0]
        return {x for a in json.loads(f.read(n)).get("animations", []) for x in (a.get("name"), (a.get("extras") or {}).get("source"), *((a.get("extras") or {}).get("also") or []))}


def mesh_names(path, seen={}):
    if path not in seen:
        with open(path, "rb") as f:
            f.seek(12)
            n = struct.unpack("<I4s", f.read(8))[0]
            seen[path] = {x["name"] for x in json.loads(f.read(n)).get("nodes", [])}
    return seen[path]


def grid(folder):
    """Every tenth of a metre that holds a corner of the baked level."""
    out = set()
    for name in ("world.glb", "world_visual.glb"):
        if not (folder / name).exists():
            continue
        raw = (folder / name).read_bytes()
        n = struct.unpack("<I", raw[12:16])[0]
        doc, data = json.loads(raw[20:20 + n]), 28 + n
        for a in {q["attributes"]["POSITION"] for q in (q for g in doc.get("meshes", []) for q in g["primitives"])}:
            acc = doc["accessors"][a]
            view = doc["bufferViews"][acc["bufferView"]]
            at, step = data + view.get("byteOffset", 0) + acc.get("byteOffset", 0), view.get("byteStride", 12)
            for i in range(acc["count"]):
                x, y, z = struct.unpack_from("<3f", raw, at + i * step)
                out.add((round(x * 10), round(y * 10), round(z * 10)))
    return out


def stands(ex, item, corners):
    """Is this object's own geometry in the baked level?"""
    place = ex.placement(item[0])[0]
    hit = 0
    some = item[4].verts[:: max(1, len(item[4].verts) // 6)]
    for v in some:
        x, y, z = (round(c * 10) for c in place(v))
        hit += any((x + a, y + b, z + c) in corners for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1))
    return hit * 3 >= len(some)


def clip_names(value):
    if isinstance(value, dict):
        if isinstance(value.get("clip"), str):
            yield value["clip"]
        for v in value.values():
            yield from clip_names(v)
    elif isinstance(value, list):
        for v in value:
            yield from clip_names(v)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mdx", required=True)
    ap.add_argument("--work-dir")
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--level", action="append")
    ap.add_argument("--out")
    args = ap.parse_args()
    bundle, game, lines, bad = Path(args.bundle), X.GameFiles(args.mdx, args.work_dir), [], 0
    levels = args.level or sorted(p.name for p in (bundle / "levels").iterdir() if (p / "level.json").exists())
    classes = json.loads((bundle / "classes.json").read_text(encoding="utf-8"))["classes"]
    shared = scene.Shared(game, bundle)  # nothing is written: only the readers are used
    for level in levels:
        ex, folder = X.Exporter(game, level, bundle, shared), bundle / "levels" / level
        doc = json.loads((folder / "level.json").read_text(encoding="utf-8"))
        nodes = {n["id"]: n for n in json.loads((folder / "logic.json").read_text(encoding="utf-8"))["nodes"]}
        places = defaultdict(list)
        for e in doc["entities"]:
            places[tuple(round(c, 1) for c in e["position"])].append(e)
        actors, corners = set(), grid(folder)
        air = json.loads((folder / "atmosphere.json").read_text(encoding="utf-8"))
        heard = {e.get("node") for v in air.values() if isinstance(v, list) for e in v if isinstance(e, dict)}
        for p in (folder / "cutscenes").glob("*.json"):
            actors |= {a.get("object") for a in json.loads(p.read_text(encoding="utf-8")).get("actors", [])}
        fate, lost, links, rest = Counter(), defaultdict(list), [], []
        for item in ex.items:
            o, cls, f, mdb, model = item
            at = tuple(round(ex.m(c), 1) for c in o.pos)
            seen, baked = bool(o.flags & srsc.OBJ_VISIBLE), False
            if model is not None and cls.rfl in X.BAKED | {X.MOVER, X.LADDER} and (not model.skinned or ex.is_posed(item)):
                baked = seen and not cls.name.startswith("Fire Fly Axis")
            kind = scene.KINDS.get(cls.rfl, "rfl_%02x" % cls.rfl)
            near = [e for k in (at, *[tuple(round(c + d, 1) if i == a else c for i, c in enumerate(at)) for a in range(3) for d in (-0.1, 0.1)]) for e in places.get(k, [])]
            if nodes.get(o.index, {}).get("entity"):
                fate["entity"] += 1
            elif baked and model.polys and stands(ex, item, corners):
                fate["scenery"] += 1
            elif o.index in heard:
                fate["sound, light, reverb or current"] += 1
            elif near and (model is not None or kind in ("light", "level_exit")):
                fate["entity"] += 1
            elif o.index in actors:
                fate["actor of a scene"] += 1
            elif kind.startswith("enemy") or model is not None and model.polys and kind in ("building", "mover", "pushable") and seen:
                fate["LOST"] += 1
                lost[(kind, cls.name, "skinned" if model is not None and model.skinned else "", "" if seen else "hidden")].append(o.index)
            elif o.index in nodes:
                fate["script node"] += 1
            else:
                why = "nothing to see or do" if model is None or not model.polys or not seen else "no part in the scripts"
                fate[why] += 1
                rest.append("%s '%s' %d" % (kind, cls.name, o.index))
            if o.index in nodes:
                links += [(o.index, i) for i in o.links if i in ex.by_index and i not in (nodes[o.index].get("links") or [])]
            elif o.links:
                links += [(o.index, i) for i in o.links if i in ex.by_index]
        # What hangs on a creature: weapon, second blade, shield, eyes. Its own weapon counts, not the class's.
        models = {e["id"]: e.get("model") for e in doc["entities"]}
        for o, cls, f, mdb, model in ex.items:
            path = models.get(ex.ids.get(o.index)) if hasattr(ex, "ids") else models.get(nodes.get(o.index, {}).get("entity"))
            if not X.is_enemy(cls) or not path or not (bundle / path).exists():
                continue
            names = mesh_names(bundle / path)
            for mesh, key in X.MOUNTED_BY.items():
                if X.Exporter.held_weapon(ex.dbs[o.cls[1]], f, key=key) and mesh not in names:
                    lines.append("   NOT ON THE BODY: %s of '%s' %d (%s)" % (key, cls.name, o.index, path))
                    bad += 1
        lines.append("%s: %d objects: %s" % (level, len(ex.items), ", ".join("%s %d" % x for x in fate.most_common())))
        for (kind, name, skin, hid), ids in sorted(lost.items()):
            lines.append("   LOST %s '%s' %s %s x%d %s" % (kind, name, skin, hid, len(ids), ids[:8]))
            bad += not hid
        if rest:
            lines.append("   left out, nothing of it is seen or used: " + ", ".join(rest))
        if links:
            lines.append("   LINKS LOST %d: %s" % (len(links), links[:12]))
            bad += 1
        want = defaultdict(set)
        for e in doc["entities"]:
            if not e.get("model") or not (e["type"].startswith("enemy_") or e["type"] == "mount_arokh"):
                continue
            node = next((n for n in nodes.values() if n.get("entity") == e["id"]), None)
            if node:
                names = set(clip_names(classes.get(node["class"], {}).get("fields", {}))) | set(clip_names(node.get("fields") or {}))
                seen, todo = set(), list(node.get("links") or [])
                while todo:
                    i = todo.pop()
                    if i not in seen and i in nodes and nodes[i]["kind"] == "waypoint":
                        seen.add(i)
                        todo += nodes[i].get("links") or []
                        names |= set(clip_names(nodes[i].get("fields") or {}))
                want[e["model"]] |= names
        for model, names in sorted(want.items()):
            have, more = clips_of(bundle / model), bundle / "models" / "more" / Path(model).name
            if more.exists():
                have |= clips_of(more)
            plain = {re.sub(r"[^a-z0-9]", "", str(c).lower()) for c in have}
            gone = sorted(n for n in names if re.sub(r"[^a-z0-9]", "", n.lower()) not in plain)
            if gone:
                lines.append("   CLIPS not under their own name in %s: %s" % (model, ", ".join(gone)))
    text = "\n".join(lines) + "\n%s\n" % ("nothing visible is missing" if not bad else "%d kinds of things are missing" % bad)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(text if not args.out else text.splitlines()[-1])
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
