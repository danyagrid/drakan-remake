"""Export one retail level to a bundle that follows contracts/ASSET_CONTRACT.md v1.2.

    python pipeline/exporter/export_level.py --mdx <image> --level "ruined village" \
        --out-dir pipeline/dist/export --work-dir pipeline/tmp/game --zip-out pipeline/dist/export_v1.zip
"""
import argparse
import hashlib
import json
import math
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "validator")]

import srsc  # noqa: E402
from cab_extract import GameFiles  # noqa: E402
from characters import Character  # noqa: E402
from gltf_writer import HELD, Glb  # noqa: E402
from water import is_hole, water_volumes  # noqa: E402

M_PER_LU = 4.0  # contract v1.2
CONTRACT = "1.2"

# RFL class ids
BUILDING, PUSHABLE, SWITCH, DOOR, FLAME, WEAPON, HEALTH, KEY, LOCK, MOVER = (
    0x11, 0x10, 0x0D, 0x13, 0x14, 0x0E, 0x0A, 0x21, 0x22, 0x23)
PLAYER, SPIDER, SCAVENGER, ORC, FIRE, BREAK_FLOOR, ARMOR, DETECTOR, PLATE, LIGHT, CRYSTAL = (
    0x09, 0x28, 0x29, 0x31, 0x2B, 0x2C, 0x2D, 0x3D, 0x1D, 0x84, 0x75)
WAYPOINT = 0x70
BAKED = {BUILDING, PUSHABLE, LOCK, PLATE, CRYSTAL, BREAK_FLOOR}
ENEMIES = {SPIDER: "enemy_spider", SCAVENGER: "enemy_scavenger", ORC: "enemy_wartok"}
BREAKABLE = re.compile(r"barrel|crate|jug|glass|plate", re.I)

# Output name -> (database, sound name). Missing names are reported, never guessed.
# The names that engine/src/audio/AudioManager.ts loads. Sources marked * are what the game classes reference;
# the others are chosen by name.
ENGINE_SFX = {
    "sword_swing": ("common/resources/resources", "Whoosh1"),       # * sword "Swoosh Sounds"
    "hit": ("common/resources/resources", "Flesh01"),
    "block": ("common/resources/resources", "Sword01"),
    "pickup": ("common/resources/resources", "SwordUp_5"),          # * sword "Picked Up Sound"
    "door_open": ("common/fx/fx", "BigDoorO_5"),                    # * Door "Open Start Sound"
    "barrel_break": ("common/fx/fx", "Barrel Explode"),
    "splash": ("common/fx/fx", "Dive into water"),                  # * Rynn "Fall Into Water Sound"
    "lever": ("common/fx/fx", "Switchverb_1"),                      # * Switch "On Sound"
    "potion": ("common/resources/resources", "Drink_5"),            # * potion "Activate Sound"
    "player_hurt": ("common/system/system", "hurt1"),               # * Rynn "HitRxn"
    "death": ("common/system/system", "death 1"),
    "locked": ("common/system/system", "Its Locked 2"),             # * SilverLock "No Key Sound"
}
# Variants and ambience for later use.
SFX = {
    "sword_swing_2": ("common/resources/resources", "Whoosh2"), "sword_swing_3": ("common/resources/resources", "Whoosh3"),
    "hit_2": ("common/resources/resources", "Flesh02"), "hit_3": ("common/resources/resources", "Flesh03"),
    "block_2": ("common/resources/resources", "Sword02"), "block_3": ("common/resources/resources", "Sword03"),
    "player_hurt_2": ("common/system/system", "hurt2"), "player_hurt_3": ("common/system/system", "hurt3"),
    "key_pickup": ("common/resources/resources", "KeyAquire_1"), "armor_pickup": ("common/resources/resources", "RynnArmorPU"),
    "sword_draw": ("common/resources/resources", "Equip Sword"),
    "potion_pickup": ("common/resources/resources", "PotionRed"),
    "door_wood": ("common/fx/fx", "DoorWood_C_1"), "door_temple": ("common/fx/fx", "TempleDoor_1"),
    "gate_open": ("common/fx/fx", "SmallGate_1e_Open"),
    "splash_1": ("common/fx/fx", "Splash_1"),
    "splash_2": ("common/fx/fx", "Splash_2"),
    "underwater_loop": ("common/fx/fx", "Underwater Loop"), "ambient_crickets": ("common/fx/fx", "Crickets Loop"),
    "ambient_river": ("common/fx/fx", "River"), "ambient_wind": ("common/fx/fx", "Light Wind"),
    "ambient_fire": ("common/fx/fx", "Smallfire"), "ambient_waterfall": ("common/fx/fx", "Waterfall large"),
    "rynn_drown": ("common/system/system", "death drowned"),
    "spider_attack": ("common/npc/npcs", "Spider_Groundattack"), "spider_death": ("common/npc/npcs", "Spider_Death"),
    "scavenger_attack": ("common/npc/npcs", "Scav_attacklow"), "scavenger_hit": ("common/npc/npcs", "Scav_hitxnfront"),
    "scavenger_death": ("common/npc/npcs", "Scav_death"), "wartok_attack": ("common/npc/npcs", "Orc_01AttackMed01"),
    "wartok_hit": ("common/npc/npcs", "Orc_01HitReaciton"), "wartok_death": ("common/npc/npcs", "Orc_01Death1"),
}
SFX.update(ENGINE_SFX)
SFX.update({"footstep_dirt_%d" % i: ("common/system/system", "Dirt Step%d" % i) for i in range(1, 6)})
SFX.update({"footstep_rock_%d" % i: ("common/system/system", "Rock Step%d" % i) for i in range(1, 6)})
SFX.update({"rynn_attack_%d" % i: ("common/system/system", "attack%d" % i) for i in range(1, 4)})

