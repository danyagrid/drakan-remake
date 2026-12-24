"""Check an export bundle against contracts/ASSET_CONTRACT.md v1.2 and package it.

    python pipeline/validator/validate_bundle.py --bundle pipeline/dist/export --zip-out pipeline/dist/export_v1.zip

Exit code 0 = valid (zip written), 1 = errors (no zip).
"""
import argparse
import array
import io
import json
import math
import re
import sys
import wave
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "exporter"))

from gltf_writer import read_glb  # noqa: E402

PATH_OK = re.compile(r"[a-z0-9_\-]+(\.[a-z0-9_\-]+)*(/[a-z0-9_\-]+(\.[a-z0-9_\-]+)*)*")
COLOR_OK = re.compile(r"#[0-9a-f]{6}")
ENTITY_PARAMS = {
    "enemy_spider": ("hp", "aggroRadius", "patrolRadius"), "enemy_scavenger": ("hp", "aggroRadius", "patrolRadius"),
    "enemy_wartok": ("hp", "maxHp", "aggroRadius", "friendlyFire", "variant"), "pickup_weapon": ("weaponId",),
    "pickup_potion": ("healAmount",), "pickup_key": ("keyId",), "pickup_armor": ("armorValue",),
    "pickup_item": ("itemId", "itemKind", "quantity"),
    "lever": ("targetId", "requiresKey"), "door": ("locked", "requiresKey", "openOffset"), "trigger": ("radius", "event"),
    "prop_static": ("collidable",), "prop_destructible": ("hp", "drops"),
    "light_torch": ("color", "intensity", "distance", "flicker"),
    "mount_arokh": (), "enemy_ballista": (), "enemy_dragon": (), "enemy_boss": ("hp", "neck", "head", "mouth", "weapons"), "zone_portal": (), "checkpoint": ()}
BALANCE = {
    "player": "maxHp walkSpeed runSpeed swimSpeed oxygenSeconds dodgeSpeed dodgeCooldown jumpVelocity gravity".split(),
    "flight": "cruiseSpeed boostSpeed turnRateDeg hoverClimbSpeed breathDamage breathCooldown".split()}
WEAPON = "damage range attackCooldown arcDeg verticalReachLow".split()
ENEMY = "maxHp damage moveSpeed attackRange attackCooldown aggroRadius".split()


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def is_vec(v):
    return isinstance(v, list) and len(v) == 3 and all(is_num(c) for c in v)


def is_box(b):
    return isinstance(b, list) and len(b) == 2 and all(is_vec(v) for v in b) and all(b[0][i] <= b[1][i] for i in range(3))


def glb_triangles(data):
    """Check the container, buffer ranges and indices; return the triangle count."""
    doc, blob = read_glb(data)
    if doc["asset"]["version"] != "2.0":
        raise ValueError("asset version is not 2.0")
    views, total = doc["bufferViews"], 0
    for v in views:
        if v.get("byteOffset", 0) + v["byteLength"] > len(blob):
            raise ValueError("bufferView outside the BIN chunk")

    def read(i):
        a = doc["accessors"][i]
        v = views[a["bufferView"]]
        code = {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[a["componentType"]]
        out = array.array(code)
        size = a["count"] * {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]] * out.itemsize
        if size > v["byteLength"]:
            raise ValueError("accessor outside its bufferView")
        out.frombytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + size])
        return out
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            attrs = {k: read(i) for k, i in p["attributes"].items()}
            n = len(attrs["POSITION"]) // 3
            if len(attrs["NORMAL"]) != 3 * n or len(attrs["TEXCOORD_0"]) != 2 * n:
                raise ValueError("attribute counts differ")
            if not all(math.isfinite(c) for a in attrs.values() for c in a):
                raise ValueError("non-finite vertex data")
            idx = read(p["indices"])
            if not idx or len(idx) % 3 or max(idx) >= n:
                raise ValueError("bad indices")
            if not 0 <= p["material"] < len(doc["materials"]):
                raise ValueError("bad material index")
            total += len(idx) // 3
            if "JOINTS_0" in attrs:
                count = len(doc["skins"][0]["joints"])
                if len(attrs["JOINTS_0"]) != 4 * n or max(attrs["JOINTS_0"]) >= count:
                    raise ValueError("bad joint indices")
                w = attrs["WEIGHTS_0"]
                if len(w) != 4 * n or any(abs(sum(w[i:i + 4]) - 1) > 1e-3 for i in range(0, 4 * n, 4)):
                    raise ValueError("skin weights do not add up to 1")
    if "skins" in doc and not any("JOINTS_0" in p["attributes"] for mesh in doc["meshes"] for p in mesh["primitives"]):
        raise ValueError("skin without joint weights")
    names = [a["name"] for a in doc.get("animations", ())]
    if len(set(names)) != len(names):
        raise ValueError("duplicate clip names")
    for clip in doc.get("animations", ()):
        for c in clip["channels"]:
            s = clip["samplers"][c["sampler"]]
            t, v = read(s["input"]), read(s["output"])
            width = {"translation": 3, "rotation": 4, "scale": 3}[c["target"]["path"]]
            if not 0 <= c["target"]["node"] < len(doc["nodes"]) or len(v) != width * len(t) or t[0] < 0:
                raise ValueError("bad channel in clip " + clip["name"])
            if any(b <= a for a, b in zip(t, t[1:])) or not all(math.isfinite(x) for x in v):
                raise ValueError("bad keys in clip " + clip["name"])
            if width == 4 and any(abs(sum(x * x for x in v[i:i + 4]) - 1) > 1e-3 for i in range(0, len(v), 4)):
                raise ValueError("rotation is not normalised in clip " + clip["name"])
    for image in doc.get("images", ()):
        o = views[image["bufferView"]].get("byteOffset", 0)
        if blob[o:o + 8] != b"\x89PNG\r\n\x1a\n":
            raise ValueError("embedded image is not a PNG")
    if not total:
        raise ValueError("no geometry")
    return total


