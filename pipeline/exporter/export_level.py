"""Export retail levels to a bundle that follows contracts/ASSET_CONTRACT.md v1.2.

    python pipeline/exporter/export_level.py --mdx <image> --level "ruined village" --level "wartok canyons" \
        --out-dir pipeline/dist/export --work-dir pipeline/tmp/game --zip-out pipeline/dist/export_v6.zip

--all exports every single-player level. The first level is the manifest's defaultLevel.
"""
import argparse
import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "validator")]

import menu  # noqa: E402
import effects  # noqa: E402
import fx  # noqa: E402
import music  # noqa: E402
import scene  # noqa: E402
import sequences  # noqa: E402
import srsc  # noqa: E402
from cab_extract import GameFiles  # noqa: E402
from characters import (BOSS_CLIPS, DRAGON_CLIPS, ENEMY_CLIPS, FLYER_CLIPS, PLAYER_CLIPS, MOVE_CLIPS, Character, body_volume, clip_move, joint_node, other_body,  # noqa: E402
                        read_clip, read_skeleton, vertex_weights)
from gltf_writer import HELD, MOUNTS, Glb  # noqa: E402
from scene import slug  # noqa: E402
import light  # noqa: E402
from water import is_hole, water_volumes  # noqa: E402
INVISIBLE_TEX = 0xFFFE  # terrain cell texture ref meaning "solid, not drawn" (OpenDrakan Layer.cpp InvisibleTextureRef)
INVISIBLE_NODE = "terrain_invisible"
TREE_NODE = "objects_no_footing"  # solid, but nobody can stand on it: trees that are part of the level
TREE = re.compile(r"\btree|(small|med|large) ?tree|fan palm", re.I)

M_PER_LU = 4.0  # contract v1.2
# A2 estimate (not in the data, not located in the binary): seconds between enemy swings at "Attack Speed" 1.0.
ATTACK_SPEED_DELAY_S = 1.2
CONTRACT = "1.3"

# RFL class ids
LEVEL_PROPERTIES = 54  # "Level Properties": fog, field of view, gravity (wu/s^2), flight ceiling, current speeds
FOG_DISTANCE = 24  # lu, dragon.rfl settings table 0x1016c2c8 ("FogDistance", 12 to 30)
BUILDING, PUSHABLE, SWITCH, DOOR, FLAME, WEAPON, HEALTH, KEY, LOCK, MOVER = (
    0x11, 0x10, 0x0D, 0x13, 0x14, 0x0E, 0x0A, 0x21, 0x22, 0x23)
PLAYER, SPIDER, SCAVENGER, ORC, FIRE, BREAK_FLOOR, ARMOR, DETECTOR, PLATE, LIGHT, CRYSTAL = (
    0x09, 0x28, 0x29, 0x31, 0x2B, 0x2C, 0x2D, 0x3D, 0x1D, 0x84, 0x75)
WAYPOINT = 0x70
CUTSCENE_PLAYER = 0x33
TIMER = 0x3E
LADDER = 0x0F  # a ladder: its model is the visible ladder (drawn, no collision) and the climbing strip (extras.ladders)
CROW_CLIP = ("mountain world/mountain world common/mountain world common", 659)
BOW, TURRET, BOSS = 0x4F, 0x25, 0x5C
ITEMS = {0x27: "arrows", 0x59: "magic_potion", 0x5B: "crystal"}  # counted things she carries
BAKED = {BUILDING, PUSHABLE, LOCK, PLATE, CRYSTAL, BREAK_FLOOR}
AROKH, FLYER, GIANT, KNIGHT, MAGE, GOBLIN, SUCCUBUS, QUEEN, LEVEL_EXIT = 0x1C, 0x1E, 0x3B, 0x44, 0x52, 0x58, 0x64, 0x65, 0x37
# The contract has no types for the later creatures: walkers use enemy_wartok, flyers enemy_dragon; params.species tells them apart.
ENEMIES = {SPIDER: "enemy_spider", SCAVENGER: "enemy_scavenger", ORC: "enemy_wartok", GIANT: "enemy_wartok", KNIGHT: "enemy_wartok",
           MAGE: "enemy_wartok", GOBLIN: "enemy_wartok", FLYER: "enemy_dragon", SUCCUBUS: "enemy_dragon", QUEEN: "enemy_dragon"}
FLYERS = {FLYER, SUCCUBUS, QUEEN}
CLIPS = {PLAYER: PLAYER_CLIPS, AROKH: DRAGON_CLIPS, **{k: FLYER_CLIPS for k in FLYERS},
         0x41: {"flying": "Bat Flying", "hanging": "Bat Hanging"}, BOSS: BOSS_CLIPS}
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
# (The made-up intro flights and their captions were removed: not in the original.)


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


def is_enemy(cls):
    # Slaves and the hidden Hueges of the Succubus Lair too: to the original they are creatures like any other. Left out as
    # "friendly" before 25 Dec 2026, they were missing from the levels.
    return cls.rfl in ENEMIES


def enemy_key(cls):
    """Key in balance.json: the contract's names for the first four enemies, the species for all others."""
    if cls.rfl == ORC and cls.name.startswith("Orc "):
        return "enemy_wartok_" + ("plate" if "plate" in cls.name.lower() else "leather")
    return ENEMIES[cls.rfl] if cls.rfl in (SPIDER, SCAVENGER) else "enemy_" + slug(cls.name)


def normal(a, b, c):
    u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
    return u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]


def unit(n):
    length = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
    return (n[0] / length, n[1] / length, n[2] / length) if length > 1e-12 else (0.0, 1.0, 0.0)


def is_soft(rgba):
    """Is this picture really half see-through (glass, cloud, force field, web), and not only cut out with smooth edges?

    The original (drakan.exe 0x0043ce70, 0x0043ceb0; two passes: over 200 of 255 solid, then all over 5 blended without hiding what is
    behind) keeps every pixel over 5. A plain cut at half lost the Rift World's cloud rings and vortex, the force doors and webs altogether.
    """
    counts = [0] * 256
    for v in rgba[3::4]:
        counts[v] += 1
    seen = sum(counts[6:])
    soft = sum(counts[6:201])
    return seen > 0 and (soft > 0.5 * seen or (soft > 0.3 * seen and counts[0] < 0.02 * sum(counts)))


MOUNTED_BY = {HELD: "Weapon Object", "held_left": "Left Weapon Object", "held_shield": "Shield Object", "head_piece": "Head attachment object"}