# Camera positions and targets in LU, so they can be compared with the level editor.
CUTSCENES = {"ruined_village": {
    "keyframes": [
        (0.0, (121.0, 17.0, 104.0), (110.0, 10.0, 89.0), 60), (5.0, (116.0, 13.0, 98.0), (107.5, 10.2, 90.0), 55),
        (9.0, (112.0, 11.0, 92.5), (106.5, 10.0, 89.8), 55), (12.0, (110.6, 10.0, 87.4), (107.63, 9.45, 86.23), 50),
        (15.0, (108.5, 9.62, 86.23), (107.63, 9.4, 86.23), 50)],
    "subtitles": [(0.5, 4.0, "Night lies over the ruined village."), (5.0, 3.5, "The tavern still stands. Its guests do not."),
                  (11.0, 3.5, "Rynn is alone, and the Wartoks are close.")]}}


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def display(text):
    return text.split(">")[-1]


def m(v):
    return round(v * M_PER_LU, 4) + 0.0  # + 0.0 turns -0.0 into 0.0


def rotation(rot):
    """Riot (x, y, z) degrees -> 3x3 matrix: pitch first, then yaw - 90, then roll."""
    (cx, sx), (cy, sy), (cz, sz) = [(math.cos(math.radians(a)), math.sin(math.radians(a)))
                                    for a in (rot[0], rot[1] - 90, rot[2])]
    return ((cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx),
            (sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx),
            (-sy, cy * sx, cy * cx))


def euler_xyz(r):
    """Matrix -> radians for R = Rx * Ry * Rz, the default order of three.js."""
    y = math.asin(max(-1.0, min(1.0, r[0][2])))
    if abs(r[0][2]) < 0.999999:
        out = (math.atan2(-r[1][2], r[2][2]), y, math.atan2(-r[0][1], r[0][0]))
    else:
        out = (math.atan2(r[2][1], r[1][1]), y, 0.0)
    return [round(a, 5) + 0.0 for a in out]


def apply(r, v):
    return tuple(r[i][0] * v[0] + r[i][1] * v[1] + r[i][2] * v[2] for i in range(3))


def normal(a, b, c):
    u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
    return u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]


def unit(n):
    length = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
    return (n[0] / length, n[1] / length, n[2] / length) if length > 1e-12 else (0.0, 1.0, 0.0)


