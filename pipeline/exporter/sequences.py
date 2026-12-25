"""In-engine cutscenes ("STOMP" sequences, record 0x0311 of .ssd archives).

    record    name, 4 x u32 (flags, run state, next actor id, actor count), actors
    actor     name, 5 x u32 (id, ?, ?, level object id, action count), actions
    action    u16 type, f32 time, data whose size depends on the type

A key's quaternion is stored conjugated; after conjugation it equals the glTF orientation of a placed object, and the
camera looks along its own -Z (checked on 96 keys that repeat the placement of their object, see FORMAT_NOTES.md).
"""
import struct

import srsc

ANIM_MODES = ("mesh", "accumulate", "ignore", "mesh")
CURVES = ("cut", "linear", "spline_in", "spline")
RUN_STATE = ("keep", "stop_all", "stop_others", "stop_actors")
LAYOUT = {0: "<7fII", 1: "<IHHfffI", 3: "<HHfHH", 4: "<II", 5: "<I", 6: "<I", 7: "<II", 8: "<IIff"}
CAMERA_RFL = 0x1B
DYNAMIC_LIGHT_RFL = 0x85


def read_sequence(r):
    """-> {name, runState, actors: [{name, object, actions: [(type, time, values)]}]}"""
    name = r.text()
    _, state, _, count = r.get("IIII")
    actors = []
    for _ in range(count):
        label = r.text()
        ident, _, _, obj, n = r.get("5I")
        actions = []
        for _ in range(n):
            kind, time = r.get("Hf")
            fmt = LAYOUT.get(kind)
            if fmt is None:
                raise ValueError("unknown action %d in sequence %s" % (kind, name))
            actions.append((kind, time, struct.unpack(fmt, r.raw(struct.calcsize(fmt)))))
        actors.append({"name": label, "id": ident, "object": obj, "actions": actions})
    if r.p != len(r.d):
        raise ValueError("sequence %s not fully consumed" % name)
    return {"name": name, "runState": RUN_STATE[state] if state < 4 else state, "actors": actors}


def forward(q):
    """-Z turned by a quaternion (x, y, z, w)."""
    x, y, z, w = q
    return (-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y)))


def camera_keyframes(keys, duration, fov):
    """[(time, position m, quaternion, curve)] -> contract keyframes; a cut becomes two keys 1 ms apart."""
    out = []

    def put(t, pos, q, curve="linear"):
        t = max(round(t, 3), round(out[-1]["time"] + 0.001, 3) if out else 0.0)
        f = forward(q)
        out.append({"time": t, "position": [round(c, 4) + 0.0 for c in pos],
                    "lookAt": [round(p + 4 * d, 4) + 0.0 for p, d in zip(pos, f)], "fov": fov,
                    "rotation": [round(c, 5) + 0.0 for c in q], "curve": curve})  # how the camera reaches this key
    last = None
    for t, pos, q, curve in keys:
        if last is None:
            put(0.0, pos, q)
            if t <= 0.0005:
                last = (pos, q)
                continue
        elif curve == "cut" and (pos, q) != last:
            put(t - 0.001, *last)
        put(t, pos, q, "linear" if curve == "cut" else curve)
        last = (pos, q)
    if last and out[-1]["time"] < duration - 0.002:
        put(duration, *last)
    return out


