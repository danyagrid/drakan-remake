"""Copies the test screenshots into the project's debug folder, named by date and time, for later debugging.

  python pipeline/tools/save_screenshots.py --from <folder with the browser tool's pictures>

They go to debug/screenshots/images/ (never in git, see .gitignore) and are listed in debug/screenshots/INDEX.txt (in git).
Running it again adds only new pictures. A note written behind a name in INDEX.txt is kept.
"""
import argparse, shutil, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument("--from", dest="src", required=True, type=Path)
p.add_argument("--to", type=Path, default=ROOT / "debug" / "screenshots")
a = p.parse_args()
images = a.to / "images"
images.mkdir(parents=True, exist_ok=True)
index = a.to / "INDEX.txt"
notes = {}
if index.exists():
    for line in index.read_text(encoding="utf-8").splitlines():
        name, _, note = line.partition(" | ")
        if name.endswith((".jpg", ".jpeg", ".png")):
            notes[name] = note
new = 0
for f in sorted(a.src.iterdir(), key=lambda f: f.stat().st_mtime):
    if f.suffix.lower() not in (".jpg", ".jpeg", ".png"):
        continue
    stamp = time.strftime("%Y-%m-%d_%H-%M-%S", time.localtime(f.stat().st_mtime))
    name = f"{stamp}_{f.stem.rsplit('-', 1)[-1].lower()}{f.suffix.lower()}"
    if not (images / name).exists():
        shutil.copy2(f, images / name)
        new += 1
    notes.setdefault(name, "")
head = ("Test screenshots, by date and time. The pictures are in images/ next to this file and stay on the owner's PC;\n"
        "the PROCESS.txt of the task from the same day tells what was tested then.\n\n")
index.write_text(head + "".join(f"{n} | {t}\n" for n, t in sorted(notes.items())), encoding="utf-8", newline="\n")
print(f"{new} new, {len(notes)} in all -> {images.relative_to(ROOT) if images.is_relative_to(ROOT) else images}")
