"""List animation clips that end with a long, large move: the clip's last key interval is much longer than its usual
key spacing and a joint travels or turns a lot in it.

Written after the owner's retest (22 Dec 2026): the dead Wartoks in scene 1.1 rose 0.55 m at the end of "deathrear"
because the exporter closed the loop over the clip's last 0.5 s (the original track ended 0.5 s before the clip).
A real loop closes over one frame; a long closing interval with a big move is a pose that drifts back toward the
start of the clip while it should hold.

Universal: reads only the .glb files of a bundle (any glTF 2.0 with animations); no names, ids or times built in.
Usage:
  python pipeline/tools/scenecheck/cliptail.py --bundle <bundle dir> [--out <file>] [--ratio 3] [--move 0.1] [--turn 20]
Prints one line per clip found and a count; exit code 0 always (it is a report). Read-only.
"""
import argparse
import math
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from modelcheck import accessor, load_glb  # noqa: E402  (same folder; reads a .glb and one accessor)


def turn_deg(a, b):
    dot = abs(sum(x * y for x, y in zip(a, b)))
    return math.degrees(2 * math.acos(min(1.0, dot)))


def check(path, ratio, move, turn):
    g, blob = load_glb(path)
    if not g or not g.get("animations"):
        return []
    out = []
    for anim in g["animations"]:
        worst = None
        for ch in anim["channels"]:
            path_kind = ch["target"]["path"]
            if path_kind not in ("translation", "rotation"):
                continue
            s = anim["samplers"][ch["sampler"]]
            times = [t[0] for t in accessor(g, blob, s["input"])]
            if len(times) < 4:
                continue
            gaps = [b - a for a, b in zip(times, times[1:])]
            usual = statistics.median(gaps[:-1])
            last = gaps[-1]
            if usual <= 0 or last <= ratio * usual or last <= 0.07:
                continue
            vals = accessor(g, blob, s["output"])
            a, b = vals[-2], vals[-1]
            if path_kind == "translation":
                size, limit, unit = math.dist(a, b), move, "m"
            else:
                size, limit, unit = turn_deg(a, b), turn, "deg"
            if size > limit and (worst is None or size / limit > worst[0]):
                node = g["nodes"][ch["target"]["node"]].get("name", "?")
                worst = (size / limit, f"{node} {path_kind} {size:.2f} {unit} over the last {last:.2f} s (keys every {usual:.3f} s)")
        if worst:
            out.append(f"{os.path.basename(path)} | {anim.get('name', '?')} | {worst[1]}")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--bundle", required=True, help="bundle folder (its models/ are read)")
    ap.add_argument("--out", help="also write the report to this file")
    ap.add_argument("--ratio", type=float, default=3.0, help="last key interval must exceed this many usual intervals")
    ap.add_argument("--move", type=float, default=0.1, help="m a joint must travel in that interval to count")
    ap.add_argument("--turn", type=float, default=20.0, help="degrees a joint must turn in that interval to count")
    a = ap.parse_args()
    root = os.path.abspath(a.bundle)
    lines = []
    for d, _, files in os.walk(root):
        for f in sorted(files):
            if f.endswith(".glb"):
                lines += check(os.path.join(d, f), a.ratio, a.move, a.turn)
    lines.append(f"{len(lines)} clips end with a long, large move")
    text = "\n".join(lines)
    print(text)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as fh:
            fh.write(text + "\n")


if __name__ == "__main__":
    main()
