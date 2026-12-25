"""The light of the level's layers, as the original computes it when a level starts.

Traced in the retail program (rules only, pipeline/ORIGINAL_ENGINE_NOTES.md "Light of the surfaces"):

- a layer's light points TOWARDS (cos h cos d, sin h, -sin d cos h), d = direction, h = height in radians (0x00421c30);
- every corner of a layer gets one colour: ambient + light * f, at most 1 per channel, with s = cos2 of the angle between
  the corner's normal and the light, f = 2 s - s s, 0 when the light is behind (0x0043da60). A ceiling's normals point
  down (0x0043dc90), so light from above leaves it at the ambient colour and light from below lights it;
- the corner's normal is the sum of the unnormalised normals of the triangles of its four cells; a cell's two corners on
  the diagonal get both of its triangles, the other two one each;
- corners of different layers at the same place, less than 4 wu apart in height, share the mean of their colours
  (0x0043f060, 0x0043edd0), so light flows from one layer into the next;
- objects take the light of the layer they stand on: ambient + light * cos (0x00443880).

Colours are in the original's own space (what the file says, times the texture); the engine converts them.
"""
import math
from collections import defaultdict

from srsc import LAYER_BETWEEN, LAYER_CEILING, LAYER_FLOOR

SEAM_LU = 4.0 / 2048
SHARE = 230  # the fourth byte: share of the directed light, 0..230; engines read 255 (no attribute) as "not lit here"
BELOW_LU = 0.25


def towards(layer):
    d, h = layer.light_dir, layer.light_asc
    return math.cos(h) * math.cos(d), math.sin(h), -math.sin(d) * math.cos(h)


def _corner_normals(layer):
    w = layer.width + 1
    out = [[0.0, 0.0, 0.0] for _ in layer.verts]
    v = layer.verts
    for i, cell in enumerate(layer.cells):
        row, col = divmod(i, layer.width)
        a = row * w + col
        b, c, d = a + 1, a + w, a + w + 1
        if cell.flip:
            one = (-(v[d] - v[c]), 1.0, -(v[c] - v[a]))   # triangle a c d
            two = (-(v[b] - v[a]), 1.0, -(v[d] - v[b]))   # triangle a d b
            parts = ((a, 3), (b, 2), (c, 1), (d, 3))
        else:
            one = (-(v[b] - v[a]), 1.0, -(v[c] - v[a]))   # triangle a b c
            two = (-(v[d] - v[c]), 1.0, -(v[d] - v[b]))   # triangle b c d
            parts = ((a, 1), (b, 3), (c, 3), (d, 2))
        for at, which in parts:
            for bit, n in ((1, one), (2, two)):
                if which & bit:
                    for k in range(3):
                        out[at][k] += n[k]
    if layer.kind == LAYER_CEILING:
        out = [[-x for x in n] for n in out]
    return out


def shade(normal, to, light, ambient, squared):
    """-> (r, g, b, share of the directed part), 0..1"""
    dot = sum(a * b for a, b in zip(normal, to))
    f = 0.0
    if dot > 0:
        s = dot * dot / (sum(a * a for a in normal) or 1.0)
        f = 2 * s - s * s if squared else math.sqrt(s)
    rgb = [min(1.0, am + li * f) for am, li in zip(ambient, light)]
    whole = sum(rgb)
    return (*rgb, max(0.0, min(1.0, 1 - sum(ambient) / whole)) if whole > 0 else 0.0)


def packed(c):
    return (*(int(round(255 * x)) for x in c[:3]), int(round(SHARE * c[3])))


class LayerLights:
    def __init__(self, layers):
        self.layers = layers
        self.corners = {}  # layer id -> [packed colour per corner]
        raw, places = [], defaultdict(list)
        for n, layer in enumerate(layers):
            to = towards(layer)
            light, ambient = ([x / 255 for x in part[:3]] for part in (layer.light, layer.ambient))
            colours = [shade(nrm, to, light, ambient, True) for nrm in _corner_normals(layer)]
            raw.append(colours)
            w = layer.width + 1
            for i, y in enumerate(layer.verts):
                if not layer.vflags[i] & 1:
                    places[(layer.x + i % w, layer.z + i // w)].append((y, n, i))
        for there in places.values():
            if len(there) < 2:
                continue
            there.sort()
            group = [there[0]]
            for item in there[1:] + [None]:
                if item and item[0] - group[0][0] < SEAM_LU:
                    group.append(item)
                    continue
                for bit in (0, 2):
                    same = [g for g in group if layers[g[1]].flags & 2 == bit]
                    if len(same) > 1:
                        mean = tuple(sum(raw[n][i][k] for _, n, i in same) / len(same) for k in range(4))
                        for _, n, i in same:
                            raw[n][i] = mean
                group = [item]
        for layer, colours in zip(layers, raw):
            self.corners[layer.id] = [packed(c) for c in colours]
        self.columns = defaultdict(list)
        for layer in layers:
            if layer.kind == LAYER_FLOOR:
                for i, cell in enumerate(layer.cells):
                    if cell.left[0] != 0xFFFF or cell.right[0] != 0xFFFF:
                        row, col = divmod(i, layer.width)
                        self.columns[(layer.x + col, layer.z + row)].append((layer, col, row))

    def layer_at(self, x, y, z):
        """The floor layer under a point (LU), else the lowest one above it, else None."""
        under = above = None
        for layer, col, row in self.columns.get((math.floor(x), math.floor(z)), ()):
            w = layer.width + 1
            i = row * w + col
            fx, fz = x - math.floor(x), z - math.floor(z)
            v = layer.verts
            h = (v[i] * (1 - fx) + v[i + 1] * fx) * (1 - fz) + (v[i + w] * (1 - fx) + v[i + w + 1] * fx) * fz
            if h <= y + BELOW_LU:
                if under is None or h > under[0]:
                    under = (h, layer)
            elif above is None or h < above[0]:
                above = (h, layer)
        best = under or above
        return best[1] if best else None

    def of_object(self, pos):
        """-> function(normal) -> packed colour for an object that stands there, or None off the map."""
        layer = self.layer_at(*pos)
        if layer is None:
            return None
        to, cache = towards(layer), {}
        light, ambient = ([x / 255 for x in part[:3]] for part in (layer.light, layer.ambient))

        def lit(normal):
            key = tuple(round(n, 2) for n in normal)
            if key not in cache:
                cache[key] = packed(shade(key, to, light, ambient, False))
            return cache[key]
        return lit
