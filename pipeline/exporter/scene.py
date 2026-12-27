"""Everything of a level that is not geometry: the logic graph, machinery, placed sounds, lights and zones.

Also holds Shared, the part of a bundle that all exported levels use together: files, models, sounds, the class catalogue.
"""
import array
import base64
import hashlib
import json
import math
import re
import sys

import effects
import srsc
from characters import Character, read_clip, read_skeleton
from gltf_writer import Glb

# RFL class ids whose behaviour is known from their fields, links and placement.
KINDS = {
    0x06: "sound", 0x07: "counter", 0x09: "player", 0x0A: "potion", 0x0D: "switch", 0x0E: "weapon", 0x0F: "ladder", 0x10: "pushable",
    0x11: "building", 0x13: "door", 0x14: "flame", 0x1A: "sky", 0x1B: "camera", 0x1C: "arokh", 0x1D: "pressure_plate",
    0x1E: "enemy_flyer", 0x21: "key", 0x22: "lock", 0x23: "mover", 0x28: "enemy_spider", 0x29: "enemy_scavenger", 0x2B: "fire",
    0x2C: "breakable_floor", 0x2D: "armor", 0x31: "enemy_orc", 0x33: "cutscene_player", 0x37: "level_exit", 0x3B: "enemy_giant",
    0x3D: "detector", 0x3E: "timer", 0x3F: "effect", 0x42: "npc", 0x44: "enemy_knight", 0x52: "enemy_mage", 0x58: "enemy_goblin",
    0x63: "morphing_object", 0x64: "enemy_succubus", 0x65: "enemy_queen", 0x6F: "current", 0x70: "waypoint", 0x74: "reverb_zone",
    0x75: "crystal", 0x79: "visibility_toggler", 0x81: "music_zone", 0x83: "ambient_transition", 0x84: "static_light",
    0x85: "dynamic_light", 0x88: "fader", 0x8D: "menu_launcher",
    # Named after the classes placed with them in the 13 levels (behaviour not reversed yet, see FORMAT_NOTES.md).
    0x25: "turret", 0x27: "arrows", 0x35: "morph", 0x39: "dragon_power_up", 0x41: "ambient_creatures", 0x47: "particles",
    0x48: "marker", 0x49: "rope", 0x4A: "force_field", 0x4E: "object_group", 0x4F: "bow", 0x50: "quickening_effect",
    0x53: "particle_effect", 0x59: "magic_potion", 0x5B: "elemental_crystal", 0x5C: "boss", 0x61: "weather",
    0x68: "map_marker", 0x7B: "combination_lock", 0x82: "ship", 0x86: "sparkle", 0x89: "class_messenger",
    0x8A: "dragon_power_up", 0x8F: "sky_fog_changer", 0x90: "water_droplet"}
PLAIN = {0x11, 0x14, 0x84, 0x6F, 0x83, 0x74, 0x85, 0x06}  # only part of the graph when something links to them
MOVER_TYPE = {0: "slide", 1: "rotate"}  # 2, 3 and 4 use both; their order is not settled
AXES = "xyz"
NOT_SOLID = re.compile(r"fall|fire ?fly|cog|wheel|rock|whirl|cloud|vortex|rift|glow|water|lava|gear|chain|rope", re.I)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


