"""Pictures and models of the original effect classes, and terrain and objects that change shape.

fx/effects.json says, per effect class of classes.json, what it looks like: a strip of equal frames ("sheet") for the flat
sprites, a model for solid pieces (rocks, darts, boulders), or a list of sheets for effects that own textures. How they
move comes from the class fields in classes.json; engine/src/world/EffectSystem.ts plays them.

Shape changes (Landscape Morph 0x35, Morphing Object 0x63) are written as one glb with several states of the same
triangles; corners keep their order, so that the engine can move each corner from one state to the next.
"""
import srsc
from gltf_writer import Glb

# Effect classes that are drawn with a picture or a model of their own.
SPRITES = {0x01, 0x02, 0x03, 0x04, 0x2B, 0x32, 0x3A, 0x45, 0x47, 0x50, 0x53, 0x61, 0x6A, 0x86, 0x8C, 0x90, 0x1F}
TRACER, ALONG, HELIX = 0x3C, 0x43, 0x51  # blur behind a blade, fire along a thing, rising ribbon
FLOCK, SHIP = 0x41, 0x82  # Boids (birds, bats, fish) and Way Point Follower
SOLIDS = {FLOCK, SHIP, 0x08, 0x10, 0x5F, 0x6C, 0x2A, 0x30, 0x46, 0x55, 0x69, 0x71}  # 0x71: a giant's throwing axe
TEXTURE_FIELDS = ("Textures", "Cloud Texture", "Particle Texture", "Texture")
MORPH, MORPHING = 0x35, 0x63
QUICKENING = 0x50
M = 4.0  # metres per land unit


def strip(textures):
    """[Texture] -> (png, frames, width, height) as one horizontal strip of equal frames, or None."""
    if not textures:
        return None
    w, h = textures[0].width, textures[0].height
    frames = [t for t in textures if (t.width, t.height) == (w, h)]
    px = bytearray(4 * w * h * len(frames))
    for i, t in enumerate(frames):
        rgba = t.rgba.ljust(4 * w * h, b"\0")
        for row in range(h):
            d = 4 * (row * w * len(frames) + i * w)
            px[d:d + 4 * w] = rgba[4 * row * w:4 * (row + 1) * w]
    return srsc.encode_png(w * len(frames), h, bytes(px)), len(frames), w, h


class Effects:
    def __init__(self, shared, scale):
        self.shared, self.scale, self.sheets = shared, scale, {}

    def textures(self, db, refs):
        """Texture references -> ([Texture], frames per second); a single animated texture brings its follow-up frames."""
        out, fps = [], 0
        for ref in refs:
            tdb, tid = db.follow(ref)
            a = tdb.archive("txd") if tdb else None
            if not a:
                continue
            ids, rate = srsc.texture_frames(a, tid) if len(refs) == 1 else ([tid], a.record(0x0040, tid).d[34] if a.record(0x0040, tid) else 0)
            fps = fps or rate
            out += [t[0] for t in (tdb.texture(i) for i in ids) if t]
        return out, fps

    def sheet(self, db, refs):
        """-> {"sheet", "frames", "fps"} for texture references, written once."""
        key = (db.path, tuple(tuple(r) for r in refs))
        if key not in self.sheets:
            textures, fps = self.textures(db, refs)
            made = strip(textures)
            if made is None:
                self.sheets[key] = None
            else:
                rel = self.shared.write_once("fx/sprites/s%03d.png" % (len(self.sheets) + 1), made[0]) or "fx/sprites/s%03d.png" % (len(self.sheets) + 1)
                self.sheets[key] = {"sheet": rel, "frames": made[1], "fps": fps or 10}
        return self.sheets[key]

    def look(self, ex, db, cls):
        """What one class looks like, or None."""
        out = {}
        for field in TEXTURE_FIELDS:
            v = cls.fields.get(field)
            refs = [r for r in (v if isinstance(v, list) else [v]) if isinstance(r, srsc.Ref) and r.kind == "texture" and tuple(r) != (0, 0)]
            if refs:
                # Several pictures in a class are alternatives, one per particle; each may be animated itself.
                out["pictures"] = [s for s in (self.sheet(db, [r]) for r in refs) if s]
                break
        shown = cls.fields.get("Particle Model (sparks)") if cls.rfl == QUICKENING else cls.model
        mdb, mid = db.follow(shown) if shown else (None, None)
        model = mdb.model(mid) if mdb and mid else None
        if cls.rfl == ALONG and model and model.textures:
            # Only a holder of pictures: its model has no corners; every flame takes one of them (0x100b7900).
            out["pictures"] = [s for s in (self.sheet(mdb, [tuple(r)]) for r in model.textures) if s]
        if model is None or not model.verts:
            return out or None
        if cls.rfl in (TRACER, HELIX):
            if cls.rfl != HELIX and model.textures:
                out["pictures"] = [s for s in (self.sheet(mdb, [tuple(r)]) for r in model.textures) if s]
            out["reach"] = [round(max(v[a] for v in model.verts) * self.scale, 4) for a in range(3)]
            if model.shading & 0x10:
                out["additive"] = True
            return out
        ext = [max(v[a] for v in model.verts) - min(v[a] for v in model.verts) for a in range(3)]
        flat = len(model.polys) <= 2 and min(ext) < 1e-3
        spins = cls.rfl == 0x01 and not cls.fields.get("Face Camera?", 1)  # stays as it lies in the world: a solid model
        if cls.rfl in SPRITES and flat and not spins and model.textures:
            s = self.sheet(mdb, [tuple(r) for r in model.textures])
            if s:
                sides = sorted(ext, reverse=True)
                out.update(s, width=round(ext[0] * self.scale, 4), height=round((ext[1] if ext[1] > 1e-3 else sides[1]) * self.scale, 4),
                           flat=ext[1] < 1e-3)
                # A pool of blood takes one of several pictures ("Alternate Models").
                more = cls.fields.get("Alternate Models") or []
                others = []
                for ref in more if isinstance(more, list) else [more]:
                    adb, aid = db.follow(ref) if isinstance(ref, tuple) and tuple(ref) != (0, 0) else (None, None)
                    other = adb.model(aid) if adb and aid else None
                    o = self.sheet(adb, [tuple(r) for r in other.textures]) if other is not None and other.textures else None
                    if o:
                        others.append(o)
                if others:
                    out["pictures"] = [s, *others]
        elif cls.rfl in SPRITES or cls.rfl in SOLIDS:
            name = ex.model_file(cls, mdb, model, animated=(db, cls.fields) if cls.rfl == FLOCK else None)[0]
            if name:
                out["model"] = name
        if model.shading & 0x10:
            out["additive"] = True
        return out or None

    def export(self, ex):
        """Every effect class that the catalogue names (levels and the classes their fields refer to)."""
        looks = {}
        for (path, cid), name in sorted(self.shared.class_keys.items(), key=lambda kv: kv[1]):
            db = self.shared.pool.get(path)
            cls = db.classes().get(cid)
            if cls is not None and cls.rfl in SPRITES | SOLIDS | {TRACER, ALONG, HELIX, 0x5A, 0x7C, 0x87}:
                look = self.look(ex, db, cls)
                if look:
                    looks[name] = look
        self.shared.write_json("fx/effects.json", {
            "note": "Looks of the original effect classes. Sheets are horizontal strips of equal frames; sizes in metres.", "classes": looks}, compact=True)
        return len(looks)


