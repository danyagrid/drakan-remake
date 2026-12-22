"""How high the original's scene keys put a body above its level's ground, from the game files alone (no video).

For every key of every scene actor (all levels of a bundle) it measures, at the key's x/z, the ground height (a ray
down onto the level's world.glb, from the key's height + 2 m) and lists key.y - ground beside the body clip playing then
and that clip's lowest point (the exporter's per-clip `lowest`, metres under the origin) and the model's standing foot
depth (lowest vertex of the bind pose). Grouped by clip family (standing, crouching, lying/dying), the medians answer:
do the original's keys put the posed body on the floor (key.y - ground = -lowest), at standing height (= stand foot),
or elsewhere? That is the original's resting rule for any actor, in any scene, without reference footage.
Written 22 Dec 2026 (owner: "add a new method to determine this without the video, a universal one ... that uses game
files"). Usage:
  python pipeline/tools/scenecheck/restrule.py --bundle <bundle dir> [--level <id> ...] [--out <file>]
"""
import argparse
import collections
import glob
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import modelcheck as mc  # noqa: E402  (glb reading helpers)

DOWN = re.compile(r"death|die|dead|fall|lie|lying|knock|down|collapse", re.I)
CROUCH = re.compile(r"crch|crouch|kneel|sit|duck", re.I)
CELL = 4.0


def quat_mat(q):
    x, y, z, w = q
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]


def node_matrix(n):
    if "matrix" in n:
        m = n["matrix"]
        return [[m[0], m[4], m[8], m[12]], [m[1], m[5], m[9], m[13]], [m[2], m[6], m[10], m[14]]]
    t = n.get("translation", [0, 0, 0])
    r = quat_mat(n.get("rotation", [0, 0, 0, 1]))
    s = n.get("scale", [1, 1, 1])
    return [[r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]] for i in range(3)]


def mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) + (a[i][3] if j == 3 else 0) for j in range(4)] for i in range(3)]


def apply(m, p):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3] for i in range(3))


class Ground:
    """Triangles of a level's world.glb in an x/z grid; height of the highest surface under a point below a ceiling."""

    def __init__(self, path):
        g, blob = mc.load_glb(path)
        self.grid = collections.defaultdict(list)
        ident = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]

        def walk(ni, parent):
            n = g["nodes"][ni]
            m = mul(parent, node_matrix(n))
            if "mesh" in n:
                for pr in g["meshes"][n["mesh"]]["primitives"]:
                    if pr.get("mode", 4) != 4:
                        continue
                    pos = [apply(m, p) for p in mc.accessor(g, blob, pr["attributes"]["POSITION"])]
                    idx = [t[0] for t in mc.accessor(g, blob, pr["indices"])] if "indices" in pr else list(range(len(pos)))
                    for k in range(0, len(idx) - 2, 3):
                        tri = (pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]])
                        xs = [p[0] for p in tri]
                        zs = [p[2] for p in tri]
                        for cx in range(int(math.floor(min(xs) / CELL)), int(math.floor(max(xs) / CELL)) + 1):
                            for cz in range(int(math.floor(min(zs) / CELL)), int(math.floor(max(zs) / CELL)) + 1):
                                self.grid[(cx, cz)].append(tri)
            for c in n.get("children", []):
                walk(c, m)

        for s in g.get("scenes", [{"nodes": list(range(len(g["nodes"])))}]):
            for ni in s["nodes"]:
                walk(ni, ident)

    def at(self, x, z, below):
        best = None
        for a, b, c in self.grid.get((int(math.floor(x / CELL)), int(math.floor(z / CELL))), ()):
            d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            if abs(d) < 1e-12:
                continue
            l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d
            l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d
            l3 = 1 - l1 - l2
            if min(l1, l2, l3) < -1e-6:
                continue
            y = l1 * a[1] + l2 * b[1] + l3 * c[1]
            if y <= below and (best is None or y > best):
                best = y
        return best


_models = {}