class Validator:
    def __init__(self, root):
        self.root, self.errors, self.tris = Path(root), [], {}
        self.clips = {}
        self.files = {p.relative_to(self.root).as_posix() for p in self.root.rglob("*") if p.is_file()}
        # A bundle packed without sounds (pack_bundle.py --no-audio) says so in manifest.fallbacks.audio.
        try:
            fallbacks = json.loads((self.root / "manifest.json").read_text(encoding="ascii")).get("fallbacks", {})
        except (OSError, ValueError, AttributeError):
            fallbacks = {}
        self.no_audio = isinstance(fallbacks, dict) and fallbacks.get("audio") == "omitted"

    def need(self, ok, text):
        if not ok:
            self.errors.append(text)
        return bool(ok)

    def path(self, rel, where, suffix=None):
        if self.need(isinstance(rel, str) and PATH_OK.fullmatch(rel), "%s: illegal path %r" % (where, rel)):
            omitted = self.no_audio and rel.endswith((".wav", ".ogg"))
            self.need(rel in self.files or omitted, "%s: missing file %s" % (where, rel))
            self.need(suffix is None or rel.endswith(suffix), "%s: %s is not a %s" % (where, rel, suffix))

    def load(self, rel):
        try:
            return json.loads((self.root / rel).read_bytes().decode("ascii"))
        except (OSError, ValueError) as e:
            self.errors.append("%s: %s" % (rel, e))
            return None

    def guarded(self, label, check, *args):
        """Run one document check; a missing or mistyped field is an error, not a crash."""
        try:
            return check(*args)
        except (KeyError, TypeError, AttributeError, IndexError, ValueError) as e:
            self.errors.append("%s: %s %s" % (label, type(e).__name__, e))

    def check(self):
        for rel in sorted(self.files):
            self.need(PATH_OK.fullmatch(rel), "illegal file name %r" % rel)
            data = (self.root / rel).read_bytes()
            if rel.endswith(".glb"):
                self.tris[rel] = self.guarded(rel, glb_triangles, data) or 0
                if self.tris[rel]:
                    self.clips[rel] = {a["name"] for a in read_glb(data)[0].get("animations", ())}
            elif rel.endswith(".wav"):
                try:
                    with wave.open(io.BytesIO(data)) as w:
                        self.need(w.getnframes() > 0, rel + ": empty sound")
                except (wave.Error, EOFError) as e:
                    self.errors.append("%s: %s" % (rel, e))
        manifest, balance = self.load("manifest.json"), self.load("balance.json")
        if balance is not None:
            self.guarded("balance.json", self.check_balance, balance)
        if manifest is not None:
            self.guarded("manifest.json", self.check_manifest, manifest)
        return self.errors

    def check_manifest(self, doc):
        self.need(doc["contractVersion"] in ("1.2", "1.3"), "manifest: contractVersion must be 1.2 or 1.3")
        self.need(is_num(doc["exportVersion"]), "manifest: exportVersion")
        self.need(doc["defaultLevel"] in doc["levels"], "manifest: defaultLevel is not in levels")
        self.need({"animations", "cutscenes"} <= set(doc["fallbacks"]), "manifest: fallbacks")
        for rel in doc["files"]:
            self.path(rel, "manifest.files")
        self.need(len(doc["files"]) == len(set(doc["files"])), "manifest: duplicate files")
        for key, rel in (doc.get("extras") or {}).items():
            if key == "itemModels":  # weapon id -> model file
                for item, model in rel.items() if self.need(isinstance(rel, dict), "manifest.extras.itemModels: not a table") else ():
                    self.path(model, "manifest.extras.itemModels." + item, ".glb")
                continue
            self.path(rel, "manifest.extras." + key, ".json")
            extra = self.load(rel)
            check = {"music": self.check_music, "menu": self.check_menu}.get(key)
            if check and extra is not None:
                self.guarded(rel, check, rel, extra)
        for rel in sorted(self.files - set(doc["files"])):
            self.errors.append("manifest: %s is not listed" % rel)
        for level in doc["levels"]:
            rel = "levels/%s/level.json" % level
            self.path(rel, "manifest.levels")
            ld = self.load(rel)
            if ld is not None:
                self.guarded(rel, self.check_level, rel, level, ld, doc["stats"][level])

    def check_level(self, rel, level, doc, stats):
        self.need(doc["id"] == level, rel + ": id does not match the directory")
        self.need(isinstance(doc["displayName"], str), rel + ": displayName")
        self.need(doc["modesAllowed"] and set(doc["modesAllowed"]) <= {"on_foot", "flight"}, rel + ": modesAllowed")
        li = doc["lighting"]
        self.need(li["timeOfDay"] in ("night", "day"), rel + ": timeOfDay")
        self.need(all(COLOR_OK.fullmatch(li[k]) for k in ("ambientColor", "fogColor")), rel + ": lighting colours")
        self.need(0 <= li["fogNear"] < li["fogFar"], rel + ": fog range")
        intro = doc.get("intro") or {}
        if intro.get("video"):
            self.path(intro["video"], rel, ".webm")
        if intro.get("cutscene"):
            self.path(intro["cutscene"], rel, ".json")
            cut = self.load(intro["cutscene"])
            if cut is not None:
                self.guarded(intro["cutscene"], self.check_cutscene, intro["cutscene"], cut)
        self.need(any(c["collision"] is True for c in doc["chunks"]), rel + ": no chunk with collision")
        for c in doc["chunks"]:
            self.path(c["mesh"], rel, ".glb")
            self.need(isinstance(c["collision"], bool) and is_box(c["bounds"]), "%s: chunk %s" % (rel, c["id"]))
        self.need(sum(self.tris.get(c["mesh"], 0) for c in doc["chunks"]) == stats["triangles"], rel + ": triangle count")
        self.need(len(doc["entities"]) == stats["entities"], rel + ": entity count")
        self.need(is_box([stats["bboxMin"], stats["bboxMax"]]), rel + ": bounding box")
        for name in ("player", "arokh"):
            s = doc["spawns"][name]
            self.need(s is None and name != "player" or s and is_vec(s["position"]) and is_num(s["rotationY"]),
                      "%s: spawn %s" % (rel, name))
        p = doc["spawns"]["player"]["position"]
        self.need(all(stats["bboxMin"][i] <= p[i] <= stats["bboxMax"][i] for i in range(3)), rel + ": spawn outside the level")
        for w in doc["waterVolumes"]:
            ok = is_box(w["bounds"]) and w["bounds"][0][1] < w["surfaceY"] <= w["bounds"][1][1] + 1e-6
            if "corners" in w:  # optional sloped surface: four heights, a diagonal, a triangle mask 1..3
                ok = ok and isinstance(w["corners"], list) and len(w["corners"]) == 4 and all(is_num(h) for h in w["corners"]) \
                    and w.get("diagonal") in ("ad", "bc") and w.get("triangles") in (1, 2, 3)
            self.need(ok, "%s: water %s" % (rel, w["id"]))
        ids = [e["id"] for e in doc["entities"]]
        self.need(len(set(ids)) == len(ids), rel + ": duplicate entity ids")
        self.need(len({w["id"] for w in doc["waterVolumes"]}) == len(doc["waterVolumes"]), rel + ": duplicate water ids")
        keys = {e["params"].get("keyId") for e in doc["entities"] if e["type"] == "pickup_key"}
        for e in doc["entities"]:
            self.guarded("%s: entity %s" % (rel, e.get("id")), self.check_entity, rel, e, set(ids), keys)

        extras = doc.get("extras") or {}
        for name, check in (("logic", self.check_logic), ("atmosphere", self.check_atmosphere)):
            if name in extras:
                self.path(extras[name], rel, ".json")
                extra = self.load(extras[name])
                if extra is not None:
                    self.guarded(extras[name], check, extras[name], extra, set(ids))
        for c in extras.get("cutscenes", ()):
            self.path(c["file"], rel, ".json")
            cut = self.load(c["file"])
            if cut is not None:
                self.guarded(c["file"], self.check_original_cutscene, c["file"], cut, c["hasCamera"])

    def check_logic(self, rel, doc, ids):
        nodes = {n["id"] for n in doc["nodes"]}
        self.need(len(nodes) == len(doc["nodes"]), rel + ": duplicate node ids")
        for n in doc["nodes"]:
            at = "%s: node %s" % (rel, n["id"])
            self.need(is_vec(n["position"]) and isinstance(n["kind"], str), at + ": position/kind")
            self.need(set(n.get("links", ())) <= nodes, at + ": link to a missing node")
            self.need(n.get("entity") is None or n["entity"] in ids, at + ": unknown entity")
            if n.get("model"):
                self.path(n["model"], at, ".glb")

    def check_atmosphere(self, rel, doc, ids):
        for s in doc["sounds"]:
            self.need(is_vec(s["position"]) and s["files"], "%s: sound %s" % (rel, s["node"]))
            for f in s["files"]:
                self.path(f, rel, ".wav")
        for light in doc["lights"]:
            self.need(COLOR_OK.fullmatch(light["color"]) and light["radius"] >= 0, "%s: light %s" % (rel, light["node"]))

    def check_original_cutscene(self, rel, doc, has_camera):
        if has_camera and len(doc["keyframes"]) > 1:
            self.check_cutscene(rel, doc)
        for a in doc["actors"]:
            at = "%s: actor %s" % (rel, a["name"])
            for s in a.get("sounds", ()):
                self.path(s["file"], at, ".wav")
            for k in a.get("keys", ()):
                self.need(is_vec(k.get("position", [0, 0, 0])) and abs(sum(c * c for c in k.get("rotation", [1])) - 1) < 0.01, at + ": key")
            if a.get("model"):
                self.path(a["model"], at, ".glb")
                known = self.clips.get(a["model"], set())
                self.need({c["clip"] for c in a.get("clips", ())} <= known, "%s: clips missing in %s" % (at, a["model"]))

    def check_music(self, rel, doc):
        for song in doc["songs"]:
            self.path(song["file"], rel, ".json")
            data = self.load(song["file"]) or {"channels": {}, "notes": []}
            for c in data["channels"].values():
                for r in c["regions"]:
                    self.path(r["file"], song["file"], ".wav")
            self.need(data["notes"] and all(n[0] >= 0 and n[1] >= 0 and str(n[2]) in data["channels"] for n in data["notes"]),
                      song["file"] + ": notes")

    def check_menu(self, rel, doc):
        for group in (doc["models"], doc["textures"]):
            for f in group.values():
                self.path(f, rel)
        for b in doc["buttons"]:
            self.need(len(b["center"]) == 2 and b["diameter"] > 0, "%s: button %s" % (rel, b["id"]))
            self.path(b["crystal"], rel, ".glb")
        for f in [doc["picture"], doc["texts"]] + [x for m in doc["maps"].values() for x in m.values()] + [s for s in doc["sounds"].values() if s]:
            self.path(f, rel)

    def check_entity(self, rel, e, ids, keys):
        at, p = "%s: entity %s" % (rel, e["id"]), e["params"]
        if not self.need(e["type"] in ENTITY_PARAMS, "%s: unknown type %s" % (at, e["type"])):
            return
        missing = [k for k in ENTITY_PARAMS[e["type"]] if k not in p]
        self.need(not missing, "%s: missing params %s" % (at, missing))
        self.need(all(is_vec(e[k]) for k in ("position", "rotation", "scale")), at + ": transform")
        if e["model"] is not None:
            self.path(e["model"], at, ".glb")
        if e["type"] == "enemy_wartok":
            self.need(p["variant"] in ("leather", "plate"), at + ": variant")
        if e["type"] == "light_torch":
            self.need(COLOR_OK.fullmatch(p["color"]), at + ": color")
        if p.get("bodyModel") is not None:
            self.path(p["bodyModel"], at, ".glb")
        if e["type"] == "door":
            self.need(is_vec(p["openOffset"]), at + ": openOffset")
        if p.get("requiresKey") is not None:
            self.need(p["requiresKey"] in keys, "%s: key %s is not placed" % (at, p["requiresKey"]))
        if e["type"] == "lever":
            # null: it moves something without an entity; its messages run through logic.json.
            self.need(p["targetId"] is None or p["targetId"] in ids, "%s: target %s does not exist" % (at, p["targetId"]))
        for t in p.get("targets", ()):
            self.need(t in ids, "%s: target %s does not exist" % (at, t))

    def check_cutscene(self, rel, doc):
        frames = doc["keyframes"]
        times = [k["time"] for k in frames]
        self.need(isinstance(doc["id"], str) and isinstance(doc["skippable"], bool), rel + ": id/skippable")
        self.need(len(frames) >= 2 and times[0] == 0 and times == sorted(set(times)), rel + ": keyframe times")
        self.need(times[-1] <= doc["duration"], rel + ": duration is shorter than the keyframes")
        for k in frames:
            self.need(is_vec(k["position"]) and is_vec(k["lookAt"]) and k["position"] != k["lookAt"]
                      and 1 < k["fov"] < 179, "%s: keyframe %s" % (rel, k["time"]))

    def check_balance(self, doc):
        def wrapped(group, where, names):
            for n in names:
                v = group.get(n)
                self.need(isinstance(v, dict) and is_num(v.get("value")) and isinstance(v.get("verified"), bool),
                          "balance.json: %s.%s" % (where, n))
        for section, names in BALANCE.items():
            wrapped(doc[section], section, names)
        # A bundle of levels without enemies (e.g. only ruined_village_book) has no enemy values to export.
        has_enemies = any(isinstance(e, dict) and str(e.get("type", "")).startswith("enemy_")
                          for rel in self.files if rel.endswith("/level.json")
                          for e in (self.load(rel) or {}).get("entities", ()))
        for section, names in (("weapons", WEAPON), ("enemies", ENEMY)):
            self.need(doc[section] or (section == "enemies" and not has_enemies), "balance.json: %s is empty" % section)
            for key, group in doc[section].items():
                wrapped(group, section + "." + key, names)
        self.need(all(isinstance(n, str) for n in doc["notes"]), "balance.json: notes")


