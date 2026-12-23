#!/usr/bin/env python3
"""Decode the collision bounds of static models (.mod record 0x0207) and check the reading over every model.

    python pipeline/tools/re/model_bounds.py --game-dir pipeline/tmp/game
    python pipeline/tools/re/model_bounds.py --game-dir pipeline/tmp/game --find stair

Record 0x0207, little endian, lengths in LU (pipeline/FORMAT_NOTES.md section 5):
    f32[4]  bounding sphere (centre, radius)
    f32[12] outer box (one corner, then three edge vectors)
    u16     n bounds; the record ends here when n = 0
    u16     type: 0 = spheres, 1 = boxes with polygon lists
    n x     u16 first child, u16 next sibling (0 = none): the bounds form a tree, root = 0
    n x     type 0: f32[4] centre, radius
            type 1: f32[12] corner + three edge vectors; u16 k; k x u16 polygon number (record 0x0204)
"""
import argparse
import collections
import re
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "exporter"))
import srsc  # noqa: E402


def parse_bounds(data):
    """-> (type or None, tree, bounds). A bound is a tuple of 4 floats, or (12 floats, polygon numbers)."""
    n, = struct.unpack_from("<H", data, 64)
    if n == 0:
        if len(data) != 66:
            raise ValueError("data after an empty list")
        return None, [], []
    kind, = struct.unpack_from("<H", data, 66)
    tree = [struct.unpack_from("<2H", data, 68 + 4 * i) for i in range(n)]
    p, bounds = 68 + 4 * n, []
    for _ in range(n):
        if kind == 0:
            bounds.append(struct.unpack_from("<4f", data, p))
            p += 16
        elif kind == 1:
            box = struct.unpack_from("<12f", data, p)
            k, = struct.unpack_from("<H", data, p + 48)
            bounds.append((box, struct.unpack_from("<%dH" % k, data, p + 50)))
            p += 50 + 2 * k
        else:
            raise ValueError("type %d" % kind)
    if p != len(data):
        raise ValueError("%d of %d bytes read" % (p, len(data)))
    return kind, tree, bounds


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--game-dir", required=True, help="folder with the extracted retail files")
    ap.add_argument("--find", help="also list the models whose name matches this regular expression")
    a = ap.parse_args()
    total, bad = collections.Counter(), []
    for path in sorted(Path(a.game_dir).rglob("*.mod")):
        archive = srsc.Srsc(path.read_bytes())
        for e in archive.of_type(0x0207):
            name = archive.record(0x0200, e.id).text()
            polygons = archive.record(0x0204, e.id).one("H")
            try:
                kind, tree, bounds = parse_bounds(archive.data[e.offset:e.offset + e.size])
                if kind == 1 and any(i >= polygons for _, ids in bounds for i in ids):
                    raise ValueError("polygon number out of range")
            except (ValueError, struct.error) as err:
                bad.append("%s %d %s: %s" % (path.stem, e.id, name, err))
                continue
            label = {None: "outer bounds only", 0: "sphere tree", 1: "box tree with polygons"}[kind]
            total[label] += 1
            if a.find and re.search(a.find, name, re.I):
                listed = len({i for _, ids in bounds for i in ids}) if kind == 1 else 0
                print("%-22s %5d  %-34s %s, %d bounds, %d of %d polygons listed"
                      % (path.stem, e.id, name, label, len(bounds), listed, polygons))
    print("%d models: %s; %d not readable" % (sum(total.values()) + len(bad), dict(total), len(bad)))
    print("\n".join(bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
