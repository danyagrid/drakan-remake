"""Original music: DirectMusic segments + DLS instruments (music.rrc, record 0x0401) -> note lists + WAV samples.

Segment n (1..11) plays with the instrument collection n + 255. DirectMusic counts 768 ticks per quarter note.

    python pipeline/exporter/music.py --mdx <image> --work-dir pipeline/tmp/game --song 3 --seconds 40 --preview out.wav
"""
import argparse
import array
import io
import math
import struct
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import srsc  # noqa: E402
from cab_extract import GameFiles  # noqa: E402

PPQ, RATE = 768, 22050


def chunks(b, p=0, end=None):
    """-> [(tag, list type or None, start, end)] of one RIFF level."""
    end, out = len(b) if end is None else end, []
    while p + 8 <= end:
        tag, n = struct.unpack_from("<4sI", b, p)
        if p + 8 + n > end + 1:
            break
        if tag in (b"RIFF", b"LIST"):
            out.append((tag, b[p + 8:p + 12], p + 12, p + 8 + n))
        else:
            out.append((tag, None, p + 8, p + 8 + n))
        p += 8 + n + (n & 1)
    return out


def find(b, path, p=0, end=None):
    """All chunks below a path of list types and tags."""
    out = []
    for tag, kind, s, e in chunks(b, p, end):
        if (kind or tag) == path[0]:
            out += [(s, e)] if len(path) == 1 else find(b, path[1:], s, e)
    return out


def seconds(time_cents):
    return 0.0 if time_cents <= -2 ** 31 else 2 ** (time_cents / 65536 / 1200)


ADPCM_ADAPT = (230, 230, 230, 230, 307, 409, 512, 614, 768, 614, 512, 409, 307, 230, 230, 230)


