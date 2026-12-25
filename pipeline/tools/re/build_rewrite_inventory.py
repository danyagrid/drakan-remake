"""Lists every named constant of the engine with its value, its comment and the original's addresses it names.

Nothing is typed by hand: the list can only say what the code says. A constant whose comment names no source is listed as such,
so that a rewrite knows what may be a guess.

  python -I -X utf8 pipeline/tools/re/build_rewrite_inventory.py --src engine/src --out pipeline/handbook/REWRITE_INVENTORY.txt
"""
import argparse, collections, os, re

CONST = re.compile(r"^(?:export )?const ([A-Z][A-Z0-9_]+)(?::[^=]+)? = (.+?);?\s*(?:(?<!:)//\s*(.*))?$")
ADDR = re.compile(r"0x10[0-9a-f]{6}|0x100[0-9a-f]{5}|0x4[0-9a-f]{5}", re.I)
OWNER = re.compile(r"\bowner\b", re.I)
GUESS = re.compile(r"estimate|made to fit|inferred|not checked|not known|guess", re.I)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    rows, addresses = collections.OrderedDict(), collections.defaultdict(set)
    for base, _, files in sorted(os.walk(a.src)):
        for name in sorted(files):
            if not name.endswith(".ts"):
                continue
            path = os.path.join(base, name)
            rel = os.path.relpath(path, a.src).replace(os.sep, "/")
            comment, inside = [], False
            for number, line in enumerate(open(path, encoding="utf8"), 1):
                text = line.strip()
                for hit in ADDR.findall(text):
                    addresses[hit.lower()].add(rel)
                if text.startswith("/**") or inside or text.startswith("//"):
                    if text.startswith("/**") or (text.startswith("//") and not inside and not comment):
                        comment = []
                    comment.append(re.sub(r"^/\*\*|\*/$|^\*|^//", "", text).strip(" */"))
                    inside = (inside or text.startswith("/**")) and not text.endswith("*/")
                    continue
                m = CONST.match(line.rstrip())
                if m:
                    note = " ".join(x for x in comment + [m.group(3) or ""] if x)
                    source = "original" if ADDR.search(note) else "owner" if OWNER.search(note) else "estimate" if GUESS.search(note) else "source not named"
                    rows.setdefault(rel, []).append((number, m.group(1), m.group(2).strip()[:110], source, note))
                    continue  # one comment may cover the constants right below it
                comment = []
    count = collections.Counter(r[3] for group in rows.values() for r in group)
    with open(a.out, "w", encoding="utf8", newline="\n") as f:
        f.write("REWRITE INVENTORY - every named constant of the engine (made by pipeline/tools/re/build_rewrite_inventory.py, do not edit)\n\n")
        f.write("Labels: original = the comment names an address in the retail game; owner = the owner's decision; estimate = the comment says so;\n")
        f.write("source not named = the comment does not say where it comes from: look it up before relying on it.\n\n")
        f.write("Constants: %d. %s\n" % (sum(count.values()), ", ".join("%s %d" % kv for kv in count.most_common())))
        for rel, group in rows.items():
            f.write("\n== %s\n" % rel)
            for number, name, value, source, note in group:
                f.write("  %s = %s  [%s] line %d%s\n" % (name, value, source, number, ("\n      " + note) if note else ""))
        f.write("\n== Addresses of the original named in the code, and where\n")
        for address in sorted(addresses):
            f.write("  %s  %s\n" % (address, ", ".join(sorted(addresses[address]))))
    print(sum(count.values()), dict(count), len(addresses), "addresses")


main()
