"""Clean-room readers for the Riot Engine SRSC container and the record types the exporter needs.

Written from format descriptions only. All multi-byte values are little-endian. Coordinates are
returned in LU (length units); level data stored in world units is divided by 2048 here.
"""
import io
import struct
import wave
import zlib
from collections import namedtuple

WU_PER_LU = 2048.0

Entry = namedtuple("Entry", "type id group offset size")
Poly = namedtuple("Poly", "flags texture verts")  # verts: [(vertex index, u, v)]
Layer = namedtuple("Layer", "id name kind width height x z y flags light_dir light_asc light ambient verts cells atmos vflags")
Cell = namedtuple("Cell", "flip left right uv")  # uv: {corner: (u, v)}, corners a b / c d
LevelObject = namedtuple("LevelObject", "index id cls pos flags links rot scale fields")
ClassDef = namedtuple("ClassDef", "id name model rfl fields")
Model = namedtuple("Model", "id name shading verts polys textures skinned")
Texture = namedtuple("Texture", "id width height rgba has_alpha")
Sound = namedtuple("Sound", "id name channels bits rate volume pcm dropoff priority")

LAYER_FLOOR, LAYER_CEILING, LAYER_BETWEEN = 0, 1, 2
OBJ_VISIBLE, OBJ_SCALED = 0x001, 0x100
TEX_NEXT_FRAME, NO_KEY = 0x20, 0xFFFFFFFF
POLY_DOUBLE, POLY_CAP = 0x02, 0x40  # cap: wound surface shown after a limb is severed


class Reader:
    def __init__(self, data, pos=0):
        self.d, self.p = data, pos

    def get(self, fmt):
        v = struct.unpack_from("<" + fmt, self.d, self.p)
        self.p += struct.calcsize("<" + fmt)
        return v

    def one(self, fmt):
        return self.get(fmt)[0]

    def raw(self, n):
        self.p += n
        return self.d[self.p - n:self.p]

    def text(self):
        return self.raw(self.one("H")).split(b"\0")[0].decode("latin-1")


class Srsc:
    """SRSC container: a directory of typed records."""

    def __init__(self, data):
        if data[:4] != b"SRSC":
            raise ValueError("bad SRSC magic")
        _, directory, count = struct.unpack_from("<HIH", data, 4)
        self.data = data
        self.entries = [Entry(*struct.unpack_from("<HHHII", data, directory + 14 * i)) for i in range(count)]
        self.index = {}
        for e in self.entries:
            self.index.setdefault((e.type, e.id), e)

    def of_type(self, t):
        return [e for e in self.entries if e.type == t]

    def record(self, t, rid):
        e = self.index.get((t, rid))
        return self.body(e) if e else None

    def body(self, e):
        return Reader(self.data[e.offset:e.offset + e.size])


# --- fields -----------------------------------------------------------------------------------

REF_KINDS = {0x03: "class", 0x04: "model", 0x05: "sound", 0x09: "clip", 0x0B: "sequence", 0x0E: "texture"}


class Ref(tuple):
    """(record id, database index) that knows what it points at. It equals a plain tuple."""
    kind = None


class Color(int):
    """0xAARRGGBB"""


def _ref(pair, base):
    r = Ref(pair)
    r.kind = REF_KINDS[base]
    return r


