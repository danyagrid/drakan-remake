"""Read game files straight out of a Drakan disc image (ISO9660/Joliet -> InstallShield 5 CAB).

No mounting and no external tools. Unpacked files can be cached in a work directory:

    python pipeline/exporter/cab_extract.py --mdx <image> --work-dir pipeline/tmp/game [--filter "ruined village"]
"""
import argparse
import struct
import sys
import zlib
from pathlib import Path

SECTOR = 2048
CAB_PATH = "setup/data1.cab"
FLAG_COMPRESSED = 0x4
FLAG_INVALID = 0x8


class DiscImage:
    """ISO9660 filesystem inside a raw .iso or an .mdx container with 2048-byte sectors."""

    def __init__(self, path):
        self.f = open(path, "rb")
        self.base = self._find_base()
        self.files = {}
        self._read_tree()

    def _find_base(self):
        for base in (64, 0):  # .mdx has a 64-byte header, .iso has none
            self.f.seek(base + 16 * SECTOR)
            if self.f.read(6) == b"\x01CD001":
                return base
        raise ValueError("no ISO9660 volume found (encrypted, compressed or raw-sector image?)")

    def _sector(self, lba, size):
        self.f.seek(self.base + lba * SECTOR)
        return self.f.read(size)

    def _read_tree(self):
        root, joliet = self._sector(16, SECTOR)[156:190], False
        for lba in range(17, 32):
            d = self._sector(lba, SECTOR)
            if d[0] == 255:
                break
            if d[0] == 2 and d[88:91] in (b"%/@", b"%/C", b"%/E"):
                root, joliet = d[156:190], True
        stack = [("", struct.unpack_from("<I", root, 2)[0], struct.unpack_from("<I", root, 10)[0])]
        while stack:
            prefix, lba, size = stack.pop()
            data, p = self._sector(lba, size), 0
            while p < size:
                n = data[p]
                if n == 0:  # records never cross a sector boundary
                    p = (p // SECTOR + 1) * SECTOR
                    continue
                ext, = struct.unpack_from("<I", data, p + 2)
                length, = struct.unpack_from("<I", data, p + 10)
                raw = data[p + 33:p + 33 + data[p + 32]]
                if raw not in (b"\0", b"\1"):
                    name = raw.decode("utf-16-be" if joliet else "latin-1").split(";")[0]
                    if data[p + 25] & 2:
                        stack.append((prefix + name + "/", ext, length))
                    else:
                        self.files[(prefix + name).lower()] = (ext, length)
                p += n

    def slice(self, name):
        """Return (absolute offset, size) of a file."""
        lba, size = self.files[name.lower()]
        return self.base + lba * SECTOR, size


class InstallShieldCab:
    """InstallShield 5 cabinet with its header embedded in data1.cab."""

    def __init__(self, f, offset):
        self.f, self.offset, self.files = f, offset, {}
        f.seek(offset)
        head = f.read(20)
        if head[:4] != b"ISc(":
            raise ValueError("not an InstallShield cabinet")
        desc, desc_size = struct.unpack_from("<II", head, 12)
        f.seek(offset + desc)
        fixed = f.read(0x30)
        table, = struct.unpack_from("<I", fixed, 0x0C)
        table_size, = struct.unpack_from("<I", fixed, 0x14)
        n_dirs, = struct.unpack_from("<I", fixed, 0x1C)
        n_files, = struct.unpack_from("<I", fixed, 0x28)
        f.seek(offset + desc + table)
        t = f.read(table_size)

        def text(o):
            return t[o:t.index(b"\0", o)].decode("latin-1")

        offs = struct.unpack_from("<%dI" % (n_dirs + n_files), t, 0)
        dirs = [text(o) for o in offs[:n_dirs]]
        for o in offs[n_dirs:]:
            name, d, flags, size, packed = struct.unpack_from("<IIHII", t, o)
            if flags & FLAG_INVALID or name >= len(t):
                continue
            data_offset, = struct.unpack_from("<I", t, o + 38)
            path = (dirs[d] + "/" + text(name)).replace("\\", "/").strip("/").lower()
            self.files[path] = (flags, size, packed, data_offset)

    def read(self, name):
        flags, size, packed, off = self.files[name]
        self.f.seek(self.offset + off)
        raw = self.f.read(packed)
        if flags & FLAG_COMPRESSED:
            out, p = [], 0
            while p < len(raw):  # chunks: uint16 size + raw deflate stream
                n, = struct.unpack_from("<H", raw, p)
                out.append(zlib.decompressobj(-15).decompress(raw[p + 2:p + 2 + n]))
                p += 2 + n
            raw = b"".join(out)
        if len(raw) != size:
            raise ValueError("size mismatch for %s: %d != %d" % (name, len(raw), size))
        return raw


class GameFiles:
    """Case-insensitive access to retail game files, optionally cached on disk."""

    def __init__(self, mdx, work_dir=None):
        self.disc = DiscImage(mdx)
        offset, _ = self.disc.slice(CAB_PATH)
        self.cab = InstallShieldCab(self.disc.f, offset)
        self.work_dir = Path(work_dir) if work_dir else None

    def names(self):
        return sorted(self.cab.files)

    def __contains__(self, name):
        return name.lower() in self.cab.files

    def read(self, name):
        name = name.lower()
        if not self.work_dir:
            return self.cab.read(name)
        cached = self.work_dir.joinpath(*name.split("/"))
        if cached.is_file() and cached.stat().st_size == self.cab.files[name][1]:
            return cached.read_bytes()
        data = self.cab.read(name)
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(data)
        return data


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mdx", required=True, help="retail disc image (.mdx or .iso)")
    ap.add_argument("--work-dir", required=True, help="where to unpack (use pipeline/tmp, never commit)")
    ap.add_argument("--filter", default="", help="only unpack paths containing this text")
    args = ap.parse_args()
    game = GameFiles(args.mdx, args.work_dir)
    names = [n for n in game.names() if args.filter.lower() in n]
    for n in names:
        game.read(n)
    print("unpacked %d of %d files" % (len(names), len(game.names())))


if __name__ == "__main__":
    sys.exit(main())
