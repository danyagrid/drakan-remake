"""Writes the assistant's own messages of a session, with date and time, into the debug folder (for later debugging).

  python pipeline/tools/save_messages.py --from <session transcript .jsonl> [--since 2026-12-24]

One text file per day: debug/messages/<day>.txt. Only the assistant's texts are taken: no user messages, no tool output.
Paths of the user's home folder, e-mail addresses and session ids are left out, because these files go to git.
The times match the names in debug/screenshots/INDEX.txt.
"""
import argparse, json, re
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument("--from", dest="src", required=True, type=Path)
p.add_argument("--to", type=Path, default=ROOT / "debug" / "messages")
p.add_argument("--since", default="", help="first day to write, YYYY-MM-DD")
a = p.parse_args()


def clean(t: str) -> str:
    t = re.sub(r"(?i)[a-z]:[\\/]+users[\\/]+[^\\/\s\"'`)]+", "<home>", t)
    t = re.sub(r"(?i)/(?:c/users|home|users)/[^/\s\"'`)]+", "<home>", t)
    t = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "<e-mail>", t)
    t = re.sub(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", "<id>", t)
    return re.sub(re.escape(Path.home().name), "<user>", t, flags=re.I).strip()


days, seen = defaultdict(list), set()
with a.src.open(encoding="utf-8") as f:
    for line in f:
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("type") != "assistant" or r.get("isSidechain") or r.get("uuid") in seen:
            continue
        seen.add(r.get("uuid"))
        parts = (r.get("message") or {}).get("content") or []
        text = "\n".join(c["text"] for c in parts if isinstance(c, dict) and c.get("type") == "text" and c.get("text", "").strip())
        if text and r.get("timestamp"):
            at = datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).astimezone()
            days[f"{at:%Y-%m-%d}"].append(f"[{at:%H:%M:%S}] {clean(text)}\n")
a.to.mkdir(parents=True, exist_ok=True)
for day, texts in sorted(days.items()):
    if day >= a.since:
        (a.to / f"{day}.txt").write_text(f"Assistant messages of {day}, in order.\n\n" + "\n".join(texts), encoding="utf-8", newline="\n")
        print(day, len(texts))
