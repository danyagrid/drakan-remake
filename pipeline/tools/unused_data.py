"""Which of the original's data do we export and never use? (26 Dec 2026: "Weapon Hit Sounds" and "Weapon Speed" were exported for days, and
every blade sounded and swung the same.) Lists every field of classes.json, and every key of fx/fx.json, that no engine source names.

  python -X utf8 pipeline/tools/unused_data.py --bundle pipeline/dist/export_v32 [--known pipeline/tools/unused_data_known.txt]

--known: fields looked at before, one a line ("name<TAB>why it is not used"); only the others are listed, and make the exit code 1.
"""
import argparse
import collections
import json
import pathlib
import re


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--bundle", required=True)
    p.add_argument("--src", default="engine/src")
    p.add_argument("--exporter", default="pipeline/exporter", help="a field the exporter itself reads (into level.json and the like) counts as used")
    p.add_argument("--known")
    a = p.parse_args()
    bundle = pathlib.Path(a.bundle)
    code = "\n".join(f.read_text(encoding="utf-8") for f in [*pathlib.Path(a.src).rglob("*.ts"), *pathlib.Path(a.exporter).glob("*.py")])
    known = {}
    if a.known and pathlib.Path(a.known).exists():
        known = dict((x.split("\t") + [""])[:2] for x in pathlib.Path(a.known).read_text(encoding="utf-8").splitlines() if x.strip() and not x.startswith("#"))
    found = collections.defaultdict(lambda: [0, set(), None])
    for cid, c in json.loads((bundle / "classes.json").read_text(encoding="utf-8"))["classes"].items():
        for name, v in (c.get("fields") or {}).items():
            if v in (None, [], {}, ""):
                continue
            f = found[name]
            f[0] += 1
            f[1].add(cid)
            f[2] = f[2] or v
    for s in json.loads((bundle / "fx/fx.json").read_text(encoding="utf-8")).get("surfaces", {}).values():
        for name, v in s.items():
            found["surface: " + name][0] += 1
            found["surface: " + name][2] = v
    # (a name put together in the code, like `SA ${name} Damage Multiplier`, counts when its longest fixed part is there)
    parts = [re.compile("^" + ".*".join(re.escape(x) for x in re.split(r"\$\{[^}]*\}", t)) + "$") for t in re.findall(r"`([^`\n]*\$\{[^`\n]*)`", code)
             if len(max(re.split(r"\$\{[^}]*\}", t), key=len)) >= 6]
    rows = []
    for name, (n, who, sample) in found.items():
        bare = name.replace("surface: ", "")
        if bare in code or any(q.match(bare) for q in parts) or name in known:
            continue
        rows.append((n, name, sorted(who)[:3], json.dumps(sample)[:70]))
    for n, name, who, sample in sorted(rows, reverse=True):
        print("%4d  %-46s %-60s %s" % (n, name, ", ".join(who), sample))
    print("%d fields, %d never named by the engine, %d known" % (len(found), len(rows), len(known)))
    raise SystemExit(1 if rows else 0)


if __name__ == "__main__":
    main()
