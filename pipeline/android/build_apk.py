"""Wrap a single-file HTML build in an installable Android app. Needs only Python: no Java, no Android SDK.

python build_apk.py --html drakan-android.html --key ../tmp/apk_signing_key.json --out ../dist/drakan.apk [--version-code 4]
python build_apk.py --site <release folder with index.html> --key ../tmp/apk_signing_key.json --out ../dist/drakan.apk
  --site puts the whole folder (index.html, assets/, data/ packs) into the app's assets; .apk and .txt files are left out.

The app is one full-screen, landscape WebView that loads the page from its own assets. It asks for no
permissions, not even internet. This script writes the binary manifest, classes.dex and APK Signature
Scheme v2 itself, hence Android 7.0 (API 24) or newer.

The key file is created on the first run. Keep it private and out of git, and reuse it: Android only
installs an update over an existing app if both are signed with the same key.
"""
import argparse
import base64
import hashlib
import io
import json
import secrets
import struct
import zipfile
import zlib
from pathlib import Path

MIN_SDK, TARGET_SDK = 24, 34
PAGE = "file:///android_asset/index.html"


def u16(*v):
    return struct.pack("<%dH" % len(v), *v)


def u32(*v):
    return struct.pack("<%dI" % len(v), *[x & 0xFFFFFFFF for x in v])


# --- classes.dex -----------------------------------------------------------------------------------

def uleb(n):
    out = bytearray()
    while True:
        out.append(n & 0x7F | (0x80 if n > 0x7F else 0))
        n >>= 7
        if not n:
            return bytes(out)


