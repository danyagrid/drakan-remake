"""Minimal glTF 2.0 binary (.glb) writer: JSON + BIN chunk, embedded PNG textures, batching by material.

Axis transform, Riot -> glTF (checked on the paired temple doors, the outhouse door and "Tavern Sign"):

    position  (x, y, z) LU  ->  (4x, 4y, 4z) m     no mirroring; Riot level space is already
                                                  right-handed: +X east, +Y up, +Z south
    yaw       r degrees     ->  r - 90 degrees     counter-clockwise about +Y
    winding   clockwise     ->  reversed           glTF front faces are counter-clockwise
    texture V               ->  1 - V, images are written top-down (models: checked on Rynn's face, chain
                                mail and torch flames; terrain: by colour continuity across tile edges)
    characters              ->  already face -Z with the right hand at +X (checked on named skeleton joints)
"""
import array
import json
import struct

from srsc import encode_png

FLOAT, UINT8, UINT16, UINT32 = 5126, 5121, 5123, 5125
ATLAS_SIZE, GUTTER = 2048, 8
HELD = "held_weapon"  # mesh that is parented to the weapon_r node of a skinned model
# Meshes that hang on a node of a skinned model: the weapon, a knight's second blade (0x101016c0), a troll's shield (0x10110370), eyes on a head (0x100f32c0).
MOUNTS = {HELD: "weapon_r", "held_left": "weapon_l", "held_shield": "shield", "head_piece": "head_mount"}


class Batch:
    """Triangles sharing one material. Identical corners are merged into indexed vertices."""

    def __init__(self):
        self.lookup, self.pos, self.nrm, self.uv = {}, array.array("f"), array.array("f"), array.array("f")
        self.idx = array.array("I")
        self.joints, self.weights = array.array("B"), array.array("f")  # filled for skinned models only
        self.light = array.array("B")  # filled for the static world only (exporter/light.py)

    def corner(self, p, n, t, skin=None, light=None):
        key = (round(p[0], 4), round(p[1], 4), round(p[2], 4),
               round(n[0], 2), round(n[1], 2), round(n[2], 2), round(t[0], 5), round(t[1], 5), skin, light)
        i = self.lookup.get(key)
        if i is None:
            i = self.lookup[key] = len(self.lookup)
            self.pos.extend(p)
            self.nrm.extend(n)
            self.uv.extend(t)
            if skin:
                self.joints.extend(skin[0])
                self.weights.extend(skin[1])
            if light:
                self.light.extend(light)
        self.idx.append(i)

    @property
    def triangles(self):
        return len(self.idx) // 3


