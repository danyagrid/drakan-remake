"""Move old builds or exports to another drive without losing anything (pipeline/SAFEGUARDS.md, section 2).

    python pipeline/tools/archive_folders.py --to <new folder on the other drive> --folder pipeline/dist/export_v9 [--folder ...]

Each folder is copied, then every file of the copy is read back and compared with its original (SHA-256). Only when all are
the same is the original removed; otherwise it stays and the run stops. Nothing at the target is overwritten: a folder that is
already there is refused. A list with the checksums is written next to each copy (<name>.sha256.txt). Links are refused.
Only folders below pipeline/dist/ or pipeline/tmp/ can be moved, and only with the owner's consent for the target drive.
"""
import argparse
import hashlib
import os
import shutil
import stat
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for part in iter(lambda: f.read(1 << 20), b""):
            h.update(part)
    return h.hexdigest()


def is_link(path):
    st = os.lstat(path)
    return stat.S_ISLNK(st.st_mode) or bool(getattr(st, "st_file_attributes", 0) & 0x400)  # 0x400: link or junction


def listing(folder):
    files, dirs = [], []
    for base, names, leaves in os.walk(folder):
        for n in names + leaves:
            if is_link(Path(base) / n):
                sys.exit("refused: %s is a link" % (Path(base) / n))
        dirs += [(Path(base) / n).relative_to(folder) for n in names]
        files += [(Path(base) / n).relative_to(folder) for n in leaves]
    return sorted(files), sorted(dirs)


def move(folder, target):
    new = target / folder.name
    note = target / (folder.name + ".sha256.txt")
    if new.exists() or note.exists():
        sys.exit("refused: %s is already there" % new)
    files, dirs = listing(folder)
    size = sum((folder / f).stat().st_size for f in files)
    if shutil.disk_usage(target).free < size + (1 << 30):
        sys.exit("refused: not enough room on the target for %s" % folder.name)
    new.mkdir()
    for d in dirs:
        (new / d).mkdir(parents=True, exist_ok=True)
    sums = {}
    for f in files:
        shutil.copy2(folder / f, new / f)
    for f in files:
        sums[f] = digest(folder / f)
        if digest(new / f) != sums[f]:
            sys.exit("STOPPED: the copy of %s differs; the original stays" % (folder / f))
    if listing(new) != (files, dirs) or listing(folder) != (files, dirs):
        sys.exit("STOPPED: the lists of files differ for %s; the original stays" % folder.name)
    note.write_text("".join("%s  %s\n" % (sums[f], f.as_posix()) for f in files), encoding="utf-8", newline="\n")
    for f in files:  # exactly the files that were compared, then the folders that are empty now
        os.chmod(folder / f, stat.S_IWRITE)
        (folder / f).unlink()
    for d in sorted(dirs, key=lambda d: -len(d.parts)):
        (folder / d).rmdir()
    folder.rmdir()
    print("moved %s: %d files, %.0f MB, all the same" % (folder.name, len(files), size / 1e6), flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--to", required=True)
    ap.add_argument("--folder", action="append", required=True)
    a = ap.parse_args()
    target = Path(a.to)
    folders = [(ROOT / f).resolve() for f in a.folder]
    for f in folders:
        if f.parent not in (ROOT / "pipeline" / "dist", ROOT / "pipeline" / "tmp") or not f.is_dir() or is_link(f):
            sys.exit("refused: %s" % f)
    target.mkdir(parents=True, exist_ok=True)
    for f in folders:
        move(f, target)
    print("done")


if __name__ == "__main__":
    main()
