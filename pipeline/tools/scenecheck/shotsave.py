"""Writes the pictures ("sheet") in a headless.mjs result to JPEG files beside it.  python shotsave.py <result.json> [...]"""
import base64, json, sys
for path in sys.argv[1:]:
    d = json.load(open(path, encoding='utf8')); v = d.get('value'); v = v if isinstance(v, list) else [v]
    for i, x in enumerate(v):
        rest = {k: y for k, y in (x or {}).items() if k != 'sheet'} if isinstance(x, dict) else x
        if isinstance(x, dict) and 'sheet' in x:
            out = path[:-5] + ('_%d' % i if len(v) > 1 else '') + '.jpg'; open(out, 'wb').write(base64.b64decode(x['sheet'].split(',')[1])); print(out, rest)
        else: print(str(rest)[:800])
    print('errors', d.get('errors'), d.get('stopped'))
