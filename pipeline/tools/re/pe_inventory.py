"""Read-only inventory of executable modules (PE, NE/LE stubs) for the reverse-engineering notes.

Writes metadata only (no code bytes, no disassembly):
  <out>/binaries.csv, <out>/binaries.json, <out>/hashes.sha256, <out>/modules/<id>.md

Usage:
  python pipeline/tools/re/pe_inventory.py --root . --out reverse-engineering/inventory \
      --scan Drakan --scan pipeline/tmp/game [--classify rules.json]

Files are found by their header (MZ + PE/NE/LE), not by extension. Paths in the output are
relative to --root and use '/'. PDB paths keep only the file name: build-machine folders can
hold personal names.
"""
import argparse, csv, datetime, hashlib, json, math, os, re, struct, sys

MACHINES = {0x14C: "x86 (i386)", 0x8664: "x86-64", 0x1C0: "ARM"}
SUBSYSTEMS = {1: "native", 2: "Windows GUI", 3: "Windows console"}
RES_TYPES = {1: "CURSOR", 2: "BITMAP", 3: "ICON", 4: "MENU", 5: "DIALOG", 6: "STRING", 7: "FONTDIR", 8: "FONT",
             9: "ACCELERATOR", 10: "RCDATA", 11: "MESSAGETABLE", 12: "GROUP_CURSOR", 14: "GROUP_ICON",
             16: "VERSION", 17: "DLGINCLUDE", 22: "ANIICON", 23: "HTML", 24: "MANIFEST"}
PACKER_SECTIONS = {"UPX0", "UPX1", ".aspack", ".adata", "ASPack", ".petite", ".nsp0", "PEC2", ".MPRESS1", ".themida", ".vmp0"}


def entropy(b):
    if not b: return 0.0
    c = [0] * 256
    for x in b: c[x] += 1
    n = len(b)
    return -sum(v / n * math.log2(v / n) for v in c if v)