def ms_adpcm(data, fmt, ch, align, total=None):
    """Microsoft ADPCM (WAVE format 2) -> 16-bit PCM bytes, from the published format: per block and channel a predictor
    index, a delta and two starting samples (older first in the output), then 4-bit codes, high nibble first."""
    cb, per_block, ncoef = struct.unpack_from("<HHH", fmt, 16)
    coefs = [struct.unpack_from("<hh", fmt, 22 + 4 * i) for i in range(ncoef)]
    out = array.array("h")
    for at in range(0, len(data), align):
        blk = data[at:at + align]
        head = 7 * ch
        if len(blk) < head:
            break
        pred = list(blk[0:ch])
        delta = list(struct.unpack_from("<%dh" % ch, blk, ch))
        s1 = list(struct.unpack_from("<%dh" % ch, blk, 3 * ch))
        s2 = list(struct.unpack_from("<%dh" % ch, blk, 5 * ch))
        c = [coefs[min(p, ncoef - 1)] for p in pred]
        for k in range(ch):
            out.append(s2[k])
        for k in range(ch):
            out.append(s1[k])
        n = 2
        k = 0
        for byte in blk[head:]:
            for nib in (byte >> 4, byte & 15):
                if n >= per_block:
                    break
                signed = nib - 16 if nib & 8 else nib
                v = (s1[k] * c[k][0] + s2[k] * c[k][1]) // 256 + signed * delta[k]
                v = max(-32768, min(32767, v))
                out.append(v)
                s2[k], s1[k] = s1[k], v
                delta[k] = max(16, ADPCM_ADAPT[nib] * delta[k] // 256)
                k += 1
                if k == ch:
                    k = 0
                    n += 1
    if total is not None:
        del out[total * ch:]
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes()


def read_collection(b):
    """-> ({(bank, program): {name, regions}}, [(rate, pcm16, loop)])"""
    s, e = find(b, (b"ptbl",), 12)[0]
    size, n = struct.unpack_from("<II", b, s)
    cues = struct.unpack_from("<%dI" % n, b, s + size)
    s0, e0 = find(b, (b"wvpl",), 12)[0]
    waves, start = [], {}
    for tag, kind, s, e in chunks(b, s0, e0):
        if kind != b"wave":
            continue
        start[s - 12 - s0] = len(waves)
        f, d = find(b, (b"fmt ",), s, e)[0], find(b, (b"data",), s, e)[0]
        fmt, ch, rate, _, align, bits = struct.unpack_from("<HHIIHH", b, f[0])
        pcm = b[d[0]:d[1]]
        if fmt == 2:
            # 186 of the 197 waves in music.rrc are Microsoft ADPCM (4 bits); read as 16-bit PCM they were noise.
            fact = find(b, (b"fact",), s, e)
            total = struct.unpack_from("<I", b, fact[0][0])[0] if fact else None
            pcm = ms_adpcm(pcm, b[f[0]:f[1]], ch, align, total)
        elif fmt != 1:
            raise ValueError("wave format %d in a music collection" % fmt)
        elif bits == 8:
            pcm = b"".join(struct.pack("<h", (v - 128) << 8) for v in pcm)
        pcm = pcm[:len(pcm) // (2 * ch) * 2 * ch]
        w = find(b, (b"wsmp",), s, e)
        waves.append((rate, ch, pcm, read_wsmp(b, w[0][0]) if w else None))
    inst = {}
    for s, e in find(b, (b"lins", b"ins "), 12):
        _, bank, program = struct.unpack_from("<III", b, find(b, (b"insh",), s, e)[0][0])
        label = find(b, (b"INFO", b"INAM"), s, e)
        shared, regions = read_art(b, find(b, (b"lart", b"art1"), s, e)), []
        for rs, re_ in find(b, (b"lrgn", b"rgn "), s, e):
            lo, hi, vlo, vhi, options, group = struct.unpack_from("<6H", b, find(b, (b"rgnh",), rs, re_)[0][0])
            _, _, _, cue = struct.unpack_from("<HHII", b, find(b, (b"wlnk",), rs, re_)[0][0])
            number = start[cues[cue]]
            ws = find(b, (b"wsmp",), rs, re_)
            sample = read_wsmp(b, ws[0][0]) if ws else waves[number][3] or {"root": 60, "fine": 0, "gain": 0, "loop": None}
            art = read_art(b, find(b, (b"lart", b"art1"), rs, re_)) or shared
            # rgnh options bit 0 = F_RGN_OPTION_SELFNONEXCLUSIVE: clear means a new note on the same key cuts the old one;
            # a key group (non-zero) cuts every sounding note of that group (DLS level 1).
            regions.append(dict({"keys": [lo, hi], "wave": number, "exclusive": not (options & 1), "group": group},
                                **sample, **(art or {})))
        inst[bank, program] = {"name": b[label[0][0]:label[0][1]].split(b"\0")[0].decode("latin-1") if label else "", "regions": regions}
    return inst, waves


def read_wsmp(b, p):
    size, root, fine, gain, _, loops = struct.unpack_from("<IHhiII", b, p)
    loop = struct.unpack_from("<IIII", b, p + size)[2:] if loops else None
    return {"root": root, "fine": fine, "gain": round(gain / 655360, 2), "loop": list(loop) if loop else None}


def read_art(b, where):
    """Volume envelope of an instrument or region; other articulators are not exported."""
    out = {}
    for s, _ in where:
        size, n = struct.unpack_from("<II", b, s)
        for i in range(n):
            src, ctl, dst, _, scale = struct.unpack_from("<HHHHi", b, s + size + 12 * i)
            name = {0x206: "attack", 0x207: "decay", 0x209: "release", 0x20A: "sustain"}.get(dst)
            if name and src == 0 and ctl == 0:
                out[name] = round(min(1.0, scale / 65536 / 1000) if name == "sustain" else min(40.0, seconds(scale)), 4)
            elif dst == 0x0004 and src == 0 and ctl == 0:  # DLS CONN_DST_PAN, 0.1 % units, -50 %..+50 %
                out["pan"] = round(max(-1.0, min(1.0, scale / 65536 / 500)), 3)
            elif dst == 0x0003 and src == 0x0001 and ctl == 0:  # LFO -> pitch (vibrato depth, cents)
                out["vibratoCents"] = round(scale / 65536, 2)
            elif dst == 0x0104 and src == 0:  # LFO frequency, absolute pitch units
                out["vibratoHz"] = round(440 * 2 ** ((scale / 65536 - 6900) / 1200), 3)
            elif dst == 0x0105 and src == 0:  # LFO start delay, time cents
                out["vibratoDelay"] = round(min(40.0, seconds(scale)), 4)
    return out


def read_segment(b):
    """-> {name, length, loop, tempos, bands, notes} in ticks, channels are DirectMusic performance channels."""
    repeats, length, _, lo, hi = struct.unpack_from("<5I", b, find(b, (b"segh",), 12)[0][0])
    s, e = find(b, (b"UNFO", b"UNAM"), 12)[0]
    doc = {"name": b[s:e].decode("utf-16-le").strip("\0"), "length": length, "loop": [lo, hi or length], "repeats": repeats,
           "tempos": [], "bands": {}, "notes": [], "curves": [], "allCurves": []}
    for s, e in find(b, (b"trkl", b"DMTK"), 12):
        for tag, kind, cs, ce in chunks(b, s, e):
            if tag == b"tetr":
                size, = struct.unpack_from("<I", b, cs)
                for p in range(cs + 4, ce, size):
                    doc["tempos"].append((struct.unpack_from("<i", b, p)[0], struct.unpack_from("<d", b, p + size - 8)[0]))
            elif tag == b"seqt":
                for sub, _, ss, se in chunks(b, cs, ce):
                    if sub == b"evtl":
                        size, = struct.unpack_from("<I", b, ss)
                        for p in range(ss + 4, se - size + 1, size):
                            t, dur, ch, off, status, x, y = struct.unpack_from("<iiIhBBB", b, p)
                            if status & 0xF0 == 0x90 and y:
                                doc["notes"].append((t + off, dur, ch, x, y))
                            elif status & 0xF0 == 0xE0:  # pitch-bend event: an instant bend curve
                                v = x | y << 7
                                doc["allCurves"].append((t + off, 0, ch, 3, 0, v, v, 1))
                    elif sub == b"curl":
                        size, = struct.unpack_from("<I", b, ss)
                        for p in range(ss + 4, se - size + 1, size):
                            t, dur, _, ch, off, a, z, _, kind, _, cc, _ = struct.unpack_from("<iiiIhhhhBBBB", b, p)
                            if kind == 4 and cc in (7, 10):  # controller curves: volume and pan
                                doc["curves"].append((t + off, dur, ch, "volume" if cc == 7 else "pan", a, z))
                            if kind in (3, 4):  # 3 pitch bend, 4 controller (DMUS_IO_CURVE_ITEM, shape byte after type)
                                shape = b[p + 25]
                                doc["allCurves"].append((t + off, dur, ch, kind, cc, a, z, shape))
            elif kind == b"DMBT":
                for bs, be in find(b, (b"lbdl", b"lbnd"), cs, ce):
                    for ins, ie in find(b, (b"DMBD", b"lbil", b"lbin"), bs, be):
                        p = find(b, (b"bins",), ins, ie)[0][0]
                        patch = struct.unpack_from("<I", b, p)[0]
                        ch, flags, pan, vol, trans = struct.unpack_from("<IIBBh", b, p + 24)
                        doc["bands"].setdefault(ch, {"bank": patch >> 8 & 0xFFFFFF, "program": patch & 0xFF, "pan": pan if flags & 0x10 else 64,
                                                     "volume": vol if flags & 0x20 else 100, "transpose": trans if flags & 0x40 else 0,
                                                     "drums": bool(patch >> 31)})
    doc["notes"].sort()
    doc["curves"].sort()
    doc["allCurves"].sort()
    doc["tempos"] = sorted(doc["tempos"]) or [(0, 120.0)]
    return doc


def clock(tempos):
    """Function: ticks -> seconds."""
    marks, t, last, bpm = [], 0.0, 0, tempos[0][1]
    for tick, value in tempos:
        t += (tick - last) / PPQ * 60 / bpm
        marks.append((tick, t, value))
        last, bpm = tick, value

    def at(tick):
        m = next((m for m in reversed(marks) if m[0] <= tick), marks[0])
        return m[1] + (tick - m[0]) / PPQ * 60 / m[2]
    return at


def load(game):
    """-> {id: (segment, instruments, waves)}"""
    r = srsc.Srsc(game.read("music.rrc"))
    data = {e.id: r.body(e).d for e in r.of_type(0x0401)}
    return {i: (read_segment(b), *read_collection(data[i + 255])) for i, b in data.items() if i < 256}


def instrument(inst, band):
    """Collections address instruments with 7-bit bank halves, bands with the same packed number."""
    key = (band["bank"], band["program"])
    return next((v for k, v in inst.items() if (k[0] & 0x7FFFFFFF, k[1]) == (key[0] & 0x7FFFFF, key[1])),
                next((v for k, v in inst.items() if k[1] == key[1]), None))


def export(game, write, write_json):
    index, seen = [], {}
    for i, (seg, inst, waves) in sorted(load(game).items()):
        at = clock(seg["tempos"])
        body = {"notes": seg["notes"], "bands": seg["bands"]}
        name = "%02d_%s" % (i, "".join(c if c.isalnum() else "_" for c in seg["name"].lower()))
        files, channels = {}, {}
        for ch, band in sorted(seg["bands"].items()):
            found = instrument(inst, band)
            if not found or not any(n[2] == ch for n in seg["notes"]):
                continue
            regions = []
            for reg in found["regions"]:
                rate, nch, pcm, _ = waves[reg["wave"]]
                if reg["wave"] not in files:
                    buf = io.BytesIO()
                    with wave.open(buf, "wb") as w:
                        w.setnchannels(nch)
                        w.setsampwidth(2)
                        w.setframerate(rate)
                        w.writeframes(pcm)
                    blob = buf.getvalue()
                    if blob not in seen:
                        seen[blob] = "music/samples/%02d_%02d.wav" % (i, reg["wave"])
                        write(seen[blob], blob)
                    files[reg["wave"]] = seen[blob]
                loop = [round(reg["loop"][0] / rate, 6), round(sum(reg["loop"]) / rate, 6)] if reg["loop"] else None
                regions.append({"keys": reg["keys"], "file": files[reg["wave"]], "rootKey": reg["root"], "fineTuneCents": reg["fine"],
                                "gainDb": reg["gain"], "loop": loop, **{k: reg[k] for k in ("attack", "decay", "sustain", "release", "pan", "vibratoCents",
                                                                              "vibratoHz", "vibratoDelay") if k in reg},
                                **({"exclusive": True} if reg.get("exclusive") else {}), **({"group": reg["group"]} if reg.get("group") else {})})
            channels[str(ch)] = {"instrument": found["name"], "volume": round(band["volume"] / 127, 3), "pan": round((band["pan"] - 64) / 64, 3),
                                 "transpose": band["transpose"], "regions": regions}
        # Bend range per channel (RPN 0: CC101 = 0, CC100 = 0, then CC6 semitones + CC38 cents; General MIDI default 2)
        for ch in channels:
            rpn, semis, cents = {}, 2, 0
            for t, _, c, kind, cc, _, z, _ in seg["allCurves"]:
                if str(c) != ch or kind != 4:
                    continue
                if cc in (100, 101):
                    rpn[cc] = z
                elif rpn.get(101) == 0 and rpn.get(100) == 0 and cc in (6, 38):
                    semis, cents = (z, cents) if cc == 6 else (semis, z)
            channels[ch]["bendRange"] = semis + cents / 100
        # Sustain pedal (CC64 >= 64 down): a note released while it is down sounds until the pedal goes up.
        pedal = {}
        for t, _, c, kind, cc, _, z, _ in seg["allCurves"]:
            if kind == 4 and cc == 64:
                pedal.setdefault(c, []).append((t, z >= 64))
        def held(t, d, ch):
            marks = pedal.get(ch)
            if not marks:
                return d
            down = False
            for mt, state in marks:
                if mt > t + d:
                    return (mt - t) if down else d
                down = state
            return d if not down else seg["length"] - t
        notes = [[round(at(t), 4), round(at(t + held(t, d, ch)) - at(t), 4), ch, key, vel] for t, d, ch, key, vel in body["notes"] if str(ch) in channels]
        # Every volume / expression / pan / pitch-bend curve as the original stores it: start, length, from, to,
        # shape (DirectMusic: 0 linear, 1 instant, 2 exponential, 3 logarithmic, 4 sine).
        curves = []
        for t, d, c, kind, cc, a, z, shape in seg["allCurves"]:
            if str(c) not in channels:
                continue
            if kind == 3:
                rng = channels[str(c)]["bendRange"] * 100
                what, fa, fz = "bend", (a - 8192) / 8192 * rng, (z - 8192) / 8192 * rng
            elif cc in (7, 11):
                what, fa, fz = "volume" if cc == 7 else "expression", a / 127, z / 127
            elif cc == 10:
                what, fa, fz = "pan", (a - 64) / 64, (z - 64) / 64
            else:
                continue
            t0 = max(0, at(t))
            curves.append([round(t0, 4), round(max(0, at(t + d) - t0), 4), c, what, round(fa, 3), round(fz, 3), shape])
        changes = [[round(max(0, at(t)), 4), ch, what, round(z / 127 if what == "volume" else (z - 64) / 64, 3)]
                   for t, _, ch, what, _, z in seg["curves"] if str(ch) in channels]
        rel = "music/%s.json" % name
        write_json(rel, {"id": i, "name": seg["name"], "duration": round(at(seg["length"]), 3),
                         "loop": [round(at(seg["loop"][0]), 3), round(at(seg["loop"][1]), 3)],
                         "noteFormat": ["time", "duration", "channel", "key", "velocity"], "changeFormat": ["time", "channel", "what", "value"],
                         "curveFormat": ["time", "duration", "channel", "what", "from", "to", "shape"], "curves": curves,
                         "channels": channels, "changes": changes, "notes": notes}, True)
        index.append({"id": i, "name": seg["name"], "file": rel, "duration": round(at(seg["length"]), 3), "notes": len(notes),
                      "channels": len(channels), "droppedNotes": len(body["notes"]) - len(notes)})
    write_json("music/index.json", {"songs": index}, False)
    return index


def preview(song, path, length):
    """Small offline player: proves that notes, tuning, loops and tempo fit together."""
    seg, inst, waves = song
    at, n = clock(seg["tempos"]), int(length * RATE)
    left, right, cache = array.array("f", bytes(4 * n)), array.array("f", bytes(4 * n)), {}
    for t, d, ch, key, vel in seg["notes"]:
        for c in seg["curves"]:
            if c[0] > t:
                break
            if c[2] == ch:
                seg["bands"].get(ch, {})[c[3]] = c[5]
        band, t0 = seg["bands"].get(ch), max(0.0, at(t))
        found = instrument(inst, band) if band else None
        if not found or t0 >= length:
            continue
        key += band["transpose"]
        reg = next((r for r in found["regions"] if r["keys"][0] <= key <= r["keys"][1]), None)
        if not reg:
            continue
        rate, nch, pcm, _ = waves[reg["wave"]]
        src = cache.setdefault(reg["wave"], array.array("h", pcm)[::nch])
        step = rate / RATE * 2 ** ((key - reg["root"] + reg["fine"] / 100) / 12)
        gain = (vel / 127) ** 2 * (band["volume"] / 127) ** 2 * 10 ** (-abs(reg["gain"]) / 20) / 32768 * 0.5
        hold, rel = max(0.02, at(t + d) - t0), min(2.0, reg.get("release", 0.1) or 0.02)
        atk, dec, sus = max(0.002, reg.get("attack", 0)), max(0.01, reg.get("decay", 0.01)), reg.get("sustain", 1.0)
        pan, pos, loop, last = band["pan"] / 127, 0.0, reg["loop"], len(src) - 1
        for i in range(max(0, int(t0 * RATE)), min(n, int((t0 + hold + rel) * RATE))):
            if loop and pos >= loop[0] + loop[1]:
                pos -= loop[1]
            if pos >= last:
                break
            s = i / RATE - t0
            env = s / atk if s < atk else max(sus, 1 - (s - atk) / dec * (1 - sus))
            if s > hold:
                env *= max(0.0, 1 - (s - hold) / rel) ** 2
            j = int(pos)
            v = (src[j] + (src[j + 1] - src[j]) * (pos - j)) * env * gain
            left[i] += v * math.sqrt(1 - pan)
            right[i] += v * math.sqrt(pan)
            pos += step
    peak = max(max(map(abs, left)), max(map(abs, right)), 1e-9)
    out = array.array("h", [int(28000 * c / peak) for lr in zip(left, right) for c in lr])
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(out.tobytes())
    return peak


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mdx", required=True)
    ap.add_argument("--work-dir")
    ap.add_argument("--song", type=int, default=1)
    ap.add_argument("--seconds", type=float, default=30)
    ap.add_argument("--preview", required=True, help="WAV file to write")
    args = ap.parse_args()
    song = load(GameFiles(args.mdx, args.work_dir))[args.song]
    print(song[0]["name"], "%d notes" % len(song[0]["notes"]), "peak %.2f" % preview(song, args.preview, args.seconds))


if __name__ == "__main__":
    main()
