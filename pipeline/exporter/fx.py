"""Original effects of Arokh's fire breath: sprite sheets and the class values that drive them.

Every effect in the retail game is a single quad whose model lists its texture frames in order. One sheet per effect is
written as a horizontal strip of equal frames; fx/fx.json says how big, how fast and how long each part is.
"""
from scene import slug
import srsc

# Weapon class of Arokh's default breath, its parts by field and the generators that spawn the explosion sprites.
# Class field -> (key in fx.json, multiplied by the metres per LU).
EFFECT_FIELDS = {"Up Speed (lu/s)": ("upSpeed", True), "Initial Scale": ("initialScale", False), "Maximum Scale": ("maximumScale", False),
                 "Growth Rate (per sec)": ("growthRate", False), "Shrink/Fade Rate (per sec)": ("shrinkFadeRate", False),
                 "When Max Reached?": ("whenMaxReached", False), "Face Camera?": ("faceCamera", False),
                 "Wind Speed (lu/s)": ("windSpeed", True), "Rotation Speed (+/- degrees/s)": ("rotationDegPerSecond", False)}


def sheet(db, cls):
    """-> (png bytes, frames, fps, quad width m, quad height m, flat) for the model of an effect class, or None."""
    mdb, mid = db.follow(cls.model)
    model = mdb.model(mid) if mdb and mid else None
    if model is None or not model.textures:
        return None
    frames = []
    for ref in model.textures:
        tdb, tid = mdb.follow(ref)
        tex = tdb.texture(tid)[0] if tdb else None
        if tex:
            frames.append(tex._replace(rgba=tex.rgba.ljust(4 * tex.width * tex.height, b"\0")))
    size = max(t.width for t in frames)
    frames = [t for t in frames if t.width == size and t.height == size]
    px = bytearray(4 * size * size * len(frames))
    for i, t in enumerate(frames):
        for row in range(size):
            d = 4 * (row * size * len(frames) + i * size)
            px[d:d + 4 * size] = t.rgba[4 * row * size:4 * (row + 1) * size]
    tdb, tid = mdb.follow(model.textures[0])
    fps = tdb.archive("txd").record(0x0040, tid).d[34] if tdb else 10
    xs, ys, zs = ([v[i] for v in model.verts] for i in range(3))
    w, h, d = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    flat = h < 1e-4  # lies on the ground plane instead of standing up
    return srsc.encode_png(size * len(frames), size, bytes(px)), len(frames), fps or 10, w, d if flat else h, flat