class Exporter:
    scale, CAMERA_FOV, slug, m = M_PER_LU, 60, staticmethod(slug), staticmethod(m)

    def __init__(self, game, level, out, shared=None):
        self.shared = shared or scene.Shared(game, out)
        self.shared.painter = self
        self.pool, self.files, self.log, self.missing_clips = self.shared.pool, self.shared.files, [], 0
        path = next((n for n in game.names() if n.endswith(".lvl") and slug(n.rsplit("/", 1)[1][:-4]) == slug(level)), None)
        if not path:
            raise SystemExit("level not found; available: " + ", ".join(
                n.rsplit("/", 1)[1][:-4] for n in game.names() if n.endswith(".lvl")))
        self.level_id = slug(level)
        self.name, deps, self.layers, objects = srsc.parse_level(srsc.Srsc(game.read(path)))
        base = path.rsplit("/", 1)[0]
        self.folder = base + "/"
        self.dbs = {i: self.pool.get(srsc.resolve(base, p)) for i, p in deps.items()}
        self.items = []  # (object, class, effective fields, model database, model)
        self.break_pieces = {}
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
            if cls.rfl == BREAK_FLOOR and mdb and mid and len(fields.get("Model List") or []) > 1:
                # Every piece of a breakable floor is modelled in place (Temple Stairs_R: 7 steps, Brick Floor 12: 10
                # bricks); the whole floor is all of them, not only the first.
                pieces = [db.follow(r) for r in fields["Model List"][1:]]
                self.break_pieces[mdb.path, mid] = [(m, m.model(i)) for m, i in pieces if m and i]
            self.items.append((o, cls, fields, mdb, mdb.model(mid) if mdb and mid else None))
        self.by_index = {it[0].index: it for it in self.items}
        self.incoming = defaultdict(list)
        for it in self.items:
            for i in it[0].links:
                self.incoming[i].append(it[0].index)
        self.images, self.model_files, self.characters = self.shared.images, self.shared.model_files, self.shared.characters
        self.write, self.write_json = self.shared.write, self.shared.write_json

    # -- output helpers ------------------------------------------------------------------------

    def class_key(self, item):
        return self.shared.class_key(self.dbs[item[0].cls[1]], item[0].cls[0])

    @staticmethod
    def euler(o):
        return euler_xyz(rotation(o.rot))

    @staticmethod
    def find_clip(ref, *dbs):
        for db in dbs:
            clip = scene.read_clip_name(db, ref)
            if clip:
                return clip
        return None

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
            self.images[key] = (digest, (t.width, t.height, t.rgba, t.has_alpha), "soft" if t.has_alpha and is_soft(t.rgba) else t.has_alpha)
            surface = self.surface(tdb, tid)
            if surface:
                self.shared.surfaces.setdefault(digest, surface)
        return self.images[key]

    def flow(self, db, ref):
        """A texture of a "Blended Material" (class 0x72: every water and lava) is made anew for each picture from two others
        (dragon.rfl 0x100258b0): the first slides sideways, the second slides along and is added to it.
        -> {"first", "second": files, "speed": [pictures/s sideways, pictures/s along]} or None. Its own still picture is
        never seen in the original."""
        tdb, tid = db.follow(ref) if db else (None, 0)
        if tdb is None:
            return None
        flows = self.shared.flows
        if (tdb.path, tid) not in flows:
            flows[tdb.path, tid] = None
            mat = srsc.texture_material(tdb.archive("txd"), tid)
            mdb, mid = tdb.follow(mat) if mat else (None, 0)
            cls = mdb.classes().get(mid) if mdb else None
            if cls and cls.rfl == 0x72:
                files = []
                for name in ("First Texture", "Second Texture"):
                    pdb, pid = mdb.follow(cls.fields[name])
                    t = pdb.texture(pid)[0]
                    files.append("fx/flow/%s_%d.png" % (slug(pdb.path.rsplit("/", 1)[-1]), pid))
                    if files[-1] not in self.shared.files:
                        self.shared.write(files[-1], srsc.encode_png(t.width, t.height, t.rgba))
                # The code multiplies the first speed by 0.931, the second by nothing, and never reads "Direction of Flow".
                flows[tdb.path, tid] = {"first": files[0], "second": files[1], "speed": [
                    round(cls.fields["First Speed (lu/s)"] * 0.931, 5), round(cls.fields["Second Speed (lu/s)"], 5)]}
        return flows[tdb.path, tid]

    def surface(self, tdb, tid):
        """-> short name of the material class a texture points at ("grass", "rock", "water"...), or None."""
        a = tdb.archive("txd")
        ref = srsc.texture_material(a, tid) if a else None
        mdb, mid = tdb.follow(ref) if ref else (None, 0)
        cls = mdb.classes().get(mid) if mdb else None
        if cls is None:
            return None
        name = slug(cls.name.lower().replace("material properties", "").replace("material", "")) or "dirt"
        name = "dirt" if name == "s" else name  # the default class is called "Materials"
        self.shared.surface_classes.setdefault(name, (mdb, cls))
        return name

    def name_surfaces(self, glb):
        """Write the surface of its texture into each material's extras."""
        for key, i in glb.material_index.items():
            surface = self.shared.surfaces.get(key[0]) if isinstance(key, tuple) else None
            if surface:
                glb.materials[i].setdefault("extras", {})["surface"] = surface

    def material(self, glb, db, ref, double, additive=False):
        key, image, alpha = self.texture(db, ref) if ref else (None, None, False)
        mode = "BLEND" if additive or alpha == "soft" else "MASK" if alpha else "OPAQUE"
        color = (1, 1, 1, 1) if image else (0.5, 0.5, 0.5, 1)
        mat = glb.material((key, double, mode), image, color, mode, double, emissive=additive)
        flow = self.flow(db, ref) if ref else None
        if flow:
            glb.materials[mat].setdefault("extras", {})["flow"] = flow
        return mat, mode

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
        lights = self.layer_lights().corners[layer.id]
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
                if ref[0] == INVISIBLE_TEX and node == "water_no_collision":
                    continue  # never drawn, and water is not solid (Rift World, Volcano: they showed as sheets of water over the floors)
                if ref[0] == INVISIBLE_TEX:
                    # Invisible cell (texture ref 0xfffe, documented in OpenDrakan Layer.cpp next to the hole 0xffff):
                    # solid but never drawn. Its own node; the engine keeps it for collision and does not draw it.
                    b = glb.batch(INVISIBLE_NODE, glb.material(("invisible", INVISIBLE_NODE), None, **mat_args))
                else:
                    db = self.dbs.get(ref[1])
                    key, image, soft = self.texture(db, (ref[0], 0))
                    args = dict(mat_args)
                    if args.get("alpha") == "BLEND" and not soft:
                        args["alpha"] = "OPAQUE"  # a sheet of ice or rock between two layers
                    mat = glb.material((key, node), image, **args)
                    flow = self.flow(db, (ref[0], 0))
                    if flow:
                        glb.materials[mat].setdefault("extras", {})["flow"] = flow
                    b = glb.batch(node, mat)
                for k in (corners[::-1] if down else corners):
                    b.corner(pts[at[k]], nrm[at[k]], (cell.uv[k][0], 1.0 - cell.uv[k][1]), light=lights[at[k]])

    def layer_lights(self):
        if getattr(self, "_layer_lights", None) is None:
            self._layer_lights = light.LayerLights(self.layers)
        return self._layer_lights

    def placement(self, o):
        r = rotation(o.rot)

        def place(v):
            p = apply(r, (v[0] * o.scale[0], v[1] * o.scale[1], v[2] * o.scale[2]))
            return tuple((p[i] + o.pos[i]) * M_PER_LU for i in range(3))
        return place, r, o.scale[0] * o.scale[1] * o.scale[2] < 0

    def covers(self, entities):
        """Objects big enough for a creature of this level to hide behind (0x10113390): place, radius of the bounding sphere
        and the outer box of record 0x0207 (one corner, then three edges), all in metres."""
        need = [e["params"]["coverVolume"] for e in entities if "coverVolume" in e["params"]]
        out = []
        for o, cls, fields, mdb, model in self.items if need else ():
            if model is None or model.skinned or not (cls.rfl in BAKED | {MOVER, DOOR} or self.is_breakable(cls, fields)):
                continue
            r = mdb.archive("mod").record(0x0207, model.id)
            if r is None:
                continue
            sphere, box = r.get("4f"), r.get("12f")
            if r.one("H") == 0:
                continue  # nothing to bump into
            place, _, _ = self.placement(o)
            corner = place(box[:3])
            edges = [tuple(place(tuple(box[a] + box[3 * k + a] for a in range(3)))[a] - corner[a] for a in range(3)) for k in (1, 2, 3)]
            if math.prod(math.dist((0, 0, 0), e) for e in edges) < min(need):
                continue
            e = {"at": [m(v) for v in o.pos], "radius": m(sphere[3]), "box": [round(v, 3) for part in (corner, *edges) for v in part]}
            if o.index in self.entity_ids:
                e["entity"] = self.entity_ids[o.index]
            elif not o.flags & srsc.OBJ_VISIBLE:
                continue
            out.append(e)
        return out

    def scene_toggled(self):
        """Ids of level objects that a scene of this level shows or hides (sequence action 6). Such an object is the
        scene's actor itself: baked into the static world it stayed drawn whatever the scene did (the book level's
        "Backstory": all ten paintings at once, one picture seen; owner: "the book cutscene still shows only one
        picture"). They are left to the scene player, which draws and toggles them."""
        if getattr(self, "_toggled", None) is None:
            self._toggled, self._actors = set(), set()
            # Only scenes the level plays (the same rule as sequences.export): draft scenes also name the stomp cart
            # and its wheels, which must stay in the world.
            used = {(d.path, i) for o, _, f, _, _ in self.items for v in f.values() for r in (v if isinstance(v, list) else [v])
                    if isinstance(r, srsc.Ref) and r.kind == "sequence" for d, i in [self.dbs[o.cls[1]].follow(r)] if d}
            for db in {d.path: d for d in self.dbs.values() if d}.values():
                if db.path.startswith(self.folder) and db.archive("ssd"):
                    for e in db.archive("ssd").of_type(0x0311):
                        if (db.path, e.id) not in used:
                            continue
                        seq = sequences.read_sequence(db.archive("ssd").record(0x0311, e.id))
                        for a in seq["actors"]:
                            self._actors.add(a["object"])
                            if any(kind == 6 for kind, _, _ in a["actions"]):
                                self._toggled.add(a["object"])
        return self._toggled

    def is_posed(self, item):
        """A jointed "building" that no played scene uses: it stands in its rest pose as part of the level (Wartok Canyons:
        the troll in the web and the queen; Ruined Village: an orc). Before 25 Dec 2026 all of them were left out as actors."""
        o, cls, _, _, model = item
        self.scene_toggled()
        return cls.rfl == BUILDING and model is not None and model.skinned and o.id not in self._actors

    def scene_moved(self):
        """Ids of level objects that a scene without a camera places or moves while the game goes on (the Rift Crystal's
        five barriers round the crystal: 27_solid_in, 28_solid_out ...). They must be entities, not baked scenery.
        So must those a scene with a camera moves (26 Dec 2026): baked, the Volcano's ship lay at the pier while the scene's
        own ship came in, and the clamps round Arokh stayed shut after the scene that opens them. Not in the title level: it
        is nothing but its scenes."""
        if getattr(self, "_moved", None) is None:
            self._moved = set()
            used = {(d.path, i) for o, _, f, _, _ in self.items for v in f.values() for r in (v if isinstance(v, list) else [v])
                    if isinstance(r, srsc.Ref) and r.kind == "sequence" for d, i in [self.dbs[o.cls[1]].follow(r)] if d}
            cameras = {it[0].id for it in self.items if it[1].rfl == sequences.CAMERA_RFL}
            for db in {d.path: d for d in self.dbs.values() if d}.values():
                if db.path.startswith(self.folder) and db.archive("ssd"):
                    for e in db.archive("ssd").of_type(0x0311):
                        if (db.path, e.id) not in used:
                            continue
                        keyed = {a["object"] for a in sequences.read_sequence(db.archive("ssd").record(0x0311, e.id))["actors"]
                                 if any(kind == 0 for kind, _, _ in a["actions"])}
                        if not keyed & cameras or self.level_id != "intro":
                            self._moved |= keyed
        return self._moved

    def build_world(self):
        solid, visual = Glb(), Glb()
        moving = effects.morph_layers(self)
        for layer in self.layers:
            if layer.id in moving:
                continue  # a Landscape Morph moves it: a model of its own (effects.terrain_morph)
            if layer.kind == srsc.LAYER_BETWEEN:
                self.add_layer(visual, "water_no_collision", layer, alpha="BLEND", double=True)
            else:
                self.add_layer(solid, "terrain_ceiling" if layer.kind == srsc.LAYER_CEILING else "terrain_floor", layer)
        self.skipped, trunks = Counter(), []
        for o, cls, fields, mdb, model in self.items:
            if model is None or cls.rfl not in BAKED | {MOVER, LADDER} or self.is_breakable(cls, fields):
                continue
            if scene.is_machine(self, (o, cls, fields, mdb, model)):
                continue
            if cls.rfl == CRYSTAL and (o.links or self.incoming[o.index]):
                continue  # picked up: an entity of its own
            if scene.is_scripted_break(self, (o, cls, fields, mdb, model)):
                continue  # broken by the scripts: an entity of its own
            if not o.flags & srsc.OBJ_VISIBLE:
                self.skipped["hidden statics"] += 1
                continue
            if o.id in self.scene_toggled() and not model.skinned:
                self.skipped["shown and hidden by a scene (drawn by the scene player)"] += 1
                continue
            if cls.name.startswith("Bounding Box") and not model.skinned:
                # An invisible wall: a box with a fully transparent texture (Ruined Village: the lair overlook, beside
                # the temple seal, gaps by the priests' door). Solid, never drawn: kept in the invisible node.
                place, spin, flip = self.placement(o)
                probe = Glb()
                self.add_model(probe, lambda mode: "objects", mdb, model, place, spin, flip)
                dst = solid.batch(INVISIBLE_NODE, solid.material(("invisible", INVISIBLE_NODE), None))
                for parts in probe.meshes.values():
                    for batch in parts.values():
                        for c in batch.idx:
                            dst.corner(batch.pos[3 * c:3 * c + 3], batch.nrm[3 * c:3 * c + 3], batch.uv[2 * c:2 * c + 2])
                self.skipped["invisible walls (Bounding Box)"] += 1
                continue
            if (model.skinned and not self.is_posed((o, cls, fields, mdb, model))) or cls.name.startswith("Fire Fly Axis"):
                self.skipped["posed cutscene actors" if model.skinned else "editor markers"] += 1
                continue
            place, spin, flip = self.placement(o)
            solid_ok = cls.rfl not in (MOVER, LADDER)  # Rynn climbs the strip, so the rungs must not push her away
            lit = self.layer_lights().of_object(o.pos)
            probe = Glb()
            tree = bool(TREE.search(cls.name))
            if tree:
                trunks.append([round(c, 2) for c in place((0, 0, 0))])
            self.add_model(probe, lambda mode: (TREE_NODE if tree else "objects") if mode == "OPAQUE" and solid_ok else "decor_no_collision",
                           mdb, model, place, spin, flip)
            for node, parts in probe.meshes.items():
                target = solid if node in ("objects", TREE_NODE) else visual
                keys = {i: k for k, i in probe.material_index.items()}
                for mat, batch in parts.items():
                    key, double, mode = keys[mat]
                    src = probe.materials[mat]
                    tex = src["pbrMetallicRoughness"].get("baseColorTexture")
                    i = target.material((key, double, mode), probe.images[tex["index"]] if tex else None,
                                        src["pbrMetallicRoughness"]["baseColorFactor"], mode, double, "emissiveTexture" in src)
                    dst = target.batch(node, i)
                    for c in batch.idx:
                        n = batch.nrm[3 * c:3 * c + 3]
                        dst.corner(batch.pos[3 * c:3 * c + 3], n, batch.uv[2 * c:2 * c + 2], light=lit(n) if lit else (255, 255, 255, 255))
        for glb, flag in ((solid, True), (visual, False)):
            # Each material carries the surface of its texture: the engine picks footsteps by it.
            self.name_surfaces(glb)
            glb.pack_atlases()
            for name in glb.meshes:
                glb.extras[name] = {"collision": flag}
                if name == TREE_NODE:
                    glb.extras[name].update(footing=False, trunks=trunks)
        return solid, visual

    @staticmethod
    def is_breakable(cls, fields):
        return cls.rfl == BUILDING and 0 < fields.get("Initial Health", 0) <= 100 and bool(BREAKABLE.search(cls.name))

    # -- models --------------------------------------------------------------------------------

    def pieces_of(self, o, f):
        """What a building bursts into (generators of its own pieces) and what its blast does to those near it."""
        out = {}
        for key, field in (("burst", "Explosion Generator"), ("blast", "2D Explosion Object")):
            ref = f.get(field)
            made = self.shared.value(self.dbs[o.cls[1]], ref) if ref and ref != (0, 0) else None
            if isinstance(made, dict) and made.get("class"):
                out[key] = made["class"]
        return out

    def station_clips(self):
        """Every "Anim to Play" of the way points that creatures of any level walk, by model: {(file, id): {name: clip}}.
        Always from all levels, so that a model file is the same whichever levels are exported."""
        if self.shared.stations is None:
            self.shared.stations = found = {}
            for path in sorted(n for n in self.shared.game.names() if n.endswith(".lvl") and not n.startswith("multiplayer/")):
                _, deps, _, objects = srsc.parse_level(srsc.Srsc(self.shared.game.read(path)))
                base = path.rsplit("/", 1)[0]
                dbs = {i: self.pool.get(srsc.resolve(base, p)) for i, p in deps.items()}
                things = {}
                for o in objects:
                    cls = dbs[o.cls[1]].classes().get(o.cls[0]) if dbs.get(o.cls[1]) else None
                    if cls is not None:
                        things[o.index] = (o, cls)
                for o, cls in things.values():
                    if cls.rfl not in ENEMIES:
                        continue
                    mdb, mid = dbs[o.cls[1]].follow(cls.model)
                    # Its own clips where the level changes a field of its class: sitting, on guard, asleep (26 Dec 2026).
                    for value in o.fields.values() if mdb and mid else ():
                        for ref in value if isinstance(value, list) else [value]:
                            clip = scene.read_clip_name(dbs[o.cls[1]], ref) if getattr(ref, "kind", None) == "clip" and tuple(ref) != (0, 0) else None
                            if clip:
                                found.setdefault((mdb.path, mid), {}).setdefault(clip["name"], clip)
                    todo, seen = list(o.links), set()
                    while todo:
                        i = todo.pop()
                        if i in seen or i not in things or things[i][1].rfl != WAYPOINT:
                            continue
                        seen.add(i)
                        w, wcls = things[i]
                        todo.extend(w.links)
                        refs = dict(wcls.fields, **w.fields).get("Anim to Play") or []
                        for ref in refs if isinstance(refs, list) else [refs]:
                            clip = scene.read_clip_name(dbs[w.cls[1]], ref) if isinstance(ref, tuple) and ref != (0, 0) else None
                            if clip and mdb and mid:
                                found.setdefault((mdb.path, mid), {}).setdefault(clip["name"], clip)
        return self.shared.stations

    def model_file(self, cls, mdb, model, name=None, animated=None, weapon=None):
        """Write models/<name>.glb once. Characters are re-based so that y = 0 is at their feet.

        animated: (class database, class fields) of a character whose skeleton and clips are exported too.
        weapon: a placed object's own "Weapon Object" when it differs from its class's (another weapon, or (0, 0) for
        none); such a character gets its own file, models/<name>_<weapon>.glb or <name>_unarmed.glb.
        """
        if model is None or not model.polys:
            return None, 0.0
        key = (mdb.path, model.id) if weapon is None else (mdb.path, model.id, tuple(weapon) if isinstance(weapon, tuple) else weapon)
        if key not in self.model_files:
            name = name or slug(cls.name)
            if weapon is not None and animated:
                held_ref = self.held_weapon(animated[0], {"Weapon Object": weapon}, with_class=True)
                name += "_" + (slug(held_ref[2].name) if held_ref else "unarmed")
            while "models/%s.glb" % name in self.files:
                name += "_b"
            foot = min(v[1] for v in model.verts) if model.skinned else 0.0
            glb, weights = Glb(), None
            if animated and model.skinned:
                who = Character(*animated, mdb, model, CLIPS.get(cls.rfl, ENEMY_CLIPS),
                                stations=self.station_clips().get((mdb.path, model.id)) if cls.rfl in ENEMIES else None)
                if cls.rfl == BOSS:  # his neck starts in the ground; only "ready" repeats
                    who.foot, who.low = 0.0, {}
                    for k, c in who.clips.items():
                        c["loop"] = k in ("ready", "upright")
                if cls.rfl == 0x41:  # birds and bats: they fly, so nothing puts their feet on the ground
                    who.foot, who.low = 0.0, {}
                    if not who.clips:
                        # The crow's class names no clip. Clip 659 "flying" lies right before the bat's (660) in the same
                        # archive and fits its six joints: taken as the crow's (inferred, see ORIGINAL_ENGINE_NOTES.md).
                        clip = read_clip(self.shared.pool.get(CROW_CLIP[0]), CROW_CLIP[1])
                        if clip and len(clip["tracks"]) == len(who.joints):
                            who.clips["flying"] = clip
                if who.foot is not None:  # stand on the ground in the idle pose, not in the bind pose
                    foot, weights, glb.skin = who.foot, who.weights, who.skin(M_PER_LU)
                if cls.rfl == PLAYER and "dodge" in who.clips:
                    # The original roll moves Rynn by its own root motion over the whole clip (Wave 6 timing pass).
                    roll = who.clips["dodge"]
                    a, b = roll["tracks"][0][0][1][9:12], roll["tracks"][0][-1][1][9:12]
                    self.player_roll = (math.hypot(b[0] - a[0], b[2] - a[2]) * M_PER_LU, roll["duration"])
                    self.player_moves = {n: clip_move(who.clips[n], n) for n in MOVE_CLIPS if n in who.clips}
                if who.more:
                    rest = Glb()
                    rest.skin = who.only_more().skin(M_PER_LU)
                    self.add_model(rest, lambda mode: name, mdb, model, lambda v: (v[0] * M_PER_LU, (v[1] - foot) * M_PER_LU, v[2] * M_PER_LU), None,
                                   weights=who.weights)
                    self.shared.write_once("models/more/%s.glb" % name, rest.to_bytes())
                self.characters[name] = {"clips": {k: round(c["duration"], 2) for k, c in who.clips.items()},
                                         "missing": who.missing, "joints": len(who.joints)}
            self.add_model(glb, lambda mode: name, mdb, model,
                           lambda v: (v[0] * M_PER_LU, (v[1] - foot) * M_PER_LU, v[2] * M_PER_LU), None,
                           weights=weights)
            for pdb, piece in self.break_pieces.get((mdb.path, model.id), []):
                if piece is not None and piece.polys:
                    self.add_model(glb, lambda mode: name, pdb, piece,
                                   lambda v: (v[0] * M_PER_LU, v[1] * M_PER_LU, v[2] * M_PER_LU), None)
            fields = dict(animated[1], **({"Weapon Object": weapon} if weapon is not None else {})) if animated else None
            there = {n["name"] for n in glb.skin["extra"]} if glb.skin and cls.rfl not in (PLAYER, AROKH) else set()
            for mesh, node in MOUNTS.items():
                hung = self.held_weapon(animated[0], fields, key=MOUNTED_BY[mesh]) if node in there else None
                if hung:
                    self.add_model(glb, lambda mode: mesh, *hung, lambda v: tuple(c * M_PER_LU for c in v), None)
            # What each part is made of (flesh, plate armour, shell): a blade sounds by the spot it strikes (0x100df770).
            self.name_surfaces(glb)
            rel = self.shared.write_once("models/%s.glb" % name, glb.to_bytes())
            more = self.break_pieces.get((mdb.path, model.id), [])
            if more:  # each piece breaks for itself (0x100287e0): one file for each as well
                files = []
                for i, (pdb, piece) in enumerate([(mdb, model)] + more):
                    if piece is not None and piece.polys:
                        one = Glb()
                        self.add_model(one, lambda mode: "%s_piece_%d" % (name, i), pdb, piece, lambda v: tuple(c * M_PER_LU for c in v), None)
                        files.append(self.shared.write_once("models/%s_piece_%d.glb" % (name, i), one.to_bytes()))
                self.shared.floor_pieces[rel] = files
            self.model_files[key] = (rel, foot, glb.triangles())
        return self.model_files[key][:2]

    def boss_params(self, o, cls, f):
        """One head of Navaros (class 0x5C, dragon.rfl 0x1011d860). Everything here is a class field of his."""
        db = self.dbs[o.cls[1]]
        mdb, mid = db.follow(cls.model)
        joints = read_skeleton(mdb, mid)
        node = lambda key: joint_node(f[key], joints[f[key]][0])
        classes = lambda key: [v["class"] for v in self.shared.value(db, f.get(key) or []) if v.get("class")]
        p = {"hp": f["Initial Health"], "maxHp": f["Initial Health"], "reactionDamage": f["Damage needed to cause reaction"],
             "vulnerableSeconds": f["Vulnerability duration (s)"], "idleSeconds": f["Default Idle Time (s)"],
             "idleAfterReaction": f["Idle Time after damage reaction (s)"], "turnSpeed": f["Max Turn Speed (rot/s)"],
             "turnAcceleration": f["Turn Acceleration (rot/s^2)"],
             "sectors": [f["Rotation range for %d heads (deg)" % n] for n in (2, 3, 4)],
             "dodgePct": f["Percent Chance of Dodge (0-100)"], "damage": f["Physical Attack Damage"],
             "attackSpeed": f["Attack Speed (0-1)"], "range": m(f["Outer Attack Range (lu)"]),
             "neck": [joint_node(i, joints[i][0]) for i in f["Bend Channel List"]], "head": node("Head Channel"),
             "mouth": node("Weapon Channel"), "weapons": classes("Weapon Objects"), "gibs": classes("Gib Generators"),
             "touch": [joint_node(i, joints[i][0]) for i in f["Dmg Inflicting Chans"]],
             "sounds": {}, "ambientPeriod": [f["Ambient Sound Period (s)"], f["Ambient Sound Period Deviation (2)"]],
             "dormant": bool(f["Emerge only when triggered?"])}
        for key, field in (("maul", "Bite Sound"), ("reel", "Vulnerable Sound"), ("death", "Death Sound"), ("ambient", "Ambient Sound")):
            v = self.shared.value(db, f.get(field))
            if isinstance(v, dict) and v.get("sound"):
                p["sounds"][key] = v["sound"]
        hdb, hid = db.follow(f["Headless Model"])
        body = read_skeleton(hdb, hid)
        glb, model = Glb(), hdb.model(hid)
        clip = read_clip(*db.follow(cls.fields["Death Animation"]))
        glb.skin = other_body(joints, clip, body, M_PER_LU, "death")
        self.add_model(glb, lambda mode: "headless", hdb, model, lambda v: tuple(c * M_PER_LU for c in v), None,
                       weights=vertex_weights(body, len(model.verts)))
        p["headless"] = self.shared.write_once("models/navaros_headless.glb", glb.to_bytes())
        return p

    def outfit(self, db, cls, fields):
        """Write Rynn's body in this armour: same skeleton and node names as rynn.glb, which has the clips."""
        mdb, mid = db.follow(fields.get("Armor Model", (0, 0)))
        player = next(i for i in self.items if i[1].rfl == PLAYER)
        rel = "models/rynn_%s.glb" % slug(cls.name)
        if not mdb or (mdb.path, mid) == (player[3].path, player[4].id) or rel in self.files:
            return rel if rel in self.files else None
        model = mdb.model(mid)
        base = self.model_files[player[3].path, player[4].id][1]
        who = Character(self.dbs[player[0].cls[1]], player[1].fields, mdb, model, PLAYER_CLIPS)
        who.foot, who.clips = base, {}
        glb = Glb()
        glb.skin = who.skin(M_PER_LU)
        self.add_model(glb, lambda mode: "rynn", mdb, model,
                       lambda v: (v[0] * M_PER_LU, (v[1] - base) * M_PER_LU, v[2] * M_PER_LU), None, weights=who.weights)
        self.write(rel, glb.to_bytes())
        return rel

    @staticmethod
    def held_weapon(db, fields, with_class=False, key="Weapon Object"):
        """-> (model database, model) of the weapon (or shield, or eyes) that a character carries, or None. with_class: also its class."""
        ref = fields.get(key, (0, 0))
        wdb, wid = db.follow(ref) if isinstance(ref, tuple) and ref[0] else (None, 0)
        weapon = wdb.classes().get(wid) if wdb and wid else None
        mdb, mid = wdb.follow(weapon.model) if weapon else (None, 0)
        model = mdb.model(mid) if mdb and mid else None
        if not (model and model.polys):
            return None
        return (mdb, model, weapon) if with_class else (mdb, model)

    # -- entities ------------------------------------------------------------------------------

    def patrol(self, o):
        """An enemy's waypoints, as the original picks them by each waypoint's "Move To When..." (0 Idle, 1 Player
        Seen, 2 Fleeing, 3 Message Received, 4 Player Unreachable). The idle chain is its patrol (one point: go there
        and stay; loopTo: index to continue at); the message chain, if any, is messagePath, taken when a detector
        sends it "Move to WayPoint". A first idle waypoint with "Ignore Player?" holds it there without noticing her."""
        def is_wp(i):
            return i in self.by_index and self.by_index[i][1].rfl == WAYPOINT

        def chain(start):
            path, cur = [], start
            while cur is not None and cur not in path:
                path.append(cur)
                cur = next((i for i in self.by_index[cur][0].links if is_wp(i)), None)
            return path, (path.index(cur) if cur is not None else None)

        def when(i):
            return self.by_index[i][2].get("Move To When...", 0)

        def events(path):
            """Scripted stops: a waypoint linked to other objects (a Wartok waving others over, pounding a boulder
            loose) holds the walker for its "Anim to Play" clips, then sends "Message to send" to those objects."""
            ev = []
            for n, i in enumerate(path):
                wo, _, wf = self.by_index[i][:3]
                targets = [t for t in wo.links if t in self.by_index and not is_wp(t)]
                if not targets or not wf.get("Message to send"):
                    continue
                refs = wf.get("Anim to Play") or []
                refs = refs if isinstance(refs, list) else [refs]
                hold = 0.0
                for ref in refs:
                    clip = scene.read_clip_name(self.dbs[wo.cls[1]], ref) if isinstance(ref, tuple) and ref != (0, 0) else None
                    hold += clip["duration"] if clip else 1.0
                ev.append({"at": n, "message": wf["Message to send"], "targets": targets, "hold": round(hold, 3)})
            return ev

        out = {}
        starts = [i for i in o.links if is_wp(i)]
        idle = next((i for i in starts if when(i) == 0), None)
        message = next((i for i in starts if when(i) == 3), None)
        seen = next((i for i in starts if when(i) == 1), None)
        if idle is None and message is None and starts:
            idle = starts[0]
        if idle is not None:
            path, loop = chain(idle)
            out.update({"waypoints": [[m(c) for c in self.by_index[i][0].pos] for i in path], "loopTo": loop})
            if events(path):
                out["pathEvents"] = events(path)
            if self.by_index[idle][2].get("Ignore Player?"):
                out["holdIgnoringPlayer"] = True
        if message is not None:
            path, loop = chain(message)
            out["messagePath"] = {"waypoints": [[m(c) for c in self.by_index[i][0].pos] for i in path], "loopTo": loop,
                                  "run": self.by_index[message][2].get("Move To By...", 0) == 1}
            if events(path):
                out["messagePath"]["events"] = events(path)
            if self.by_index[message][2].get("Ignore Player?"):
                out["messagePath"]["ignorePlayer"] = True  # walks its way without turning on Rynn
        if seen is not None:
            # "Player Seen": on first sight it goes there instead of attacking (Ruined Village: a Wartok runs to
            # waypoint 1184, waves and calls two others over with "Move to WayPoint"), then fights.
            path, loop = chain(seen)
            out["seenPath"] = {"waypoints": [[m(c) for c in self.by_index[i][0].pos] for i in path], "loopTo": loop,
                               "run": self.by_index[seen][2].get("Move To By...", 0) == 1}
            if events(path):
                out["seenPath"]["events"] = events(path)
        return out

    def hangs_from(self, pos):
        """Height (LU) of the ceiling a crawler is placed at, or None. The original (0x100e5020, layer finder 0x10002c60 with
        0x11) asks for the layer nearest to it, up or down, without water layers and holes; a ceiling: it hangs there."""
        x, y, z = pos
        col, row = math.floor(x), math.floor(z)
        fx, fz, best = x - col, z - row, None
        for layer in self.layers:
            c, r = col - layer.x, row - layer.z
            if layer.kind == srsc.LAYER_BETWEEN or not (0 <= c < layer.width and 0 <= r < layer.height):
                continue
            cell = layer.cells[r * layer.width + c]
            i = r * (layer.width + 1) + c
            a, b, d, e = layer.verts[i], layer.verts[i + 1], layer.verts[i + layer.width + 1], layer.verts[i + layer.width + 2]
            if cell.flip:  # diagonal a-e
                left, h = fz >= fx, (a + (e - d) * fx + (d - a) * fz) if fz >= fx else (a + (b - a) * fx + (e - b) * fz)
            else:  # diagonal b-d
                left, h = fx + fz <= 1, (a + (b - a) * fx + (d - a) * fz) if fx + fz <= 1 else (e + (d - e) * (1 - fx) + (b - e) * (1 - fz))
            if (cell.left if left else cell.right)[0] == 0xFFFF:
                continue
            if best is None or abs(h - y) < abs(best[0] - y):
                best = (h, layer.kind)
        return best[0] if best and best[1] == srsc.LAYER_CEILING else None

    def web_model(self, db, ref):
        """The thread a crawler comes down on ("Web Object"), written once; its own size, origin as in the original."""
        wdb, wid = db.follow(ref) if isinstance(ref, tuple) and ref[0] else (None, 0)
        cls = wdb.classes().get(wid) if wdb and wid else None
        mdb, mid = wdb.follow(cls.model) if cls else (None, 0)
        return self.model_file(cls, mdb, mdb.model(mid))[0] if mdb and mid else None

    def build_entities(self):
        ents, ids, count = [], {}, Counter()
        lights = [(o.pos, f) for o, c, f, _, _ in self.items if c.rfl == LIGHT]
        names = (SPIDER, SCAVENGER)
        keys = {f.get("Lock Code"): slug(c.name) for _, c, f, _, _ in self.items if c.rfl == KEY}
        self.dropped = Counter()

        def add(item, kind, params, name=None, use_model=True, rot=True):
            o, cls, f, mdb, model = item
            animated = (self.dbs[o.cls[1]], cls.fields) if cls.rfl in ENEMIES or cls.rfl in (AROKH, BOSS) else None
            # A placed enemy can carry another weapon than its class, or none (Ruined Village's cellar Wartok).
            weapon = f.get("Weapon Object") if animated and "Weapon Object" in o.fields and o.fields["Weapon Object"] != cls.fields.get("Weapon Object") else None
            path, foot = self.model_file(cls, mdb, model, name, animated, weapon) if use_model else (None, 0.0)
            stem = name or slug(cls.name)
            count[stem] += 1
            e = {"id": "%s_%02d" % (stem, count[stem]), "type": kind, "className": display(cls.name),
                 "position": [m(o.pos[0]), m(o.pos[1] + foot * o.scale[1]), m(o.pos[2])],
                 "rotation": euler_xyz(rotation(o.rot)) if rot else [0, 0, 0],
                 "scale": [round(s, 4) for s in o.scale], "model": path, "params": params}
            ids[o.index] = e["id"]
            ents.append((item, e))
            if path in self.shared.floor_pieces and "breakFloor" in params:
                params["breakFloor"]["pieces"] = self.shared.floor_pieces[path]
            if path and params.get("weaponId"):
                self.shared.item_models[params["weaponId"]] = path  # several bows share one model

        for item in self.items:
            o, cls, f, mdb, model = item
            visible = bool(o.flags & srsc.OBJ_VISIBLE)
            if is_enemy(cls) and model:
                carried = self.held_weapon(self.dbs[o.cls[1]], f, True) if cls.rfl in (ORC, KNIGHT, GOBLIN) else None
                if carried and carried[2].fields.get("Player Weapon"):
                    # It falls out of its hand (0x10103110) and she may take it (0x10070680): a model of its own,
                    # written last so that no other class or model gets another name by it.
                    self.shared.dropped_weapons.append((self, self.dbs[o.cls[1]], f["Weapon Object"], carried))
                hp = f["Initial Health"]
                p = {"hp": hp, "maxHp": hp, "aggroRadius": m(f["Detect Radius (lu)"]), "patrolRadius": 4.0,
                     "dormant": not visible, "fieldOfViewDeg": f["Field of Vision"],
                     "hearingRadius": m(f["Hearing Distance (lu)"]), "fleeBelowHp": f["Flee Health Limit"]}
                # Class fields the engine reads directly (each optional there): chase give-up distance, patrol walking
                # speed, fastest turn and armour.
                for key, field, conv in (("breakOffRadius", "Break Off Radius (lu)", m), ("walkSpeed", "Walk Speed (lps)", m),
                                         ("turnSpeedDeg", "Max Turn Speed (rot/s)", lambda v: round(v * 360, 2)),
                                         ("armorPct", "Armor %", lambda v: v),
                                         # Ducking: chance, clip speed, counter-attack chance, and how near Rynn's swing.
                                         ("defensePct", "Defense %(0-100)", lambda v: v), ("defenseSpeed", "Defense Speed", lambda v: v),
                                         ("defenseAttackPct", "Defense Attack %(0-100)", lambda v: v),
                                         ("defendRadius", "Defend Radius (lu)", m)):
                    if isinstance(f.get(field), (int, float)) and f[field] >= 0:
                        p[key] = conv(f[field])
                p.update(self.patrol(o))
                if cls.rfl == SPIDER and "Let Go" in f and (above := self.hangs_from(o.pos)) is not None:
                    p["hangsFrom"] = m(above)
                    web = self.web_model(self.dbs[o.cls[1]], f.get("Web Object"))
                    if web:
                        p["web"] = web
                if cls.rfl == ORC and f.get("Seek Cover Percentage(0-100)"):
                    # What it hides behind must be this big (m^3): 0x10113390 compares squares, (box)^2 >= (own)^2 / 8.
                    own = body_volume(mdb, model.id)
                    if own:
                        p["coverVolume"] = round(own * o.scale[0] * 0.125 ** 0.5 * M_PER_LU ** 3, 3)
                if hp <= 0:  # placed already dead (Ruined Village's wartok_plate_22 has -50): a corpse, not an enemy
                    base = cls.fields.get("Initial Health", 0)
                    p.update({"hp": 0, "maxHp": base if isinstance(base, (int, float)) and base > 0 else 1, "startDead": True})
                drops = self.drops(o, f.get("Death Items Discarded", []))
                if drops:
                    p["drops"] = drops
                name = None
                if cls.rfl not in names:
                    p["friendlyFire"] = cls.rfl == ORC
                    if ENEMIES[cls.rfl] == "enemy_wartok":
                        p["variant"] = "plate" if re.search("plate|chain|knight", cls.name, re.I) else "leather"
                    if cls.name.startswith("Orc "):
                        name = "wartok_" + p["variant"]
                    else:
                        p["species"] = slug(cls.name)
                if cls.rfl in FLYERS:
                    p.update(flightRadius=m(f["Strafe Radius (lu)"]), flightFloor=m(f["Flight Floor (lu)"]), damage=f["Physical Attack Damage"])
                add(item, ENEMIES[cls.rfl], p, name)
            elif cls.rfl == BOSS and model:
                add(item, "enemy_boss", self.boss_params(o, cls, f), "navaros")
            elif cls.rfl == AROKH:
                add(item, "mount_arokh", {"arokhId": "arokh", "hidden": not visible, "hp": f["Begin Health"],
                                          "initialMode": f["Initial Mode"], "saddleNode": "j_%02d_saddle" % f["Saddle Channel"], "jawNode": "j_%02d_jaw" % f["Jaw Channel"],
                                          "riderOffsetY": m(self.rider_foot)}, "arokh")
            elif cls.rfl == LEVEL_EXIT:
                target = f["Transition To..."].replace("/", "\\").split("\\")[-1].lower()
                if target.endswith(".lvl"):
                    portal = {"targetLevel": slug(target[:-4]), "targetSpawn": "player", "onMessageOnly": True,
                              "triggeredBy": self.sources(o.index)}
                    # Original class fields: the scene played as Rynn leaves through this exit, and the one played as
                    # she comes back through it (Ruined Village's altar: "Book 1B" out to the book, "Entrance Stomp"
                    # on return).
                    db = self.dbs[o.cls[1]]
                    for key, field in (("exitScene", "ExitSequence"), ("entranceScene", "Entrance Sequence")):
                        seq = self.shared.value(db, f.get(field)) if f.get(field) is not None else None
                        if isinstance(seq, dict) and seq.get("sequence"):
                            portal[key] = seq["sequence"]
                    if f.get("Maintain Player Position"):
                        portal["keepPosition"] = True
                    add(item, "zone_portal", portal, "exit_" + slug(target[:-4]), False)
            elif scene.is_scripted_break(self, item) and not self.is_breakable(cls, f):
                # hp 0: only a script breaks it. "message": what its links get as it breaks.
                p = {"hp": max(0, f.get("Initial Health", 0)), "drops": [], "scripted": True, "message": f.get("Message To Send", 0)}
                p.update(self.pieces_of(o, f))
                if not visible:
                    p["hidden"] = True
                if not model.polys:
                    p["bounds"] = [[m(pick(v[a] for v in model.verts)) for a in range(3)] for pick in (min, max)]
                add(item, "prop_destructible", p, use_model=bool(model.polys))
            elif scene.is_machine(self, item):
                add(item, "prop_static", scene.machine_params(self, item))
            elif cls.rfl in ITEMS and model:
                # Arrow packs, magic potions and elemental crystals: counted items. Taking one sends its links an On (the
                # Ruined Village's Fire Crystal wakes a hidden scavenger). Their rules are class fields in classes.json.
                if not visible and not self.incoming[o.index] and o.id not in self.scene_toggled():
                    self.dropped["hidden pickups"] += 1
                    continue
                add(item, "pickup_item", self.item_params(cls, f))
                if not visible:
                    ents[-1][1]["params"]["hidden"] = True
            elif cls.rfl == BOW and model and (visible or self.incoming[o.index]):
                add(item, "pickup_weapon", {"weaponId": slug(cls.name), "bow": True})
                if not visible:
                    ents[-1][1]["params"]["hidden"] = True
            elif cls.rfl == TURRET and model and visible:
                add(item, "enemy_ballista", self.turret_params(o, cls, f))
            elif cls.rfl == CRYSTAL and visible and model and (o.links or self.incoming[o.index]):
                # A crystal that scripts react to (the temple's Heron's Soul Crystal: taking it drops the ring floor and
                # starts the lift) is picked up, not baked into the scenery.
                add(item, "pickup_key", {"keyId": slug(cls.name), "label": display(f.get("DisplayName") or cls.name)})
            elif cls.rfl in (WEAPON, HEALTH, KEY, ARMOR):
                if not visible and not self.incoming[o.index] and o.id not in self.scene_toggled():  # carried by enemies, or nothing ever shows it (a scene may: the farmer's mine key)
                    self.dropped["hidden pickups"] += 1
                    continue
                if cls.rfl == WEAPON:
                    add(item, "pickup_weapon", dict({"weaponId": slug(cls.name), "damage": f["Damage Maximum"]},
                                                       **({"takeable": False} if f.get("Player Weapon") == 0 else {})))  # 0x10070680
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
                if not visible:
                    ents[-1][1]["params"]["hidden"] = True  # a script shows it
            elif cls.rfl == DOOR:
                need = [keys.get(self.by_index[i][2].get("Lock Code")) for i in o.links
                        if i in self.by_index and self.by_index[i][1].rfl == LOCK]
                if model is None:
                    continue
                xs = [v[0] for v in model.verts]
                # "Open Direction" (dragon.rfl 0x100470a0, 0x10047470): 0 and 1 swing on the hinge, both ways; 2 slides up,
                # 3 down, 4 and 5 sideways along the door's own x axis (minus, plus), "Move Distance" at "Open Speed".
                way = f.get("Open Direction", 0)
                slides = way >= 2
                if slides:
                    d = f["Move Distance (lu)"]
                    if way in (2, 3):
                        offset = [0, m(d if way == 2 else -d), 0]
                    else:
                        offset = [m(c) for c in apply(rotation(o.rot), (-d if way == 4 else d, 0, 0))]
                else:  # contract has no hinge: slide sideways by the door width, real angle in openAngle
                    reach = max(xs) if abs(max(xs)) > abs(min(xs)) else min(xs)
                    offset = [m(-c) for c in apply(rotation(o.rot), (reach, 0, 0))]
                p = {"locked": bool(f["Locked"]), "requiresKey": need[0] if need else None, "openOffset": offset}
                if not slides:
                    sign = 1 if way else -1
                    p["openAngle"] = round(sign * f["Opened Rotation Angle"], 4)
                else:
                    p["openSpeed"], p["closeSpeed"] = m(f["Open Speed (lu/s)"]), m(f["Close Speed (lu/s)"])
                p["bounce"] = max(0, min(0.5, f.get("Bounce Multiplier (0.0 - 0.5)", 0)))
                p["lockAfterClosing"] = bool(f.get("Lock After Closing"))
                noise = {}
                for key, field in (("openStart", "Open Start Sound"), ("openLoop", "Open Looped Sound"), ("openStop", "Open Stop sound"),
                                   ("closeStart", "Close Start Sound"), ("closeLoop", "Close Looped Sound"),
                                   ("closeStop", "Close Stop Sound"), ("bang", "Bang Hinges Sound")):
                    ref = f.get(field)
                    got = self.shared.sound(self.dbs[o.cls[1]], ref) if ref and ref != (0, 0) else None
                    if got:
                        noise[key] = got
                if noise:
                    p["sounds"] = noise
                said = [x for x in (self.shared.sound(self.dbs[o.cls[1]], r) for r in f.get("Rynn's 'It's Locked Sound'") or []) if x]
                if said:
                    p["lockedSounds"] = said  # Rynn's "It's locked" line (the original shows no text)
                add(item, "door", p, "gate_iron" if "iron" in cls.name.lower() else None)
            elif cls.rfl == SWITCH and (model or cls.name.startswith("Switch")):
                # Every switch of the original: levers, candle levers, buttons, cranks. Its own motion: "type" 0 turns
                # about its x axis from +half to -half of "degrees", 1 slides "distance" along its y axis, 2 keeps
                # turning. It sends its message when the motion ends ("seconds"). "once": it stays on (field "Switch
                # Type" 0 of index 0). Confirmed in dragon.rfl 0x10040870 / 0x10040bb0 / 0x10040dd0.
                db = self.dbs[o.cls[1]]
                snd = [f.get(n) for n in ("On Sound", "Off Sound")]
                p = {"targetId": None, "requiresKey": None, "motion": {
                    "type": f.get("Switch Type", 0), "degrees": round(f.get("Total Rotation (degrees)", 20.0), 3),
                    "distance": round(f.get("Total Distance (wu)", 0.0) / 2048 * M_PER_LU, 4),
                    "seconds": round(f.get("Total Rotation Time", 0.5), 3)},
                    "once": f.get("Switch Use", 1) < 1, "active": bool(f.get("Activated", 1)),
                    "sounds": [self.shared.sound(db, x) if x and x[0] else None for x in snd]}
                if not visible:
                    p["hidden"] = True
                add(item, "lever", p, "lever" if cls.name.startswith("Switch") else None)
            elif cls.rfl in (DETECTOR, PLATE):
                # Sound Triggers too: they start the level's scripted sounds (Rynn's spoken hints, rock slides).
                size = max((abs(v[a]) * o.scale[a] for v in model.verts for a in (0, 2)), default=0.5) if model else 0.5
                if cls.rfl == PLATE:
                    size = 0.2
                tp = {"radius": m(size), "event": slug(cls.name)}
                if cls.rfl == DETECTOR and not f.get("Detect Only Once?", 1):
                    tp["once"] = False  # original "Detect Only Once?" 0: fires again each time she comes back in
                add(item, "trigger", tp, "trigger_" + slug(cls.name), False)
                if cls.rfl == DETECTOR and model and model.verts:
                    # The original detects inside the detector's own model; the circle above is only the fallback for
                    # engines without boxes. Box in the model's frame, turned with the object: centre, half sizes and
                    # its two horizontal axes (world x/z of the model's x and z).
                    lo = [min(v[a] for v in model.verts) * o.scale[a] for a in range(3)]
                    hi = [max(v[a] for v in model.verts) * o.scale[a] for a in range(3)]
                    mid = apply(rotation(o.rot), tuple((lo[a] + hi[a]) / 2 for a in range(3)))
                    ax, az = (apply(rotation(o.rot), unit) for unit in ((1, 0, 0), (0, 0, 1)))
                    ents[-1][1]["params"]["box"] = {
                        "center": [m(o.pos[a] + mid[a]) for a in range(3)],
                        "half": [m((hi[a] - lo[a]) / 2) for a in range(3)],
                        "axes": [[round(ax[0], 4), round(ax[2], 4)], [round(az[0], 4), round(az[2], 4)]],
                    }
                if cls.rfl == PLATE and model and model.verts:
                    # The three temple plates share one origin (the pit's centre); each plate is drawn off it. Detect it
                    # where its own model is, and as wide as the plate.
                    lo = [min(v[a] for v in model.verts) for a in range(3)]
                    hi = [max(v[a] for v in model.verts) for a in range(3)]
                    mid = apply(rotation(o.rot), tuple((lo[a] + hi[a]) / 2 * o.scale[a] for a in range(3)))
                    e = ents[-1][1]
                    e["position"] = [m(o.pos[0] + mid[0]), m(o.pos[1] + hi[1] * o.scale[1]), m(o.pos[2] + mid[2])]
                    e["params"]["radius"] = m(max(0.2, min((hi[0] - lo[0]) * o.scale[0], (hi[2] - lo[2]) * o.scale[2]) / 2))
            elif self.is_breakable(cls, f):
                if visible:
                    p = {"hp": f["Initial Health"], "drops": []}
                    if "explode" in cls.name.lower():
                        p["explosive"] = True
                    p.update(self.pieces_of(o, f))
                    add(item, "prop_destructible", p)
                else:
                    self.dropped["hidden breakables"] += 1
            elif cls.rfl == 0x85 and self.incoming[o.index]:
                # A Dynamic Light that scripts switch (the temple plates' lights): message On lights it, Off puts it
                # out; it starts on (OpenDrakan DynamicLight, documentation). Brightness scale is ours.
                col = f.get("Color", 0xFFFFFF)
                col = int(col[1:], 16) if isinstance(col, str) else col & 0xFFFFFF
                add(item, "light_torch", {"color": "#%06x" % col, "intensity": round(2.2 * f.get("Intensity Scaling", 1.0), 3),
                                          "distance": m(f.get("Radius (lu)", 2.0)), "flicker": False, "lightOnly": True,
                                          # "Intensity Effect" 1: from full to dark and back, "Effect Time" each way (0x10015a00)
                                          **({"pulse": round(f["Effect Time (s)"], 3)} if f.get("Intensity Effect") == 1 and f.get("Effect Time (s)", 0) > 0 else {})},
                    "dynamic_light", False)
            elif cls.rfl in (FLAME, FIRE) and (visible or self.incoming[o.index]) and ("flame" in cls.name.lower()):
                near = min(lights, key=lambda l: math.dist(l[0], o.pos), default=None)
                color, reach = 0xFF9944, 3.0
                if near and math.dist(near[0], o.pos) < 1.0:
                    color, reach = near[1]["Color"] & 0xFFFFFF, near[1]["Radius (lu)"]
                add(item, "light_torch", {"color": "#%06x" % color, "intensity": 2.2, "distance": m(reach), "flicker": True},
                    "torch_flame", False)
                if not visible:  # placed hidden; a visibility toggler lights it
                    ents[-1][1]["params"]["hidden"] = True

        # Flames without a model of their own (the burning roofs' "Burning Flame (Wide)") borrow the flame model that is
        # drawn closest to its origin, so they burn where they are placed, not 2.5 m above them like the torch's.
        flames = [i for i in self.items if i[1].rfl == FLAME and i[4] and i[4].polys]
        flame = min(flames, key=lambda i: abs(min(v[1] for v in i[4].verts)), default=None)
        flame_path = self.model_file(flame[1], flame[3], flame[4])[0] if flame else None
        for (o, cls, f, mdb, model), e in ents:
            targets = [ids[i] for i in o.links if i in ids]
            if e["type"] == "light_torch" and e["params"].get("lightOnly"):
                pass  # a light without a flame model
            elif e["type"] == "light_torch":
                # Each flame keeps its own model: sconce, hanging and burning-roof flames used to borrow the torch's,
                # which is drawn 2.5 m above its origin and floated over roofs. Only flames without one borrow it.
                own = self.model_file(cls, mdb, model)[0] if model is not None and model.polys else None
                if own:
                    e["model"] = own
                else:
                    e["model"], e["rotation"] = flame_path, [0, 0, 0]
                    if cls.rfl == FIRE:
                        e["scale"] = [1, 1, 1]
            elif e["type"] == "lever":
                doors = [t for t in targets if t.startswith("gate") or "door" in t]
                e["params"]["targetId"] = doors[0] if doors else targets[0] if targets else None
            elif e["type"] == "trigger" and targets:
                e["params"]["targets"] = targets
                if cls.rfl == DETECTOR:
                    e["params"]["message"] = f.get("Trigger Message", 1)  # 6 Triggered, 7 Move to WayPoint, ...
        placed = {e["params"].get("keyId") for _, e in ents if e["type"] == "pickup_key"}
        for _, e in ents:
            if e["params"].get("requiresKey") not in placed | {None}:  # the key is given by a script or another level
                e["params"]["keyFrom"], e["params"]["requiresKey"] = e["params"]["requiresKey"], None
                e["params"]["locked"] = True
            if e["type"] == "zone_portal":
                e["params"]["triggeredBy"] = [ids[i] for i in e["params"]["triggeredBy"] if i in ids]
        self.link_cutscenes(ents)
        self.entity_ids = ids
        return [e for _, e in ents]

    def link_cutscenes(self, ents):
        """Triggers that start a cutscene player, also through timers and counters, get params.cutscenes: the ids of
        levels/<level>/cutscenes/<id>.json. This is how the original meets its NPCs (Tuiri, Heron, the slaves...)."""
        by_index = {o.index: e for (o, _, _, _, _), e in ents}
        for o, cls, f, _, _ in self.items:
            if cls.rfl != CUTSCENE_PLAYER:
                continue
            names = self.scene_names(o, f)
            for j in self.sources(o.index, through_detectors=False):
                e = by_index.get(j)
                if e is not None and e["type"] == "trigger" and names:
                    e["params"].setdefault("cutscenes", [])
                    e["params"]["cutscenes"] += [n for n in names if n not in e["params"]["cutscenes"]]

    def ladders(self):
        """Climbing strips of the level: [{bottom (m), height, width, normal}]. The model of a ladder object is the flat
        ladder itself (local x = width, y = up, about 8 cm deep); it is also drawn in world_visual. Rynn climbs it from
        either face."""
        out = []
        for o, cls, f, mdb, model in self.items:
            if cls.rfl != LADDER or model is None or not model.verts:
                continue
            xs, ys = [v[0] * o.scale[0] for v in model.verts], [v[1] * o.scale[1] for v in model.verts]
            r = rotation(o.rot)
            bottom = apply(r, ((min(xs) + max(xs)) / 2, min(ys), 0))
            normal = apply(r, (0, 0, 1))
            out.append({"bottom": [m(o.pos[i] + bottom[i]) for i in range(3)], "height": m(max(ys) - min(ys)),
                        "width": m(max(xs) - min(xs)), "normal": [round(normal[0], 4) + 0.0, 0.0, round(normal[2], 4) + 0.0]})
        return out

    def scene_names(self, o, f, field="Sequence List"):
        """Ids of the scenes a cutscene player plays (its "Sequence List"), as in levels/<level>/cutscenes/<id>.json.
        field="ExitSequence" gives the scene a level exit plays before it leaves."""
        db, names = self.dbs[o.cls[1]], []
        refs = f.get(field) or []
        for ref in refs if isinstance(refs, list) else [refs]:
            target, rid = db.follow(ref) if isinstance(ref, tuple) else (None, 0)
            r = target.archive("ssd").record(0x0311, rid) if target and target.archive("ssd") else None
            if r is not None:
                names.append("%d_%s" % (rid, slug(r.text())))
        return names

    def link_story(self, scenes):
        """Scenes that start other scenes, and the scene that opens the level.

        A scene starts the next one by sending a message to a cutscene player that is one of its actors (in Ruined
        Village: 1_1 -> "Trigger 1.2" -> 1_2a -> "Trigger 1.3" -> 1_3). Such scene files get "next": <scene id>.
        A cutscene player switched on from the start ("Initial State" 1) opens the level; -> its scene id or None."""
        players = {o.index: self.scene_names(o, f) for o, cls, f, _, _ in self.items if cls.rfl == CUTSCENE_PLAYER}
        written = {s["id"]: s for s in scenes}
        for s in scenes:
            path = self.shared.out.joinpath(*s["file"].split("/"))
            doc = json.loads(path.read_text(encoding="utf-8"))
            nxt = [players[a["object"]][0] for a in doc["actors"] if players.get(a.get("object"))
                   and any("message" in e for e in a.get("events", [])) and players[a["object"]][0] in written]
            if nxt:
                doc["next"] = s["next"] = nxt[0]
                path.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="ascii")  # already listed in files
        starters = [o for o, cls, f, _, _ in self.items if cls.rfl == CUTSCENE_PLAYER
                    and f.get("Initial State") == 1 and players[o.index] and players[o.index][0] in written
                    and written[players[o.index][0]]["hasCamera"]]
        # Prefer a player that nothing switches; the intro level's only one is also linked from a start detector.
        opening = [o for o in starters if not self.incoming[o.index]] or starters
        if len(opening) == 1:
            return players[opening[0].index][0]
        # A level exit can open the level: its "ExitSequence" plays when a 0-second timer that nothing starts sends it
        # the message at once (the book level: the backstory, then back to Ruined Village).
        for o, cls, f, _, _ in self.items:
            if cls.rfl != LEVEL_EXIT or not self.incoming[o.index]:
                continue
            timers = [self.by_index[j] for j in self.incoming[o.index]]
            if all(t[1].rfl == TIMER and not t[2].get("Time Until Trigger") and not self.incoming[t[0].index] for t in timers):
                names = [n for n in self.scene_names(o, f, "ExitSequence") if n in written and written[n]["hasCamera"]]
                if names:
                    self.intro_exit = o.index
                    return names[0]
        return None

    def rest_poses(self, scenes):
        """Scene actors with a skinned model but no clip and no class idle hold a pose from another scene of the level:
        the first clip of the same model in the scene that follows ("next"), else in any scene. Julian and Rynn only
        appear at the very end of 1_2a and take their first pose of 1_3. Without this they would stand in the bind pose."""
        docs = {}
        for s in scenes:
            path = self.shared.out.joinpath(*s["file"].split("/"))
            docs[s["id"]] = (path, json.loads(path.read_text(encoding="utf-8")))

        def first_clip(doc, model):
            for a in doc["actors"]:
                if a.get("model") == model and a.get("clips"):
                    c = min(a["clips"], key=lambda c: c["time"])
                    return {"clip": c["clip"], "time": c["startAt"]}
            return None

        for sid, (path, doc) in sorted(docs.items()):
            changed = False
            for a in doc["actors"]:
                if a.get("model", "").startswith("models/cutscene/") and "rest" not in a:
                    for other in [doc.get("next")] + sorted(docs):
                        rest = other in docs and first_clip(docs[other][1], a["model"])
                        if rest:
                            a["rest"], changed = rest, True
                            break
            if changed:
                path.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="ascii")  # already listed in files

    def sources(self, index, depth=4, through_detectors=True):
        """Detectors that can lead to a node, also through timers and counters; -> their object indices.

        through_detectors=False stops at the first detector on each path, so a detector that only switches
        another detector on is not counted as a source of its own."""
        out, todo, seen = [], [(index, depth)], set()
        while todo:
            i, left = todo.pop()
            for j in self.incoming[i]:
                if j not in seen and left:
                    seen.add(j)
                    found = self.by_index[j][1].rfl in (DETECTOR, PLATE)
                    out += [j] if found else []
                    if through_detectors or not found:
                        todo.append((j, left - 1))
        return sorted(out)

    def item_params(self, cls, f):
        """An arrow pack, magic potion or elemental crystal as a counted item."""
        return {"itemId": slug(cls.name), "itemKind": ITEMS[cls.rfl], "label": display(f.get("DisplayName") or cls.name),
                "quantity": max(1, f.get("Quantity", 1))}

    def turret_params(self, o, cls, f):
        """A Weapon Battery (class 0x25: ballista, crystal): its class fields in metres and seconds."""
        db = self.dbs[o.cls[1]]

        def named(field):
            target, cid = db.follow(f.get(field, (0, 0)))
            c = target.classes().get(cid) if target else None
            return target, c
        shot, base = named("Weapon Projectile")[1], named("Base")
        p = {"hp": f["Initial Health"], "range": m(f["Attack Radius"]), "detectRadius": m(f["Detect Radius"]),
             "damage": shot.fields.get("Damage", 0) if shot else 0, "fireRate": round(1 / max(0.05, f["Reload Time (sec)"]), 4),
             "reload": f["Reload Time (sec)"], "aimSpeed": f["Aiming Speed"], "shots": f["Shots Per Fix"],
             "fireHeight": m(f["Firing Height (lu from Origin)"]), "pitch": [f["Minimum Pitch"], f["Maximum Pitch"]],
             "projectile": slug(shot.name) if shot else None}
        blast = named("Explosion Generator")[1]
        if blast:
            p["explosion"] = slug(blast.name)
        if base[1]:
            mdb, mid = base[0].follow(base[1].model)
            path = self.model_file(base[1], mdb, mdb.model(mid) if mdb else None)[0]
            if path:
                p.update(base=path, baseHeight=m(f["Base Height (lu from Origin)"]))
        return p

    def drops(self, o, refs):
        """What an enemy leaves behind, in the form that prop_destructible uses."""
        out, db = [], self.dbs[o.cls[1]]
        for ref in refs if isinstance(refs, list) else [refs]:
            target, cid = db.follow(ref)
            c = target.classes().get(cid) if target else None
            if c is None:
                continue
            if c.rfl in ITEMS:
                mdb, mid = target.follow(c.model)
                model = self.model_file(c, mdb, mdb.model(mid) if mdb else None)[0]
                out.append({"type": "pickup_item", "params": self.item_params(c, c.fields), "chance": 1, "model": model})
                continue
            kind = {HEALTH: ("pickup_potion", "healAmount", lambda: c.fields["Health Boost"]), KEY: ("pickup_key", "keyId", lambda: slug(c.name)),
                    BOW: ("pickup_weapon", "weaponId", lambda: slug(c.name)),
                    WEAPON: ("pickup_weapon", "weaponId", lambda: slug(c.name))}.get(c.rfl)
            if kind:
                mdb, mid = target.follow(c.model)
                model = self.model_file(c, mdb, mdb.model(mid) if mdb else None)[0]
                out.append({"type": kind[0], "params": {kind[1]: kind[2]()}, "chance": 1, "model": model})
        return out

    def export_key_models(self):
        """Models the engine wants even when no visible instance is placed."""
        player = next((i for i in self.items if i[1].rfl == PLAYER), None)
        self.rider_foot = 0.0
        if player:
            self.rider_foot = self.model_file(player[1], player[3], player[4], "rynn", (self.dbs[player[0].cls[1]], player[1].fields))[1]
        for db in {d.path: d for d in self.dbs.values() if d}.values():
            for c in db.classes().values():
                if c.rfl == WEAPON and c.name in ("Short Sword", "Long Sword", "Battle Axe", "Troll Axe", "club", "Mace"):
                    mdb, mid = db.follow(c.model)
                    self.model_file(c, mdb, mdb.model(mid) if mdb else None)
        return player

    # -- balance -------------------------------------------------------------------------------

    def balance(self, player, doc):
        """Add this level's weapons and enemies to the shared balance document."""
        def real(v):
            return {"value": round(v, 4), "verified": True}

        def guess(v):
            return {"value": v, "verified": False}
        pf = player[2]
        if not doc:
            doc.update({"player": {
                "maxHp": real(pf["Begin Health"]), "walkSpeed": real(pf["Walk Speed (lu/s)"] * M_PER_LU),
                "runSpeed": real(pf["Run Speed (lu/s)"] * M_PER_LU), # 0x1007a5e0: the class speed (lu/s) is the top of each stroke; engine: strokeShare().
                "swimSpeed": real(pf["Swim Forward Speed"] * M_PER_LU), "swimBackSpeed": real(-pf["Swim Backward Speed"] * M_PER_LU),
                
                "oxygenSeconds": real(100.0 / pf["Air Consumption Rate (%/sec)"]), "dodgeSpeed": (real(round(self.player_roll[0] / self.player_roll[1], 3))
                                                                                if getattr(self, "player_roll", None) else guess(11.5)),
                "moves": getattr(self, "player_moves", None) or {},
                "dodgeDuration": (real(round(self.player_roll[1], 3)) if getattr(self, "player_roll", None) else guess(0.3)),
                # Jump: Rynn's class code sets her upward speed to 2800 wu/s when she leaves the ground (read in the
                # class library, dragon.rfl; 1 wu = 1/2048 lu). Gravity: "Gravity (wu/s^2)" of the level's Level
                # Properties, 6000 in 21 of 23 levels (per level in level.json "physics"; this is the default).
                "dodgeCooldown": guess(0.65), "jumpVelocity": real(2800 / 2048 * M_PER_LU),
                "gravity": real(6000 / 2048 * M_PER_LU),
                "blockDamageReduction": real(pf["Block Damage Reduction %"] / 100.0),
                "fallDamageSpeed": real(pf["Fall Start Dmg Speed (lu/s)"] * M_PER_LU),
                "fallDeathSpeed": real(pf["Fall Death Speed (lu/s)"] * M_PER_LU),
                # On-foot camera behind and above Rynn ("Camera Horz/Vert Distance", 1/2048 LU): 2.15 m / 0.68 m.
                "cameraDistance": real(pf["Camera Horz Distance"] / 2048 * M_PER_LU),
                "cameraHeight": real(pf["Camera Vert Distance"] / 2048 * M_PER_LU),
                # Original controls (Drakan.cfg: Move Forward / Move Backward / Strafe Left / Strafe Right, the mouse
                # turns her): backward and sideways speeds and the forward / sideways accelerations of her class.
                "walkBackSpeed": real(abs(pf["Walk Back Speed (lu/s)"]) * M_PER_LU),
                "strafeSpeed": real(pf["Side Strafe Speed (lu/s)"] * M_PER_LU),
                "throttleAccel": real(pf["Throttle Accel (lu/s^2)"] * M_PER_LU),
                "throttleDecel": real(pf["Throttle Decel (lu/s^2)"] * M_PER_LU),
                "sideAccel": real(pf["Side Accel (lu/s^2)"] * M_PER_LU)}, "flight": self.flight(real, guess), "weapons": {}, "enemies": {}})
        weapons = {}
        for db in {d.path: d for d in self.dbs.values() if d}.values():
            for c in db.classes().values():
                if c.rfl == WEAPON and c.fields.get("Damage Maximum", 0) > 0 and c.name[:1].isalnum():
                    weapons.setdefault(slug(c.name), c.fields)
        placed = {slug(c.name) for _, c, _, _, _ in self.items if c.rfl == WEAPON} | {"short_sword", "long_sword"}
        for name in sorted(placed & set(weapons) - set(doc["weapons"])):
            f = weapons[name]
            doc["weapons"][name] = {
                "damage": real(f["Damage Maximum"]), "range": guess([2.2, 2.6, 3.0][min(2, f.get("Weapon Range", 1))]),
                "attackCooldown": guess(round(0.5 / max(0.2, f.get("Weapon Speed", 1.0)), 2)),
                "arcDeg": guess(100), "verticalReachLow": guess(1.2),
                # F4: wear and heavy hits from the class (how much one strike wears is not in the data).
                **({"durability": real(f["Initial Durability Points"]), "durabilityMax": real(f["Total Durability Points"])}
                   if f.get("Total Durability Points", 0) > 0 else {}),
                **({"heavyHitPct": real(f["Chance Of Causing Heavy Hit (%)"])} if "Chance Of Causing Heavy Hit (%)" in f else {})}
        for _, c, _, _, _ in self.items:
            if not is_enemy(c) or enemy_key(c) in doc["enemies"]:
                continue
            f = c.fields  # class defaults; placed overrides are in level.json params
            doc["enemies"][enemy_key(c)] = {
                "maxHp": real(f["Initial Health"]), "damage": real(f.get("Damage To Inflict", f.get("Physical Attack Damage", 0))),
                "moveSpeed": real(f["Max Speed (lu/s)"] * M_PER_LU), "attackRange": real(f["Attack Radius (lu)"] * M_PER_LU),
                **({"acceleration": real(f["Acceleration (lu/s^2)"] * M_PER_LU)} if f.get("Acceleration (lu/s^2)") else {}),
                # A2: "Attack Speed" / "Attack Speed Perturbation" are read per class slot (44/45 in every creature
                # class) but their use was not located in dragon.rfl (see PLANS A2); one documented estimate.
                "attackCooldown": guess(round(ATTACK_SPEED_DELAY_S / max(0.2, f.get("Attack Speed", 1)), 2)),
                **({"attackCooldownJitter": real(f["Attack Speed Perturbation"])} if "Attack Speed Perturbation" in f else {}),
                "aggroRadius": real(f["Detect Radius (lu)"] * M_PER_LU), "friendlyFire": c.rfl == ORC}
        if "enemy_wartok_leather" in doc["enemies"]:
            doc["enemies"]["enemy_wartok"] = doc["enemies"]["enemy_wartok_leather"]
        doc["notes"] = [
            "verified=true: read from the retail .odb class fields, lengths converted with 1 LU = 4.0 m.",
            "enemy_wartok repeats the leather variant; level.json params carry hp and variant per placed enemy.",
            "Enemies with params.species use the key enemy_<species>.",
            "flight: the original has no boost; speeds, acceleration, damping, camera and fireball are Arokh's own class fields.",
            "oxygenSeconds = 100 / 'Air Consumption Rate (%/sec)'.",
            "Attack cooldowns, weapon ranges and arcs are estimates: the original uses animation timing and range enums.",
            "swimSpeed is the fastest moment of a stroke; the mean over a stroke is 0.625 of it (0x1007a5e0)."]

    def flight(self, real, guess):
        db = self.pool.get("common/system/system")
        f = next(c for c in db.classes().values() if c.rfl == AROKH and c.name == "Dragon").fields
        wdb, wid = db.follow(f["Default Weapon"])
        w, lu = wdb.classes()[wid].fields, M_PER_LU
        return {
            "cruiseSpeed": real(f["Max Fly Speed (lu/s)"] * lu), "boostSpeed": guess(27.0), "turnRateDeg": guess(75.0),
            "hoverClimbSpeed": real(f["Up Strafe Speed (lu/s)"] * lu), "breathDamage": real(w["Damage"]),
            "breathCooldown": real(w["Reloading Time (sec)"]), "maxHp": real(f["Begin Health"]),
            "reverseSpeed": real(-f["Min Fly Speed (lu/s)"] * lu), "strafeSpeed": real(f["Air Strafe L/R Speed"] * lu),
            "throttleAccel": real(f["Throttle Accel (lu/s^2)"] * lu), "throttleDecel": real(f["Throttle Decel (lu/s^2)"] * lu),
            "strafeAccel": real(f["Side Accel (lu/s^2)"] * lu), "climbAccel": real(f["Up Accel (lu/s^2)"] * lu),
            "pitchSpeedTurns": real(f["Pitch Speed (rot/s)"]), "rollSpeedTurns": real(f["Roll Speed (rot/s)"]),
            "pitchDamping": real(f["Pitch Damping"]), "rollDamping": real(f["Roll Damping"]), "turnDamping": real(f["Turn Damping"]),
            "climbFactor": real(f["Climb Factor"]), "diveFactor": real(f["Dive Factor"]), "soarAngle": real(f["Soar Angle (0-1)"]),
            "hoverAnimSpeed": real(f["Start HoverAnim Speed (lu/s)"] * lu), "flyAnimSpeed": real(f["Start FlyAnim Speed (lu/s)"] * lu),
            "walkSpeed": real(f["Walk Speed (lu/s)"] * lu), "runSpeed": real(f["Run Speed (lu/s)"] * lu),
            "cameraDistance": real(f["AirCam Horz Distance"] / 2048 * lu), "cameraHeight": real(f["AirCam Vert Distance"] / 2048 * lu),
            "biteDamage": real(f["Bite Damage"]), "energyMax": real(w["New Energy Limit"]), "energyCost": real(w["Energy Cost (0-100)"]),
            "energyRecharge": real(f["Recharge Rate per s"]), "fireballSpeed": real(w["Top Speed (lu/s)"] * lu),
            "fireballLifetime": real(w["Life Time (sec)"])}

    # -- everything ----------------------------------------------------------------------------

    def run(self, balance):
        """Write one level; -> (manifest stats, report)."""
        root = "levels/%s/" % self.level_id
        solid, visual = self.build_world()
        chunks, bounds = [], []
        for glb, name, rel, flag in ((solid, "main", root + "world.glb", True), (visual, "visual", root + "world_visual.glb", False)):
            if not glb.triangles():
                continue
            self.write(rel, glb.to_bytes())
            bounds.append([[round(v, 2) for v in corner] for corner in glb.bounds()])
            chunks.append({"id": name, "mesh": rel, "collision": flag, "bounds": bounds[-1]})
        player = self.export_key_models()
        entities = self.build_entities()
        boxes, water = water_volumes(self.layers)
        volumes = []
        for i, v in enumerate(sorted(boxes, key=lambda v: v["box"])):
            b = v["box"]
            vol = {"id": "water_%03d" % (i + 1), "bounds": [[m(b[0]), m(b[1]), m(b[2])], [m(b[3]), m(b[4]), m(b[5])]],
                   "surfaceY": m(b[4])}
            if v["corners"]:  # sloped or half-hole cell: the surface is the layer's own triangles
                vol.update({"corners": [m(h) for h in v["corners"]], "diagonal": "ad" if v["flip"] else "bc",
                            "triangles": v["mask"]})
            if v["unseen"]:
                vol["unseen"] = True
            volumes.append(vol)
        if player:
            o, foot = player[0], self.model_files[player[3].path, player[4].id][1]
        else:  # the intro level has cameras only
            o, foot = next(i[0] for i in self.items if i[1].rfl == 0x1B), 0.0
        ambient = Counter(l.ambient for l in self.layers if l.kind == srsc.LAYER_FLOOR for _ in l.cells).most_common(1)[0][0]
        # No made-up intro flight: a level opens the way the original does (its own intro.scene, or straight in play).
        day = min(ambient) >= 0x30 and "night" not in self.level_id and any(i[1].rfl == 0x1A for i in self.items)

        props = next((f for _, c, f, _, _ in self.items if c.rfl == LEVEL_PROPERTIES and "Gravity (wu/s^2)" in f), None)
        if props is None:  # not placed: the class in this level's own database
            props = next((c.fields for d in self.dbs.values() if d and d.path.startswith(self.folder)
                          for c in d.classes().values() if c.rfl == LEVEL_PROPERTIES and "Gravity (wu/s^2)" in c.fields), None)
        fog = {"fogColor": "#8ba0b4" if day else "#0c111a", "fogNear": 80 if day else 30, "fogFar": 420 if day else 180}
        if props is not None and "Fog Color" in props:
            # The level's own fog. Its depth was the player's setting "FogDistance" (24 lu when never changed) inside the
            # level's limits; it starts at that share of the depth (1 and more: no fog, the view just ends).
            far = min(max(FOG_DISTANCE, props["Min Fog Depth (lu)"]), props["Max Fog Depth (lu)"]) * M_PER_LU
            fog = {"fogColor": "#%06x" % props["Fog Color"], "fogNear": round(min(0.98, props["Fog Start Ratio"]) * far, 2),
                   "fogFar": far, "fogVerified": True}

        def spawn(obj, lift):
            return {"position": [m(obj.pos[0]), round(m(obj.pos[1] + lift) + 0.05, 4), m(obj.pos[2])],
                    "rotationY": round(math.radians((obj.rot[1] - 90 + 180) % 360 - 180), 5)}
        arokh = next((i for i in self.items if i[1].rfl == AROKH), None)
        level = {
            "id": self.level_id, "displayName": self.name, "modesAllowed": ["on_foot", "flight"] if arokh else ["on_foot"],
            # The game stores no time of day: a level under a sky with bright ambient light counts as day (estimate).
            "lighting": {"timeOfDay": "day" if day else "night", "ambientColor": "#%02x%02x%02x" % tuple(min(255, 2 * c) for c in ambient),
                         **fog},
            "intro": {"video": None, "cutscene": None}, "chunks": chunks,
            "spawns": {"player": spawn(o, foot),
                       "arokh": spawn(arokh[0], self.model_files[arokh[3].path, arokh[4].id][1]) if arokh else None},
            "waterVolumes": volumes, "entities": entities}
        scenes = []
        used = {(d.path, i) for o, _, f, _, _ in self.items for v in f.values() for r in (v if isinstance(v, list) else [v])
                if isinstance(r, srsc.Ref) and r.kind == "sequence" for d, i in [self.dbs[o.cls[1]].follow(r)] if d}
        for db in {d.path: d for d in self.dbs.values() if d}.values():  # scenes of this level's own database
            if db.path.startswith(self.folder) and db.archive("ssd"):
                scenes += [sequences.export(self, db, e.id, self.entity_ids, used) for e in db.archive("ssd").of_type(0x0311)]
        drafts, scenes = sum(1 for s in scenes if s is None), [s for s in scenes if s]
        self.intro_exit = None
        story = self.link_story(scenes)
        self.rest_poses(scenes)
        if story:  # the original opening scene of the level, played instead of the camera-only intro
            level["intro"]["scene"] = "levels/%s/cutscenes/%s.json" % (self.level_id, story)
        for e in entities:  # the exit that played the opening scene leaves once that scene ends
            if self.intro_exit is not None and e["id"] == self.entity_ids.get(self.intro_exit):
                e["params"]["afterIntro"] = True
        graph, air = scene.logic(self, self.entity_ids), scene.atmosphere(self)
        self.write_json(root + "logic.json", graph, compact=True)
        self.write_json(root + "atmosphere.json", air, compact=True)
        level["extras"] = {"logic": root + "logic.json", "atmosphere": root + "atmosphere.json", "cutscenes": scenes,
                           "ladders": self.ladders()}
        hides = self.covers(entities)
        if hides:
            level["covers"] = hides
        if props is not None:  # optional (contract v1.x): the level's own gravity, m/s^2
            level["physics"] = {"gravity": {"value": round(props["Gravity (wu/s^2)"] / 2048 * M_PER_LU, 4), "verified": True}}
            if "Flight Ceiling (wu)" in props:
                level["physics"]["flightCeiling"] = {"value": round(props["Flight Ceiling (wu)"] / 2048 * M_PER_LU, 3), "verified": True}
        self.write_json(root + "level.json", level)
        if player:
            self.balance(player, balance)
        stats = {"triangles": solid.triangles() + visual.triangles(), "entities": len(entities),
                 "bboxMin": [min(b[0][a] for b in bounds) for a in range(3)], "bboxMax": [max(b[1][a] for b in bounds) for a in range(3)]}
        return stats, {
            "triangles": {"world": solid.triangles(), "visual": visual.triangles()},
            "draw_calls": {"world": solid.draw_calls(), "visual": visual.draw_calls()},
            "entities": dict(Counter(e["type"] for e in entities)), "entity_total": len(entities),
            "dormant_enemies": sum(1 for e in entities if e["params"].get("dormant")),
            "water_volumes": len(volumes), "water": water, "skipped": dict(self.skipped), "dropped": dict(self.dropped),
            "logic_nodes": len(graph["nodes"]), "atmosphere": {k: len(v) for k, v in air.items() if isinstance(v, list)},
            "cutscenes": ["%s %.0fs" % (c["id"], c["duration"]) for c in scenes], "missing_clips": self.missing_clips,
            "cutscene_drafts": drafts, "log": self.log[:5]}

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


