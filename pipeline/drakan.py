#!/usr/bin/env python3
"""Build and export by hand with one short command. Python 3 standard library only; works on Windows, Linux and macOS.

    python pipeline/drakan.py export            all 13 levels -> pipeline/dist/export_v9 (+ check)
    python pipeline/drakan.py export --level ruined_village --level mines --version 9 --zip
    python pipeline/drakan.py check             validate the newest bundle in pipeline/dist
    python pipeline/drakan.py pack --no-audio   one zip without sounds (fits a 100 MB upload)
    python pipeline/drakan.py engine            npm install (first time only) + tsc + vite build
    python pipeline/drakan.py serve             run the engine on http://127.0.0.1:5191 with the newest bundle
    python pipeline/drakan.py all               export + check + engine build

The game disc image is found in this order: --mdx, the environment variable DRAKAN_MDX, then Drakan/DRAKAN.mdx in the
project. Every path must lie inside the project folder (pipeline/SAFEGUARDS.md): anything else is refused.
Nothing is ever deleted here: the exporter only empties a folder that holds nothing but its own earlier export, and
zips never replace an existing file. Run `python pipeline/drakan.py <command> --help` for all options.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # the project folder
PIPELINE = ROOT / "pipeline"
DIST = PIPELINE / "dist"
WORK = PIPELINE / "tmp" / "game"  # unpacked game files, reused between exports
DEFAULT_VERSION = 9


def inside(path, what):
    """-> the absolute path, or stop: every file this tool reads or writes stays inside the project."""
    p = Path(path)
    p = (p if p.is_absolute() else Path.cwd() / p).resolve()
    if p != ROOT and ROOT not in p.parents:
        sys.exit("refused: %s %s is outside the project folder %s (pipeline/SAFEGUARDS.md)" % (what, p, ROOT))
    return p


def run(cmd, **kw):
    print(">", " ".join(str(c) for c in cmd), flush=True)
    return subprocess.call([str(c) for c in cmd], cwd=ROOT, **kw)


def find_mdx(given):
    for candidate, source in ((given, "--mdx"), (os.environ.get("DRAKAN_MDX"), "DRAKAN_MDX"), (ROOT / "Drakan" / "DRAKAN.mdx", None)):
        if not candidate:
            continue
        p = inside(candidate, "the game disc image (%s)" % (source or "default"))
        if p.is_file():
            return p
        if source:
            sys.exit("not found: %s (from %s)" % (p, source))
    sys.exit("no game disc image: put DRAKAN.mdx at Drakan/DRAKAN.mdx, or pass --mdx, or set DRAKAN_MDX")


def newest_bundle():
    """The pipeline/dist/export_v<N> folder with the highest N (and then the newest), or None."""
    found = [p for p in DIST.glob("export_v*") if p.is_dir() and (p / "manifest.json").is_file()]
    key = lambda p: (int(m.group(1)) if (m := re.search(r"export_v(\d+)", p.name)) else -1, p.stat().st_mtime)
    return max(found, key=key) if found else None


def bundle_arg(value):
    if value:
        return inside(value, "the bundle")
    b = newest_bundle()
    if not b:
        sys.exit("no bundle in pipeline/dist yet: run `python pipeline/drakan.py export` first")
    return b


def free_zip(path):
    """Zips are never overwritten: -> the path if it is free, else stop."""
    if path.exists():
        sys.exit("refused: %s already exists. Pick another --zip-out name or remove the old file yourself." % path)
    return path


# -- commands ---------------------------------------------------------------------------------------------------------

def cmd_export(a):
    mdx = find_mdx(a.mdx)
    out = inside(a.out or DIST / ("export_v%d" % a.version), "--out")
    # The exporter never overwrites a report, and nothing is deleted here: take the first free name.
    report, n = out.with_name(out.name + "_report.json"), 2
    while report.exists():
        report, n = out.with_name("%s_report_%d.json" % (out.name, n)), n + 1
    cmd = [sys.executable, PIPELINE / "exporter" / "export_level.py", "--mdx", mdx, "--work-dir", inside(a.work_dir, "--work-dir"),
           "--out-dir", out, "--export-version", a.version, "--report", report]
    for level in a.level or []:
        cmd += ["--level", level.replace("_", " ")]
    if not a.level:
        cmd.append("--all")
    code = run(cmd)
    if code:
        return code
    print("\nexported to", out.relative_to(ROOT))
    if a.zip:
        return cmd_pack(argparse.Namespace(bundle=str(out), zip_out=None, no_audio=False))
    return cmd_check(argparse.Namespace(bundle=str(out)))


def cmd_check(a):
    bundle = bundle_arg(a.bundle)
    return run([sys.executable, PIPELINE / "validator" / "validate_bundle.py", "--bundle", bundle])


def cmd_pack(a):
    bundle = bundle_arg(a.bundle)
    name = bundle.name + ("_no_audio" if a.no_audio else "") + ".zip"
    target = free_zip(inside(a.zip_out or DIST / name, "--zip-out"))
    if a.no_audio:
        return run([sys.executable, PIPELINE / "exporter" / "pack_bundle.py", "--bundle", bundle, "--zip-out", target, "--no-audio"])
    # the validator packs only a valid bundle
    return run([sys.executable, PIPELINE / "validator" / "validate_bundle.py", "--bundle", bundle, "--zip-out", target])


def npm():
    exe = shutil.which("npm.cmd" if os.name == "nt" else "npm") or shutil.which("npm")
    if not exe:
        sys.exit("npm not found: install Node.js 18 or newer (https://nodejs.org), then run this again")
    return exe


def cmd_engine(a):
    engine = ROOT / "engine"
    if not (engine / "node_modules").is_dir():
        print("first build: installing the engine's packages into engine/node_modules (downloads from npm)")
        code = run([npm(), "--prefix", engine, "ci"])
        if code:
            return code
    return run([npm(), "--prefix", engine, "run", "build"])


def cmd_serve(a):
    bundle = bundle_arg(a.bundle)
    engine = ROOT / "engine"
    if not (engine / "node_modules").is_dir():
        sys.exit("run `python pipeline/drakan.py engine` once first (installs the engine's packages)")
    vite = engine / "node_modules" / ".bin" / ("vite.cmd" if os.name == "nt" else "vite")
    env = dict(os.environ, DRAKAN_EXPORT_DIR=str(bundle), DRAKAN_PORT=str(a.port))
    url = "http://127.0.0.1:%d/?level=%s%s" % (a.port, a.level, "&cheats" if a.cheats else "")
    print("serving %s\nopen %s   (Ctrl+C stops)" % (bundle.relative_to(ROOT), url))
    return run([vite, "--config", PIPELINE / "tools" / "serve.config.mjs"], env=env)


def cmd_all(a):
    for step in (lambda: cmd_export(a), lambda: cmd_engine(a)):
        code = step()
        if code:
            return code
    print("\nall done. Try it: python pipeline/drakan.py serve")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)

    def export_options(p):
        p.add_argument("--level", action="append", help="level id, e.g. ruined_village (repeatable); default: all 13")
        p.add_argument("--version", type=int, default=DEFAULT_VERSION, help="exportVersion (default %d)" % DEFAULT_VERSION)
        p.add_argument("--out", help="bundle folder (default pipeline/dist/export_v<version>)")
        p.add_argument("--mdx", help="game disc image (default: DRAKAN_MDX, then Drakan/DRAKAN.mdx)")
        p.add_argument("--work-dir", default=str(WORK), help="cache for unpacked game files (default pipeline/tmp/game)")
        p.add_argument("--zip", action="store_true", help="also pack a checked zip next to the bundle")

    p = sub.add_parser("export", help="export levels into a bundle folder, then check it")
    export_options(p)
    p.set_defaults(func=cmd_export)
    p = sub.add_parser("check", help="validate a bundle (default: the newest in pipeline/dist)")
    p.add_argument("--bundle")
    p.set_defaults(func=cmd_check)
    p = sub.add_parser("pack", help="pack a checked bundle into a new zip")
    p.add_argument("--bundle")
    p.add_argument("--zip-out", help="default pipeline/dist/<bundle>[_no_audio].zip")
    p.add_argument("--no-audio", action="store_true", help="leave out sounds and music (smaller)")
    p.set_defaults(func=cmd_pack)
    p = sub.add_parser("engine", help="build the engine (tsc + vite); installs packages the first time")
    p.set_defaults(func=cmd_engine)
    p = sub.add_parser("serve", help="run the engine locally with a bundle")
    p.add_argument("--bundle")
    p.add_argument("--port", type=int, default=5191)
    p.add_argument("--level", default="ruined_village", help="level in the printed link")
    p.add_argument("--cheats", action="store_true", help="add &cheats to the printed link")
    p.set_defaults(func=cmd_serve)
    p = sub.add_parser("all", help="export + check + engine build")
    export_options(p)
    p.set_defaults(func=cmd_all)

    a = ap.parse_args()
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main() or 0)