class Shared:
    """Output of one bundle."""

    def __init__(self, game, out):
        self.game, self.out, self.pool = game, out, srsc.DatabasePool(game)
        self.files, self.blobs = [], {}  # blobs: digest -> path, so that equal files are written once
        self.model_files, self.images, self.characters, self.triangles = {}, {}, {}, {}
        self.floor_pieces = {}  # floor model -> the files of its bricks
        self.sounds, self.sound_info, self.sound_paths = {}, {}, set()
        self.class_keys, self.classes, self.todo = {}, {}, []
        self.stations = None  # clips of the way points, by model (export_level.station_clips)
        self.dropped_weapons = []  # (level, class database, reference, held weapon) of creatures whose weapon she can take
        self.item_models = {}  # weapon class id -> model file, when it is not models/<id>.glb
        self.actors, self.actor_names, self.rests, self.channel_joints = {}, set(), {}, {}
        # texture digest -> surface name, and surface name -> its material class fields (fx.surfaces writes them out)
        self.surfaces, self.surface_classes = {}, {}
        self.flows = {}  # (database, texture) -> its two flowing pictures (export_level.flow)

    def write(self, rel, data):
        if rel in self.files:
            raise ValueError("written twice: " + rel)
        p = self.out.joinpath(*rel.split("/"))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        self.files.append(rel)

    def write_once(self, rel, data):
        """-> path of an identical file that exists already, or rel."""
        digest = hashlib.sha1(data).hexdigest()
        if digest not in self.blobs:
            self.write(rel, data)
            self.blobs[digest] = rel
        return self.blobs[digest]

    def write_json(self, rel, doc, compact=False):
        text = json.dumps(doc, separators=(",", ":")) if compact else json.dumps(doc, indent=2)
        self.write(rel, (text + "\n").encode("ascii"))

    def sound(self, db, ref):
        """Export a sound under its original name; -> path or None."""
        sdb, sid = db.follow(ref)
        s = sdb.sound(sid) if sdb and sdb.archive("sdb") else None
        if s is None or not s.pcm:
            return None
        key = (sdb.path, sid)
        if key not in self.sounds:
            rel = base = "audio/original/%s" % (slug(s.name) or "sound_%d" % sid)
            n = 1
            while rel + ".wav" in self.sound_paths:
                n += 1
                rel = "%s_%d" % (base, n)
            path = self.write_once(rel + ".wav", srsc.encode_wav(s))
            self.sound_paths.add(path)
            self.sounds[key] = path
            self.sound_info[path] = {"name": s.name, "seconds": round(len(s.pcm) / (s.rate * s.channels * s.bits / 8), 3),
                                     "volume": round(s.volume, 2) if isinstance(s.volume, float) else s.volume,
                                     "dropoff": round(s.dropoff, 3), "priority": s.priority}
        return self.sounds[key]

    def class_key(self, db, cid):
        """Stable name of a class in classes.json; its fields follow in write_catalogue."""
        key = (db.path, cid)
        if key not in self.class_keys:
            cls = db.classes()[cid]
            name = slug(cls.name) or "class"
            if name in self.classes:
                name = "%s.%s.%d" % (slug(db.path.rsplit("/", 1)[-1]), name, cid)
            self.class_keys[key] = name
            self.classes[name] = None
            self.todo.append((name, db, cls))
        return self.class_keys[key]

    def value(self, db, v):
        """A field value as JSON: references become names or paths, null references None."""
        if isinstance(v, list):
            out = [self.value(db, x) for x in v]
            return [x for x in out if x is not None]
        if isinstance(v, srsc.Color):
            return "#%06x" % (v & 0xFFFFFF)
        if isinstance(v, float):
            return round(v, 4) if abs(v) < 1e15 and v == v else None
        if not isinstance(v, srsc.Ref):
            return v
        target, rid = db.follow(v)
        if target is None:
            return None
        if v.kind == "class":
            return {"class": self.class_key(target, rid)} if rid in target.classes() else None
        if v.kind == "sound":
            rel = self.sound(db, v)
            return {"sound": rel} if rel else None
        ext, record = {"model": ("mod", 0x0200), "clip": ("adb", 0x0501), "sequence": ("ssd", 0x0311)}.get(v.kind, (None, 0))
        r = target.archive(ext).record(record, rid) if ext and target.archive(ext) else None
        if r is None:
            return None
        return {v.kind: "%d_%s" % (rid, slug(r.text())) if v.kind == "sequence" else r.text()}

    def fields(self, db, fields):
        out = {k: self.value(db, v) for k, v in fields.items()}
        return {k: v for k, v in out.items() if v not in (None, [], "")}

    def actor_model(self, ex, item, clips):
        """Model path for a cutscene actor. Skinned actors are written once at the end, with the clips of all scenes."""
        _, cls, _, mdb, model = item
        if not model.skinned:
            return ex.model_file(cls, mdb, model)[0]
        key = (mdb.path, model.id)
        if key not in self.actors:
            name = slug(cls.name)
            while name in self.actor_names:
                name += "_b"
            self.actor_names.add(name)
            self.actors[key] = ("models/cutscene/%s.glb" % name, ex, item, {})
            idle = self.class_idle(ex, item)
            self.rests[key] = slug(idle["name"]) if idle else None
            if idle:
                self.actors[key][3][self.rests[key]] = idle
        self.actors[key][3].update({slug(k): c for k, c in clips.items()})
        return self.actors[key][0]

    def attach_joint(self, item, channel):
        """{"joint": glTF node} where a skinned actor holds objects on this attachment channel (channel_<n>, a node
        under the channel's joint that has the joint's orientation, like weapon_r), or {}."""
        if not item or not item[4] or not item[4].skinned:
            return {}
        key = (item[3].path, item[4].id)
        if key not in self.channel_joints:
            channels = []
            read_skeleton(item[3], item[4].id, channels)
            self.channel_joints[key] = len(channels)
        return {"joint": "channel_%d" % channel} if 0 <= channel < self.channel_joints[key] else {}

    def actor_rest(self, item):
        """Name of the class's own idle clip in the actor's model, or None (most scene actors are plain objects)."""
        return self.rests.get((item[3].path, item[4].id))

    @staticmethod
    def class_idle(ex, item):
        """The idle clip of an actor's class ("Base Idle" for creatures, "Ready" for Rynn), or None."""
        obj, _, fields = item[:3]
        db = ex.dbs[obj.cls[1]]
        for field in ("Base Idle", "Ready", "Idle"):
            ref = (fields or {}).get(field)
            if isinstance(ref, tuple) and ref != (0, 0):
                clip = read_clip(*db.follow(ref))
                if clip:
                    return clip
        return None

    def write_actors(self):
        missing = 0
        for rel, ex, (_, _, _, mdb, model), clips in self.actors.values():
            who = Character(None, None, mdb, model, None, clips)
            missing += len(who.missing)
            glb = Glb()
            glb.skin = who.skin(ex.scale)
            ex.add_model(glb, lambda mode: "actor", mdb, model, lambda v: tuple(c * ex.scale for c in v), None, weights=who.weights)
            self.write(rel, glb.to_bytes())
        return missing

    def write_catalogue(self):
        while self.todo:  # fields can refer to further classes
            name, db, cls = self.todo.pop()
            self.classes[name] = {"name": cls.name, "kind": KINDS.get(cls.rfl, "rfl_%02x" % cls.rfl), "rfl": cls.rfl,
                                  "fields": {} if cls.rfl == 0x11 else self.fields(db, cls.fields)}
        self.write_json("classes.json", {
            "note": "Original classes with their original field names and units: lu = 4 m, wu = 4/2048 m, (r) and rot = turns.",
            "classes": dict(sorted(self.classes.items()))}, compact=True)
        self.write_json("audio/original.json", {"sounds": dict(sorted(self.sound_info.items()))}, compact=True)