def export_bundle(game, names, out, version):
    """Write levels, shared files and the manifest; -> report."""
    shared, balance, stats, report = scene.Shared(game, out), {}, {}, {"levels": {}}
    first = None
    for name in names:
        ex = Exporter(game, name, out, shared)
        stats[ex.level_id], report["levels"][ex.level_id] = ex.run(balance)
        first = first or ex
        print(ex.level_id, "%d files" % len(shared.files), file=sys.stderr)
    report["missing_sounds"] = first.export_sounds()
    report["unfit_cutscene_clips"] = shared.write_actors()
    report["music"] = music.export(game, shared.write, lambda rel, doc, compact: shared.write_json(rel, doc, compact))
    report["menu"] = menu.export(shared, M_PER_LU)
    report["fx"] = fx.export(shared, M_PER_LU)
    shared.write_catalogue()
    report["effects"] = effects.Effects(shared, M_PER_LU).export(first)
    if not balance:
        raise SystemExit("none of these levels has a player; export at least one playable level")
    for level, db, ref, (mdb, model, weapon) in shared.dropped_weapons:
        wid = (shared.value(db, ref) or {}).get("class")
        if wid and wid not in shared.item_models:
            shared.item_models[wid] = level.model_file(weapon, mdb, model)[0]
    shared.write_json("balance.json", balance)
    shared.write_json("manifest.json", {
        "contractVersion": CONTRACT, "exportVersion": version, "defaultLevel": first.level_id, "levels": list(stats),
        "fallbacks": {"animations": "fallback_procedural", "cutscenes": "camera_json"}, "stats": stats,
        "extras": {"classes": "classes.json", "music": "music/index.json", "menu": "menu/menu.json", "fx": "fx/fx.json", "effects": "fx/effects.json", "sounds": "audio/original.json",
                   "itemModels": dict(sorted(shared.item_models.items()))},
        "files": sorted(shared.files + ["manifest.json"])})
    report.update(characters=shared.characters, models=len(shared.model_files), actors=len(shared.actors),
                  classes=len(shared.classes), original_sounds=len(set(shared.sounds.values())), files=len(shared.files))
    return report


