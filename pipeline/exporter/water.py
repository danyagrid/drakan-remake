"""Derive axis-aligned water volumes from level layers.

Water is stored as a heightfield layer; what lies under it is described by the floor and ceiling layers.
A flood fill marks every space that is open to a water surface, including submerged tunnels that have a
ceiling below the surface (only in columns that have a water layer at that level), then cells are merged greedily into few boxes. A box never reaches into a dry
cave: such cells are left to a separate box.
"""
import math
from collections import defaultdict, deque

from srsc import LAYER_BETWEEN, LAYER_CEILING

FLAT_LU = 0.15      # cells with a larger height difference are waterfalls, not swimmable
NO_FLOOR_DEPTH = 2.0
MARGIN = 0.05


def is_hole(ref):
    return ref[0] == 0xFFFF


def cell_heights(layer, col, row):
    w = layer.width + 1
    i = row * w + col
    return layer.verts[i], layer.verts[i + 1], layer.verts[i + w], layer.verts[i + w + 1]


def water_volumes(layers):
    """-> ([(x0, y0, z0, x1, surface, z1)] in LU, stats)"""
    surfaces, floors, ceilings = defaultdict(list), defaultdict(list), defaultdict(list)
    steep = 0
    for layer in layers:
        for i, cell in enumerate(layer.cells):
            if is_hole(cell.left) and is_hole(cell.right):
                continue
            row, col = divmod(i, layer.width)
            key, h = (layer.x + col, layer.z + row), cell_heights(layer, col, row)
            if layer.kind == LAYER_BETWEEN:
                if max(h) - min(h) > FLAT_LU:
                    steep += 1
                else:
                    surfaces[key].append(round(sum(h) / 4, 2))
            else:
                (ceilings if layer.kind == LAYER_CEILING else floors)[key].append(sum(h) / 4)

    spaces = {}
    for key, fl in floors.items():
        fl, out = sorted(set(fl)), []
        for i, f in enumerate(fl):
            above = [c for c in ceilings.get(key, ()) if c > f + MARGIN] + fl[i + 1:i + 2]
            out.append((f, min(above) if above else math.inf))
        spaces[key] = out

    flooded, queue, tunnel = defaultdict(dict), deque(), 0  # flooded[level][cell] = bottom
    wet = set()
    for key, levels in surfaces.items():
        for s in levels:
            under = [i for i, (f, _) in enumerate(spaces.get(key, ())) if f < s]
            flooded[s][key] = spaces[key][under[-1]][0] if under else s - NO_FLOOR_DEPTH
            if under:
                queue.append((s, key, under[-1]))
                wet.add((key, under[-1]))
    while queue:
        s, key, i = queue.popleft()
        f, c = spaces[key][i]
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            k2 = (key[0] + dx, key[1] + dz)
            for j, (f2, c2) in enumerate(spaces.get(k2, ())):
                # Only into a column that has a water surface at this level itself: a cave under the water's height
                # with no water layer above it is dry in the game (the Ruined Village temple corridor at y 15 m).
                if (k2, j) in wet or s not in surfaces.get(k2, ()) or c2 >= s or max(f, f2) >= min(c, c2):
                    continue
                wet.add((k2, j))
                tunnel += 1
                flooded[s][k2] = min(f2, flooded[s].get(k2, f2))
                queue.append((s, k2, j))

    boxes = []
    for s, cells in flooded.items():
        todo = set(cells)

        def clear(key, bottom):
            """Cell can be inside a box at this level without wetting a dry space."""
            if any(abs(o - s) > MARGIN for o in surfaces.get(key, ())):
                return False
            return not any((key, i) not in wet and f < s - MARGIN and c > bottom
                           for i, (f, c) in enumerate(spaces.get(key, ())))

        while todo:
            x0, z0 = min(todo, key=lambda k: (k[1], k[0]))
            x1, z1, bottom = x0, z0, cells[(x0, z0)]
            grew = True
            while grew:
                grew = False
                for strip, nx, nz in (([(x1 + 1, z) for z in range(z0, z1 + 1)], x1 + 1, z1),
                                      ([(x, z1 + 1) for x in range(x0, x1 + 1)], x1, z1 + 1)):
                    if not any(k in todo for k in strip):
                        continue
                    low = min([bottom] + [cells[k] for k in strip if k in cells])
                    area = [(x, z) for x in range(x0, nx + 1) for z in range(z0, nz + 1)]
                    if all(clear(k, low) for k in area):
                        x1, z1, bottom, grew = nx, nz, low, True
                        break
            todo -= {(x, z) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1)}
            boxes.append((x0, bottom - MARGIN, z0, x1 + 1, s, z1 + 1))
    return boxes, {"water_cells": len(surfaces), "waterfall_cells": steep, "tunnel_cells": tunnel}
