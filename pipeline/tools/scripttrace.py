"""Trace every script link of a level and list the ones our engine cannot carry out.

Owner's rule (22 Dec 2026): every script needed to go through a level must work, in the original's order. A script
in the original is a graph: objects send messages along their links (detector -> timer -> toggler -> door ...).
This reads an exported level (logic.json + level.json) and, for every link, says whether the engine acts on it:
  - handled: the target's kind is one LevelLogicSystem.receive handles and, where an object must change on screen,
    the target has an engine entity to change;
  - no_entity: the kind is handled but the target was baked into the world or left out, so nothing changes
    (a toggler showing a baked wall, a hidden static that never appears);
  - unhandled: the target's kind has no handler (the message is dropped).
Then it walks from every start (detectors, plates, switches, locks, timers that start on their own, pickups) and
marks which chains reach an unhandled or no_entity link, so a blocked path shows with the trigger that starts it.

Universal: reads any exported level; the handled kinds are listed below and must match the engine (update both).
Usage:
  python pipeline/tools/scripttrace.py --level-dir <bundle>/levels/<id> [--out <file>]
Exit code 0 always (it is a report). Read-only.
"""
import argparse
import json
import os
from collections import Counter, defaultdict

# Kinds engine/src/world/LevelLogicSystem.ts receive() acts on, and whether it needs an entity to act on.
HANDLED = {"fire": False, "detector": False, "timer": False, "counter": False, "mover": True, "door": True,
           "visibility_toggler": False, "cutscene_player": False, "pressure_plate": False, "enemy_orc": True,
           "enemy_scavenger": True, "enemy_spider": True, "pushable": False, "breakable_floor": True, "fader": False,
           "sound": False, "dynamic_light": True}
# Targets of a visibility toggler need an entity (or a hidden node the engine spawns).
STARTS = {"detector", "pressure_plate", "switch", "lock", "key", "crystal", "elemental_crystal", "timer", "potion", "weapon",
          "armor"}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--level-dir", required=True)
    ap.add_argument("--out")
    a = ap.parse_args()
    nodes = {n["id"]: n for n in json.load(open(os.path.join(a.level_dir, "logic.json"), encoding="utf-8"))["nodes"]}
    level = json.load(open(os.path.join(a.level_dir, "level.json"), encoding="utf-8"))
    ents = {e["id"] for e in level["entities"]}

    def verdict(src, tgt):
        t = nodes.get(tgt)
        if t is None:
            return "missing_node"
        k = t["kind"]
        if src["kind"] == "visibility_toggler":
            return "handled" if t.get("entity") in ents else "no_entity"
        if k not in HANDLED:
            return "unhandled"
        if HANDLED[k] and t.get("entity") not in ents:
            return "no_entity"
        return "handled"

    edges, bad = Counter(), defaultdict(list)
    for n in nodes.values():
        for t in n.get("links", []):
            v = verdict(n, t)
            tk = nodes[t]["kind"] if t in nodes else "?"
            edges[(n["kind"], tk, v)] += 1
            if v != "handled":
                bad[(n["kind"], tk, v)].append((n["id"], t))

    # Which starts reach a bad link (breadth-first, through any node).
    reach_bad = {}
    for s in nodes.values():
        if s["kind"] not in STARTS or not s.get("links"):
            continue
        seen, todo, hits = {s["id"]}, [s["id"]], []
        while todo:
            cur = nodes[todo.pop()]
            for t in cur.get("links", []):
                if verdict(cur, t) != "handled":
                    hits.append((cur["id"], t, nodes[t]["kind"] if t in nodes else "?"))
                if t in nodes and t not in seen:
                    seen.add(t)
                    todo.append(t)
        if hits:
            reach_bad[s["id"]] = hits

    lines = ["# script links of %s: %d nodes" % (os.path.basename(a.level_dir.rstrip("/\\")), len(nodes)), "",
             "source kind -> target kind : verdict  count"]
    for (sk, tk, v), c in sorted(edges.items(), key=lambda x: (x[0][2] == "handled", x[0])):
        lines.append("%-20s -> %-20s : %-12s %d" % (sk, tk, v, c))
    lines += ["", "# links the engine does not carry out (source id -> target id)"]
    for key, pairs in sorted(bad.items()):
        lines.append("%s -> %s (%s): %s" % (key[0], key[1], key[2], " ".join("%d->%d" % p for p in pairs[:40])
                                            + (" ..." if len(pairs) > 40 else "")))
    # Sources the player sets off (triggers, pickups, levers) but the exporter left without an engine object: their
    # links never fire, and they show nowhere above (method 19gg). Locks are run by the logic itself (key nearby).
    dead = [n for n in nodes.values() if n["kind"] in STARTS - {"timer", "lock"} and n.get("links") and "entity" not in n]
    lines += ["", "# player-started sources with links but no engine object (never fire): %d" % len(dead)]
    for n in sorted(dead, key=lambda n: n["id"]):
        lines.append("%5d %-18s %-22s links %s" % (n["id"], n["kind"], n.get("class", "")[:22], n["links"][:6]))
    lines += ["", "# starts whose chains reach such a link (start id kind position: [via -> target kind])"]
    for sid, hits in sorted(reach_bad.items()):
        s = nodes[sid]
        pos = [round(v, 1) for v in s.get("position", [0, 0, 0])]
        kinds = Counter(h[2] for h in hits)
        lines.append("%5d %-18s %-22s %s %s" % (sid, s["kind"], s.get("class", "")[:22], pos, dict(kinds)))
    text = "\n".join(lines)
    print(text[:6000])
    if a.out:
        with open(a.out, "w", encoding="utf-8") as fh:
            fh.write(text + "\n")


if __name__ == "__main__":
    main()