def run(bundle, zip_out=None):
    v = Validator(bundle)
    errors = v.check()
    for e in errors[:40]:
        print("ERROR", e)
    print("%s: %d files, %d glb, %d errors" % ("INVALID" if errors else "VALID", len(v.files), len(v.tris), len(errors)))
    if errors:
        return 1
    if zip_out:
        zip_out = Path(zip_out)
        if zip_out.suffix.lower() != ".zip" or (zip_out.exists() and not zip_out.is_file()):
            raise SystemExit("--zip-out must be a .zip file; an existing folder or other file is never replaced")
        zip_out.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zip_out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for rel in sorted(v.files):  # fixed timestamps keep the archive reproducible
                info = zipfile.ZipInfo(rel, (1999, 8, 1, 0, 0, 0))
                info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
                z.writestr(info, (v.root / rel).read_bytes())
        with zipfile.ZipFile(zip_out) as z:
            if z.testzip() is not None:
                print("ERROR zip test failed")
                return 1
        print("%s: %.2f MB" % (zip_out, zip_out.stat().st_size / 1e6))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bundle", required=True, help="bundle directory that contains manifest.json")
    ap.add_argument("--zip-out", help="write the package here when the bundle is valid")
    args = ap.parse_args()
    return run(args.bundle, args.zip_out)


if __name__ == "__main__":
    sys.exit(main())
