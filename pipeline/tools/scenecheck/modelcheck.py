"""Find broken geometry in every exported model of a bundle: doubled polygons, duplicated parts, stretched polygons and
vertices bound to a joint they are far away from.

Universal: it reads only the .glb files (any glTF 2.0 bundle), has no names, ids or times built in, and checks every
model (characters, scene actors, props, weapons). Written after the owner saw "Julian has two heads" (22 Dec 2026); it
covers the related failures too:
  - dup_triangles: the same triangle (same 3 corners, same winding) twice in one model (doubled surface, z-fighting);
  - dup_parts: two mesh parts with the same shape, one offset from the other (a second head, a second weapon);
  - stretched: a triangle much longer than its neighbourhood whose corners follow different joints (a piece of skin
    pulled between head and hand when the joints move apart);
  - far_bound: a vertex following a joint it is far away from in the bind pose (a part that flies off when animated).
Usage:
  python pipeline/tools/scenecheck/modelcheck.py --bundle <bundle dir> [--out <file>] [--stretch 0.35] [--far 0.6]
Prints one line per finding; exit code 0 always (it is a report).
"""
import argparse
import collections
import json
import math
import os
import struct

COMP = {5126: ("f", 4), 5121: ("B", 1), 5123: ("H", 2), 5125: ("I", 4)}
COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load_glb(path):
    b = open(path, "rb").read()
    if b[:4] != b"glTF":
        return None, None
    n = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + n])
    return g, (b, 20 + n + 8)


def accessor(g, blob, i):
    b, base = blob
    a = g["accessors"][i]
    bv = g["bufferViews"][a["bufferView"]]
    fmt, size = COMP[a["componentType"]]
    k = COUNT[a["type"]]
    stride = bv.get("byteStride") or size * k
    off = base + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = [struct.unpack_from("<" + fmt * k, b, off + j * stride) for j in range(a["count"])]
    if a.get("normalized") and fmt in "BH":
        m = 255.0 if fmt == "B" else 65535.0
        out = [tuple(v / m for v in t) for t in out]
    return out


def mat_inv_translation(m):
    """World position of a joint from its inverse bind matrix (column-major 4x4): -R^T t."""
    r = [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]]
    t = [m[12], m[13], m[14]]
    return tuple(-(r[0][i] * t[0] + r[1][i] * t[1] + r[2][i] * t[2]) for i in range(3))