def export(shared, scale):
    """Write fx/fireball/*.png and fx/fx.json; -> short report."""
    db = shared.pool.get("common/system/system")
    dragon = next(c for c in db.classes().values() if c.name == "Dragon")
    wdb, wid = db.follow(dragon.fields["Default Weapon"])
    weapon = wdb.classes()[wid]
    f = weapon.fields

    def cls(d, ref):
        t, i = d.follow(ref)
        return (t, t.classes()[i]) if t and i in t.classes() else (None, None)

    def real(v):
        return {"value": round(v, 4), "verified": True}

    parts = {}

    def add(key, d, c, extra=None):
        made = sheet(d, c)
        if not made:
            return
        png, frames, fps, w, h, flat = made
        rel = "fx/fireball/%s.png" % key
        shared.write(rel, png)
        part = {"class": c.name.strip(), "sheet": rel, "frames": frames, "fps": fps, "width": round(w * scale, 3),
                "height": round(h * scale, 3), "flat": flat}
        for name, (field, metres) in EFFECT_FIELDS.items():
            if name in c.fields:
                part[field] = round(c.fields[name] * (scale if metres else 1), 4)
        part.update(extra or {})
        parts[key] = part

    add("ball", wdb, weapon)
    for ref in f["Special Effect"]:
        d, c = cls(wdb, ref)
        if c is None:
            continue
        if "Stream Link" in c.fields:  # trail: a stream of short-lived sprites left behind the ball
            ld, link = cls(d, c.fields["Stream Link"])
            lf = link.fields
            add("trail", ld, link, {"spawnEvery": round(c.fields["Spawn Length (lu)"] * scale, 3),
                                    "fadeLength": round(c.fields["Fade Length (lu)"] * scale, 3),
                                    "life": round(lf["Life Time (sec)"], 3), "fade": round(lf["Fade Time"], 3),
                                    "startScale": round(lf["Starting Scale"], 3), "scaleLimit": round(lf["Scale Limit"], 3)})
        elif "Color" in c.fields:  # light that travels with the ball
            parts["light"] = {"class": c.name.strip(), "color": "#%06x" % (c.fields["Color"] & 0xFFFFFF),
                              "intensity": round(c.fields["Intensity Scaling"], 3), "radius": round(c.fields["Radius (lu)"] * scale, 3)}
    impact = []
    for ref in f["Spawned Explosions"]:
        d, c = cls(wdb, ref)
        if c is None:
            continue
        cf = c.fields
        if "Spawn Object" in cf:  # generator: several sprites at once, scattered a little
            for i, sub in enumerate(cf["Spawn Object"]):
                sd, sc = cls(d, sub)
                if sc is not None:
                    key = slug(sc.name)
                    add(key, sd, sc, {"count": cf["Multiples"], "scatter": round(cf["Random H Velocity"] * scale, 3),
                                      "pickOne": cf["Object Selection"] == 0 and len(cf["Spawn Object"]) > 1})
                    impact.append(key)
        elif "Duration" in cf:  # screen flash when the explosion is close to the camera
            parts["flash"] = {"class": c.name.strip(), "color": "#%06x" % (cf["Color"] & 0xFFFFFF), "alpha": round(cf["Alpha (0-1)"], 3),
                              "seconds": round(cf["Duration"], 3), "fullWithin": round(cf["Max dist for full flash (lu)"] * scale, 3),
                              "upTo": round(cf["Max drop-off range (lu)"] * scale, 3)}
        elif "Damage radius (lu)" in cf:
            parts["splash"] = {"class": c.name.strip(), "damage": cf["Damage"], "radius": round(cf["Damage radius (lu)"] * scale, 3)}
        elif "Initial Scale" in cf:
            add(slug(c.name), d, c)
            impact.append(slug(c.name))
    burn = cls(wdb, f["Damage Effect"])[1]
    doc = {
        "fireball": {
            "class": weapon.name, "damage": real(f["Damage"]), "reload": real(f["Reloading Time (sec)"]),
            "topSpeed": real(f["Top Speed (lu/s)"] * scale), "acceleration": real(f["Acceleration"] * scale),
            "accelerationTime": real(f["Acceleration Period(s)"]), "life": real(f["Life Time (sec)"]),
            "gravityFactor": real(f["Gravity Factor (0-1)"]), "launchPitchNotes": real(f["Launch Snd Freq Shift Range (0.0 - 24.0 notes)"]),
            "energyCost": real(f["Energy Cost (0-100)"]),
            "sounds": {k: shared.sound(wdb, f[n]) for k, n in (("launch", "Launch Sound"), ("loop", "Looped Sound"), ("impact", "Impact Sound"))},
            "burn": burn and {"damagePerSecond": burn.fields["Damage / sec"], "seconds": burn.fields["Maximum Burning Time"],
                              "sound": shared.sound(wdb, burn.fields["Burning Sound"])},
            "parts": parts, "impact": impact,
        },
        "notes": ["Sizes and speeds in metres (1 LU = %s m). Sheets are horizontal strips of square frames, played at fps." % scale,
                  "Fire sprites are drawn additively; smoke sprites blend normally.",
                  "scale grows from initialScale by growthRate per second up to maximumScale; upSpeed and windSpeed are m/s."],
    }
    doc["surfaces"] = surfaces(shared, scale)
    shared.write_json("fx/fx.json", doc)
    return {"parts": sorted(parts), "impact": impact, "surfaces": sorted(doc["surfaces"])}


def surfaces(shared, scale):
    """Material classes met on world textures: Rynn's footsteps, weapon hit sounds and damage per surface name.

    World glb materials name their surface in extras.surface; this table says what each one sounds like.
    A material without extras.surface uses "dirt", the default class of the retail game.
    """
    out, table = {}, dict(shared.surface_classes)
    system = shared.pool.get("common/system/system")
    default = next((c for c in system.classes().values() if c.rfl == 0x4B and c.name == "Materials"), None)
    if default and "dirt" not in table:  # textures without a material use the default one, which sounds like dirt
        table["dirt"] = (system, default)
    for name, (db, cls) in sorted(table.items()):
        f = cls.fields

        def sounds(field):
            return [p for p in (shared.sound(db, r) for r in f.get(field) or []) if p]
        entry = {"class": cls.name.strip(), "rynnFootsteps": sounds("Rynn Foot Sounds"), "weaponHits": sounds("Weapon Hit Sounds"),
                 "weaponHitNotes": round(f.get("Weapon Freq Shift Range (0.0 - 24.0 notes)") or 0.0, 3) or None,  # random pitch, up or down
                 "damagePerSecond": f.get("Damage (hp/s)", 0.0), "dragonCanLand": f.get("Landable?", 1) == 1}
        out[name] = {k: v for k, v in entry.items() if v not in ([], None)}
    return out
