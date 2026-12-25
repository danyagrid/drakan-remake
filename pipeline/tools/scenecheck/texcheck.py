"""Are a bundle's model textures the game's own pictures, at their own size? Compares every picture inside the models
pixel for pixel with all textures of the unpacked game files.

    python -I -X utf8 pipeline/tools/scenecheck/texcheck.py --bundle pipeline/dist/export_v20 --game pipeline/tmp/game [--only dragon]
"""
import argparse, glob, hashlib, json, os, struct, sys, zlib
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "exporter"))
import srsc


def png(data):
    pos, idat, w = 8, b"", 0
    while pos < len(data):
        n, tag = struct.unpack(">I4s", data[pos:pos + 8])
        if tag == b"IHDR":
            w, h, _, kind = struct.unpack(">IIBB", data[pos + 8:pos + 18])
        elif tag == b"IDAT":
            idat += data[pos + 8:pos + 8 + n]
        pos += 12 + n
    raw, bpp = zlib.decompress(idat), 4 if kind == 6 else 3
    rows = [raw[y * (w * bpp + 1):(y + 1) * (w * bpp + 1)] for y in range(h)]
    if any(r[0] for r in rows):
        return w, h, None
    return w, h, b"".join(r[1 + i:4 + i] for r in rows for i in range(0, w * bpp, bpp))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--game", required=True)
    ap.add_argument("--only", default="")
    o = ap.parse_args()
    known, count, largest = {}, 0, 0
    for path in glob.glob(os.path.join(o.game, "**", "*.txd"), recursive=True):
        a = srsc.Srsc(open(path, "rb").read())
        pal = srsc.parse_palette(a)
        for e in a.of_type(0x0040):
            t = srsc.parse_texture(a, e.id, pal)
            if t:
                t, count = t[0], count + 1
                largest = max(largest, t.width, t.height)
                rgb = b"".join(t.rgba[i:i + 3] for i in range(0, len(t.rgba), 4))
                known[hashlib.sha1(b"%d:" % t.width + rgb).digest()] = (t.width, t.height)
    print(f"{count} textures in the game files, largest side {largest}")
    same = other = 0
    for f in sorted(glob.glob(os.path.join(o.bundle, "models", "**", "*.glb"), recursive=True)):
        if o.only not in os.path.basename(f):
            continue
        b = open(f, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        g, body = json.loads(b[20:20 + n]), b[28 + n:]
        sizes, bad = [], []
        for i in g.get("images", []):
            v = g["bufferViews"][i["bufferView"]]
            w, h, rgb = png(body[v.get("byteOffset", 0):][:v["byteLength"]])
            ok = rgb is not None and hashlib.sha1(b"%d:" % w + rgb).digest() in known
            same, other = same + ok, other + (not ok)
            (sizes if ok else bad).append(f"{w}x{h}")
        if o.only or bad:
            print(os.path.basename(f), "original:", *sizes, *(["| NOT in the game files:", *bad] if bad else []))
    print(f"{same} pictures are the game's own, {other} are not")


main()