class Glb:
    def __init__(self, generator="drakan-remake pipeline"):
        self.generator = generator
        self.materials, self.material_index = [], {}
        self.images = []  # (width, height, rgba, has alpha)
        self.meshes = {}  # node name -> {material index: Batch}
        self.extras = {}
        self.skin = None  # {nodes, extra, clips} from characters.Character.skin

    def material(self, key, image=None, color=(1, 1, 1, 1), alpha="OPAQUE", double=False, emissive=False):
        """Register a material once per key and return its index."""
        if key in self.material_index:
            return self.material_index[key]
        pbr = {"metallicFactor": 0.0, "roughnessFactor": 1.0, "baseColorFactor": list(color)}
        m = {"name": "mat_%03d" % len(self.materials), "pbrMetallicRoughness": pbr}
        if image is not None:
            self.images.append(image)
            pbr["baseColorTexture"] = {"index": len(self.images) - 1}
            if emissive:
                m["emissiveFactor"] = [1.0, 1.0, 1.0]
                m["emissiveTexture"] = {"index": len(self.images) - 1}
        if alpha != "OPAQUE":
            m["alphaMode"] = alpha
            if alpha == "MASK":
                m["alphaCutoff"] = 0.5
        if double:
            m["doubleSided"] = True
        self.materials.append(m)
        self.material_index[key] = len(self.materials) - 1
        return self.material_index[key]

    def batch(self, node, material):
        return self.meshes.setdefault(node, {}).setdefault(material, Batch())

    def triangles(self):
        return sum(b.triangles for m in self.meshes.values() for b in m.values())

    def draw_calls(self):
        return sum(1 for m in self.meshes.values() for b in m.values() if b.triangles)

    def bounds(self):
        lo, hi = [1e30] * 3, [-1e30] * 3
        for m in self.meshes.values():
            for b in m.values():
                for a in range(3):
                    if b.pos:
                        lo[a], hi[a] = min(lo[a], min(b.pos[a::3])), max(hi[a], max(b.pos[a::3]))
        return lo, hi

    def pack_atlases(self, max_side=128):
        """Merge materials with small, non-repeating textures so that they share one draw call per node."""
        groups = {}
        for i, mat in enumerate(self.materials):
            tex = mat["pbrMetallicRoughness"].get("baseColorTexture")
            if not tex or mat.get("alphaMode") == "BLEND" or "flow" in mat.get("extras", {}) or max(self.images[tex["index"]][:2]) > max_side:
                continue
            batches = [parts[i] for parts in self.meshes.values() if i in parts]
            if batches and all(min(b.uv) > -0.002 and max(b.uv) < 1.002 for b in batches if b.uv):
                surface = mat.get("extras", {}).get("surface")
                groups.setdefault((mat.get("alphaMode"), mat.get("doubleSided", False), surface), []).append(i)
        for (mode, double, surface), members in groups.items():
            members.sort(key=lambda i: -self.images[self._image(i)][1])
            page, x, y, shelf, number = None, 0, 0, 0, 0
            placed = []
            for i in members:
                w, h, rgba, _ = self.images[self._image(i)]
                tw, th = w + 2 * GUTTER, h + 2 * GUTTER
                if x + tw > ATLAS_SIZE:
                    x, y, shelf = 0, y + shelf, 0
                if page is None or y + th > ATLAS_SIZE:
                    page, x, y, shelf, number = bytearray(4 * ATLAS_SIZE * ATLAS_SIZE), 0, 0, 0, number + 1
                    placed.append((page, []))
                for r in range(th):  # edge pixels are repeated into the gutter against mipmap bleeding
                    s = min(h - 1, max(0, r - GUTTER)) * w * 4
                    row = rgba[s:s + 4] * GUTTER + rgba[s:s + 4 * w] + rgba[s + 4 * w - 4:s + 4 * w] * GUTTER
                    o = 4 * ((y + r) * ATLAS_SIZE + x)
                    page[o:o + len(row)] = row
                placed[-1][1].append((i, x + GUTTER, y + GUTTER, w, h))
                x, shelf = x + tw, max(shelf, th)
            for n, (page, tiles) in enumerate(placed):
                used = min(ATLAS_SIZE, max(ty + h + GUTTER for _, _, ty, _, h in tiles))
                used = 1 << (used - 1).bit_length()
                target = self.material(("atlas", mode, double, surface, n), (ATLAS_SIZE, used, bytes(page[:4 * ATLAS_SIZE * used]),
                                                                    mode == "MASK"), alpha=mode or "OPAQUE", double=double)
                if surface:
                    self.materials[target]["extras"] = {"surface": surface}
                for i, tx, ty, w, h in tiles:
                    for parts in self.meshes.values():
                        b = parts.pop(i, None)
                        if b is None:
                            continue
                        dst, base = parts.setdefault(target, Batch()), 0
                        base = len(dst.pos) // 3
                        dst.pos.extend(b.pos)
                        dst.nrm.extend(b.nrm)
                        n_new, n_old = len(b.pos) // 3, base
                        if b.light or dst.light:  # corners without a light of their own: 255 = not lit here
                            dst.light.extend([255] * (4 * n_old - len(dst.light)))
                            dst.light.extend(b.light)
                            dst.light.extend([255] * (4 * (n_old + n_new) - len(dst.light)))
                        for k in range(0, len(b.uv), 2):
                            dst.uv.append((tx + min(1.0, max(0.0, b.uv[k])) * w) / ATLAS_SIZE)
                            dst.uv.append((ty + min(1.0, max(0.0, b.uv[k + 1])) * h) / used)
                        dst.idx.extend(array.array("I", [base + k for k in b.idx]))
        self._drop_unused()

    def _image(self, material):
        return self.materials[material]["pbrMetallicRoughness"]["baseColorTexture"]["index"]

    def _drop_unused(self):
        used = sorted({i for parts in self.meshes.values() for i in parts})
        new = {old: n for n, old in enumerate(used)}
        self.materials = [self.materials[i] for i in used]
        self.material_index = {k: new[i] for k, i in self.material_index.items() if i in new}
        self.meshes = {name: {new[i]: b for i, b in parts.items()} for name, parts in self.meshes.items()}
        images, where = [], {}
        for n, mat in enumerate(self.materials):
            mat["name"] = "mat_%03d" % n
            for slot in (mat["pbrMetallicRoughness"].get("baseColorTexture"), mat.get("emissiveTexture")):
                if slot:
                    old = slot["index"]
                    if old not in where:
                        where[old] = len(images)
                        images.append(self.images[old])
                    slot["index"] = where[old]
        self.images = images

    def _skin(self, nodes, roots, accessor):
        """Append the skeleton nodes; return the document's skins and animations."""
        first = len(nodes)
        bones = self.skin["nodes"] + self.skin["extra"]
        for bone in bones:
            nodes.append({k: quantised(v) if k != "name" else v for k, v in bone.items()
                          if k in ("name", "translation", "rotation")})
        for i, bone in enumerate(bones):
            if bone["parent"] < 0:
                roots.append(first + i)
            else:
                nodes[first + bone["parent"]].setdefault("children", []).append(first + i)
            hung = [n for n in range(first) if MOUNTS.get(nodes[n]["name"]) == bone["name"]]
            if hung:
                nodes[first + i].setdefault("children", []).extend(hung)
        joints = self.skin["nodes"]
        bind = array.array("f")
        for j in joints:
            bind.extend([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, *(-v for v in j["bind"]), 1])
        skin = {"joints": [first + i for i in range(len(joints))], "skeleton": first,
                "inverseBindMatrices": accessor(bind.tobytes(), FLOAT, "MAT4", len(joints), None)}
        times, animations = {}, []

        def track(keys, width, kind):
            t, v = array.array("f", [k[0] for k in keys]), array.array("f", [c for k in keys for c in k[1]])
            if t.tobytes() not in times:
                times[t.tobytes()] = accessor(t.tobytes(), FLOAT, "SCALAR", len(t), None, min=[min(t)], max=[max(t)])
            return {"input": times[t.tobytes()], "output": accessor(v.tobytes(), FLOAT, kind, len(v) // width, None),
                    "interpolation": "LINEAR"}
        for name, tracks in self.skin["clips"].items():
            samplers, channels = [], []
            for i, keys in enumerate(tracks):
                for path, part, width, kind, rest in (("translation", 1, 3, "VEC3", joints[i]["translation"]),
                                                      ("rotation", 2, 4, "VEC4", (0, 0, 0, 1)),
                                                      ("scale", 3, 3, "VEC3", (1, 1, 1))):
                    ks = [(k[0], k[part]) for k in keys]
                    still = all(abs(a - b) < 1e-5 for k in ks for a, b in zip(k[1], ks[0][1]))
                    if still and (i or path == "scale"):  # the root's other keys carry the clip's length
                        if all(abs(a - b) < 1e-3 if path == "scale" else abs(a - b) < 1e-4 for a, b in zip(ks[0][1], rest)):
                            continue
                        ks = ks[:1]
                    samplers.append(track(ks, width, kind))
                    channels.append({"sampler": len(samplers) - 1, "target": {"node": first + i, "path": path}})
            animation = {"name": name, "samplers": samplers, "channels": channels}
            if name in self.skin.get("clipExtras", {}):
                animation["extras"] = self.skin["clipExtras"][name]
            animations.append(animation)
        return {"skins": [skin], "animations": animations} if animations else {"skins": [skin]}

    def to_bytes(self):
        blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []
        skinned = {}

        def view(data, target=None):
            while len(blob) % 4:
                blob.append(0)
            v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
            if target:
                v["target"] = target
            blob.extend(data)
            views.append(v)
            return len(views) - 1

        def accessor(data, comp, kind, count, target, **extra):
            accessors.append(dict(bufferView=view(data, target), componentType=comp, count=count, type=kind, **extra))
            return len(accessors) - 1

        for name, parts in self.meshes.items():
            prims = []
            for mat, b in sorted(parts.items()):
                n = len(b.pos) // 3
                if not b.idx:
                    continue
                small = n < 65535
                idx = array.array("H", b.idx) if small else b.idx
                lo = [min(b.pos[a::3]) for a in range(3)]
                hi = [max(b.pos[a::3]) for a in range(3)]
                extra = {}
                if b.joints:
                    extra = {"JOINTS_0": accessor(b.joints.tobytes(), UINT8, "VEC4", n, 34962),
                             "WEIGHTS_0": accessor(b.weights.tobytes(), FLOAT, "VEC4", n, 34962)}
                if b.light:
                    b.light.extend([255] * (4 * n - len(b.light)))
                    extra["_LIGHT"] = accessor(b.light.tobytes(), UINT8, "VEC4", n, 34962, normalized=True)
                prims.append({
                    "attributes": {
                        "POSITION": accessor(b.pos.tobytes(), FLOAT, "VEC3", n, 34962, min=lo, max=hi),
                        "NORMAL": accessor(b.nrm.tobytes(), FLOAT, "VEC3", n, 34962),
                        "TEXCOORD_0": accessor(b.uv.tobytes(), FLOAT, "VEC2", n, 34962),
                        **extra,
                    },
                    "indices": accessor(idx.tobytes(), UINT16 if small else UINT32, "SCALAR", len(idx), 34963),
                    "material": mat,
                })
            if prims:
                meshes.append({"name": name, "primitives": prims})
                node = {"name": name, "mesh": len(meshes) - 1}
                if name in self.extras:
                    node["extras"] = self.extras[name]
                if self.skin and name not in MOUNTS:
                    node["skin"] = 0
                nodes.append(node)
        roots = [i for i, n in enumerate(nodes) if not self.skin or n["name"] not in MOUNTS]
        if self.skin:
            skinned = self._skin(nodes, roots, accessor)
        doc = {"asset": {"version": "2.0", "generator": self.generator}, "scene": 0,
               "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes,
               "materials": self.materials, "accessors": accessors, **skinned}
        if self.images:
            doc["images"] = [{"mimeType": "image/png", "bufferView": view(encode_png(*i))} for i in self.images]
            # The original stops a picture at its edge unless a surface repeats it (drakan.exe: texture address 3, clamp): wrapped, a line of its
            # other side showed along the edge.
            doc["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": w, "wrapT": w} for w in (10497, 33071)]
            repeats = set()
            for i, mat in enumerate(self.materials):
                tex = mat["pbrMetallicRoughness"].get("baseColorTexture")
                if tex and any(b.uv and (min(b.uv) < -0.001 or max(b.uv) > 1.001) for parts in self.meshes.values() for k, b in parts.items() if k == i):
                    repeats.add(tex["index"])
            doc["textures"] = [{"sampler": 0 if i in repeats else 1, "source": i} for i in range(len(self.images))]
        while len(blob) % 4:
            blob.append(0)
        doc["bufferViews"] = views
        doc["buffers"] = [{"byteLength": len(blob)}]
        js = json.dumps(doc, separators=(",", ":")).encode("ascii")
        js += b" " * (-len(js) % 4)
        return (struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js
                + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))


def quantised(values):
    return [round(v, 6) + 0.0 for v in values]


def read_glb(data):
    """-> (json document, binary chunk). Raises ValueError on malformed containers."""
    if len(data) < 28 or data[:4] != b"glTF":
        raise ValueError("bad glb magic")
    version, total = struct.unpack_from("<II", data, 4)
    n, tag = struct.unpack_from("<I4s", data, 12)
    if version != 2 or total != len(data) or tag != b"JSON":
        raise ValueError("bad glb header")
    doc = json.loads(data[20:20 + n])
    size, tag = struct.unpack_from("<I4s", data, 20 + n)
    if tag != b"BIN\0" or 28 + n + size != len(data):
        raise ValueError("bad glb binary chunk")
    return doc, data[28 + n:]