# -- machinery -------------------------------------------------------------------------------------------------------------

def mover(ex, f, linked):
    """Movement of a 0x23 object in metres, turns and seconds."""
    kind = f.get("Type", 0)
    doc = {"type": MOVER_TYPE.get(kind, "slide_and_rotate"), "typeCode": kind, "loop": bool(f.get("Looping?")),
           "pauseForward": round(f["Pause after moving forward (s)"], 3), "pauseBackward": round(f["Pause after moving backward (s)"], 3),
           "damage": f["Damage"], "startsOn": "message" if linked else "start"}
    if kind != 1:
        doc["slide"] = {"axis": AXES[f["Slide Axis"] % 3], "distance": ex.m(f["Slide Distance (lu)"]), "seconds": round(f["Total sliding time"], 3),
                        "accelerate": round(f["Slide acceleration time"], 3), "decelerate": round(f["Slide deceleration time"], 3)}
    if kind != 0:
        turns = f["Rotate Distance (r)"]
        doc["rotate"] = {"axis": AXES[f["Rotation Axis"] % 3], "turns": round(turns, 4), "seconds": round(f["Total rotation time"], 3),
                         "accelerate": round(f["Rotate acceleration time"], 3), "decelerate": round(f["Rotate deceleration time"], 3)}
        if abs(turns) > 1e6:  # "for ever": keep the speed, not the absurd numbers
            doc["rotate"].update(turns=None, turnsPerSecond=round(turns / max(f["Total rotation time"], 1e-6), 4) if abs(turns) < 1e15 else None)
    return doc