def _decode_fields(data, defs):
    """defs: [(dword slot, type, name)] or [(dword slot, type, name, class field index)] -> {name: value}. Arrays decode
    to lists of raw dwords. The Switch class has two fields called "Switch Type": index 0 (used once or again and again)
    is kept as "Switch Use", index 10 (turned, slid or cranked) keeps the name. The mages' class has two spells with the
    same three field names: the first spell's are kept as "Missile 1", "Summon 1" and "Summon Snd 1"."""
    out = {}
    for slot, ftype, name, *index in defs:
        if name == "Switch Type" and (index or [slot])[0] == 0:
            name = "Switch Use"
        if name in ("Missile", "Summon", "Summon Snd") and name in out:
            out[name + " 1"] = out[name]
        base, raw = ftype & 0xFF, data[4 * slot:4 * slot + 4]
        if len(raw) < 4:
            continue
        if ftype & 0x1000 or base == 0x0A:
            off, n = struct.unpack("<HH", raw)
            blob = data[4 * off:4 * (off + n)]
            if base == 0x0A:
                out[name] = blob.split(b"\0")[0].decode("latin-1")
            elif base == 0x02:
                out[name] = list(struct.unpack("<%df" % (len(blob) // 4), blob))
            elif base in (0x03, 0x04, 0x05, 0x09, 0x0B, 0x0E):
                out[name] = [_ref(struct.unpack_from("<HH", blob, i), base) for i in range(0, len(blob) - 3, 4)]
            else:
                out[name] = list(struct.unpack("<%di" % (len(blob) // 4), blob))
        elif base == 0x02:
            out[name], = struct.unpack("<f", raw)
        elif base in (0x03, 0x04, 0x05, 0x09, 0x0B, 0x0E):
            out[name] = _ref(struct.unpack("<HH", raw), base)  # (record id, database index)
        elif base == 0x0F:
            out[name] = Color(struct.unpack("<I", raw)[0])
        else:
            out[name], = struct.unpack("<i", raw)
    return out


def parse_classes(srsc):
    out = {}
    for e in srsc.of_type(0x0102):
        r = srsc.body(e)
        name = r.text()
        _, mid, mdb, rfl, _ = r.get("5H")
        n_fields, n_dwords = r.get("II")
        data = r.raw(4 * n_dwords)
        defs = [(i, r.one("I"), r.text()) for i in range(n_fields)]
        out[e.id] = ClassDef(e.id, name, (mid, mdb), rfl, _decode_fields(data, defs))
    return out


# --- level ------------------------------------------------------------------------------------

def parse_level(srsc):
    """-> (level name, {db index: relative path}, [Layer], [LevelObject])"""
    r = srsc.body(srsc.of_type(0x0000)[0])
    name = r.text().split(">")[-1]
    _, _, n = r.get("III")
    deps = {}
    for _ in range(n):
        index, _ = r.get("HH")
        deps[index] = r.text().replace("\\", "/")
    return name, deps, _parse_layers(srsc.body(srsc.of_type(0x0001)[0])), _parse_objects(srsc)


def _parse_layers(r):
    heads = []
    for _ in range(r.one("I")):
        lid, w, h, kind, ox, oz, y = r.get("IIIIIIf")
        name = r.text()
        flags, direction, ascension = r.get("Iff")
        light, ambient = r.raw(4)[2::-1], r.raw(4)[2::-1]  # stored as B, G, R, 0
        _, n_vis = r.get("II")
        r.raw(4 * n_vis)
        heads.append((lid, name, kind, w, h, ox, oz, y, flags, direction, ascension, tuple(light), tuple(ambient)))
    r.one("I")
    layers = []
    for head in heads:
        blob = zlib.decompress(r.raw(r.one("I")))
        w, h, y = head[3], head[4], head[7]
        n = (w + 1) * (h + 1)
        verts = [(y + (v - 0x8000) * 2) / WU_PER_LU for _, _, v in struct.iter_unpack("<BBH", blob[:4 * n])]
        atmos = blob[0:4 * n:4]  # per vertex: the atmosphere byte ("Normal", "Water, Still", "Water, Slow N", ...)
        vflags = blob[1:4 * n:4]  # bit 0: this corner does not share its light with the next layer
        cells = []
        for c in struct.iter_unpack("<H4H8H", blob[4 * n:4 * n + 26 * w * h]):
            uc, ud, ub, ua, vc, vd, vb, va = (x / 65535.0 for x in c[5:])
            cells.append(Cell(c[0] & 1, (c[1], c[2]), (c[3], c[4]),
                              {"a": (ua, va), "b": (ub, vb), "c": (uc, vc), "d": (ud, vd)}))
        lid, name, kind, w, h, ox, oz, y, flags, direction, ascension, light, ambient = head
        layers.append(Layer(lid, name, kind, w, h, ox, oz, y / WU_PER_LU, flags,
                            direction, ascension, light, ambient, verts, cells, atmos, vflags))
    return layers


def _parse_objects(srsc):
    entries = srsc.of_type(0x0020)
    if not entries:
        return []
    r, out = srsc.body(entries[0]), []
    for i in range(r.one("H")):
        oid, cid, cdb, _ = r.get("IHHI")
        pos = tuple(v / WU_PER_LU for v in r.get("3f"))
        flags, _, n_links = r.get("IHH")
        links = r.get("%dH" % n_links)
        rot = r.get("3H")
        scale = r.get("3f") if flags & OBJ_SCALED else (1.0, 1.0, 1.0)
        n_dwords, n_fields = r.get("II")
        data = r.raw(4 * n_dwords)
        index = r.get("%dH" % n_fields)  # class field indices; names below identify the fields as well
        defs = [(k, r.one("I"), r.text(), index[k]) for k in range(n_fields)]
        out.append(LevelObject(i, oid, (cid, cdb), pos, flags, links, rot, scale, _decode_fields(data, defs)))
    if r.p != len(r.d):
        raise ValueError("object record not fully consumed (%d of %d bytes)" % (r.p, len(r.d)))
    return out


# --- models -----------------------------------------------------------------------------------

def parse_model(srsc, mid):
    """Highest-detail LOD in bind pose, with bounding-only vertices dropped."""
    head = srsc.record(0x0200, mid)
    if head is None:
        return None
    name, shading = head.text(), head.one("I")
    r = srsc.record(0x0203, mid)
    verts = [r.get("3f") for _ in range(r.one("H"))]
    r = srsc.record(0x0204, mid)
    polys = []
    for _ in range(r.one("H")):
        flags, n, tex = r.get("3H")
        polys.append(Poly(flags, tex, [r.get("Hff") for _ in range(n)]))
    r = srsc.record(0x0206, mid)
    textures = [r.get("HH") for _ in range(r.one("I"))] if r else []
    skin = srsc.record(0x0208, mid)
    if skin:
        first_v, n_v, first_p, last_p = _first_lod(skin, len(polys))
        verts = verts[first_v:first_v + n_v]
        polys = [p for p in polys[first_p:last_p] if not p.flags & POLY_CAP]
    polys = [p for p in polys if all(v[0] < len(verts) for v in p.verts)]
    return Model(mid, name, shading, verts, polys, textures, skin is not None)


def _first_lod(r, n_polys):
    """Vertex and polygon range of LOD 0. Severable limbs are stored after the listed polygons, before LOD 1."""
    r.raw(16 + 48)  # bounding sphere + oriented box
    n_lods = r.one("H")
    for _ in range(n_lods - 1):
        r.text()
    r.raw(36 * r.one("H"))  # scene nodes
    for _ in range(r.one("H")):  # joints
        r.raw(48 + 12)
        for _ in range(n_lods):
            r.raw(8 * r.one("H"))
    lods = [[r.get("f6I") for _ in range(r.one("H"))] for _ in range(n_lods)]
    first = lods[0][0]
    later = [m[5] for lod in lods[1:] for m in lod if m[5] > first[5]]
    return first[3], max(m[3] + m[4] for m in lods[0]) - first[3], first[5], min(later or [n_polys])


# --- textures ---------------------------------------------------------------------------------

def parse_palette(srsc):
    e = srsc.of_type(0x0030)
    if not e:
        return None
    r = srsc.body(e[0])
    return [r.raw(4)[:3] for _ in range(r.one("H"))]


def parse_texture(srsc, tid, palette=None):
    """-> (Texture, colour key, flags) or None. Pixels are top-down RGBA8.

    The key is 0xRRGGBB, or NO_KEY. Keyed pixels become transparent in 8 and 24 bit textures; on
    16 bit textures the key is ignored.
    """
    r = srsc.record(0x0040, tid)
    if r is None:
        return None
    width, height, pitch, bpp, abpp, key = r.get("IIIHII")
    r.raw(12)  # mip map, alternate and bump map references
    _, flags, _ = r.get("BBH")
    r.raw(4)  # material reference
    _, level, size = r.get("III")
    blob = r.raw(size)
    if level:
        blob = zlib.decompress(blob)
    step = bpp // 8
    pitch = pitch if pitch >= width * step else width * step
    if pitch * height > len(blob):
        pitch = width * step
    alpha_inside = bool(flags & 2)
    key_rgb = None if key == NO_KEY else bytes((key >> 16 & 255, key >> 8 & 255, key & 255))
    if bpp == 16:
        lut = _lut16(abpp if alpha_inside else 0)
    elif bpp == 8:
        pal = palette or [bytes((i, i, i)) for i in range(256)]
        lut = [bytes(c) + (b"\0" if bytes(c) == key_rgb else b"\xff") for c in pal] + [b"\0\0\0\xff"] * (256 - len(pal))
    rows = []
    for y in range(height - 1, -1, -1):  # stored bottom-up
        row = blob[y * pitch:y * pitch + width * step]
        if bpp == 16:
            rows.append(b"".join([lut[v] for v in struct.unpack("<%dH" % (len(row) // 2), row)]))
        elif bpp == 8:
            rows.append(b"".join([lut[v] for v in row]))
        else:
            px = bytearray(b"\xff" * (4 * width))
            for c in range(3):
                px[c::4] = row[(2 - c if bpp == 32 else c)::step]  # 24 bit: R, G, B; 32 bit: B, G, R, A
            if bpp == 32 and abpp == 8:
                px[3::4] = row[3::4]
            elif bpp == 24 and key_rgb:
                for i in range(0, len(px), 4):
                    if px[i:i + 3] == key_rgb:
                        px[i + 3] = 0
            rows.append(bytes(px))
    rgba = b"".join(rows)
    return Texture(tid, width, height, rgba, min(rgba[3::4], default=255) < 255), key, flags


def texture_material(srsc, tid):
    """-> reference to the material class of a texture (footsteps, weapon hits, kill floors), or None."""
    r = srsc.record(0x0040, tid)
    if r is None:
        return None
    r.get("IIIHII")
    r.raw(12)
    r.get("BBH")
    ref = r.get("HH")
    return None if ref == (0, 0) else ref


def texture_frames(srsc, tid):
    """-> ([texture ids], frames per second). Follow-up frames have consecutive ids and the next-frame flag."""
    r = srsc.record(0x0040, tid)
    if r is None:
        return [], 0
    fps, flags = r.d[34], r.d[35]
    ids = [tid]
    while not flags & TEX_NEXT_FRAME:
        r = srsc.record(0x0040, ids[-1] + 1)
        if r is None or not r.d[35] & TEX_NEXT_FRAME:
            break
        ids.append(ids[-1] + 1)
    return ids, fps


def _lut16(abpp, _cache={}):
    if abpp not in _cache:
        out = []
        for v in range(65536):
            if abpp == 1:
                r, g, b, a = (v >> 10 & 31) * 255 // 31, (v >> 5 & 31) * 255 // 31, (v & 31) * 255 // 31, (v >> 15) * 255
            elif abpp == 4:
                r, g, b, a = (v >> 8 & 15) * 17, (v >> 4 & 15) * 17, (v & 15) * 17, (v >> 12) * 17
            elif abpp == 8:
                r, g, b, a = (v >> 5 & 7) * 255 // 7, (v >> 2 & 7) * 255 // 7, (v & 3) * 85, v >> 8
            else:
                r, g, b, a = (v >> 11) * 255 // 31, (v >> 5 & 63) * 255 // 63, (v & 31) * 255 // 31, 255
            out.append(bytes((r, g, b, a)))
        _cache[abpp] = out
    return _cache[abpp]


def encode_png(width, height, rgba, alpha=True):
    def chunk(tag, body):
        return struct.pack(">I", len(body)) + tag + body + struct.pack(">I", zlib.crc32(tag + body))

    if alpha:
        pixels, n = rgba, 4
    else:
        rgb = bytearray(3 * width * height)
        for c in range(3):
            rgb[c::3] = rgba[c::4]
        pixels, n = bytes(rgb), 3
    raw = b"".join(b"\0" + pixels[y * width * n:(y + 1) * width * n] for y in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6 if alpha else 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


# --- sounds -----------------------------------------------------------------------------------

def sound_names(srsc):
    return {e.id: srsc.body(e).text() for e in srsc.of_type(0x0302)}


def parse_sound(srsc, sid):
    r = srsc.record(0x0302, sid)
    if r is None:
        return None
    name = r.text()
    _, channels, bits, rate, volume, dropoff, priority, size, level = r.get("IHHIifIII")
    pcm = zlib.decompress(r.raw(r.one("I"))) if level else r.raw(size)
    return Sound(sid, name, channels, bits, rate, volume, pcm, dropoff, priority)


def encode_wav(sound):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(sound.channels)
        w.setsampwidth(sound.bits // 8)
        w.setframerate(sound.rate)
        w.writeframes(sound.pcm)
    return buf.getvalue()


# --- databases --------------------------------------------------------------------------------

class Database:
    """A *.db file with its sibling archives. References are (record id, database index)."""

    def __init__(self, game, path, pool):
        self.game, self.path, self.pool = game, path, pool  # path: lowercase, no extension
        self.archives, self.cache, self.deps = {}, {}, {0: path}
        base = path.rsplit("/", 1)[0] if "/" in path else ""
        for line in game.read(path + ".db").decode("latin-1").splitlines():
            parts = line.strip().split(None, 1)
            if len(parts) == 2 and parts[0].isdigit():
                self.deps[int(parts[0])] = resolve(base, parts[1].strip('"'))

    def archive(self, ext):
        if ext not in self.archives:
            name = self.path + "." + ext
            self.archives[ext] = Srsc(self.game.read(name)) if name in self.game else None
        return self.archives[ext]

    def follow(self, ref):
        """-> (database, record id) or (None, id) when the reference is null or unresolvable."""
        rid, index = ref
        if rid == 0 and index == 0 or index not in self.deps:
            return None, rid
        return self.pool.get(self.deps[index]), rid

    def _cached(self, kind, ext, rid, load):
        key = (kind, rid)
        if key not in self.cache:
            a = self.archive(ext)
            self.cache[key] = load(a) if a else None
        return self.cache[key]

    def classes(self):
        return self._cached("classes", "odb", 0, parse_classes) or {}

    def model(self, mid):
        return self._cached("model", "mod", mid, lambda a: parse_model(a, mid))

    def texture(self, tid):
        return self._cached("tex", "txd", tid, lambda a: parse_texture(a, tid, self._palette(a)))

    def _palette(self, a):
        return self._cached("pal", "txd", 0, parse_palette)

    def sound(self, sid):
        return self._cached("sound", "sdb", sid, lambda a: parse_sound(a, sid))


class DatabasePool:
    def __init__(self, game):
        self.game, self.dbs = game, {}

    def get(self, path):
        if path not in self.dbs:
            self.dbs[path] = Database(self.game, path, self) if path + ".db" in self.game else None
        return self.dbs[path]


def resolve(base, rel):
    """Resolve a backslash/relative database path against a directory, lowercase."""
    parts = [p for p in base.split("/") if p]
    for p in rel.replace("\\", "/").lower().split("/"):
        if p == "..":
            parts.pop()
        elif p and p != ".":
            parts.append(p)
    return "/".join(parts)
