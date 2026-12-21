"""Find level objects that sit inside each other (for example one ship inside another) in an exported bundle.

For every placed model (level.json entities) it builds the world box from the model's own mesh bounds (node
transforms included) and the entity's position, rotation (XYZ Euler, as the engine applies it) and scale, then lists
pairs of large objects whose boxes overlap a lot, and copies of one model at nearly the same place.
Reads the bundle only. Usage:
  python pipeline/tools/scenecheck/overlaps.py --bundle <bundle dir> [--level <id> ...] [--out <file>]
"""
import argparse
import json
import math
import os
import struct


def quat_mat(q):
    x, y, z, w = q
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]


def euler_xyz(r):
    # three.js Euler order XYZ: R = Rx * Ry * Rz
    a, b, c = r
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    return [[cb * cc, -cb * sc, sb],
            [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb],
            [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb]]


def compose(m, t, rot, s):
    """m (3x4 affine) * TRS."""
    r = [[rot[i][j] * s[j] for j in range(3)] for i in range(3)]
    out = [[0.0] * 4 for _ in range(3)]
    for i in range(3):
        for j in range(3):
            out[i][j] = sum(m[i][k] * r[k][j] for k in range(3))
        out[i][3] = sum(m[i][k] * t[k] for k in range(3)) + m[i][3]
    return out


IDENT = [[1.0, 0, 0, 0], [0, 1.0, 0, 0], [0, 0, 1.0, 0]]


def apply(m, p):
    return [sum(m[i][k] * p[k] for k in range(3)) + m[i][3] for i in range(3)]


def box_of_corners(m, lo, hi, acc):
    for cx in (lo[0], hi[0]):
        for cy in (lo[1], hi[1]):
            for cz in (lo[2], hi[2]):
                w = apply(m, (cx, cy, cz))
                for i in range(3):
                    acc[0][i] = min(acc[0][i], w[i])
                    acc[1][i] = max(acc[1][i], w[i])


_cache = {}


def model_box(path):
    """Local bounds of a glb (all mesh nodes of the default scene, node transforms applied)."""
    if path in _cache:
        return _cache[path]
    box = None
    try:
        with open(path, "rb") as f:
            data = f.read()
        n = struct.unpack_from("<I", data, 12)[0]
        g = json.loads(data[20:20 + n])
        acc = [[math.inf] * 3, [-math.inf] * 3]

        def walk(idx, m):
            node = g["nodes"][idx]
            if "matrix" in node:
                mm = node["matrix"]
                local = [[mm[0], mm[4], mm[8], mm[12]], [mm[1], mm[5], mm[9], mm[13]], [mm[2], mm[6], mm[10], mm[14]]]
                m2 = [[sum(m[i][k] * local[k][j] for k in range(3)) + (m[i][3] if j == 3 else 0) for j in range(4)] for i in range(3)]
            else:
                m2 = compose(m, node.get("translation", [0, 0, 0]), quat_mat(node.get("rotation", [0, 0, 0, 1])),
                             node.get("scale", [1, 1, 1]))
            if "mesh" in node:
                for prim in g["meshes"][node["mesh"]]["primitives"]:
                    a = g["accessors"][prim["attributes"]["POSITION"]]
                    if "min" in a and "max" in a:
                        box_of_corners(m2, a["min"], a["max"], acc)
            for c in node.get("children", []):
                walk(c, m2)

        scene = g.get("scenes", [{}])[g.get("scene", 0)]
        for r in scene.get("nodes", []):
            walk(r, IDENT)
        if acc[0][0] < math.inf:
            box = acc
    except (OSError, ValueError, KeyError, IndexError, struct.error):
        box = None
    _cache[path] = box
    return box


def world_box(bundle, ent):
    lb = model_box(os.path.join(bundle, ent["model"]))
    if not lb:
        return None
    m = compose(IDENT, ent.get("position", [0, 0, 0]), euler_xyz(ent.get("rotation", [0, 0, 0])), ent.get("scale", [1, 1, 1]))
    acc = [[math.inf] * 3, [-math.inf] * 3]
    box_of_corners(m, lb[0], lb[1], acc)
    return acc


def vol(b):
    return max(0.0, b[1][0] - b[0][0]) * max(0.0, b[1][1] - b[0][1]) * max(0.0, b[1][2] - b[0][2])


def inter(a, b):
    return [[max(a[0][i], b[0][i]) for i in range(3)], [min(a[1][i], b[1][i]) for i in range(3)]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--level", action="append")
    ap.add_argument("--out")
    ap.add_argument("--min-volume", type=float, default=30.0, help="only objects at least this big (m^3)")
    ap.add_argument("--min-share", type=float, default=0.3, help="overlap share of the smaller box to report")
    a = ap.parse_args()
    levels = a.level or sorted(os.listdir(os.path.join(a.bundle, "levels")))
    lines = []
    for lv in levels:
        p = os.path.join(a.bundle, "levels", lv, "level.json")
        if not os.path.exists(p):
            continue
        with open(p, encoding="utf-8") as f:
            ents = json.load(f).get("entities", [])
        objs = []
        for e in ents:
            if not e.get("model") or e.get("type") in ("trigger",) or (e.get("params") or {}).get("hidden"):
                continue
            b = world_box(a.bundle, e)
            if b and vol(b) >= a.min_volume:
                objs.append((e, b))
        found = []
        for i in range(len(objs)):
            for j in range(i + 1, len(objs)):
                (ea, ba), (eb, bb) = objs[i], objs[j]
                share = vol(inter(ba, bb)) / max(1e-6, min(vol(ba), vol(bb)))
                same = ea["model"] == eb["model"]
                dist = math.dist(ea.get("position", [0, 0, 0]), eb.get("position", [0, 0, 0]))
                if share >= a.min_share or (same and dist < 2.0):
                    found.append((share, ea, eb, dist))
        found.sort(key=lambda x: -x[0])
        lines.append(f"== {lv}: {len(objs)} large objects, {len(found)} overlapping pairs")
        for share, ea, eb, dist in found:
            fmt = lambda e: f"{e['id']} ({e['model']}) pos {[round(v, 2) for v in e['position']]} rot {[round(v, 3) for v in e.get('rotation', [0, 0, 0])]} scale {e.get('scale')}"
            lines.append(f"  {share:.0%} overlap, {dist:.1f} m apart: {fmt(ea)}  <->  {fmt(eb)}")
    text = "\n".join(lines)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
    print("\n".join(l for l in lines if l.startswith("==")))


if __name__ == "__main__":
    main()