class Dex:
    """Just enough of the dex format for one class. Code is built twice: to collect names, then to index them."""

    def __init__(self, cls, parent):
        self.cls, self.parent = cls, parent
        self.strings, self.types, self.protos, self.fields, self.methods = set(), set(), set(), set(), set()
        self.ready = False

    def string(self, s):
        self.strings.add(s)
        return self.strings_l.index(s) if self.ready else 0

    def type(self, t):
        self.string(t)
        self.types.add(t)
        return self.types_l.index(t) if self.ready else 0

    def proto(self, ret, args):
        self.string("".join("L" if t[0] in "L[" else t for t in (ret, *args)))
        for t in (ret, *args):
            self.type(t)
        self.protos.add((ret, args))
        return self.protos_l.index((ret, args)) if self.ready else 0

    def field(self, cls, name, typ):
        self.type(cls), self.string(name), self.type(typ)
        self.fields.add((cls, name, typ))
        return self.fields_l.index((cls, name, typ)) if self.ready else 0

    def method(self, cls, name, ret="V", *args):
        self.type(cls), self.string(name), self.proto(ret, args)
        self.methods.add((cls, name, ret, args))
        return self.methods_l.index((cls, name, ret, args)) if self.ready else 0

    def sort(self):
        self.strings_l = sorted(self.strings)
        self.types_l = sorted(self.types)
        ti = self.types_l.index
        self.protos_l = sorted(self.protos, key=lambda p: (ti(p[0]), [ti(a) for a in p[1]]))
        self.fields_l = sorted(self.fields, key=lambda f: (ti(f[0]), f[1], ti(f[2])))
        self.methods_l = sorted(self.methods, key=lambda m: (ti(m[0]), m[1], self.protos_l.index((m[2], m[3]))))
        self.ready = True

    def build(self, fields, methods):
        """fields: [(name, type)]; methods: [(name, args, access, registers, outs, code function)]"""
        def collect():
            self.type(self.cls), self.type(self.parent)
            for name, typ in fields:
                self.field(self.cls, name, typ)
            return [(self.method(self.cls, n, "V", *args), acc, regs, 1 + len(args), outs, code())
                    for n, args, acc, regs, outs, code in methods]
        collect()
        self.sort()
        bodies = sorted(collect())

        counts = [len(x) for x in (self.strings_l, self.types_l, self.protos_l, self.fields_l, self.methods_l)] + [1]
        offsets, at = [], 0x70
        for n, size in zip(counts, (4, 4, 12, 8, 8, 32)):
            offsets.append(at)
            at += n * size
        data_off, data, items = at, bytearray(), []

        def place(kind, blobs, align):
            """Append the blobs; return their offsets and note the section for the map."""
            where = []
            for b in blobs:
                while (data_off + len(data)) % align:
                    data.append(0)
                where.append(data_off + len(data))
                data.extend(b)
            if where:
                items.append((kind, len(where), where[0]))
            return where

        code_off = place(0x2001, [u16(regs, ins, outs, 0) + u32(0, len(code) // 2) + code
                                  for _, _, regs, ins, outs, code in bodies], 4)
        lists = sorted({p[1] for p in self.protos_l if p[1]})
        list_off = dict(zip(lists, place(0x1001, [u32(len(a)) + u16(*[self.type(t) for t in a]) for a in lists], 4)))
        string_off = place(0x2002, [uleb(len(s)) + s.encode("ascii") + b"\0" for s in self.strings_l], 1)

        direct, virtual = bytearray(), bytearray()
        n_direct = last_d = last_v = 0
        for (idx, acc, *_), off in zip(bodies, code_off):
            if acc & 0x10000:
                direct += uleb(idx - last_d) + uleb(acc) + uleb(off)
                n_direct, last_d = n_direct + 1, idx
            else:
                virtual += uleb(idx - last_v) + uleb(acc) + uleb(off)
                last_v = idx
        own, last = bytearray(), 0
        for idx in sorted(self.field(self.cls, n, t) for n, t in fields):
            own += uleb(idx - last) + uleb(2)
            last = idx
        class_off, = place(0x2000, [uleb(0) + uleb(len(fields)) + uleb(n_direct) + uleb(len(bodies) - n_direct)
                                    + bytes(own + direct + virtual)], 1)

        while (data_off + len(data)) % 4:
            data.append(0)
        map_off = data_off + len(data)
        head = [(0, 1, 0)] + [(i + 1, n, o) for i, (n, o) in enumerate(zip(counts, offsets)) if n]
        items = head + sorted(items, key=lambda i: i[2]) + [(0x1000, 1, map_off)]
        data += u32(len(items)) + b"".join(u16(k, 0) + u32(n, o) for k, n, o in items)

        tables = b"".join([
            u32(*string_off),
            u32(*[self.string(t) for t in self.types_l]),
            b"".join(u32(self.string("".join("L" if t[0] in "L[" else t for t in (r, *a))), self.type(r),
                         list_off.get(a, 0)) for r, a in self.protos_l),
            b"".join(u16(self.type(c), self.type(t)) + u32(self.string(n)) for c, n, t in self.fields_l),
            b"".join(u16(self.type(c), self.proto(r, a)) + u32(self.string(n)) for c, n, r, a in self.methods_l),
            u32(self.type(self.cls), 1, self.type(self.parent), 0, 0xFFFFFFFF, 0, class_off, 0),
        ])
        assert 0x70 + len(tables) == data_off
        size = data_off + len(data)
        rest = u32(size, 0x70, 0x12345678, 0, 0, map_off)
        rest += b"".join(u32(n, o if n else 0) for n, o in zip(counts, offsets)) + u32(len(data), data_off)
        rest += tables + data
        signed = hashlib.sha1(rest).digest() + rest
        return b"dex\n035\0" + u32(zlib.adler32(signed)) + signed


def make_dex(cls):
    act, web, view = "Landroid/app/Activity;", "Landroid/webkit/WebView;", "Landroid/view/View;"
    window, settings = "Landroid/view/Window;", "Landroid/webkit/WebSettings;"
    d = Dex(cls, act)
    ret = u16(0x0E)

    def call(op, method, *regs):
        r = list(regs) + [0] * (4 - len(regs))
        return u16(op | len(regs) << 12, method, r[0] | r[1] << 4 | r[2] << 8 | r[3] << 12)

    def virtual(method, *regs):
        return call(0x6E, method, *regs)

    def parent(name, *regs, args=()):
        return call(0x6F, d.method(act, name, "V", *args), *regs)

    def result(reg):
        return u16(0x0C | reg << 8)

    def small(reg, value):
        return u16(0x12 | reg << 8 | value << 12)

    def field(op, reg, this):
        return u16(op | reg << 8 | this << 12, d.field(cls, "web", web))

    def on_create():  # v0-v2 scratch, v3 this, v4 saved state
        return b"".join([
            parent("onCreate", 3, 4, args=("Landroid/os/Bundle;",)),
            virtual(d.method(act, "getWindow", window), 3), result(0),
            u16(0x13 | 1 << 8, 0x80),  # FLAG_KEEP_SCREEN_ON
            virtual(d.method(window, "addFlags", "V", "I"), 0, 1),
            u16(0x22 | 0 << 8, d.type(web)),
            call(0x70, d.method(web, "<init>", "V", "Landroid/content/Context;"), 0, 3),
            field(0x5B, 0, 3),
            virtual(d.method(web, "getSettings", settings), 0), result(1),
            small(2, 1),
            virtual(d.method(settings, "setJavaScriptEnabled", "V", "Z"), 1, 2),
            virtual(d.method(settings, "setDomStorageEnabled", "V", "Z"), 1, 2),
            small(2, 0),
            virtual(d.method(settings, "setMediaPlaybackRequiresUserGesture", "V", "Z"), 1, 2),
            virtual(d.method(act, "setContentView", "V", view), 3, 0),
            u16(0x1A | 1 << 8, d.string(PAGE)),
            virtual(d.method(web, "loadUrl", "V", "Ljava/lang/String;"), 0, 1),
            ret])

    def on_focus():  # v0, v1 scratch, v2 this, v3 focused; hides the system bars again after every return
        return b"".join([
            parent("onWindowFocusChanged", 2, 3, args=("Z",)),
            virtual(d.method(act, "getWindow", window), 2), result(0),
            virtual(d.method(window, "getDecorView", view), 0), result(0),
            u16(0x13 | 1 << 8, 0x1706),
            virtual(d.method(view, "setSystemUiVisibility", "V", "I"), 0, 1),
            ret])

    def forward(name):
        return lambda: parent(name, 1) + field(0x54, 0, 1) + virtual(d.method(web, name), 0) + ret

    def on_back():  # keep the running game instead of closing it
        return small(0, 1) + virtual(d.method(act, "moveTaskToBack", "Z", "Z"), 1, 0) + ret

    return d.build([("web", web)], [
        ("<init>", (), 0x10001, 1, 1, lambda: call(0x70, d.method(act, "<init>"), 0) + ret),
        ("onCreate", ("Landroid/os/Bundle;",), 1, 5, 2, on_create),
        ("onWindowFocusChanged", ("Z",), 1, 4, 2, on_focus),
        ("onPause", (), 1, 2, 1, forward("onPause")),
        ("onResume", (), 1, 2, 1, forward("onResume")),
        ("onBackPressed", (), 1, 2, 2, on_back),
    ])


# --- AndroidManifest.xml (binary) ------------------------------------------------------------------

ANDROID = "http://schemas.android.com/apk/res/android"
ATTR = {"theme": 0x01010000, "label": 0x01010001, "name": 0x01010003, "exported": 0x01010010,
        "screenOrientation": 0x0101001E, "configChanges": 0x0101001F, "minSdkVersion": 0x0101020C,
        "versionCode": 0x0101021B, "versionName": 0x0101021C, "targetSdkVersion": 0x01010270}
REF, STR, INT, HEX, BOOL = 1, 3, 16, 17, 18


def make_manifest(package, activity, label, code, name):
    tree = ("manifest", [("versionCode", INT, code), ("versionName", STR, name), ("package", STR, package)], [
        ("uses-sdk", [("minSdkVersion", INT, MIN_SDK), ("targetSdkVersion", INT, TARGET_SDK)], []),
        ("application", [("label", STR, label)], [
            ("activity", [
                ("theme", REF, 0x0103000A),  # Theme.Black.NoTitleBar.Fullscreen
                ("name", STR, activity),
                ("exported", BOOL, 0xFFFFFFFF),
                ("screenOrientation", INT, 6),  # sensorLandscape
                ("configChanges", HEX, 0x40003FF0),  # never restart the running game
            ], [("intent-filter", [], [
                ("action", [("name", STR, "android.intent.action.MAIN")], []),
                ("category", [("name", STR, "android.intent.category.LAUNCHER")], []),
            ])]),
        ]),
    ])
    pool = list(ATTR)

    def index(s):
        if s not in pool:
            pool.append(s)
        return pool.index(s)

    def node(kind, body):
        return u16(kind, 16) + u32(16 + len(body), 1, -1) + body

    def element(tag, attrs, children):
        ids = [ATTR.get(a[0], 1 << 32) for a in attrs]
        assert ids == sorted(ids), "attributes must be ordered by resource id"
        body = u32(-1, index(tag)) + u16(20, 20, len(attrs), 0, 0, 0)
        for key, kind, value in attrs:
            text = index(value) if kind == STR else -1
            body += u32(index(ANDROID) if key in ATTR else -1, index(key), text)
            body += struct.pack("<HBB", 8, 0, kind) + u32(text if kind == STR else value)
        inner = b"".join(element(*c) for c in children)
        return node(0x0102, body) + inner + node(0x0103, u32(-1, index(tag)))

    ns = u32(index("android"), index(ANDROID))
    nodes = node(0x0100, ns) + element(*tree) + node(0x0101, ns)
    offsets, chars = [], b""
    for s in pool:
        offsets.append(len(chars))
        chars += u16(len(s)) + s.encode("utf-16-le") + b"\0\0"
    chars += b"\0" * (-len(chars) % 4)
    start = 28 + 4 * len(pool)
    strings = u16(0x0001, 28) + u32(start + len(chars), len(pool), 0, 0, start, 0) + u32(*offsets) + chars
    ids = u16(0x0180, 8) + u32(8 + 4 * len(ATTR), *ATTR.values())
    body = strings + ids + nodes
    return u16(0x0003, 8) + u32(8 + len(body)) + body


# --- signing ---------------------------------------------------------------------------------------

def is_prime(n):
    if any(n % p == 0 for p in (3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)):
        return False
    d, r = n - 1, 0
    while d % 2 == 0:
        d, r = d // 2, r + 1
    for _ in range(40):
        x = pow(secrets.randbelow(n - 3) + 2, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(r - 1):
            x = x * x % n
            if x == n - 1:
                break
        else:
            return False
    return True


def prime(bits):
    while True:
        n = secrets.randbits(bits) | 3 << bits - 2 | 1
        if n % 65537 != 1 and is_prime(n):
            return n


def der(tag, *parts):
    body = b"".join(parts)
    n = len(body)
    size = bytes([n]) if n < 128 else (lambda b: bytes([0x80 | len(b)]) + b)(n.to_bytes((n.bit_length() + 7) // 8, "big"))
    return bytes([tag]) + size + body


def der_int(n):
    return der(2, n.to_bytes(n.bit_length() // 8 + 1, "big"))


def pkcs1(message, key):
    digest = der(0x30, der(0x30, bytes.fromhex("0609608648016503040201"), b"\x05\0"), der(4, hashlib.sha256(message).digest()))
    size = (key["n"].bit_length() + 7) // 8
    block = b"\0\1" + b"\xff" * (size - 3 - len(digest)) + b"\0" + digest
    return pow(int.from_bytes(block, "big"), key["d"], key["n"]).to_bytes(size, "big")


def load_key(path):
    if path.exists():
        k = json.loads(path.read_text("ascii"))
        return {"n": int(k["n"], 16), "d": int(k["d"], 16), "cert": base64.b64decode(k["cert"])}
    p = q = prime(1024)
    while p == q:
        q = prime(1024)
    key = {"n": p * q, "d": pow(65537, -1, (p - 1) * (q - 1))}
    algorithm = der(0x30, bytes.fromhex("06092a864886f70d01010b"), b"\x05\0")
    name = der(0x30, der(0x31, der(0x30, bytes.fromhex("0603550403"), der(12, b"Drakan Remake test build"))))
    tbs = der(0x30, der(0xA0, der_int(2)), der_int(secrets.randbits(63) | 1), algorithm, name,
              der(0x30, der(23, b"260101000000Z"), der(24, b"20560101000000Z")), name, public_key(key))
    key["cert"] = der(0x30, tbs, algorithm, der(3, b"\0", pkcs1(tbs, key)))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"n": hex(key["n"]), "d": hex(key["d"]),
                                "cert": base64.b64encode(key["cert"]).decode()}), "ascii")
    return key


def public_key(key):
    return der(0x30, der(0x30, bytes.fromhex("06092a864886f70d010101"), b"\x05\0"),
               der(3, b"\0", der(0x30, der_int(key["n"]), der_int(65537))))


def sized(*parts):
    body = b"".join(parts)
    return u32(len(body)) + body


def sign(apk, key):
    """APK Signature Scheme v2: a block between the zip entries and the central directory."""
    end = len(apk) - 22  # no archive comment
    assert apk[end:end + 4] == b"PK\5\6"
    directory = struct.unpack_from("<I", apk, end + 16)[0]
    parts = apk[:directory], apk[directory:end], apk[end:]
    chunks = [s[i:i + (1 << 20)] for s in parts for i in range(0, len(s), 1 << 20)]
    digests = b"".join(hashlib.sha256(b"\xa5" + u32(len(c)) + c).digest() for c in chunks)
    digest = hashlib.sha256(b"\x5a" + u32(len(chunks)) + digests).digest()
    rsa = 0x0103  # RSASSA-PKCS1-v1_5 with SHA2-256
    signed = sized(sized(u32(rsa), sized(digest))) + sized(sized(key["cert"])) + sized()
    signer = sized(signed) + sized(sized(u32(rsa), sized(pkcs1(signed, key)))) + sized(public_key(key))
    value = u32(0x7109871A) + sized(sized(signer))
    pair = struct.pack("<Q", len(value)) + value
    size = struct.pack("<Q", len(pair) + 24)
    block = size + pair + size + b"APK Sig Block 42"
    eocd = parts[2][:16] + u32(directory + len(block)) + parts[2][20:]
    return parts[0] + block + parts[1] + eocd


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    page = ap.add_mutually_exclusive_group(required=True)
    page.add_argument("--html", type=Path, help="a single-page build")
    page.add_argument("--site", type=Path, help="a release folder: index.html plus the files it loads")
    ap.add_argument("--key", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--package", default="org.drakanremake.game")
    ap.add_argument("--label", default="Drakan Remake")
    ap.add_argument("--version-code", type=int, default=1)
    ap.add_argument("--version-name", help="version shown to the user, e.g. 0.1.0-pre-alpha (default: the code)")
    a = ap.parse_args()
    if a.out.suffix.lower() != ".apk" or (a.out.exists() and not a.out.is_file()):
        raise SystemExit("--out must be an .apk file; an existing folder or other file is never replaced")

    activity = a.package + ".Main"
    files = [
        ("AndroidManifest.xml", make_manifest(a.package, activity, a.label, a.version_code, a.version_name or str(a.version_code))),
        ("classes.dex", make_dex("L%s;" % activity.replace(".", "/"))),
    ]
    if a.html:
        files.append(("assets/index.html", a.html.read_bytes()))
    else:
        if not (a.site / "index.html").is_file():
            raise SystemExit("--site must be a folder with index.html")
        for f in sorted(a.site.rglob("*")):
            if f.is_file() and f.suffix.lower() not in (".apk", ".txt", ".zip", ".map"):
                files.append(("assets/" + f.relative_to(a.site).as_posix(), f.read_bytes()))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, body in files:
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), body, zipfile.ZIP_DEFLATED)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_bytes(sign(buf.getvalue(), load_key(a.key)))
    print("%s: %.2f MB" % (a.out, a.out.stat().st_size / 1e6))


if __name__ == "__main__":
    main()
