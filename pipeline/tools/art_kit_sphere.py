"""Makes the health sphere's drawing templates and the original's picture for comparison (local only, never uploaded).

  python -I -X utf8 pipeline/tools/art_kit_sphere.py --bundle pipeline/dist/export_v20 --out art_kit
"""
import argparse, math, os, struct, zlib


def read_png(path):
    d = open(path, "rb").read(); at, idat = 8, b""
    while at < len(d):
        n, kind = struct.unpack(">I4s", d[at:at + 8]); body = d[at + 8:at + 8 + n]; at += 12 + n
        if kind == b"IHDR": w, h, depth, color, _, _, lace = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT": idat += body
    assert depth == 8 and color in (2, 6) and not lace, (depth, color, lace)
    c = 4 if color == 6 else 3; raw = zlib.decompress(idat); row = w * c; prev = bytearray(row); px = []
    for y in range(h):
        f = raw[y * (row + 1)]; line = bytearray(raw[y * (row + 1) + 1:(y + 1) * (row + 1)])
        for i in range(row):
            a = line[i - c] if i >= c else 0; b = prev[i]; q = prev[i - c] if i >= c else 0
            if f == 1: line[i] = (line[i] + a) & 255
            elif f == 2: line[i] = (line[i] + b) & 255
            elif f == 3: line[i] = (line[i] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - q; pa, pb, pc = abs(p - a), abs(p - b), abs(p - q)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else q)) & 255
        prev = line; px.append([tuple(line[i:i + c]) + (() if c == 4 else (255,)) for i in range(0, row, c)])
    return px


def write_png(path, px):
    if os.path.exists(path): print("kept (already there):", path); return  # never over a drawing of the owner's
    os.makedirs(os.path.dirname(path), exist_ok=True); h, w = len(px), len(px[0])
    chunk = lambda k, b: struct.pack(">I", len(b)) + k + b + struct.pack(">I", zlib.crc32(k + b))
    raw = b"".join(b"\0" + bytes(v for p in line for v in p) for line in px)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    print(path, w, "x", h)


ap = argparse.ArgumentParser(); ap.add_argument("--bundle", required=True); ap.add_argument("--out", required=True); a = ap.parse_args()
K, W, H = 8, 192, 182                     # the sphere on the screen is 192 x 182 (ui/retro.css); drawn 8 times as large
CX, CY, R = 22 + 68, 20 + 68, 68          # the liquid: 136 across, 22 from the left, 20 from the top
PINK, GREY = (255, 0, 255, 255), (150, 150, 150, 255)
write_png(f"{a.out}/draw_here/health_sphere/claw.png", [[PINK] * (W * K) for _ in range(H * K)])
write_png(f"{a.out}/draw_here/health_sphere/liquid.png", [[PINK] * (2 * R * K) for _ in range(2 * R * K)])
guide = [[GREY if abs(math.hypot(x / K - CX, y / K - CY) - R) < 0.6 else (255, 255, 255, 255) for x in range(W * K)] for y in range(H * K)]
write_png(f"{a.out}/draw_here/health_sphere/guide_do_not_draw_here.png", guide)
# on the screen the whole sheet is shown at 512 x 512, moved up by 262
src = read_png(f"{a.bundle}/menu/icons/1021.png")
write_png(f"{a.out}/originals/frames_and_buttons/health_sphere_claw.png", [[src[(1048 + y) * len(src) // 2048][x * len(src[0]) // 2048] for x in range(W * 4)] for y in range(H * 4)])
