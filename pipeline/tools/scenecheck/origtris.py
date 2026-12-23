"""Original level objects' triangles near a point, placed in metres, for the in-page geometry parity check
(scenecheck/geoparity.js, testing guide 19vv). Detectors, zones, lights, hidden objects and "Bounding Box" walls
are left out: the original never draws them.

    python pipeline/tools/scenecheck/origtris.py --level "ruined village" --at 545 33 299 --radius 40 \
        --mdx Drakan/DRAKAN.mdx --work-dir pipeline/tmp/game --out pipeline/tmp/w27/zz_origtris_temple.json
"""
import argparse, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "exporter"))
from cab_extract import GameFiles  # noqa: E402
import export_level as X, srsc  # noqa: E402

NEVER_DRAWN = {6, 61, 116, 129, 131, 132}  # sound detector, detectors, EAX, music, ambience, static light
HELPER_MODELS = {"Bounding Vertices", "Trigger Detector", "Sound Detector", "EAX Detector", "Light Source"}

ap = argparse.ArgumentParser()
ap.add_argument("--level", required=True)
ap.add_argument("--at", nargs=3, type=float, required=True, metavar=("X", "Y", "Z"))
ap.add_argument("--radius", type=float, default=40)
ap.add_argument("--mdx", default=os.environ.get("DRAKAN_MDX", "Drakan/DRAKAN.mdx"))
ap.add_argument("--work-dir", default="pipeline/tmp/game")
ap.add_argument("--out", required=True)
a = ap.parse_args()
ex = X.Exporter(GameFiles(a.mdx, a.work_dir), a.level, os.path.join(a.work_dir, "origtris_scratch"))
objs = []
for o, cls, f, mdb, model in ex.items:
    if model is None or not model.polys or model.skinned or cls.rfl in NEVER_DRAWN:
        continue
    if not o.flags & srsc.OBJ_VISIBLE or "bounding box" in cls.name.lower():
        continue
    if model.name in HELPER_MODELS:  # editor volumes with a fully transparent texture ("Kill Box" uses one too)
        continue
    place, _, flip = ex.placement(o)
    pts = [place(v) for v in model.verts]
    if min(math.dist(p, a.at) for p in pts) > a.radius:
        continue
    pieces = [(mdb, model)] + ex.break_pieces.get((mdb.path, model.id), [])
    tris, double = [], []
    for _, mdl in pieces:
        pp = [place(v) for v in mdl.verts]
        for poly in mdl.polys:
            ids = [v[0] for v in poly.verts]
            out = double if poly.flags & srsc.POLY_DOUBLE else tris
            for k in range(1, len(ids) - 1):
                # The same winding as the exporter's add_model: front face counter-clockwise, as three.js draws it.
                for i in ((ids[0], ids[k], ids[k + 1]) if flip else (ids[0], ids[k + 1], ids[k])):
                    out.extend(round(c, 3) for c in pp[i])
    objs.append({"index": o.index, "name": cls.name, "rfl": cls.rfl, "tris": tris, "double": double})
with open(a.out, "w") as fh:
    json.dump(objs, fh)
print(len(objs), "objects", sum(len(o["tris"]) // 9 for o in objs), "triangles ->", a.out)