def model_info(bundle, rel):
    if rel in _models:
        return _models[rel]
    info = {"stand": None, "lowest": {}}
    p = os.path.join(bundle, rel)
    if os.path.exists(p):
        g, blob = mc.load_glb(p)
        ys = []
        for mesh in g.get("meshes", []):
            for pr in mesh["primitives"]:
                if "POSITION" in pr["attributes"]:
                    a = g["accessors"][pr["attributes"]["POSITION"]]
                    if "min" in a:
                        ys.append(a["min"][1])
        info["stand"] = -min(ys) if ys else None
        for an in g.get("animations", []):
            low = (an.get("extras") or {}).get("lowest")
            if isinstance(low, (int, float)):
                info["lowest"][an["name"]] = -low
    _models[rel] = info
    return info


def family(clip):
    if clip is None:
        return "none"
    if DOWN.search(clip):
        return "down"
    if CROUCH.search(clip):
        return "crouch"
    return "stand"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--level", action="append")
    ap.add_argument("--out")
    a = ap.parse_args()
    rows = []
    for lvl in sorted(os.listdir(os.path.join(a.bundle, "levels"))):
        if a.level and lvl not in a.level:
            continue
        wp = os.path.join(a.bundle, "levels", lvl, "world.glb")
        scenes = glob.glob(os.path.join(a.bundle, "levels", lvl, "cutscenes", "*.json"))
        if not os.path.exists(wp) or not scenes:
            continue
        ground = Ground(wp)
        for sp in sorted(scenes):
            d = json.load(open(sp, encoding="utf-8"))
            if not isinstance(d, dict):
                continue
            for act in d.get("actors", []):
                if act.get("class") == "camera" or not act.get("model") or not act.get("keys"):
                    continue
                info = model_info(a.bundle, act["model"])
                body = sorted([c for c in act.get("clips", []) if c.get("channel", 0) == 0], key=lambda c: c["time"])
                for k in act["keys"]:
                    pos = k.get("position")
                    if not pos or pos[1] > 300:  # parked far away
                        continue
                    playing = [c for c in body if c["time"] <= k["time"] + 1e-3]
                    clip = playing[-1]["clip"] if playing else None
                    gy = ground.at(pos[0], pos[2], pos[1] + 2.0)
                    if gy is None:
                        continue
                    rows.append({
                        "level": lvl, "scene": os.path.basename(sp), "actor": act.get("name"), "t": round(k["time"], 2),
                        "clip": clip, "family": family(clip), "above": round(pos[1] - gy, 3),
                        "stand": info["stand"] and round(info["stand"], 3),
                        "low": clip in info["lowest"] and round(info["lowest"][clip], 3) or None,
                    })
    by = collections.defaultdict(list)
    for r in rows:
        if r["stand"]:
            by[r["family"]].append(r)
    lines = ["%s\t%s\t%s\t%s\t%s\tabove %.2f\tstand %s\tlow %s" % (r["level"], r["scene"], r["actor"], r["t"], r["clip"], r["above"], r["stand"], r["low"]) for r in rows]
    med = lambda v: sorted(v)[len(v) // 2] if v else None  # noqa: E731
    for fam, rs in sorted(by.items()):
        vs = [r["above"] - r["stand"] for r in rs]
        vl = [r["above"] - r["low"] for r in rs if r["low"] is not None]
        near_stand = sum(1 for v in vs if abs(v) < 0.1)
        near_low = sum(1 for v in vl if abs(v) < 0.1)
        lines.append("# %s: %d keys; above - stand foot: median %s, within 0.1 m: %d; above - clip lowest: median %s, within 0.1 m: %d of %d" % (
            fam, len(rs), med(vs) is not None and round(med(vs), 3), near_stand, med(vl) is not None and round(med(vl), 3), near_low, len(vl)))
    text = "\n".join(lines)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(text + "\n")
        print("\n".join(l for l in lines if l.startswith("#")))
    else:
        print(text)


if __name__ == "__main__":
    main()
