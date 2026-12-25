"""Fields of the original's classes that neither the engine nor the exporter ever names: candidates for missing mechanics and for values we estimated
although the original has them. usage: python -X utf8 pipeline/tools/re/unused_fields.py --export pipeline/dist/export_vNN [--kind rynn] [--min 1]"""
import argparse, glob, json, os, re
from collections import defaultdict
a = argparse.ArgumentParser(); a.add_argument('--export', required=True); a.add_argument('--kind'); a.add_argument('--min', type=int, default=1); o = a.parse_args()
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')
code = ''.join(open(f, encoding='utf8').read() for p in ('engine/src/**/*.ts', 'pipeline/exporter/**/*.py') for f in glob.glob(os.path.join(root, p), recursive=True))
doc = json.load(open(os.path.join(o.export, 'classes.json'), encoding='utf8')); classes = doc.get('classes', doc)
seen = defaultdict(lambda: [0, set()])
for c in classes.values():
    for f, v in (c.get('fields') or {}).items():
        s = seen[(c.get('kind') or '?', f)]; s[0] += 1; s[1].add(json.dumps(v)[:40])
def named(f):
    if f in code: return True
    m = re.match(r'(.*?)[\s#]*\d+$', f)  # numbered fields are often built from their beginning
    return bool(m and len(m.group(1)) > 5 and m.group(1) in code)
rows = defaultdict(list)
for (kind, f), (n, values) in seen.items():
    if n >= o.min and not named(f) and (not o.kind or o.kind == kind): rows[kind].append((f, n, sorted(values)[:4]))
for kind, r in sorted(rows.items(), key=lambda x: -len(x[1])):
    print(f'\n[{kind}] {len(r)} never named')
    for f, n, v in sorted(r): print(f'   {f}  x{n}  {" | ".join(v)}')