# --- shapes that change -----------------------------------------------------------------------------------------------

def sequence(cls, f, k):
    """An object's own empty list means that its class's list holds (Wartok Canyons 905, the way to the Scavenger Caves)."""
    name = "Morph Sequence %d" % k
    return f.get(name) or cls.fields.get(name)


def morph_layers(ex):
    """Terrain layers that a Landscape Morph moves -> {layer id: target layer id}. They leave the static world."""
    if getattr(ex, "_morph_layers", None) is None:
        ids, out = {l.id for l in ex.layers}, {}
        for o, cls, f, _, _ in ex.items:
            for k in range(1, 5) if cls.rfl == MORPH else ():
                seq = sequence(cls, f, k)
                if isinstance(seq, list) and len(seq) >= 2 and all(i in ids for i in seq[:2]):
                    out[seq[0]] = seq[1]
        ex._morph_layers = out
    return ex._morph_layers


def terrain_morph(ex, cls, f):
    """One Landscape Morph -> [model paths]. States a0/a1: the first layer's cells at both heights; b0/b1: the second
    layer's cells (its holes and textures), which take over half-way."""
    by_id, out = {l.id: l for l in ex.layers}, []
    for k in range(1, 5):
        seq = sequence(cls, f, k)
        if not (isinstance(seq, list) and len(seq) >= 2 and all(i in by_id for i in seq[:2])):
            continue
        a, b = by_id[seq[0]], by_id[seq[1]]
        if (a.width, a.height) != (b.width, b.height):
            continue
        glb, water = Glb(), a.kind == srsc.LAYER_BETWEEN
        extra = {"color": (1, 1, 1, 0.45), "alpha": "BLEND", "double": True} if water else {}
        # The original moves only the height of each corner (float at +6 of its 10-byte record) and swaps the cells.
        for node, layer in (("a0", a), ("a1", a._replace(verts=b.verts)), ("b0", a._replace(cells=b.cells)),
                            ("b1", a._replace(cells=b.cells, verts=b.verts))):
            ex.add_layer(glb, node, layer, **extra)
        rel = "levels/%s/morph_%d.glb" % (ex.level_id, a.id)
        for key, i in glb.material_index.items():
            surface = ex.shared.surfaces.get(key[0]) if isinstance(key, tuple) else None
            if surface:
                glb.materials[i]["extras"] = {"surface": surface}
        ex.write(rel, glb.to_bytes())
        out.append({"model": rel, "water": water})
    return out


def morphing_object(ex, item):
    """One class of Morphing Object -> its glb with a state per model (s0, s1, ...); None when the models do not match."""
    o, cls, f, _, _ = item
    db = ex.dbs[o.cls[1]]
    models = []
    for ref in f.get("Morphing Models") or []:
        mdb, mid = db.follow(ref)
        m = mdb.model(mid) if mdb and mid else None
        if m is not None and m.verts:
            models.append((mdb, m))
    if not models:
        return None
    rel = "models/morphs/%s.glb" % ex.class_key(item).replace(".", "_")
    if rel in ex.shared.files:
        return rel
    base = models[0][1]
    glb = Glb()
    for n, (mdb, m) in enumerate(models):
        if len(m.verts) != len(base.verts) or len(m.polys) != len(base.polys):
            continue
        for p, q in zip(base.polys, m.polys):
            ref = m.textures[q.texture] if q.texture < len(m.textures) else None
            mat, _ = ex.material(glb, mdb, ref, bool(p.flags & srsc.POLY_DOUBLE), bool(m.shading & 0x10))
            batch = glb.batch("s%d" % n, mat)
            for k in range(1, len(p.verts) - 1):
                for v in (p.verts[0], p.verts[k + 1], p.verts[k]):
                    x, y, z = m.verts[v[0]]
                    batch.corner((x * M, y * M, z * M), (0.0, 1.0, 0.0), (v[1], 1.0 - v[2]))
    ex.write(rel, glb.to_bytes())
    return rel
