"""Original menus from dragon.rrc and the interface database: pictures, maps, icons, 3D crystals, sounds and texts."""
from gltf_writer import Glb
from scene import slug
import srsc

# Quest pages were matched by reading them; the Islands Night pages are drawn on the Islands map.
MAPS = {"wartok_canyons": (0x1110, 0x1115), "islands": (0x1120, 0x1125), "grotto": (0x1130, 0x1135), "ruined_village": (0x1140, 0x1145),
        "alwarren": (0x1150, 0x1155), "mines": (0x1160, 0x1165), "rift_crystal": (0x1170, 0x1175), "islands_night": (0x1120, 0x1185),
        "succubus_lair": (0x1190, 0x1195), "volcano": (0x11A0, 0x11A5)}
GROUPS = ((0x1015, 0x102F, "icons"), (0x1100, 0x11A7, "maps"), (0x1400, 0x1402, "loading"), (0x1410, 0x1414, "main"),
          (0x1414, 0x1430, "dialogs"), (0x1430, 0x1431, "font"), (0x1450, 0x1453, "message_box"), (0x2266, 0x2269, "logos"))
# Button, class field, note offset field, diameter and centre in the 512 x 512 picture. The diameters and centres agree with
# OpenDrakan and were checked against the ring holes of the picture.
BUTTONS = (("multiplayer", "Multiplayer", "Top", 53, 255, 62), ("load", "Load Game", "Left", 57, 110, 195),
           ("new_game", "New Game", "Middle", 67, 255, 191), ("save", "Save Game", "Right", 57, 400, 195),
           ("options", "Options", "Lower Left", 35, 152, 292), ("credits", "Credits", "Lower Right", 35, 358, 292),
           ("quit", "Quit", "Bottom", 61, 255, 440))


def decrypt(data):
    """Texts are XORed with the low byte of a 32-bit key that rotates left by 3 bits per character."""
    key, out = 0x5FDD390D, bytearray()
    for c in data:
        out.append(c ^ key & 0xFF)
        key = (key << 3 | key >> 29) & 0xFFFFFFFF
    return bytes(out).split(b"\0")[0].decode("cp1252", "replace")


class Canvas:
    def __init__(self, w, h):
        self.w, self.h, self.px = w, h, bytearray(4 * w * h)

    def put(self, tex, x, y, box=None):
        sx, sy, w, h = box or (0, 0, tex.width, tex.height)
        for r in range(min(h, self.h - y)):
            s, d, n = 4 * ((sy + r) * tex.width + sx), 4 * ((y + r) * self.w + x), 4 * min(w, self.w - x)
            row = tex.rgba[s:s + n]
            self.px[d:d + len(row)] = row
        return self

    def png(self):
        return srsc.encode_png(self.w, self.h, bytes(self.px))


def export(shared, scale):
    rrc = srsc.Srsc(shared.game.read("dragon.rrc"))
    palette = srsc.parse_palette(rrc)
    tex, files = {}, {}
    for e in rrc.of_type(0x0040):
        t = srsc.parse_texture(rrc, e.id, palette)[0]
        tex[e.id] = t._replace(rgba=t.rgba.ljust(4 * t.width * t.height, b"\0"))
        group = next((g for a, b, g in GROUPS if a <= e.id < b), "misc")
        files["0x%04x" % e.id] = rel = "menu/%s/%04x.png" % (group, e.id)
        shared.write(rel, srsc.encode_png(t.width, t.height, tex[e.id].rgba))
    main = Canvas(512, 512)
    for i, (x, y) in enumerate(((0, 0), (256, 0), (0, 256), (256, 256))):
        main.put(tex[0x1410 + i], x, y)
    shared.write("menu/main_menu.png", main.png())
    maps = {}
    for level, (first, quest) in MAPS.items():  # 4 quarters plus one texture that holds both halves of the right-hand strip
        page = Canvas(640, 480)
        for i, (x, y) in enumerate(((0, 0), (256, 0), (0, 256), (256, 256))):
            page.put(tex[first + i], x, y, (0, 0, 256, 256 if y == 0 else 224))
        page.put(tex[first + 4], 512, 0, (0, 0, 128, 256)).put(tex[first + 4], 512, 256, (128, 0, 128, 224))
        rel = "menu/maps/%s.png" % level
        shared.write(rel, page.png())
        maps[level] = {"map": rel, "quests": files["0x%04x" % quest], "questsDone": files["0x%04x" % (quest + 1)]}

    db = shared.pool.get("common/interface/interface")
    ui = next(c for c in db.classes().values() if c.rfl == 0x62)
    f, models = ui.fields, {}
    for name, ref in f.items():
        if isinstance(ref, srsc.Ref) and ref.kind == "model" and ref != (0, 0):
            mdb, mid = db.follow(ref)
            model = mdb.model(mid)
            rel = "menu/models/%s_%d.glb" % (slug(model.name), mid)
            if rel not in shared.files:
                glb = Glb()
                shared.painter.add_model(glb, lambda mode: "part", mdb, model, lambda v: tuple(c * scale for c in v), None)
                shared.write(rel, glb.to_bytes())
            models[name] = rel
    texts = {"0x%04x" % e.id: decrypt(rrc.body(e).d) for e in rrc.of_type(0x0400)}
    shared.write_json("menu/texts.json", {"texts": texts})
    # The credits page (dragon.rfl 0x10136450): a 640 x 480 frame; two logos side by side, the makers' text, a third logo, the
    # publisher's text; it starts 500 px down, climbs 15 px/s and starts again when all of it has gone by.
    rolls = [bytes(rrc.body(e).d).decode("cp1252", "replace").rstrip("\0").replace("\r\n", "\n")
             for i in (0x2264, 0x2265) for e in rrc.of_type(0x0401) if e.id == i]
    if len(rolls) == 2:
        shared.write_json("menu/credits.json", {"frame": [640, 480], "start": 500, "speed": 15, "parts": [
            {"pictures": [files["0x2267"], files["0x2268"]]}, {"text": rolls[0]}, {"pictures": [files["0x2266"]]}, {"text": rolls[1]}]})
    sounds = {slug(k): shared.sound(db, v) for k, v in f.items() if isinstance(v, srsc.Ref) and v.kind == "sound"}
    shared.write_json("menu/menu.json", {
        "picture": "menu/main_menu.png", "size": [512, 512], "backdrop": {"color": "#000000", "alpha": 0.5},
        "innerRing": models["Inner Ring"], "outerRing": models["Outer Ring"],
        "crystalScale": 0.58, "colors": {"idle": "#625d8c", "hover": "#f442a1"},
        "buttons": [{"id": i, "label": label, "center": [x, y], "diameter": d, "crystal": models["Crystal " + at],
                     "hoverSemitones": f["Crystal %s Note Offset" % at]} for i, label, at, d, x, y in BUTTONS],
        "sounds": sounds, "music": f["Background Music ID"], "creditsMusic": f["Credits Music ID"],
        "credits": "menu/credits.json" if len(rolls) == 2 else None,
        "difficultyPercent": {"easy": f["Easy Scale (%)"], "normal": 100, "hard": f["Hard Scale (%)"]},
        "introLevel": slug(f["Intro Level Filename"].split("\\")[-1][:-4]), "firstLevel": slug(f["First Level Filename"].split("\\")[-1][:-4]),
        "maps": maps, "textures": files, "models": models, "texts": "menu/texts.json"})
    return {"textures": len(files), "texts": len(texts), "maps": len(maps), "models": len(set(models.values()))}