class PE:
    def __init__(self, data):
        self.d = data
        self.e_lfanew = struct.unpack_from("<I", data, 0x3C)[0]
        o = self.e_lfanew + 4
        (self.machine, nsec, self.timestamp, _, _, opt_size, self.characteristics) = struct.unpack_from("<HHIIIHH", data, o)
        self.opt = o + 20
        magic = struct.unpack_from("<H", data, self.opt)[0]
        self.pe32plus = magic == 0x20B
        self.linker = "%d.%02d" % (data[self.opt + 2], data[self.opt + 3])
        self.entry = struct.unpack_from("<I", data, self.opt + 16)[0]
        if self.pe32plus:
            self.image_base = struct.unpack_from("<Q", data, self.opt + 24)[0]; dd = self.opt + 112
        else:
            self.image_base = struct.unpack_from("<I", data, self.opt + 28)[0]; dd = self.opt + 96
        self.subsystem = struct.unpack_from("<H", data, self.opt + 68)[0]
        ndd = struct.unpack_from("<I", data, dd - 4)[0]
        self.dirs = [struct.unpack_from("<II", data, dd + 8 * i) for i in range(min(ndd, 16))]
        self.sections = []
        s = self.opt + opt_size
        for i in range(nsec):
            name, vsize, va, rsize, rptr = struct.unpack_from("<8sIIII", data, s + 40 * i)
            flags = struct.unpack_from("<I", data, s + 40 * i + 36)[0]
            self.sections.append(dict(name=name.rstrip(b"\0").decode("latin-1"), va=va, vsize=vsize, rptr=rptr,
                                      rsize=rsize, flags=flags,
                                      entropy=round(entropy(data[rptr:rptr + rsize]), 3)))

    def off(self, rva):
        for s in self.sections:
            if s["va"] <= rva < s["va"] + max(s["vsize"], s["rsize"]):
                return rva - s["va"] + s["rptr"]
        return None

    def cstr(self, off, limit=512):
        e = self.d.find(b"\0", off, off + limit)
        return self.d[off:e].decode("latin-1") if e >= 0 else None

    def imports(self):
        out = []
        rva = self.dirs[1][0] if len(self.dirs) > 1 else 0
        o = self.off(rva) if rva else None
        while o is not None:
            olt, _, _, name, iat = struct.unpack_from("<IIIII", self.d, o)
            if not (olt or name or iat): break
            dll = self.cstr(self.off(name)) if self.off(name) is not None else "?"
            thunk = self.off(olt or iat); funcs = []
            while thunk is not None:
                v = struct.unpack_from("<Q" if self.pe32plus else "<I", self.d, thunk)[0]
                if not v: break
                flag = 1 << 63 if self.pe32plus else 1 << 31
                if v & flag: funcs.append("#%d" % (v & 0xFFFF))
                else:
                    h = self.off(v & 0x7FFFFFFF)
                    funcs.append(self.cstr(h + 2) if h is not None else "?")
                thunk += 8 if self.pe32plus else 4
            out.append(dict(dll=dll, functions=funcs)); o += 20
        return out

    def exports(self):
        rva = self.dirs[0][0] if self.dirs else 0
        o = self.off(rva) if rva else None
        if o is None: return None
        (_, _, _, _, name_rva, base, nfunc, nnames, afunc, anames, aords) = struct.unpack_from("<IIHHIIIIIII", self.d, o)
        names = {}
        no, oo = self.off(anames), self.off(aords)
        for i in range(nnames if no is not None and oo is not None else 0):
            nrva = struct.unpack_from("<I", self.d, no + 4 * i)[0]
            ordi = struct.unpack_from("<H", self.d, oo + 2 * i)[0]
            names[ordi] = self.cstr(self.off(nrva))
        fo = self.off(afunc); fl = []
        for i in range(nfunc if fo is not None else 0):
            frva = struct.unpack_from("<I", self.d, fo + 4 * i)[0]
            if frva: fl.append(dict(ordinal=base + i, rva="0x%x" % frva, name=names.get(i)))
        return dict(dll_name=self.cstr(self.off(name_rva)) if self.off(name_rva) is not None else None, functions=fl)

    def resources(self):
        rva = self.dirs[2][0] if len(self.dirs) > 2 else 0
        root = self.off(rva) if rva else None
        if root is None: return [], None
        types, version = [], None
        n1, n2 = struct.unpack_from("<HH", self.d, root + 12)
        for i in range(n1 + n2):
            nid, sub = struct.unpack_from("<II", self.d, root + 16 + 8 * i)
            tname = RES_TYPES.get(nid, str(nid)) if not nid & 0x80000000 else "named"
            count = 0
            if sub & 0x80000000:
                lvl = root + (sub & 0x7FFFFFFF)
                a, b = struct.unpack_from("<HH", self.d, lvl + 12); count = a + b
                if nid == 16 and count:
                    _, s2 = struct.unpack_from("<II", self.d, lvl + 16)
                    lang = root + (s2 & 0x7FFFFFFF)
                    _, s3 = struct.unpack_from("<II", self.d, lang + 16)
                    drva, dsize = struct.unpack_from("<II", self.d, root + s3)
                    do = self.off(drva)
                    if do is not None: version = parse_version(self.d[do:do + dsize])
            types.append("%s x%d" % (tname, count))
        return types, version

    def pdb(self):
        if len(self.dirs) <= 6 or not self.dirs[6][0]: return None
        o = self.off(self.dirs[6][0]); out = []
        for i in range(self.dirs[6][1] // 28 if o is not None else 0):
            typ, size, rva, ptr = struct.unpack_from("<12xIIII", self.d, o + 28 * i)
            if typ == 2 and ptr:
                sig = self.d[ptr:ptr + 4]
                p = self.cstr(ptr + (24 if sig == b"RSDS" else 16))
                if p: out.append("%s %s (folder withheld)" % (sig.decode("latin-1"), re.split(r"[\\/]", p)[-1]))
            else:
                out.append("debug type %d" % typ)
        return out or None

    def rich(self):
        end = self.d.find(b"Rich", 0x80, self.e_lfanew)
        if end < 0: return None
        key = self.d[end + 4:end + 8]
        dec = lambda i: bytes(a ^ b for a, b in zip(self.d[i:i + 4], key))
        i = end - 4; ents = []
        while i > 0x40:
            if dec(i) == b"DanS": break
            i -= 4
        j = i + 16
        while j < end:
            comp = struct.unpack("<I", dec(j))[0]; cnt = struct.unpack("<I", dec(j + 4))[0]
            ents.append(dict(product=comp >> 16, build=comp & 0xFFFF, count=cnt)); j += 8
        return ents


def parse_version(b):
    """VS_VERSIONINFO: fixed file version + StringFileInfo key/value pairs."""
    out = {}
    k = b.find(struct.pack("<I", 0xFEEF04BD))
    if k >= 0:
        ms, ls, pms, pls = struct.unpack_from("<IIII", b, k + 8)
        out["FileVersion(fixed)"] = "%d.%d.%d.%d" % (ms >> 16, ms & 0xFFFF, ls >> 16, ls & 0xFFFF)
        out["ProductVersion(fixed)"] = "%d.%d.%d.%d" % (pms >> 16, pms & 0xFFFF, pls >> 16, pls & 0xFFFF)
    for key in ("CompanyName", "FileDescription", "FileVersion", "InternalName", "LegalCopyright",
                "OriginalFilename", "ProductName", "ProductVersion", "Comments"):
        kk = key.encode("utf-16-le") + b"\0\0"
        p = b.find(kk)
        if p < 0: continue
        p += len(kk)
        p += (-p) % 4
        e = p
        while e + 1 < len(b) and b[e:e + 2] != b"\0\0": e += 2
        out[key] = b[p:e].decode("utf-16-le", "replace")
    return out


def classify(rel, rules):
    for pat, cat in rules:
        if re.search(pat, rel, re.I): return cat
    return "unclassified"


def probe(path):
    with open(path, "rb") as h:
        head = h.read(0x40)
        if len(head) < 0x40 or head[:2] != b"MZ": return None
        lfanew = struct.unpack_from("<I", head, 0x3C)[0]
        h.seek(lfanew); sig = h.read(4)
    if sig == b"PE\0\0": return "PE"
    if sig[:2] in (b"NE", b"LE", b"LX"): return sig[:2].decode()
    return "MZ"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--scan", action="append", required=True); ap.add_argument("--classify")
    a = ap.parse_args()
    rules = json.load(open(a.classify, encoding="utf-8")) if a.classify else []
    root = os.path.abspath(a.root)
    rows = []
    for s in a.scan:
        for dp, dn, fn in os.walk(os.path.join(root, s)):
            dn.sort()
            for f in sorted(fn):
                p = os.path.join(dp, f)
                try: kind = probe(p)
                except OSError: kind = None
                if not kind: continue
                data = open(p, "rb").read()
                rel = os.path.relpath(p, root).replace(os.sep, "/")
                r = dict(path=rel, size=len(data), sha256=hashlib.sha256(data).hexdigest(), format=kind,
                         category=classify(rel, rules))
                if kind == "PE":
                    pe = PE(data)
                    types, ver = pe.resources()
                    imps = pe.imports(); exps = pe.exports()
                    ent_sec = next((x["name"] for x in pe.sections if x["va"] <= pe.entry < x["va"] + max(x["vsize"], x["rsize"])), None)
                    rtti = sorted(set(m.decode("latin-1") for m in re.findall(rb"\.\?A[VU][A-Za-z0-9_@?$]{1,120}@@", data)))
                    r.update(machine=MACHINES.get(pe.machine, hex(pe.machine)),
                             dll=bool(pe.characteristics & 0x2000),
                             timestamp=datetime.datetime.fromtimestamp(pe.timestamp, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
                             linker=pe.linker, subsystem=SUBSYSTEMS.get(pe.subsystem, pe.subsystem),
                             image_base="0x%x" % pe.image_base, entry_rva="0x%x" % pe.entry, entry_section=ent_sec,
                             sections=pe.sections, imports=imps, exports=exps, resources=types, version=ver,
                             debug=pe.pdb(), rich=pe.rich(), rtti_classes=rtti,
                             packing=[x["name"] for x in pe.sections if x["name"] in PACKER_SECTIONS]
                                     + (["high-entropy code section"] if any(x["flags"] & 0x20000000 and x["entropy"] > 7.2 for x in pe.sections) else [])
                                     + (["entry outside first code section"] if ent_sec and pe.sections and ent_sec not in (".text", "CODE", ".code") else []))
                rows.append(r)
    out = a.out
    os.makedirs(os.path.join(out, "modules"), exist_ok=True)
    json.dump(rows, open(os.path.join(out, "binaries.json"), "w", encoding="utf-8"), indent=1)
    with open(os.path.join(out, "hashes.sha256"), "w", encoding="utf-8", newline="\n") as h:
        for r in rows: h.write("%s  %s\n" % (r["sha256"], r["path"]))
    cols = ["path", "category", "format", "size", "sha256", "machine", "dll", "timestamp", "linker", "subsystem",
            "image_base", "entry_rva", "entry_section", "file_version", "product", "imports_dlls", "imports_total",
            "exports_total", "rtti_classes", "pdb", "rich_entries", "packing"]
    with open(os.path.join(out, "binaries.csv"), "w", encoding="utf-8", newline="") as h:
        w = csv.writer(h); w.writerow(cols)
        for r in rows:
            v = r.get("version") or {}
            w.writerow([r["path"], r["category"], r["format"], r["size"], r["sha256"], r.get("machine", ""), r.get("dll", ""),
                        r.get("timestamp", ""), r.get("linker", ""), r.get("subsystem", ""), r.get("image_base", ""),
                        r.get("entry_rva", ""), r.get("entry_section", ""),
                        v.get("FileVersion") or v.get("FileVersion(fixed)", ""), v.get("ProductName", ""),
                        ";".join(i["dll"] for i in r.get("imports", [])), sum(len(i["functions"]) for i in r.get("imports", [])),
                        len((r.get("exports") or {}).get("functions", [])), len(r.get("rtti_classes", [])),
                        ";".join(r.get("debug") or []), len(r.get("rich") or []), ";".join(r.get("packing", []))])
    for r in rows:
        mid = re.sub(r"[^a-z0-9]+", "_", r["path"].lower()).strip("_")
        L = ["# %s" % r["path"], "", "| Field | Value |", "|---|---|"]
        for k in ("category", "format", "size", "sha256", "machine", "dll", "timestamp", "linker", "subsystem",
                  "image_base", "entry_rva", "entry_section", "packing", "debug"):
            if k in r: L.append("| %s | %s |" % (k, r[k] if not isinstance(r[k], list) else ", ".join(map(str, r[k])) or "none"))
        if r.get("version"):
            L += ["", "## Version information", ""] + ["- %s: %s" % kv for kv in r["version"].items()]
        if r.get("sections"):
            L += ["", "## Sections", "", "| Name | VA | Virtual size | Raw size | Entropy | Flags |", "|---|---|---|---|---|---|"]
            L += ["| %s | 0x%x | 0x%x | 0x%x | %.3f | 0x%08x |" % (s["name"], s["va"], s["vsize"], s["rsize"], s["entropy"], s["flags"]) for s in r["sections"]]
        if r.get("rich"):
            L += ["", "## Rich header (product id, build, count)", ""] + ["- %d / %d x%d" % (e["product"], e["build"], e["count"]) for e in r["rich"]]
        if r.get("imports") is not None:
            L += ["", "## Imports", ""]
            for i in r["imports"]:
                L.append("- **%s** (%d): %s" % (i["dll"], len(i["functions"]), ", ".join(i["functions"])))
        if r.get("exports"):
            e = r["exports"]
            L += ["", "## Exports (%s)" % e["dll_name"], ""] + ["- #%d %s %s" % (f["ordinal"], f["rva"], f["name"] or "(by ordinal)") for f in e["functions"]]
        if r.get("resources"):
            L += ["", "## Resources", "", ", ".join(r["resources"])]
        if r.get("rtti_classes"):
            L += ["", "## MSVC RTTI type names (%d)" % len(r["rtti_classes"]), "", "```"] + r["rtti_classes"] + ["```"]
        open(os.path.join(out, "modules", mid + ".md"), "w", encoding="utf-8", newline="\n").write("\n".join(L) + "\n")
    print(len(rows), "modules")


if __name__ == "__main__":
    main()