def dist(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def key(p, q=0.002):
    return tuple(round(v / q) for v in p)


def check_model(path, stretch_frac, far_min):
    g, blob = load_glb(path)
    if not g or not g.get("meshes"):
        return []
    found = []
    joints_pos = None
    names = None
    if g.get("skins"):
        skin = g["skins"][0]
        names = [g["nodes"][j].get("name", str(j)) for j in skin["joints"]]
        if "inverseBindMatrices" in skin:
            joints_pos = [mat_inv_translation(m) for m in accessor(g, blob, skin["inverseBindMatrices"])]
    parts = []  # (mesh index, prim index, positions, dominant joint per vertex or None, triangles)
    for mi, mesh in enumerate(g["meshes"]):
        for pi, pr in enumerate(mesh["primitives"]):
            if pr.get("mode", 4) != 4 or "POSITION" not in pr["attributes"]:
                continue
            pos = accessor(g, blob, pr["attributes"]["POSITION"])
            idx = [t[0] for t in accessor(g, blob, pr["indices"])] if "indices" in pr else list(range(len(pos)))
            tris = [tuple(idx[i:i + 3]) for i in range(0, len(idx) - 2, 3)]
            dom = None
            if joints_pos and "JOINTS_0" in pr["attributes"] and "WEIGHTS_0" in pr["attributes"]:
                J = accessor(g, blob, pr["attributes"]["JOINTS_0"])
                W = accessor(g, blob, pr["attributes"]["WEIGHTS_0"])
                dom = [j[max(range(4), key=lambda q: w[q])] for j, w in zip(J, W)]
            parts.append((mi, pi, pos, dom, tris))
    allpos = [p for part in parts for p in part[2]]
    if not allpos:
        return []
    height = max(max(p[k] for p in allpos) - min(p[k] for p in allpos) for k in range(3))
    # dup_triangles
    # Same corners in the same winding = a doubled surface; the opposite winding is a double-sided polygon (the
    # original's two-sided flag), which is fine.
    seen = collections.Counter()
    for _, _, pos, _, tris in parts:
        for t in tris:
            k3 = [key(pos[i]) for i in t]
            r = min(range(3), key=lambda q: k3[q])
            seen[tuple(k3[r:] + k3[:r])] += 1
    dups = sum(c - 1 for c in seen.values() if c > 1)
    if dups:
        found.append(("dup_triangles", dups, "of %d triangles (same winding)" % sum(seen.values())))
    # dup_parts: same vertex count and same centred shape
    shapes = collections.defaultdict(list)
    # (centred triangles with their winding: two parts on the same corners facing opposite ways, such as the two
    # textured faces of a wheel hub, are not a duplicate)
    for mi, pi, pos, _, tris in parts:
        if len(pos) < 8:
            continue
        c = tuple(sum(p[k] for p in pos) / len(pos) for k in range(3))
        cen = [key(tuple(p[k] - c[k] for k in range(3)), 0.01) for p in pos]
        tri_keys = []
        for t in tris:
            k3 = [cen[i] for i in t]
            r = min(range(3), key=lambda q: k3[q])
            tri_keys.append(tuple(k3[r:] + k3[:r]))
        shape = tuple(sorted(tri_keys))
        shapes[(len(pos), shape)].append((mi, pi, c))
    for group in shapes.values():
        if len(group) > 1:
            off = dist(group[0][2], group[1][2])
            found.append(("dup_parts", len(group), "parts %s, offset %.2f m" % ([g_[:2] for g_ in group], off)))
    # stretched + far_bound (skinned models only)
    if joints_pos:
        for mi, pi, pos, dom, tris in parts:
            if dom is None:
                continue
            per_joint = collections.defaultdict(list)
            for v, j in zip(pos, dom):
                per_joint[j].append(dist(v, joints_pos[j]))
            med = {j: sorted(d)[len(d) // 2] for j, d in per_joint.items()}
            for vi, (v, j) in enumerate(zip(pos, dom)):
                d = dist(v, joints_pos[j])
                if d > max(far_min, 3 * med[j], 0.2 * height) and len(per_joint[j]) > 3:
                    found.append(("far_bound", round(d, 2), "part %d/%d vertex %d on %s (median %.2f m)" % (mi, pi, vi, names[j], med[j])))
            for t in tris:
                edges = [dist(pos[t[a]], pos[t[(a + 1) % 3]]) for a in range(3)]
                if max(edges) > stretch_frac * height and len({dom[i] for i in t}) > 1:
                    found.append(("stretched", round(max(edges), 2), "part %d/%d triangle %s joints %s (model %.2f m)" % (
                        mi, pi, t, sorted({names[dom[i]] for i in t}), height)))
    return found


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--out")
    ap.add_argument("--stretch", type=float, default=0.35, help="triangle edge longer than this share of the model size")
    ap.add_argument("--far", type=float, default=0.6, help="metres: minimum distance for far_bound")
    a = ap.parse_args()
    lines, models = [], 0
    for root, _, files in os.walk(a.bundle):
        for f in sorted(files):
            if not f.endswith(".glb"):
                continue
            p = os.path.join(root, f)
            models += 1
            for kind, value, info in check_model(p, a.stretch, a.far):
                lines.append("%s\t%s\t%s\t%s" % (kind, value, os.path.relpath(p, a.bundle).replace(os.sep, "/"), info))
    summary = collections.Counter(l.split("\t")[0] for l in lines)
    lines.append("# %d models, findings: %s" % (models, dict(summary)))
    text = "\n".join(lines)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(text + "\n")
        print(lines[-1])
    else:
        print(text)


if __name__ == "__main__":
    main()
