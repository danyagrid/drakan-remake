"""Writes every command of a session with what it printed into the debug folder, for later debugging. Local only.

  python pipeline/tools/save_outputs.py --from <session transcript .jsonl> [--since 2026-12-24] [--max 20000]

One text file per day: debug/outputs/<day>.txt (git-ignored: outputs can hold paths and data of the original game).
The times match debug/messages and debug/screenshots/INDEX.txt. Pictures are left out: save_screenshots.py keeps them.
"""
import argparse, json
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument("--from", dest="src", required=True, type=Path)
p.add_argument("--to", type=Path, default=ROOT / "debug" / "outputs")
p.add_argument("--since", default="", help="first day to write, YYYY-MM-DD")
p.add_argument("--max", type=int, default=20000, help="characters kept of one output")
a = p.parse_args()


def text_of(content) -> str:
    if isinstance(content, str):
        return content
    return "\n".join(c.get("text", "") for c in content or [] if isinstance(c, dict) and c.get("type") == "text")


calls, days, seen = {}, defaultdict(list), set()
with a.src.open(encoding="utf-8") as f:
    for line in f:
        try:
            r = json.loads(line)
        except ValueError:
            continue
        parts = (r.get("message") or {}).get("content")
        if not isinstance(parts, list):
            continue
        for c in parts:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "tool_use":
                calls[c["id"]] = (c.get("name", ""), c.get("input") or {})
            elif c.get("type") == "tool_result" and c.get("tool_use_id") not in seen and r.get("timestamp"):
                seen.add(c.get("tool_use_id"))
                name, given = calls.get(c.get("tool_use_id"), ("?", {}))
                at = datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).astimezone()
                asked = given.get("command") or given.get("text") or json.dumps(given, ensure_ascii=False)
                out = text_of(c.get("content"))
                cut = f"\n... ({len(out) - a.max} more characters)" if len(out) > a.max else ""
                failed = " FAILED" if c.get("is_error") else ""
                days[f"{at:%Y-%m-%d}"].append(f"===== [{at:%H:%M:%S}] {name}{failed}: {given.get('description', '')}\n{str(asked)[:a.max]}\n----- printed\n{out[:a.max]}{cut}\n")
a.to.mkdir(parents=True, exist_ok=True)
for day, blocks in sorted(days.items()):
    if day >= a.since:
        (a.to / f"{day}.txt").write_text("\n".join(blocks), encoding="utf-8")
        print(day, len(blocks), "commands")
