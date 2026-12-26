"""Derive water volumes from level layers, by the original game's own rule.

The original (dragon.rfl, Rynn's update around 0x10054fcb) asks the level for the nearest layer above a point that
is not a ceiling and not a hole (layer finder 0x10002680, mode 0x23); the point is in water when that layer is a
"between" layer (kind 2), and the water height is that layer's height at the point (0x100021d0). The same with
mode 0x21 finds water below. So, per terrain column:

- water exists only under a between layer of that column, never spread sideways into neighbouring columns;
- it reaches down to the nearest non-ceiling layer below the surface (a floor, or another between layer); a floor in
  between makes everything under it dry, a ceiling in between does not;
- the surface is the layer's real height at the point: per-cell triangles, sloped cells included (no waterfall filter).

The terrain atmosphere byte (first byte of each vertex: "Water, Still", currents, "Shallow Water", "Underwater 1"..)
is not read by that test; it drives currents and water effects. Water carried by objects (property 0xd at 0x100540e5)
is not derived here (open).

Flat full cells with the same surface and bottom merge greedily into boxes; every other water cell keeps its own
volume with its four corner heights, its diagonal and which of its two triangles exist.
"""
from collections import defaultdict

from srsc import LAYER_BETWEEN, LAYER_CEILING

UNSEEN = 0xFFFE     # texture reference of a cell that is never drawn (Rift World, Volcano: over the rifts); the mark "unseen": no look of water
FLAT_LU = 0.001     # a cell whose corners differ by more is sloped and keeps its own volume
MARGIN = 0.05


def is_hole(ref):
    return ref[0] == 0xFFFF


def cell_heights(layer, col, row):
    """-> heights at corners a (x0 z0), b (x1 z0), c (x0 z1), d (x1 z1), in LU"""
    w = layer.width + 1
    i = row * w + col
    return layer.verts[i], layer.verts[i + 1], layer.verts[i + w], layer.verts[i + w + 1]


def water_volumes(layers):
    """-> ([{"box": (x0, y0, z0, x1, surface, z1), "corners": (a, b, c, d) | None, "flip": int, "mask": int}] in LU,
    stats). corners/flip/mask are set for sloped or half-hole cells only; mask bit 1 = triangle "left", 2 = "right";
    flip 1 = diagonal a-d (triangles a c d / a d b), 0 = diagonal b-c (a c b / b c d), as the terrain mesh."""
    cols = defaultdict(list)  # (x, z) -> [(kind, avg, corners, flip, mask)]
    lowest, unseen = 0.0, set()
    for layer in layers:
        for i, cell in enumerate(layer.cells):
            mask = (0 if is_hole(cell.left) else 1) | (0 if is_hole(cell.right) else 2)
            if not mask:
                continue
            row, col = divmod(i, layer.width)
            h = cell_heights(layer, col, row)
            lowest = min(lowest, min(h))
            cols[(layer.x + col, layer.z + row)].append((layer.kind, sum(h) / 4, h, cell.flip, mask))
            if layer.kind == LAYER_BETWEEN and UNSEEN in (cell.left[0], cell.right[0]):
                unseen.add((layer.x + col, layer.z + row, h))

    flat, single, sloped = defaultdict(dict), [], 0  # flat[surface][cell] = bottom
    below_bottom = {}  # (cell, surface) -> True when the column has layers under the water's bottom
    for key, entries in cols.items():
        for kind, s, h, flip, mask in entries:
            if kind != LAYER_BETWEEN:
                continue
            hidden = (*key, h) in unseen
            if hidden and any(k not in (LAYER_BETWEEN, LAYER_CEILING) and max(abs(p - q) for p, q in zip(h, o)) <= MARGIN for k, _, o, _, _ in entries):
                continue  # an undrawn copy of the floor at the same height: no depth, and what lies under that floor is dry
            under = [a for k, a, _, _, _ in entries if k != LAYER_CEILING and a < s - MARGIN]
            bottom = max(under) if under else lowest - 1.0
            if max(h) - min(h) <= FLAT_LU and mask == 3:
                flat[round(s, 3), hidden][key] = bottom
                below_bottom[key, round(s, 3), hidden] = any(a < bottom - MARGIN for _, a, _, _, _ in entries)
            else:
                sloped += 1
                single.append({"box": (key[0], bottom - MARGIN, key[1], key[0] + 1, max(h), key[1] + 1),
                               "corners": tuple(h), "flip": int(bool(flip)), "mask": mask, "unseen": hidden})

    boxes = []
    for (s, hidden), cells in flat.items():
        todo = set(cells)

        def fits(key, low):
            """Cell can join a box with this bottom without wetting anything dry: same bottom, or nothing under it."""
            if key not in todo:
                return False
            return abs(cells[key] - low) <= MARGIN or (cells[key] > low and not below_bottom[key, s, hidden])

        while todo:
            x0, z0 = min(todo, key=lambda k: (k[1], k[0]))
            x1, z1, bottom = x0, z0, cells[(x0, z0)]
            grew = True
            while grew:
                grew = False
                for strip, nx, nz in (([(x1 + 1, z) for z in range(z0, z1 + 1)], x1 + 1, z1),
                                      ([(x, z1 + 1) for x in range(x0, x1 + 1)], x1, z1 + 1)):
                    if not all(k in todo for k in strip):
                        continue
                    low = min([bottom] + [cells[k] for k in strip])
                    area = [(x, z) for x in range(x0, nx + 1) for z in range(z0, nz + 1)]
                    if all(fits(k, low) for k in area):
                        x1, z1, bottom, grew = nx, nz, low, True
                        break
            todo -= {(x, z) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1)}
            boxes.append({"box": (x0, bottom - MARGIN, z0, x1 + 1, s, z1 + 1), "corners": None, "flip": 0, "mask": 3, "unseen": hidden})
    return boxes + single, {"water_cells": sum(len(c) for c in flat.values()) + sloped, "sloped_cells": sloped}