class Exporter:
    def __init__(self, game, level, out, version=1):
        self.version = version
        self.out, self.pool, self.files, self.log = out, srsc.DatabasePool(game), [], []
        path = next((n for n in game.names() if n.endswith(".lvl") and slug(n.rsplit("/", 1)[1][:-4]) == slug(level)), None)
        if not path:
            raise SystemExit("level not found; available: " + ", ".join(
                n.rsplit("/", 1)[1][:-4] for n in game.names() if n.endswith(".lvl")))
        self.level_id = slug(level)
        self.name, deps, self.layers, objects = srsc.parse_level(srsc.Srsc(game.read(path)))
        base = path.rsplit("/", 1)[0]
        self.dbs = {i: self.pool.get(srsc.resolve(base, p)) for i, p in deps.items()}
        self.items = []  # (object, class, effective fields, model database, model)
        for o in objects:
            db = self.dbs.get(o.cls[1])
            cls = db.classes().get(o.cls[0]) if db else None
            if cls is None:
                self.log.append("object %d has an unknown class" % o.index)
                continue
            fields = dict(cls.fields, **o.fields)
            ref = cls.model
            if cls.rfl == BREAK_FLOOR and fields.get("Model List"):
                ref = fields["Model List"][0]
            mdb, mid = db.follow(ref)
            self.items.append((o, cls, fields, mdb, mdb.model(mid) if mdb and mid else None))
        self.by_index = {it[0].index: it for it in self.items}
        self.images, self.model_files, self.characters = {}, {}, {}

    # -- output helpers ------------------------------------------------------------------------

    def write(self, rel, data):
        p = self.out.joinpath(*rel.split("/"))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        self.files.append(rel)

    def write_json(self, rel, doc):
        self.write(rel, (json.dumps(doc, indent=2) + "\n").encode("ascii"))

    # -- geometry ------------------------------------------------------------------------------

    def texture(self, db, ref):
        """-> (key, image, has alpha) for a texture reference, or (None, None, False)."""
        tdb, tid = db.follow(ref) if db else (None, 0)
        tex = tdb.texture(tid) if tdb else None
        if tex is None:
            return None, None, False
        key = (tdb.path, tid)
        if key not in self.images:
            t = tex[0]
            digest = hashlib.sha1(b"%d:" % t.width + t.rgba).hexdigest()
            self.images[key] = (digest, (t.width, t.height, t.rgba, t.has_alpha), t.has_alpha)
        return self.images[key]

    def material(self, glb, db, ref, double, additive=False):
        key, image, alpha = self.texture(db, ref) if ref else (None, None, False)
        mode = "BLEND" if additive else "MASK" if alpha else "OPAQUE"
        color = (1, 1, 1, 1) if image else (0.5, 0.5, 0.5, 1)
        return glb.material((key, double, mode), image, color, mode, double, emissive=additive), mode

    def add_model(self, glb, node_for, db, model, place, spin, flip=False, weights=None):
        """place: LU point -> metres, spin: direction -> direction, node_for(mode): target node name."""
        pts = [place(v) for v in model.verts]
        smooth = bool(model.shading & 2)
        faces, acc = [], {}
        for p in model.polys:
            ids = [v[0] for v in p.verts]
            for k in range(1, len(ids) - 1):
                tri = (p.verts[0], p.verts[k], p.verts[k + 1]) if flip else (p.verts[0], p.verts[k + 1], p.verts[k])
                n = normal(*(pts[v[0]] for v in tri))
                if n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-16:
                    continue
                faces.append((p, tri, n))
                for v in tri:
                    a = acc.setdefault(v[0], [0.0, 0.0, 0.0])
                    a[0] += n[0]
                    a[1] += n[1]
                    a[2] += n[2]
        for p, tri, n in faces:
            ref = model.textures[p.texture] if p.texture < len(model.textures) else None
            mat, mode = self.material(glb, db, ref, bool(p.flags & srsc.POLY_DOUBLE), bool(model.shading & 0x10))
            b = glb.batch(node_for(mode), mat)
            for v in tri:
                b.corner(pts[v[0]], unit(acc[v[0]] if smooth else n), (v[1], 1.0 - v[2]),
                         weights[v[0]] if weights else None)

    def add_layer(self, glb, node, layer, **mat_args):
        w = layer.width + 1
        pts = [((layer.x + i % w) * M_PER_LU, y * M_PER_LU, (layer.z + i // w) * M_PER_LU) for i, y in enumerate(layer.verts)]
        down = layer.kind == srsc.LAYER_CEILING
        nrm = []
        for i in range(len(pts)):  # heightfield normals from central differences
            c, r = i % w, i // w
            x0, x1 = pts[i - 1 if c else i], pts[i + 1 if c < w - 1 else i]
            z0, z1 = pts[i - w if r else i], pts[i + w if r < layer.height else i]
            n = unit((-(x1[1] - x0[1]) / max(x1[0] - x0[0], 1e-6), 1.0, -(z1[1] - z0[1]) / max(z1[2] - z0[2], 1e-6)))
            nrm.append((-n[0], -n[1], -n[2]) if down else n)
        for i, cell in enumerate(layer.cells):
            row, col = divmod(i, layer.width)
            a = row * w + col
            at = {"a": a, "b": a + 1, "c": a + w, "d": a + w + 1}
            tris = (("acd", cell.left), ("adb", cell.right)) if cell.flip else (("acb", cell.left), ("bcd", cell.right))
            for corners, ref in tris:
                if is_hole(ref):
                    continue
                key, image, _ = self.texture(self.dbs.get(ref[1]), (ref[0], 0))
                mat = glb.material((key, node), image, **mat_args)
                b = glb.batch(node, mat)
                for k in (corners[::-1] if down else corners):
                    b.corner(pts[at[k]], nrm[at[k]], (cell.uv[k][0], 1.0 - cell.uv[k][1]))

    def placement(self, o):
        r = rotation(o.rot)

        def place(v):
            p = apply(r, (v[0] * o.scale[0], v[1] * o.scale[1], v[2] * o.scale[2]))
            return tuple((p[i] + o.pos[i]) * M_PER_LU for i in range(3))
        return place, r, o.scale[0] * o.scale[1] * o.scale[2] < 0

    def build_world(self):
        solid, visual = Glb(), Glb()
        for layer in self.layers:
            if layer.kind == srsc.LAYER_BETWEEN:
                self.add_layer(visual, "water_no_collision", layer, color=(1, 1, 1, 0.45), alpha="BLEND", double=True)
            else:
                self.add_layer(solid, "terrain_ceiling" if layer.kind == srsc.LAYER_CEILING else "terrain_floor", layer)
        self.skipped = Counter()
        for o, cls, fields, mdb, model in self.items:
            if model is None or cls.rfl not in BAKED | {MOVER} or self.is_breakable(cls, fields):
                continue
            if not o.flags & srsc.OBJ_VISIBLE:
                self.skipped["hidden statics"] += 1
                continue
            if model.skinned or cls.name.startswith(("Fire Fly Axis", "Bounding Box")):
                self.skipped["posed cutscene actors" if model.skinned else "editor markers"] += 1
                continue
            place, spin, flip = self.placement(o)
            solid_ok = cls.rfl != MOVER
            probe = Glb()
            self.add_model(probe, lambda mode: "objects" if mode == "OPAQUE" and solid_ok else "decor_no_collision",
                           mdb, model, place, spin, flip)
            for node, parts in probe.meshes.items():
                target = solid if node == "objects" else visual
                keys = {i: k for k, i in probe.material_index.items()}
                for mat, batch in parts.items():
                    key, double, mode = keys[mat]
                    src = probe.materials[mat]
                    tex = src["pbrMetallicRoughness"].get("baseColorTexture")
                    i = target.material((key, double, mode), probe.images[tex["index"]] if tex else None,
                                        src["pbrMetallicRoughness"]["baseColorFactor"], mode, double, "emissiveTexture" in src)
                    dst = target.batch(node, i)
                    for c in batch.idx:
                        dst.corner(batch.pos[3 * c:3 * c + 3], batch.nrm[3 * c:3 * c + 3], batch.uv[2 * c:2 * c + 2])
        for glb, flag in ((solid, True), (visual, False)):
            glb.pack_atlases()
            for name in glb.meshes:
                glb.extras[name] = {"collision": flag}
        return solid, visual

    @staticmethod
    def is_breakable(cls, fields):
        return cls.rfl == BUILDING and 0 < fields.get("Initial Health", 0) <= 100 and bool(BREAKABLE.search(cls.name))

    # -- models --------------------------------------------------------------------------------

    def model_file(self, cls, mdb, model, name=None, animated=None):
        """Write models/<name>.glb once. Characters are re-based so that y = 0 is at their feet.

        animated: (class database, class fields) of a character whose skeleton and clips are exported too.
        """
        if model is None or not model.polys:
            return None, 0.0
        key = (mdb.path, model.id)
        if key not in self.model_files:
            name = name or slug(cls.name)
            while any(v[0] == "models/%s.glb" % name for v in self.model_files.values()):
                name += "_b"
            foot = min(v[1] for v in model.verts) if model.skinned else 0.0
            glb, weights = Glb(), None
            if animated and model.skinned:
                who = Character(*animated, mdb, model, cls.rfl == PLAYER)
                if who.foot is not None:  # stand on the ground in the idle pose, not in the bind pose
                    foot, weights, glb.skin = who.foot, who.weights, who.skin(M_PER_LU)
                self.characters[name] = {"clips": {k: round(c["duration"], 2) for k, c in who.clips.items()},
                                         "missing": who.missing, "joints": len(who.joints)}
            self.add_model(glb, lambda mode: name, mdb, model,
                           lambda v: (v[0] * M_PER_LU, (v[1] - foot) * M_PER_LU, v[2] * M_PER_LU), None,
                           weights=weights)
            held = self.held_weapon(*animated) if glb.skin and cls.rfl != PLAYER and glb.skin["extra"] else None
            if held:
                self.add_model(glb, lambda mode: HELD, *held, lambda v: tuple(c * M_PER_LU for c in v), None)
            self.model_files[key] = ("models/%s.glb" % name, foot, glb.triangles())
            self.write("models/%s.glb" % name, glb.to_bytes())
        return self.model_files[key][:2]

    def outfit(self, db, cls, fields):
        """Write Rynn's body in this armour: same skeleton and node names as rynn.glb, which has the clips."""
        mdb, mid = db.follow(fields.get("Armor Model", (0, 0)))
        player = next(i for i in self.items if i[1].rfl == PLAYER)
        rel = "models/rynn_%s.glb" % slug(cls.name)
        if not mdb or (mdb.path, mid) == (player[3].path, player[4].id) or rel in self.files:
            return rel if rel in self.files else None
        model = mdb.model(mid)
        base = self.model_files[player[3].path, player[4].id][1]
        who = Character(self.dbs[player[0].cls[1]], player[1].fields, mdb, model, True)
        who.foot, who.clips = base, {}
        glb = Glb()
        glb.skin = who.skin(M_PER_LU)
        self.add_model(glb, lambda mode: "rynn", mdb, model,
                       lambda v: (v[0] * M_PER_LU, (v[1] - base) * M_PER_LU, v[2] * M_PER_LU), None, weights=who.weights)
        self.write(rel, glb.to_bytes())
        return rel

    @staticmethod
    def held_weapon(db, fields):
        """-> (model database, model) of the weapon that a character carries, or None."""
        wdb, wid = db.follow(fields.get("Weapon Object", (0, 0)))
        weapon = wdb.classes().get(wid) if wdb and wid else None
        mdb, mid = wdb.follow(weapon.model) if weapon else (None, 0)
        model = mdb.model(mid) if mdb and mid else None
        return (mdb, model) if model and model.polys else None

    # -- entities ------------------------------------------------------------------------------

    def patrol(self, o):
        """Follow the waypoint links of an enemy. One point: go there and stay. loopTo: index to continue at."""
        def following(obj):
            return next((i for i in obj.links if i in self.by_index and self.by_index[i][1].rfl == WAYPOINT), None)
        path, cur = [], following(o)
        while cur is not None and cur not in path:
            path.append(cur)
            cur = following(self.by_index[cur][0])
        if not path:
            return {}
        return {"waypoints": [[m(c) for c in self.by_index[i][0].pos] for i in path],
                "loopTo": path.index(cur) if cur is not None else None}

    def build_entities(self):
        ents, ids, count = [], {}, Counter()
        lights = [(o.pos, f) for o, c, f, _, _ in self.items if c.rfl == LIGHT]
        names = {SPIDER: "spider", SCAVENGER: "scavenger"}
        keys = {f.get("Lock Code"): slug(c.name) for _, c, f, _, _ in self.items if c.rfl == KEY}
        self.dropped = Counter()

        def add(item, kind, params, name=None, use_model=True, rot=True):
            o, cls, _, mdb, model = item
            animated = (self.dbs[o.cls[1]], cls.fields) if cls.rfl in ENEMIES else None
            path, foot = self.model_file(cls, mdb, model, name, animated) if use_model else (None, 0.0)
            stem = name or slug(cls.name)
            count[stem] += 1
            e = {"id": "%s_%02d" % (stem, count[stem]), "type": kind, "className": display(cls.name),
                 "position": [m(o.pos[0]), m(o.pos[1] + foot * o.scale[1]), m(o.pos[2])],
                 "rotation": euler_xyz(rotation(o.rot)) if rot else [0, 0, 0],
                 "scale": [round(s, 4) for s in o.scale], "model": path, "params": params}
            ids[o.index] = e["id"]
            ents.append((item, e))

        for item in self.items:
            o, cls, f, mdb, model = item
            visible = bool(o.flags & srsc.OBJ_VISIBLE)
            if cls.rfl in ENEMIES and not (cls.rfl == ORC and not cls.name.startswith("Orc ")):
                hp = f["Initial Health"]
                p = {"hp": hp, "maxHp": hp, "aggroRadius": m(f["Detect Radius (lu)"]), "patrolRadius": 4.0,
                     "dormant": not visible, "fieldOfViewDeg": f["Field of Vision"],
                     "hearingRadius": m(f["Hearing Distance (lu)"]), "fleeBelowHp": f["Flee Health Limit"]}
                p.update(self.patrol(o))
                name = names.get(cls.rfl)
                if cls.rfl == ORC:
                    p["variant"] = "plate" if "plate" in cls.name.lower() else "leather"
                    p["friendlyFire"] = True
                    name = "wartok_" + p["variant"]
                add(item, ENEMIES[cls.rfl], p, name)
            elif cls.rfl in (WEAPON, HEALTH, KEY, ARMOR):
                if not visible:  # revealed by scripts or carried by enemies
                    self.dropped["hidden pickups"] += 1
                elif cls.rfl == WEAPON:
                    add(item, "pickup_weapon", {"weaponId": slug(cls.name), "damage": f["Damage Maximum"]})
                elif cls.rfl == HEALTH:
                    add(item, "pickup_potion", {"healAmount": f["Health Boost"]})
                elif cls.rfl == KEY:
                    add(item, "pickup_key", {"keyId": slug(cls.name)})
                else:
                    p = {"armorValue": round(100 * f["Damage Prevention (0-1)"])}
                    body = self.outfit(self.dbs[o.cls[1]], cls, f)
                    if body:
                        p["bodyModel"] = body
                    add(item, "pickup_armor", p)
            elif cls.rfl == DOOR:
                need = [keys.get(self.by_index[i][2].get("Lock Code")) for i in o.links
                        if i in self.by_index and self.by_index[i][1].rfl == LOCK]
                xs = [v[0] for v in model.verts]
                slides = "iron" in cls.name.lower()
                if slides:
                    offset = [0, m(f["Move Distance (lu)"]), 0]
                else:  # contract has no hinge: slide sideways by the door width, real angle in openAngle
                    reach = max(xs) if abs(max(xs)) > abs(min(xs)) else min(xs)
                    offset = [m(-c) for c in apply(rotation(o.rot), (reach, 0, 0))]
                p = {"locked": bool(f["Locked"]), "requiresKey": need[0] if need else None, "openOffset": offset}
                if not slides:
                    sign = 1 if f.get("Open Direction") else -1
                    p["openAngle"] = round(sign * f["Opened Rotation Angle"], 4)
                add(item, "door", p, "gate_iron" if slides else None)
            elif cls.rfl == SWITCH and cls.name.startswith("Switch"):
                add(item, "lever", {"targetId": None, "requiresKey": None}, "lever")
            elif cls.rfl in (DETECTOR, PLATE) and cls.name != "Sound Trigger":
                size = max((abs(v[a]) * o.scale[a] for v in model.verts for a in (0, 2)), default=0.5) if model else 0.5
                if cls.rfl == PLATE:
                    size = 0.2
                add(item, "trigger", {"radius": m(size), "event": slug(cls.name)}, "trigger_" + slug(cls.name), False)
            elif self.is_breakable(cls, f):
                if visible:
                    p = {"hp": f["Initial Health"], "drops": []}
                    if "explode" in cls.name.lower():
                        p["explosive"] = True
                    add(item, "prop_destructible", p)
                else:
                    self.dropped["hidden breakables"] += 1
            elif cls.rfl in (FLAME, FIRE) and visible and ("flame" in cls.name.lower()):
                near = min(lights, key=lambda l: math.dist(l[0], o.pos), default=None)
                color, reach = 0xFF9944, 3.0
                if near and math.dist(near[0], o.pos) < 1.0:
                    color, reach = near[1]["Color"] & 0xFFFFFF, near[1]["Radius (lu)"]
                add(item, "light_torch", {"color": "#%06x" % color, "intensity": 2.2, "distance": m(reach), "flicker": True},
                    "torch_flame", False)

        flame = next((i for i in self.items if i[1].rfl == FLAME and i[4]), None)
        flame_path = self.model_file(flame[1], flame[3], flame[4], "torch_flame")[0] if flame else None
        for (o, cls, f, _, _), e in ents:
            targets = [ids[i] for i in o.links if i in ids]
            if e["type"] == "light_torch":
                e["model"], e["rotation"] = flame_path, [0, 0, 0]
                if cls.rfl == FIRE:
                    e["scale"] = [1, 1, 1]
            elif e["type"] == "lever":
                doors = [t for t in targets if t.startswith("gate") or "door" in t]
                e["params"]["targetId"] = doors[0] if doors else targets[0] if targets else None
            elif e["type"] == "trigger" and targets:
                e["params"]["targets"] = targets
        return [e for _, e in ents]

    def export_key_models(self):
        """Models the engine wants even when no visible instance is placed."""
        player = next(i for i in self.items if i[1].rfl == PLAYER)
        self.model_file(player[1], player[3], player[4], "rynn", (self.dbs[player[0].cls[1]], player[1].fields))
        for db in {d.path: d for d in self.dbs.values() if d}.values():
            for c in db.classes().values():
                if c.rfl == WEAPON and c.name in ("Short Sword", "Long Sword", "Battle Axe", "Troll Axe", "club", "Mace"):
                    mdb, mid = db.follow(c.model)
                    self.model_file(c, mdb, mdb.model(mid) if mdb else None)
        return player

    # -- balance -------------------------------------------------------------------------------

    def balance(self, player):
        def real(v):
            return {"value": round(v, 4), "verified": True}

        def guess(v):
            return {"value": v, "verified": False}
        pf = player[2]
        doc = {
            "player": {
                "maxHp": real(pf["Begin Health"]), "walkSpeed": real(pf["Walk Speed (lu/s)"] * M_PER_LU),
                "runSpeed": real(pf["Run Speed (lu/s)"] * M_PER_LU), "swimSpeed": guess(3.4),
                "oxygenSeconds": real(100.0 / pf["Air Consumption Rate (%/sec)"]), "dodgeSpeed": guess(11.5),
                "dodgeCooldown": guess(0.65), "jumpVelocity": guess(7.5), "gravity": guess(20.0),
                "blockDamageReduction": real(pf["Block Damage Reduction %"] / 100.0),
                "fallDamageSpeed": real(pf["Fall Start Dmg Speed (lu/s)"] * M_PER_LU),
                "fallDeathSpeed": real(pf["Fall Death Speed (lu/s)"] * M_PER_LU)},
            "flight": {k: guess(v) for k, v in (("cruiseSpeed", 22.0), ("boostSpeed", 36.0), ("turnRateDeg", 75.0),
                                                ("hoverClimbSpeed", 9.0), ("breathDamage", 35), ("breathCooldown", 1.2))},
            "weapons": {}, "enemies": {}}
        weapons = {}
        for db in {d.path: d for d in self.dbs.values() if d}.values():
            for c in db.classes().values():
                if c.rfl == WEAPON and c.fields.get("Damage Maximum", 0) > 0 and c.name[:1].isalnum():
                    weapons.setdefault(slug(c.name), c.fields)
        placed = {slug(c.name) for _, c, _, _, _ in self.items if c.rfl == WEAPON} | {"short_sword", "long_sword"}
        for name in sorted(placed & set(weapons)):
            f = weapons[name]
            doc["weapons"][name] = {
                "damage": real(f["Damage Maximum"]), "range": guess([2.2, 2.6, 3.0][min(2, f.get("Weapon Range", 1))]),
                "attackCooldown": guess(round(0.5 / max(0.2, f.get("Weapon Speed", 1.0)), 2)),
                "arcDeg": guess(100), "verticalReachLow": guess(1.2)}
        for _, c, _, _, _ in self.items:
            if c.rfl not in ENEMIES or c.rfl == ORC and not c.name.startswith("Orc "):
                continue
            f = c.fields  # class defaults; placed overrides are in level.json params
            key = ENEMIES[c.rfl]
            if c.rfl == ORC:
                key += "_plate" if "plate" in c.name.lower() else "_leather"
            doc["enemies"][key] = {
                "maxHp": real(f["Initial Health"]), "damage": real(f["Damage To Inflict"]),
                "moveSpeed": real(f["Max Speed (lu/s)"] * M_PER_LU), "attackRange": real(f["Attack Radius (lu)"] * M_PER_LU),
                "attackCooldown": guess(round(1.2 / max(0.2, f["Attack Speed"]), 2)),
                "aggroRadius": real(f["Detect Radius (lu)"] * M_PER_LU), "friendlyFire": c.rfl == ORC}
        if "enemy_wartok_leather" in doc["enemies"]:
            doc["enemies"]["enemy_wartok"] = doc["enemies"]["enemy_wartok_leather"]
        doc["notes"] = [
            "verified=true: read from the retail .odb class fields, lengths converted with 1 LU = 4.0 m.",
            "enemy_wartok repeats the leather variant; level.json params carry hp and variant per placed enemy.",
            "oxygenSeconds = 100 / 'Air Consumption Rate (%/sec)'.",
            "Attack cooldowns, weapon ranges and arcs are estimates: the original uses animation timing and range enums.",
            "Original 'Swim Forward Speed' is 2.0 without a unit, so swimSpeed stays an estimate."]
        return doc

    # -- everything ----------------------------------------------------------------------------

    def run(self):
        root = "levels/%s/" % self.level_id
        solid, visual = self.build_world()
        self.write(root + "world.glb", solid.to_bytes())
        self.write(root + "world_visual.glb", visual.to_bytes())
        player = self.export_key_models()
        entities = self.build_entities()
        boxes, water = water_volumes(self.layers)
        volumes = [{"id": "water_%03d" % (i + 1), "bounds": [[m(b[0]), m(b[1]), m(b[2])], [m(b[3]), m(b[4]), m(b[5])]],
                    "surfaceY": m(b[4])} for i, b in enumerate(sorted(boxes))]
        o, foot = player[0], self.model_files[player[3].path, player[4].id][1]
        ambient = Counter(l.ambient for l in self.layers if l.kind == srsc.LAYER_FLOOR for _ in l.cells).most_common(1)[0][0]
        bounds = []
        for glb in (solid, visual):
            lo, hi = glb.bounds()
            bounds.append([[round(v, 2) for v in lo], [round(v, 2) for v in hi]])
        cut = self.cutscene(o)
        self.write_json(root + "cutscene.json", cut)
        yaw = math.radians((o.rot[1] - 90 + 180) % 360 - 180)
        self.write_json(root + "level.json", {
            "id": self.level_id, "displayName": self.name, "modesAllowed": ["on_foot"],
            "lighting": {"timeOfDay": "night", "ambientColor": "#%02x%02x%02x" % tuple(min(255, 2 * c) for c in ambient),
                         "fogColor": "#0c111a", "fogNear": 30, "fogFar": 180},
            "intro": {"video": None, "cutscene": root + "cutscene.json"},
            "chunks": [{"id": "main", "mesh": root + "world.glb", "collision": True, "bounds": bounds[0]},
                       {"id": "visual", "mesh": root + "world_visual.glb", "collision": False, "bounds": bounds[1]}],
            "spawns": {"player": {"position": [m(o.pos[0]), round(m(o.pos[1] + foot) + 0.05, 4), m(o.pos[2])],
                                  "rotationY": round(yaw, 5)}, "arokh": None},
            "waterVolumes": volumes, "entities": entities})
        self.write_json("balance.json", self.balance(player))
        missing = self.export_sounds()
        lo = [min(b[0][a] for b in bounds) for a in range(3)]
        hi = [max(b[1][a] for b in bounds) for a in range(3)]
        self.write_json("manifest.json", {
            "contractVersion": CONTRACT, "exportVersion": self.version, "defaultLevel": self.level_id, "levels": [self.level_id],
            "fallbacks": {"animations": "fallback_procedural", "cutscenes": "camera_json"},
            "stats": {self.level_id: {"triangles": solid.triangles() + visual.triangles(), "entities": len(entities),
                                      "bboxMin": lo, "bboxMax": hi}},
            "files": sorted(self.files + ["manifest.json"])})
        return {
            "triangles": {"world": solid.triangles(), "visual": visual.triangles()},
            "draw_calls": {"world": solid.draw_calls(), "visual": visual.draw_calls()},
            "entities": dict(Counter(e["type"] for e in entities)), "entity_total": len(entities),
            "dormant_enemies": sum(1 for e in entities if e["params"].get("dormant")),
            "models": len(self.model_files), "characters": self.characters, "water_volumes": len(volumes), "water": water,
            "audio": sum(1 for f in self.files if f.startswith("audio/")), "missing_sounds": missing,
            "skipped": dict(self.skipped), "dropped": dict(self.dropped), "log": self.log[:5]}

    def cutscene(self, player):
        spec = CUTSCENES.get(self.level_id)
        if not spec:  # generic orbit for levels without authored shots
            x, y, z = player.pos
            spec = {"keyframes": [(t, (x + 4 * math.cos(a), y + 1.5, z + 4 * math.sin(a)), (x, y, z), 55)
                                  for t, a in ((0.0, 0.0), (7.5, 1.6), (15.0, 3.2))], "subtitles": []}
        return {"id": "intro", "duration": spec["keyframes"][-1][0], "skippable": True,
                "keyframes": [{"time": t, "position": [m(v) for v in p], "lookAt": [m(v) for v in at], "fov": fov}
                              for t, p, at, fov in spec["keyframes"]],
                "subtitles": [{"time": t, "duration": d, "text": s} for t, d, s in spec["subtitles"]]}

    def export_sounds(self):
        missing = []
        for out, (path, name) in sorted(SFX.items()):
            db = self.pool.get(path)
            a = db.archive("sdb") if db else None
            sid = next((i for i, n in srsc.sound_names(a).items() if n == name), None) if a else None
            if sid is None:
                missing.append(name)
                continue
            self.write("audio/%s.wav" % out, srsc.encode_wav(db.sound(sid)))
        return missing


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mdx", required=True, help="retail disc image")
    ap.add_argument("--level", required=True, help='level file name without extension, e.g. "ruined village"')
    ap.add_argument("--out-dir", required=True, help="bundle directory (replaced)")
    ap.add_argument("--work-dir", help="optional cache for unpacked game files (pipeline/tmp)")
    ap.add_argument("--export-version", type=int, default=1, help="exportVersion written to manifest.json")
    ap.add_argument("--zip-out", help="validate the bundle and package it here")
    args = ap.parse_args()
    out = Path(args.out_dir)
    if out.exists():
        if any(out.iterdir()) and not (out / "manifest.json").is_file():
            raise SystemExit("--out-dir is not empty and does not look like an export bundle: %s" % out)
        shutil.rmtree(out)
    out.mkdir(parents=True)
    stats = Exporter(GameFiles(args.mdx, args.work_dir), args.level, out, args.export_version).run()
    print(json.dumps(stats, indent=1))
    if args.zip_out:
        import validate_bundle
        return validate_bundle.run(out, args.zip_out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