def clear_old_export(out):
    """Empty --out-dir only when it holds nothing but an earlier export: every file must be listed in that export's
    manifest.json. Anything else (a file of the user's, a .git folder, a wrong path) stops the run and nothing is deleted."""
    if not out.exists():
        return
    if not out.is_dir():
        raise SystemExit("--out-dir is a file, not a folder: %s" % out)
    found = {p.relative_to(out).as_posix() for p in out.rglob("*") if not p.is_dir()}
    if not found:
        return
    try:
        manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
        listed = set(manifest["files"]) | {"manifest.json"} if "contractVersion" in manifest else set()
    except (OSError, ValueError, KeyError, TypeError):
        listed = set()
    foreign = sorted(found - listed)
    if foreign:
        raise SystemExit("--out-dir holds files that are not part of an earlier export, nothing was deleted: %s (%s%s)"
                         % (out, ", ".join(foreign[:5]), ", ..." if len(foreign) > 5 else ""))
    for rel in found:
        (out / rel).unlink()
    for folder in sorted((p for p in out.rglob("*") if p.is_dir()), key=lambda p: len(p.parts), reverse=True):
        folder.rmdir()  # only empty folders are left at this point; rmdir never removes a folder with files in it


def refuse_to_overwrite(path, suffix):
    """--zip-out and --report may replace an earlier file of the same kind, never anything else."""
    if path is None or not path.exists():
        return
    if path.is_dir() or path.suffix.lower() != suffix:
        raise SystemExit("refusing to overwrite %s: it exists and is not a %s file" % (path, suffix))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mdx", required=True, help="retail disc image")
    which = ap.add_mutually_exclusive_group(required=True)
    which.add_argument("--level", action="append", help='level file name without extension, e.g. "ruined village"; repeatable')
    which.add_argument("--all", action="store_true", help="all single-player levels, Ruined Village first")
    ap.add_argument("--out-dir", required=True, help="bundle directory (replaced)")
    ap.add_argument("--work-dir", help="optional cache for unpacked game files (pipeline/tmp)")
    ap.add_argument("--export-version", type=int, default=1, help="exportVersion written to manifest.json")
    ap.add_argument("--zip-out", help="validate the bundle and package it here")
    ap.add_argument("--report", help="write the export report here instead of printing it")
    args = ap.parse_args()
    out = Path(args.out_dir)
    for target in (args.zip_out, args.report):
        refuse_to_overwrite(Path(target) if target else None, ".zip" if target == args.zip_out else ".json")
    clear_old_export(out)
    out.mkdir(parents=True, exist_ok=True)
    game = GameFiles(args.mdx, args.work_dir)
    levels = args.level or sorted((n.rsplit("/", 1)[1][:-4] for n in game.names() if n.endswith(".lvl") and not n.startswith("multiplayer/")),
                                  key=lambda n: (n != "ruined village", n))
    text = json.dumps(export_bundle(game, levels, out, args.export_version), indent=1)
    if args.report:
        Path(args.report).write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    if args.zip_out:
        import validate_bundle
        return validate_bundle.run(out, args.zip_out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
