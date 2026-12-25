"""Which functions of dragon.rfl read a class field of a given number? The decompiler often drops the arguments of these calls, so this looks at the
program bytes: push -1 / push <number>, then a call through [reg+4] (the field getter). Prints numbers and addresses only, no code.
  python -X utf8 field_readers.py --rfl <Dragon.rfl> --decomp <dragon_decompiled.c> --from 0x55 --to 0x72 [--low 0x100e0000]
The numbers are places in the class's FULL field list; classes.json leaves out empty fields, so its order is shifted. The .rfl must be the build that
was analysed (check: --probe prints how many function starts look like code)."""
import argparse, bisect, re, struct
a = argparse.ArgumentParser(); a.add_argument('--rfl', required=True); a.add_argument('--decomp', required=True)
a.add_argument('--from', dest='lo', type=lambda x: int(x, 0), default=0); a.add_argument('--to', dest='hi', type=lambda x: int(x, 0), default=0x7f)
a.add_argument('--low', type=lambda x: int(x, 0), default=0x10000000); a.add_argument('--probe', action='store_true'); o = a.parse_args()
L = sorted((int(x, 16), int(s)) for x, s in re.findall(r'// FUN_([0-9a-f]+) @ \S+\s+size=(\d+)', open(o.decomp, encoding='utf8', errors='replace').read()))
S = [x for x, _ in L]
b = open(o.rfl, 'rb').read(); pe = struct.unpack_from('<I', b, 0x3c)[0]; q = pe + 24 + struct.unpack_from('<H', b, pe + 20)[0]
vs, va, rs, ra = struct.unpack_from('<4I', b, q + 8); t = b[ra:ra + rs]; B = 0x10000000 + va
good = sum(1 for x in S if 0 <= x - B < len(t) and t[x - B] in (0x55, 0x53, 0x56, 0x57, 0x51, 0x83, 0x81, 0x8b, 0x64, 0x6a, 0xd9, 0xa1, 0x33))
print(f'{good} of {len(S)} function starts look like code' + ('' if good > 0.8 * len(S) else '  <-- WRONG BUILD?'))
def fn(x):
    i = bisect.bisect_right(S, x) - 1
    return f'{S[i]:x}' if i >= 0 and x < S[i] + L[i][1] else '?'
for n in range(o.lo, o.hi + 1):
    h = {}
    for m in re.finditer(rb'\x6a\xff.{0,20}?' + re.escape(bytes([0x6a, n]) if n < 0x80 else b'\x68' + struct.pack('<I', n)) + rb'.{0,30}?\xff[\x50-\x57]\x04', t, re.S):
        x = B + m.start()
        if x >= o.low: h.setdefault(fn(x), f'{x:x}')
    print(hex(n), h)