def sends(ex, item):
    """The messages (original numbers) an object can send along its links, from its class fields; None: a "taken" message
    of its own (pickups) or not known."""
    _, cls, f, _, _ = item
    kind = KINDS.get(cls.rfl)
    names = {"detector": ("Trigger Message",), "timer": ("Trigger Message",), "counter": ("Message To Send",), "lock": ("Trigger To Send",),
             "switch": ("Message to send when on", "Message to send when off"), "waypoint": ("Message to send",),
             "pressure_plate": ("Message To Send At Bottom", "Message To Send At Top")}.get(kind, ())
    if kind and kind.startswith("enemy"):
        names = ("Message To Send",)
    return {f.get(n) for n in names}


def is_scripted_break(ex, item):
    """A building the scripts destroy (message 5: Grimstone Mines' plugged walls and supports) or that starts scripts when
    it breaks (its "Message To Send" goes to its links). Class 0x11, confirmed in dragon.rfl 0x1002b0a0 / 0x1002ab90."""
    o, cls, f, _, model = item
    if cls.rfl != 0x11 or model is None or model.skinned or f.get("Push Over Mode"):
        return False
    if not model.polys:
        # Nothing to see, but it can be hit: the burning target of the Volcano's arrow puzzle.
        return f.get("Initial Health", 0) > 0 and bool(o.links) and bool(model.verts)
    if any(5 in sends(ex, ex.by_index[i]) for i in ex.incoming[o.index] if i in ex.by_index):
        return True
    aims = [i for i in o.links if i in ex.by_index and i != o.index and KINDS.get(ex.by_index[i][1].rfl) != "object_group"]
    return f.get("Initial Health", 0) > 0 and any(KINDS.get(ex.by_index[i][1].rfl) != "building" for i in aims)


def is_machine(ex, item):
    """Placed parts that move or collapse. They are exported as entities of their own instead of baked scenery."""
    o, cls, f, _, model = item
    if model is None or not model.polys or (model.skinned and not ex.is_posed(item)):
        return False
    if cls.rfl == 0x4A:
        return True  # a force field: scripts raise and drop it
    if cls.rfl in (0x11, 0x23) and o.id in ex.scene_moved():
        return True  # a scene moves it: it is one thing, in the scene and after it
    if cls.rfl == 0x75 and o.id in ex.scene_moved() and not o.links and not ex.incoming[o.index]:
        return True  # a soul crystal that only a scene uses (Heron's, Tuiri's)
    if cls.rfl in (0x39, 0x8A):
        # A dragon power-up Arokh flies into. Those linked from Arokh are what he already has as the level starts.
        return not any(ex.by_index[i][1].rfl == 0x1C for i in ex.incoming[o.index] if i in ex.by_index)
    if cls.rfl == 0x49:
        return bool(o.flags & srsc.OBJ_VISIBLE)  # a rope: it swings, changes its length or drops what hangs on it
    if cls.rfl == 0x11 and any(ex.by_index[i][1].rfl == 0x49 for i in ex.incoming[o.index] if i in ex.by_index):
        return True  # hangs on a rope and moves with it (platforms, counterweights, pulleys)
    if not o.flags & srsc.OBJ_VISIBLE:
        # Hidden until a script shows it (the temple stairs the Soul Crystal reveals and lowers): scripted movers, and
        # plain buildings a visibility toggler shows ("Platform Stair 01", the stairs' top piece, was dropped before).
        return cls.rfl in (0x23, 0x11) and bool(ex.incoming[o.index])
    if cls.rfl == 0x2C:
        return True
    if cls.rfl == 0x11 and any(ex.by_index[i][1].rfl == 0x79 for i in ex.incoming[o.index] if i in ex.by_index):
        # Shown and hidden by a visibility toggler while the level runs (Ruined Village: the Tavern's and the houses'
        # outer shells are hidden once Rynn is inside, interiors shown). Baked, the scripts could not reach them.
        # Hidden means no collision either, as in the original.
        return True
    if cls.rfl == 0x11 and f.get("Push Over Mode"):
        return True  # a tree Rynn pushes over (Ruined Village's "push tree" by the orc camp)
    if cls.rfl == 0x10 and f.get("Push Mode") == 0:
        return True  # a push block (the temple statue): pushed as a whole, not rolled like a boulder
    if cls.rfl == 0x10 and f.get("Push Mode") == 1:
        return True  # a boulder (Push Mode 1, rolled): it rolls downhill once pushed or triggered
    return cls.rfl == 0x23 and (bool(f.get("Looping?")) or bool(ex.incoming[o.index]) or bool(o.links))