def export(ex, db, rid, ids, used):
    """Write one sequence of a level as cutscene JSON; -> index entry, or None for drafts whose actors are not placed."""
    seq = read_sequence(db.archive("ssd").record(0x0311, rid))
    name = "%d_%s" % (rid, ex.slug(seq["name"]))
    by_object = {it[0].id: it for it in ex.items}
    played = (db.path, rid) in used
    if not played and 2 * sum(a["object"] in by_object for a in seq["actors"]) < len(seq["actors"]):
        return None
    end, camera, actors = 0.0, None, []
    for a in seq["actors"]:
        it = by_object.get(a["object"])
        entry = {"name": a["name"], "actorId": a["id"], "object": it[0].index if it else None,
                 "class": ex.class_key(it) if it else None, "entity": ids.get(it[0].index) if it else None, "model": None,
                 "keys": [], "clips": [], "sounds": [], "events": []}
        if it:
            # The original's actor is the level object itself; a scene starts it as the level placed it (Delon in 1.1 is
            # visible from the first frame; his "show" at 6.3 s changes nothing).
            entry["visibleAtStart"] = bool(it[0].flags & srsc.OBJ_VISIBLE)
            # The level object's scale: the scene keys move that object as placed (1.1's Wartok Chain 1 and Plate 1
            # are level objects at 1.5; drawn at 1 they were too small and their feet hung 0.5 m over the grass).
            if tuple(it[0].scale) != (1.0, 1.0, 1.0):
                entry["scale"] = [round(c, 4) for c in it[0].scale]
        clips, keys = {}, []
        for kind, t, v in a["actions"]:
            end = max(end, t)
            if kind == 0:
                size = sum(c * c for c in v[:4]) ** 0.5
                q = (-v[0] / size, -v[1] / size, -v[2] / size, v[3] / size) if 0.5 < size < 2 else None  # a few keys hold no rotation
                pos, options = [c / 2048 * ex.scale for c in v[4:7]], v[8]
                turn, q = q is not None, q or (keys[-1][2] if keys else (0.0, 0.0, 0.0, 1.0))
                curve = CURVES[options >> 4 & 3]
                keys.append((t, pos, q, curve))
                key = {"time": round(t, 3), "curve": curve}
                if not options & 0x100:
                    key["position"] = [round(c, 4) + 0.0 for c in pos]
                if turn and not options & 0x200:
                    key["rotation"] = [round(c, 5) + 0.0 for c in q]
                if options & 0xF:
                    key["relativeTo"], key["relativeMode"] = v[7], "offset" if options & 0xF == 1 else "look_at"
                entry["keys"].append(key)
            elif kind == 1:
                channel, ref, begin, blend, speed, flags = v[0], v[1:3], v[3], v[4], v[5], v[6]
                clip = ex.find_clip(ref, it[3] if it else None, db)
                if clip is None:
                    ex.missing_clips += 1
                    continue
                clips[clip["name"]] = clip
                end = max(end, t + (clip["duration"] - begin) / (speed or 1))
                entry["clips"].append({"time": round(t, 3), "clip": ex.slug(clip["name"]), "duration": round(clip["duration"], 3),
                                       "channel": channel, "startAt": round(begin, 3), "blend": round(blend, 3), "speed": round(speed, 3),
                                       "loop": clip.get("loop", True),
                                       "rootMotion": [ANIM_MODES[flags >> b & 3] for b in (0, 2, 4)]})
            elif kind == 3:
                rel = ex.shared.sound(db, v[:2])
                if rel:
                    end = max(end, t + v[2])
                    # Volume: hundredths of a dB below full are (value - 10000), added to the sound's own (exe 0x0042ce90).
                    heard = {"time": round(t, 3), "file": rel, "duration": round(v[2], 3), "volume": round(v[3] / 10000, 4)}
                    if v[4] & 0x10:
                        heard["everywhere"] = True  # no distance to the camera
                    entry["sounds"].append(heard)
            else:
                data = {4: lambda: dict({"attachTo": v[0], "channel": v[1]}, **ex.shared.attach_joint(it, v[1])), 5: lambda: {"ai": bool(v[0])}, 6: lambda: {"visible": bool(v[0])},
                        7: lambda: {"message": v[0]}, 8: lambda: {"music": v[0], "fadeIn": round(v[2], 2), "fadeOut": round(v[3], 2)}}
                entry["events"].append(dict(time=round(t, 3), **data[kind]()))
        if it and not keys:  # held or lying objects: where the level places them until a key or a holder moves them
            entry["place"] = {"position": [round(c * ex.scale, 4) + 0.0 for c in it[0].pos], "rotation": ex.euler(it[0])}
        if it and it[1].rfl == CAMERA_RFL and (camera is None or len(keys) > len(camera)):
            camera = keys
        if it and it[4] and it[1].rfl not in (CAMERA_RFL, DYNAMIC_LIGHT_RFL):  # a lamp's model is only its editor marker
            entry["model"] = ex.shared.actor_model(ex, it, clips)
            if entry["model"].startswith("models/cutscene/"):
                # Never the bind (T) pose: before its first clip an actor holds that clip's first frame; an actor without
                # clips takes its class's idle. Others get a pose from another scene later (ExportLevel.rest_poses).
                first = min(entry["clips"], key=lambda c: c["time"]) if entry["clips"] else None
                rest = ex.shared.actor_rest(it)
                if first:
                    entry["rest"] = {"clip": first["clip"], "time": first["startAt"]}
                elif rest:
                    entry["rest"] = {"clip": rest, "time": 0.0}
        actors.append({k: v for k, v in entry.items() if v or k in ("name", "object")})
    doc = {"id": name, "name": seq["name"].strip(), "level": ex.level_id, "duration": round(end, 3), "skippable": True,
           "runState": seq["runState"], "keyframes": camera_keyframes(camera or [], end, ex.CAMERA_FOV), "subtitles": [], "actors": actors}
    rel = "levels/%s/cutscenes/%s.json" % (ex.level_id, name)
    ex.shared.write_json(rel, doc, compact=True)
    return {"id": name, "name": doc["name"], "file": rel, "duration": doc["duration"], "hasCamera": bool(camera), "used": played,
            "actors": len(actors)}
