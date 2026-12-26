"""Repeating clips whose first joint does not come back to where it began: played in place, the whole body creeps one way and snaps back at every round
(owner, 26 Dec 2026: "its smooth it only jumps to the left": W + D, 12 cm every 0.8 s).
  python clipdrift.py --bundle pipeline/dist/export_v39 [--min 0.04] -> model, clip, seconds, how far it is taken back in the last frame (sideways, ahead)"""
import argparse, glob, json, os, struct
p = argparse.ArgumentParser(); p.add_argument('--bundle', required=True); p.add_argument('--min', type=float, default=0.04); p.add_argument('--models', default='models'); a = p.parse_args()
for f in sorted(glob.glob(os.path.join(a.bundle, a.models, '**', '*.glb'), recursive=True)):
    if 'cutscene' in f.replace('\\', '/'): continue
    b = open(f, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; g = json.loads(b[20:20 + n]); B = b[28 + n:]
    if not g.get('skins') or not g.get('animations'): continue
    root = g['skins'][0]['joints'][0]
    for an in g['animations']:
        for c in an['channels']:
            if c['target'].get('node') != root or c['target']['path'] != 'translation': continue
            s = an['samplers'][c['sampler']]
            def acc(i, k):
                x = g['accessors'][i]; v = g['bufferViews'][x['bufferView']]; o = v.get('byteOffset', 0) + x.get('byteOffset', 0); return [struct.unpack_from('<%df' % k, B, o + j * 4 * k) for j in range(x['count'])]
            t, v = acc(s['input'], 1), acc(s['output'], 3)
            if len(t) < 6: continue
            # The step into the last key against the usual step there: a creep that is taken back in one frame.
            w = max(1e-3, t[-1][0] - t[-2][0]); q = [(v[-1][k] - v[-2][k]) / w for k in (0, 2)]; r = [(v[-2][k] - v[0][k]) / max(1e-3, t[-2][0] - t[0][0]) for k in (0, 2)]
            back = [(q[k] - r[k]) * w for k in (0, 1)]; size = (back[0] ** 2 + back[1] ** 2) ** 0.5
            if size >= a.min and w < 0.08: print(os.path.basename(f), an['name'], round(t[-1][0], 2), 's: back by', [round(x, 3) for x in back], 'm in', round(w, 3), 's', (an.get('extras') or {}).get('source', ''))