def machine_params(ex, item):
    o, cls, f, _, _ = item
    if cls.rfl == 0x10 and f.get("Push Mode") == 1:
        # Original class fields (lu converted to m); rolling, bouncing and the hit test are the engine's own.
        return {"collidable": True, "roll": {"friction": f.get("Friction", 0.2), "elasticity": f.get("Elasticity", 1.0),
                                             "waitForTrigger": bool(f.get("Wait For Trigger?", 0)),
                                             "damagePerMps": round(f.get("Damage (per lu/s)", 0) / 4.0, 3) if f.get("Damage Player", 1) else 0}}
    if cls.rfl == 0x10:
        # Original class fields; the push speed and the rest rules are the engine's (no original reference for them).
        return {"collidable": True, "push": {"friction": f.get("Friction", 1.0), "detectOthers": bool(f.get("Detect Other Pushables", 1))}}
    if cls.rfl == 0x11 and f.get("Push Over Mode"):
        # Original Building fields: pushed over, it sends "Message To Send When Pushed" as it starts to fall and
        # "Message to Send After Pushed" once down, and plays its hit-ground sound. How long the fall takes is ours.
        db = ex.dbs[o.cls[1]]
        snd = f.get("Hit Ground Sound")
        return {"collidable": True, "pushOver": {
            "mode": f["Push Over Mode"],
            "whenPushed": f.get("Message To Send When Pushed", 0) if f.get("Send Message When Pushed?", 1) else None,
            "afterPushed": f.get("Message to Send After Pushed", 0) if f.get("Send Message After Pushed?", 1) else None,
            "hitGroundSound": ex.shared.sound(db, snd) if snd and snd[0] else None}}
    if cls.rfl in (0x39, 0x8A):
        db = ex.dbs[o.cls[1]]
        p = {"collidable": False, "dragonPowerUp": {
            "class": ex.class_key(item), "spin": round(f.get("Rotation Speed (rps)", 0), 4),
            "health": f.get("Health Boost", 0) if cls.rfl == 0x8A else 0,
            "sound": ex.shared.sound(db, f["Activation Sound"]) if f.get("Activation Sound", (0, 0))[0] else None}}
        if not o.flags & srsc.OBJ_VISIBLE:
            p["hidden"] = True
        return p
    if cls.rfl == 0x49:
        return {"collidable": False, "rope": True}  # its fields are in logic.json
    if cls.rfl == 0x4A:
        # A force field: solid while it is up. Colours, fade-out and collision sound are its own class fields.
        db = ex.dbs[o.cls[1]]
        snd = f.get("Collision Sound")
        p = {"collidable": True, "forceField": {
            "color": ex.shared.value(db, f.get("Active Color *DIM*")), "hitColor": ex.shared.value(db, f.get("Collision Color *BRIGHT*")),
            "fadeOut": round(f.get("Fade-out Time", 0), 3), "sound": ex.shared.sound(db, snd) if snd and snd[0] else None,
            "flowSpeed": round(f.get("Flow Speed (0-10)", 0), 3), "flowDirection": round(f.get("Flow Direction (0-360)", 0), 3)}}
        if not o.flags & srsc.OBJ_VISIBLE:
            p["hidden"] = True
        return p
    if cls.rfl in (0x11, 0x75):
        p = {"collidable": not NOT_SOLID.search(cls.name)}
        if not o.flags & srsc.OBJ_VISIBLE:
            p["hidden"] = True  # shown by a visibility toggler
        return p
    if cls.rfl == 0x2C:
        return {"collidable": True, "breakFloor": {"onMessageOnly": bool(f.get("Break Away on Trigger Only")), "delay": round(f.get("Pause", 0), 3)}}
    p = {"collidable": f["Damage"] == 0 and not NOT_SOLID.search(cls.name), "mover": mover(ex, f, bool(ex.incoming[o.index]))}
    if not o.flags & srsc.OBJ_VISIBLE:
        p["hidden"] = True  # shown by a visibility toggler
    return p


# -- level documents ---------------------------------------------------------------------------------------------------------

