"""Level coverage audit: every object the original level places, by class type, and what the export made of it.

Owner's rule (22 Dec 2026): a playable level must hold everything the original level holds (sprites, scenes, scripts,
in the original's order), nothing added. This lists, for one level, every placed object with its class type (rfl id
and our name for it), and whether the export turned it into an entity, baked it into the world, or left it out, and
for the ones left out whether any other object links to it or it links to others (a script part).

Usage:
  python pipeline/tools/levelaudit.py --level ruined_village [--mdx <image>] [--work-dir pipeline/tmp/game]
      [--out pipeline/tmp/levelaudit_<level>.txt]
Reads the game image only; writes the report (and model scratch files under --scratch, default
pipeline/tmp/levelaudit_scratch). Exit code 0 always (it is a report).
"""
import argparse
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "exporter"), str(HERE.parent / "validator")]

import export_level as ex  # noqa: E402
import scene  # noqa: E402
import srsc  # noqa: E402
from cab_extract import GameFiles  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--level", required=True)
    ap.add_argument("--mdx", default=os.environ.get("DRAKAN_MDX", "Drakan/DRAKAN.mdx"))
    ap.add_argument("--work-dir", default="pipeline/tmp/game")
    ap.add_argument("--scratch", default="pipeline/tmp/levelaudit_scratch")
    ap.add_argument("--out")
    a = ap.parse_args()
    game = GameFiles(a.mdx, a.work_dir)
    e = ex.Exporter(game, a.level.replace("_", " "), Path(a.scratch))
    e.export_key_models()  # sets the rider offset build_entities reads
    ents = e.build_entities()
    by_id = {}
    for idx, eid in e.entity_ids.items():
        by_id[idx] = eid
    baked = set()
    for o, cls, fields, mdb, model in e.items:
        if model is None or cls.rfl not in ex.BAKED | {ex.MOVER, ex.LADDER} or e.is_breakable(cls, fields):
            continue
        if scene.is_machine(e, (o, cls, fields, mdb, model)):
            continue
        if not o.flags & srsc.OBJ_VISIBLE or model.skinned or cls.name.startswith(("Fire Fly Axis", "Bounding Box")):
            continue
        baked.add(o.index)
    rows, per = [], defaultdict(Counter)
    for o, cls, fields, mdb, model in e.items:
        kind = scene.KINDS.get(cls.rfl, "type_%02x" % cls.rfl)
        vis = bool(o.flags & srsc.OBJ_VISIBLE)
        if o.index in by_id:
            fate = "entity"
        elif o.index in baked:
            fate = "baked"
        else:
            fate = "left_out"
        script = bool(o.links or e.incoming[o.index])
        per[kind][fate] += 1
        per[kind]["visible" if vis else "hidden"] += 1
        if fate == "left_out":
            rows.append("%5d  %-20s %-34s %-7s links=%d in=%d model=%s" % (
                o.index, kind, cls.name[:34], "vis" if vis else "hidden", len(o.links), len(e.incoming[o.index]),
                "yes" if model else "no"))
    lines = ["# %s: %d objects" % (a.level, len(e.items)), "", "kind                 entity baked left_out visible hidden"]
    for kind in sorted(per):
        c = per[kind]
        lines.append("%-20s %6d %5d %8d %7d %6d" % (kind, c["entity"], c["baked"], c["left_out"], c["visible"], c["hidden"]))
    lines += ["", "# left out (index kind class visibility links incoming model)"] + rows
    text = "\n".join(lines)
    out = a.out or "pipeline/tmp/levelaudit_%s.txt" % a.level
    Path(out).write_text(text + "\n", encoding="utf-8")
    print("\n".join(lines[: 4 + len(per)]))
    print("left out: %d (full list in %s)" % (len(rows), out))


if __name__ == "__main__":
    main()