def perches(ex, item, fields):
    """Tops of the trees ("Bird Habitat Objects") a flock can reach: three times its scan range round its marker."""
    names = {ref[0] for ref in fields.get("Bird Habitat Objects") or [] if isinstance(ref, tuple)}
    db = ex.dbs[item[0].cls[1]]
    names = {(c.name, c.rfl) for c in (db.classes().get(i) for i in names) if c}
    reach, out = 3 * fields.get("Bird Scan Range (lu)", 7), []
    for i in ex.items:
        o, cls, model = i[0], i[1], i[4]
        if (cls.name, cls.rfl) in names and model is not None and math.dist(o.pos, item[0].pos) <= reach:
            out.append([ex.m(o.pos[0]), round(ex.m(o.pos[1]) + max(v[1] for v in model.verts) * 4, 3), ex.m(o.pos[2])])
    return out


def logic(ex, ids):
    nodes = []
    for item in ex.items:
        o, cls, f, mdb, model = item
        if cls.rfl in PLAIN and not o.links and not ex.incoming[o.index]:
            continue
        n = {"id": o.index, "kind": KINDS.get(cls.rfl, "rfl_%02x" % cls.rfl), "class": ex.class_key(item), "position": [ex.m(c) for c in o.pos]}
        # Always: the original's zero is a quarter turn for us. Left out, 21 death zones lay crosswise (26 Dec 2026).
        n["rotation"] = ex.euler(o)
        if o.scale != (1.0, 1.0, 1.0):
            n["scale"] = [round(s, 4) for s in o.scale]
        if not o.flags & srsc.OBJ_VISIBLE:
            n["hidden"] = True
        if o.index in ids:
            n["entity"] = ids[o.index]
        elif cls.rfl in (0x23, 0x2C, 0x11, 0x10, 0x1D) and model and not model.skinned and "hidden" in n:
            n["model"] = ex.model_file(cls, mdb, model)[0]  # can be shown later by a toggler or a cutscene
        elif model and any(k.rfl == effects.QUICKENING for p, k, *_ in ex.items if o.index in p.links):
            n["model"] = ex.model_file(cls, mdb, model)[0]  # the ball into which Rynn's body turns
        links = [i for i in o.links if i in ex.by_index]
        if links:
            n["links"] = links
        if cls.rfl == 0x41 and f.get("Behavior Type") == 2:
            n["perches"] = perches(ex, item, f)
        own = ex.shared.fields(ex.dbs[o.cls[1]], o.fields)
        if own:
            n["fields"] = own
        if cls.rfl == effects.MORPH:
            moves = effects.terrain_morph(ex, cls, f)
            if moves:
                n["terrain"] = moves
        if cls.rfl == effects.MORPHING:
            shape = effects.morphing_object(ex, item)
            if shape:
                n["shape"] = shape
        if cls.rfl == 0x23:
            # A group that carries it sends no messages (class 0x4E, dragon.rfl 0x1003a7b0): it does not count as a link.
            n["mover"] = mover(ex, f, any(ex.by_index[i][1].rfl != 0x4E for i in ex.incoming[o.index] if i in ex.by_index))
        if cls.rfl == 0x2B and (f.get("Damage (hp/s)") or 0) > 0 and model and model.verts:
            # A damaging "fire" (the death triggers) hurts inside its model's box: local, scaled, in metres.
            n["box"] = {"min": [ex.m(min(v[a] for v in model.verts) * o.scale[a]) for a in range(3)],
                        "max": [ex.m(max(v[a] for v in model.verts) * o.scale[a]) for a in range(3)]}
        if cls.rfl == 0x8F and model and model.verts:  # the box in which the fog and the sky change along its z axis
            n["box"] = {"min": [ex.m(min(v[a] for v in model.verts) * o.scale[a]) for a in range(3)],
                        "max": [ex.m(max(v[a] for v in model.verts) * o.scale[a]) for a in range(3)]}
        if cls.rfl == 0x1A and model and model.verts:
            n["model"] = ex.model_file(cls, mdb, model, name="sky_" + slug(n["class"].replace(".", "_")))[0]
        nodes.append(n)
    return {"note": "Placed objects with behaviour. 'links' are the ids that receive this node's messages. 'fields' override classes.json.",
            "nodes": nodes}


def sounds(ex):
    out = []
    for item in ex.items:
        o, cls, f, _, _ = item
        db, node, size = ex.dbs[o.cls[1]], o.index, o.scale
        if cls.rfl == 0x14 and o.flags & srsc.OBJ_VISIBLE and isinstance(f.get("Sound Effect Object"), tuple) and f["Sound Effect Object"][0]:
            # Every flame puts its crackling where it stands (0x100a0290). A number of its own: messages to the flame do not reach the sound.
            size = [s * f.get("Sound Object Scale", 1) for s in o.scale]
            db, sid = db.follow(f["Sound Effect Object"])
            cls, node = db.classes().get(sid) if db else None, -o.index
            if cls is None:
                continue
            f = cls.fields
        if cls.rfl != 0x06:
            continue
        files = [x for x in (ex.shared.sound(db, r) for r in f.get("Sounds", [])) if x]
        if files:
            out.append({"node": node, "class": cls.name, "position": [ex.m(c) for c in o.pos], "files": files,
                        # It sounds from the nearest point of a box: 2 m to each side times its size (0x10155b10).
                        "rotation": ex.euler(o), "scale": [round(s, 4) for s in size],
                        "playMode": f.get("Play Mode"), "period": round(f.get("Average Period (sec)", 0), 3),
                        "periodDeviation": round(f.get("Period random deviation", 0), 3), "location": f.get("Location"),
                        "triggered": bool(node >= 0 and ex.incoming[o.index]),
                        # Each sound record's own Volume (millibel, 0 = full) and Dropoff (0-30; it grows with how far the
                        # sound should carry: torch 4, drip 6-8, waterfall 22, thunder 30, so read as a range in LU).
                        "volumes": [ex.shared.sound_info[x]["volume"] for x in files],
                        "dropoffs": [ex.shared.sound_info[x]["dropoff"] for x in files]})
    return out


def water_properties(ex):
    """The game-wide "Water Properties" class (common/fx; no level places it): the under-water camera filter and the
    looped under-water sound. -> dict or None."""
    db = ex.pool.get("common/fx/fx")
    cls = next((c for c in db.classes().values() if c.rfl == 0x5E), None) if db else None
    if cls is None:
        return None
    f = cls.fields
    col = f.get("Underwater Camera Filter Color", 0)
    return {"filterColor": "#%06x" % (int(col) & 0xFFFFFF), "filterAlpha": round(f.get("Underwater Camera Filter Alpha (0-1)", 0), 3),
            "loopSound": ex.shared.sound(db, f["Under-water looped sound"]) if f.get("Under-water looped sound", (0, 0))[0] else None}


def atmosphere(ex):
    doc = {"sounds": sounds(ex), "lights": [], "reverb": [], "ambientTransitions": [], "currents": [], "music": [], "sky": None, "layers": [],
           "water": water_properties(ex), "initialMusic": 0}
    def box(o, model):
        # The volume is the class model's box, local and scaled (as the detectors and death triggers), in metres.
        if not model or not model.verts:
            return None
        return {"min": [ex.m(min(v[a] for v in model.verts) * o.scale[a]) for a in range(3)],
                "max": [ex.m(max(v[a] for v in model.verts) * o.scale[a]) for a in range(3)]}
    for item in ex.items:
        o, cls, f, _, model = item
        db, at = ex.dbs[o.cls[1]], [ex.m(c) for c in o.pos]
        if cls.rfl in (0x84, 0x85):
            doc["lights"].append({"node": o.index, "position": at, "color": ex.shared.value(db, f["Color"]), "radius": ex.m(f["Radius (lu)"]),
                                  "intensity": round(f.get("Intensity Scaling", 1), 3), "dynamic": cls.rfl == 0x85})
        elif cls.rfl == 0x74:
            doc["reverb"].append({"node": o.index, "name": cls.name, "position": at, "preset": f["Environment"],
                                  "volume": round(f["Volume (0.0 - 1.0)"], 3), "decaySeconds": round(f["Decay Time (seconds)"], 3),
                                  "damping": round(f["Damping"], 3), "localized": bool(f.get("Localized?"))})
        elif cls.rfl == 0x83:
            doc["ambientTransitions"].append({"node": o.index, "position": at, "rotation": ex.euler(o), "slot": f["Slot"],
                                              "scale": [round(s, 4) for s in o.scale], "front": ex.shared.sound(db, f["Front Sound"]), "back": ex.shared.sound(db, f["Back Sound"]),
                                              "box": box(o, model)})
        elif cls.rfl == 0x6F:
            doc["currents"].append({"node": o.index, "class": cls.name, "position": at, "rotation": ex.euler(o),
                                    "speed": ex.m(f["Speed (lu/s)"]), "usage": f.get("Usage"), "next": [i for i in o.links if i in ex.by_index],
                                    # The volume: the class model ("Trigger Detector", a unit cube) scaled, as the detectors.
                                    "box": box(o, model)})
        elif cls.rfl == 0x81:
            doc["music"].append({"node": o.index, "position": at, "rotation": ex.euler(o), "scale": [round(s, 4) for s in o.scale],
                                 "songs": [f["Music 1 ID (0=none)"], f["Music 2 ID (0=none)"]],
                                 "fadeIn": [round(f["Music %d Fade In Time" % n], 2) for n in (1, 2)],
                                 "fadeOut": [round(f["Music %d Fade Out Time" % n], 2) for n in (1, 2)], "initialState": f.get("Initial State"), "box": box(o, model)})
        elif cls.rfl == 0x1A and doc["sky"] is None:
            doc["sky"] = {"class": ex.class_key(item), "fields": ex.shared.fields(db, f)}
    # Level Properties "Initial Music ID": the song when the level starts. Placed, or else the class in the level's own
    # database (as the gravity in export_level).
    props = next((f for _, c, f, _, _ in ex.items if c.rfl == 0x36 and "Initial Music ID" in f), None)
    if props is None:
        props = next((c.fields for d in ex.dbs.values() if d and d.path.startswith(ex.folder)
                      for c in d.classes().values() if c.rfl == 0x36 and "Initial Music ID" in c.fields), None)
    doc["initialMusic"] = int(props["Initial Music ID"]) if props else 0
    for layer in ex.layers:
        x, z, y = layer.x, layer.z, layer.verts
        doc["layers"].append({"id": layer.id, "name": layer.name, "kind": ("floor", "ceiling", "between")[layer.kind],
                              "bounds": [[ex.m(x), ex.m(min(y)), ex.m(z)], [ex.m(x + layer.width), ex.m(max(y)), ex.m(z + layer.height)]],
                              "light": "#%02x%02x%02x" % tuple(layer.light[:3]), "ambient": "#%02x%02x%02x" % tuple(layer.ambient[:3]),
                              "lightDir": round(layer.light_dir, 3), "lightAsc": round(layer.light_asc, 3), **layer_ground(layer)})
    return doc


def layer_ground(layer):
    """A floor's own heights, so that the engine finds the layer something stands on: corner heights as 16 bit steps between
    the bounds' lowest and highest, row by row (width + 1 per row), and a bit per cell that is not a hole. "open", when any:
    a bit per corner that lies open to the sky (0x10094280): rain and snow are seen over those only."""
    if layer.kind != 0:
        return {}
    lo, hi = min(layer.verts), max(layer.verts)
    step = 65535 / (hi - lo) if hi > lo else 0
    heights = array.array("H", (int(round((y - lo) * step)) for y in layer.verts))
    if sys.byteorder == "big":
        heights.byteswap()
    solid = bytearray((len(layer.cells) + 7) // 8)
    for i, cell in enumerate(layer.cells):
        if cell.left[0] != 0xFFFF or cell.right[0] != 0xFFFF:
            solid[i >> 3] |= 1 << (i & 7)
    out = {"cells": [layer.width, layer.height], "heights": base64.b64encode(heights.tobytes()).decode("ascii"),
           "solid": base64.b64encode(bytes(solid)).decode("ascii")}
    if any(f & 2 for f in layer.vflags):
        marks = bytearray((len(layer.vflags) + 7) // 8)
        for i, f in enumerate(layer.vflags):
            if f & 2:
                marks[i >> 3] |= 1 << (i & 7)
        out["open"] = base64.b64encode(bytes(marks)).decode("ascii")
    return out


def read_clip_name(db, ref):
    target, rid = db.follow(ref) if db else (None, 0)
    return read_clip(target, rid) if target and target.archive("adb") else None
