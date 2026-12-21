#!/usr/bin/env python3
"""Build and export by hand with one short command. Python 3 standard library only; works on Windows, Linux and macOS.

    python pipeline/drakan.py export            all 13 levels -> pipeline/dist/export_v9 (+ check)
    python pipeline/drakan.py export --level ruined_village --level mines --export-version 9 --zip
    python pipeline/drakan.py check             validate the newest bundle in pipeline/dist
    python pipeline/drakan.py pack --no-audio   one zip without sounds (fits a 100 MB upload)
    python pipeline/drakan.py engine            npm install (first time only) + tsc + vite build
    python pipeline/drakan.py serve             run the engine on http://127.0.0.1:5191 with the newest bundle
    python pipeline/drakan.py all               export + check + engine build
    python pipeline/drakan.py release           ready-to-play game for PC and Android -> pipeline/dist/drakan_remake_v<version>/
                                                (index.html + assets/ + data/ packs, one per level, loaded on demand)
    python pipeline/drakan.py release --single-page   the older form: the whole game in one big .html page
    python pipeline/drakan.py release --game-version 0.2.0 --no-export   the same, named as another version

The game disc image is found in this order: --mdx, the environment variable DRAKAN_MDX, then Drakan/DRAKAN.mdx in the
project. Every path must lie inside the project folder (pipeline/SAFEGUARDS.md): anything else is refused.
Nothing is ever deleted here: the exporter only empties a folder that holds nothing but its own earlier export, and
zips never replace an existing file. Run `python pipeline/drakan.py <command> --help` for all options.
"""
import argparse
import json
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
# Story order; the first level is the one the game starts with.
LEVELS = ["ruined_village", "ruined_village_book", "wartok_canyons", "mines", "grotto", "islands", "islands_night",
          "alwarren", "riftworld", "rift_crystal", "volcano", "succubus_lair", "intro"]


def inside(path, what):
    """-> the absolute path, or stop: every file this tool reads or writes stays inside the project."""
    p = Path(path)
    p = (p if p.is_absolute() else Path.cwd() / p).resolve()
    if p != ROOT and ROOT not in p.parents:
        sys.exit("refused: %s %s is outside the project folder %s (pipeline/SAFEGUARDS.md)" % (what, p, ROOT))
    return p


def run(cmd, cwd_dir=ROOT, **kw):
    print(">", " ".join(str(c) for c in cmd), flush=True)
    return subprocess.call([str(c) for c in cmd], cwd=cwd_dir, **kw)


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
    out = inside(a.out or DIST / ("export_v%d" % a.export_version), "--out")
    # The exporter never overwrites a report, and nothing is deleted here: take the first free name.
    report, n = out.with_name(out.name + "_report.json"), 2
    while report.exists():
        report, n = out.with_name("%s_report_%d.json" % (out.name, n)), n + 1
    cmd = [sys.executable, PIPELINE / "exporter" / "export_level.py", "--mdx", mdx, "--work-dir", inside(a.work_dir, "--work-dir"),
           "--out-dir", out, "--export-version", a.export_version, "--report", report]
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


VERSION_RE = r"\d+\.\d+\.\d+(-[0-9a-z.-]+)?"


def engine_version():
    """The game's version as the engine shows it (engine/package.json), e.g. 0.1.0-pre-alpha."""
    v = json.loads((ROOT / "engine" / "package.json").read_text(encoding="utf-8"))["version"]
    if not re.fullmatch(VERSION_RE, v):
        sys.exit("engine/package.json has an unexpected version: %r" % v)
    return v


def release_version(wanted):
    """--game-version: "current" -> engine/package.json; otherwise the chosen version (a leading v is dropped)."""
    current = engine_version()
    if wanted in (None, "", "current"):
        return current
    v = wanted.lower().lstrip("v")
    if not re.fullmatch(VERSION_RE, v):
        sys.exit("--game-version must look like 0.2.0 or 0.2.0-alpha (or 'current'), not %r" % wanted)
    if v != current:
        print("note: releasing as %s, but the game menu shows v%s (engine/package.json, owned by the engine side)."
              % (v, current))
    return v


def free_folder(base):
    """base, or base_b2, base_b3 ... : the first name not taken. An earlier release is never replaced."""
    path, n = base, 2
    while path.exists():
        path, n = base.with_name("%s_b%d" % (base.name, n)), n + 1
    return path


README_PAGE = """DRAKAN REMAKE {version} (export v{export}) - PC AND ANDROID

Contains original game files. Keep it private: do not upload or share it publicly.

FILES
  {html}   the whole game in one page: PC (any modern browser) and phones
  {apk}    the same game as an Android app (Android 7.0 or newer)

PLAY ON PC (Windows, Linux, macOS)
  Open {html} with Chrome, Edge or Firefox (double-click, or drag it into the browser window).
  No internet and no installation needed. Loading takes a few seconds. Click to start; F1 lists the keys.
  If the browser refuses the file, run in this folder:  python -m http.server 8000
  and open http://127.0.0.1:8000/{html}   (Ctrl+C stops the server)

PLAY ON ANDROID
  Copy {apk} to the phone and tap it to install (allow "install unknown apps" for your Files app once).
  Turn the phone sideways and tap to play. Or open {html} in Chrome on the phone.
  The game is about {mb} MB in memory: older phones may need a moment, or may run out of memory.
  Updates install over an older Drakan Remake app and keep its saves.

LEVELS
  {levels}
  Saves stay in the browser or app that made them. Test cheats: add ?cheats to the page address.
"""


README_SITE = """DRAKAN REMAKE {version} (export v{export}) - PC AND ANDROID

Contains original game files. Keep it private: do not upload or share it publicly.

FILES
  index.html   start the game here (PC, any modern browser; also phones)
  assets/      the game engine
  data/        the game data: shared.js plus one pack per level, loaded only when that level is played
  {apk}    the same game as an Android app (Android 7.0 or newer)

PLAY ON PC (Windows, Linux, macOS)
  Keep the folder together and open index.html with Chrome, Edge or Firefox (double-click it).
  No internet, no installation and no server needed. Click to start; F1 lists the keys.
  Or serve the folder:  python -m http.server 8000   then open http://127.0.0.1:8000/   (Ctrl+C stops)

PLAY ON ANDROID
  Copy {apk} to the phone and tap it to install (allow "install unknown apps" for your Files app once).
  Turn the phone sideways and tap to play. Updates install over an older Drakan Remake app and keep its saves.

SIZE
  Data {data_mb} MB in all; at a time the game holds the shared pack ({shared_mb} MB) and at most two levels.

LEVELS
  {levels}
  Saves stay in the browser or app that made them. Test cheats: add ?cheats to the page address.
"""


def make_site(out, levels, bundle):
    """The release folder: the built engine (engine/dist) with its page set up for file://, and the data packs."""
    dist = ROOT / "engine" / "dist"
    page = (dist / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(r'<script type="module" crossorigin src="\./(assets/[^"]+\.js)"></script>', page)
    if len(scripts) != 1:
        sys.exit("engine/dist/index.html: expected one module script, found %d" % len(scripts))
    js = (dist / scripts[0]).read_text(encoding="utf-8")
    if re.search(r"import\.meta|^\s*(import|export)\s", js, re.M):
        sys.exit("the built engine uses ES module syntax: it cannot run as a classic script from file://")
    (out / "assets").mkdir(parents=True)
    # Pages opened from file:// may not load module scripts or crossorigin files; classic scripts are fine.
    (out / scripts[0]).write_text('"use strict";\n' + re.sub(r"//# sourceMappingURL=.*$", "", js, flags=re.M),
                                   encoding="utf-8", newline="\n")
    for css in sorted((dist / "assets").glob("*.css")):
        shutil.copyfile(css, out / "assets" / css.name)
    page = page.replace('<script type="module" crossorigin src="./%s"></script>' % scripts[0],
                        '<script src="./data/index.js"></script>\n    <script defer src="./%s"></script>' % scripts[0])
    page = page.replace(' crossorigin href=', ' href=')
    page = page.replace('</head>', '  <link rel="icon" href="data:,">\n  </head>', 1)  # no favicon.ico request (404)
    (out / "index.html").write_text(page, encoding="utf-8", newline="\n")
    cmd = [sys.executable, PIPELINE / "android" / "make_packs.py", "--bundle", bundle, "--out-dir", out / "data"]
    for level in levels:
        cmd += ["--level", level]
    return run(cmd)


def cmd_release(a):
    """Export, check, build, then one universal page + Android app + README in a new versioned folder."""
    version = release_version(a.game_version)
    levels = [l.replace(" ", "_") for l in a.level] if a.level else LEVELS
    unknown = sorted(set(levels) - set(LEVELS))
    if unknown:
        sys.exit("unknown level id: %s (known: %s)" % (", ".join(unknown), ", ".join(LEVELS)))
    node = shutil.which("node")
    if not node:
        sys.exit("node not found: install Node.js 18 or newer (https://nodejs.org), then run this again")
    if a.no_export:
        bundle = bundle_arg(a.bundle)
        if cmd_check(argparse.Namespace(bundle=str(bundle))):
            return 1
    else:
        bundle = inside(a.out or DIST / ("export_v%d" % a.export_version), "--out")
        if cmd_export(argparse.Namespace(mdx=a.mdx, out=str(bundle), export_version=a.export_version, work_dir=a.work_dir,
                                         level=None, zip=False)):
            return 1
    if cmd_engine(a):
        return 1
    export = json.loads((bundle / "manifest.json").read_text(encoding="utf-8")).get("exportVersion", 0)
    major, minor, patch = (int(x) for x in re.match(r"(\d+)\.(\d+)\.(\d+)", version).groups())
    # Android installs an update only if this does not go down: it grows with the version and the export version.
    code = a.version_code or major * 1000000 + minor * 10000 + patch * 100 + min(export, 99)
    out = free_folder(inside(a.release_dir, "--release-dir") / ("drakan_remake_v" + version))
    name = out.name
    if not a.single_page:
        return release_site(a, out, name, version, export, code, levels, bundle)
    html, apk = out / (name + ".html"), out / (name + ".apk")
    data = free_zip(PIPELINE / "tmp" / (name + "_data.zip"))  # this run's own work file, removed at the end

    print("\nrelease %s (export v%d, Android code %d): %d levels" % (version, export, code, len(levels)))
    cmd = [sys.executable, PIPELINE / "android" / "slim_bundle.py", "--bundle", bundle, "--zip-out", data]
    for level in levels:
        cmd += ["--level", level]
    if run(cmd):
        return 1
    out.mkdir(parents=True)
    if run([node, "standalone.mjs", data, html], cwd_dir=ROOT / "engine"):
        return 1
    if run([sys.executable, PIPELINE / "android" / "build_apk.py", "--html", html, "--key", inside(a.key, "--key"),
            "--out", apk, "--version-code", code, "--version-name", version]):
        return 1
    (out / "README.txt").write_text(README_PAGE.format(
        version=version, export=export, html=html.name, apk=apk.name, mb=round(html.stat().st_size / 1e6),
        levels=", ".join(levels)), encoding="utf-8", newline="\r\n")
    data.unlink()
    if a.zip:
        target = free_zip(out.with_name(name + ".zip"))  # not with_suffix: 0.1.0-pre-alpha has dots
        import zipfile
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as z:  # html and apk are already packed
            for f in sorted(out.iterdir()):
                z.write(f, "%s/%s" % (name, f.name))
        print("shareable zip:", target.relative_to(ROOT))
    print("\nready: %s\n  %s  (PC and phones)\n  %s  (Android app)\n  README.txt" % (
        out.relative_to(ROOT), html.name, apk.name))
    return 0


def release_site(a, out, name, version, export, code, levels, bundle):
    """index.html + assets/ + data/ packs (loaded per level) + Android app + README in a new versioned folder."""
    print("\nrelease %s (export v%d, Android code %d): %d levels, one data pack per level" % (version, export, code, len(levels)))
    if make_site(out, levels, bundle):
        return 1
    apk = out / (name + ".apk")
    if run([sys.executable, PIPELINE / "android" / "build_apk.py", "--site", out, "--key", inside(a.key, "--key"),
            "--out", apk, "--version-code", code, "--version-name", version]):
        return 1
    index = json.loads((out / "data" / "index.js").read_text(encoding="utf-8").split("=", 1)[1].rstrip(";\n"))
    sizes = {k: v["bytes"] * 4 / 3 / 1e6 for k, v in index["packs"].items()}  # base64 text on disk
    (out / "README.txt").write_text(README_SITE.format(
        version=version, export=export, apk=apk.name, data_mb=round(sum(sizes.values())),
        shared_mb=round(sizes["shared"]), levels=", ".join(levels)), encoding="utf-8", newline="\r\n")
    if a.zip:
        target = free_zip(out.with_name(name + ".zip"))  # not with_suffix: 0.1.0-pre-alpha has dots
        import zipfile
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(out.rglob("*")):
                if f.is_file():
                    z.write(f, "%s/%s" % (name, f.relative_to(out).as_posix()),
                            zipfile.ZIP_STORED if f.suffix == ".apk" else zipfile.ZIP_DEFLATED)
        print("shareable zip:", target.relative_to(ROOT))
    print("\nready: %s\n  index.html  (PC and phones: double-click)\n  %s  (Android app)\n  README.txt" % (
        out.relative_to(ROOT), apk.name))
    return 0


def cmd_all(a):
    for step in (lambda: cmd_export(a), lambda: cmd_engine(a)):
        code = step()
        if code:
            return code
    print("\nall done. Try it: python pipeline/drakan.py serve")
    return 0


def main():
    # allow_abbrev=False: a mistyped or old option is refused instead of matching a longer one (--version -> --version-code)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    sub = ap.add_subparsers(dest="command", required=True)
    add = sub.add_parser
    sub.add_parser = lambda *x, **k: add(*x, allow_abbrev=False, **k)

    def export_options(p):
        p.add_argument("--level", action="append", help="level id, e.g. ruined_village (repeatable); default: all 13")
        p.add_argument("--export-version", type=int, default=DEFAULT_VERSION,
                       help="exportVersion of the bundle (default %d)" % DEFAULT_VERSION)
        p.add_argument("--out", help="bundle folder (default pipeline/dist/export_v<version>)")
        p.add_argument("--mdx", help="game disc image (default: DRAKAN_MDX, then Drakan/DRAKAN.mdx)")
        p.add_argument("--work-dir", default=str(WORK), help="cache for unpacked game files (default pipeline/tmp/game)")
        p.add_argument("--zip", action="store_true", help="also pack a zip (export: the checked bundle; release: the release folder, for sharing)")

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
    p = sub.add_parser("release", help="ready-to-play game for PC and Android in pipeline/dist/drakan_remake_v<version>/")
    export_options(p)
    p.add_argument("--game-version", default="current",
                   help="game version of the release: 'current' (default, from engine/package.json) or e.g. 0.2.0")
    p.add_argument("--no-export", action="store_true", help="reuse an existing bundle (--bundle, default the newest)")
    p.add_argument("--single-page", action="store_true", help="the older form: one big .html page with all data inside")
    p.add_argument("--bundle", help="with --no-export: the bundle to use")
    p.add_argument("--release-dir", default=str(DIST), help="where the release folder goes (default pipeline/dist)")
    p.add_argument("--key", default=str(PIPELINE / "tmp" / "apk_signing_key.json"),
                   help="Android signing key, made on first use; keep it private and reuse it")
    p.add_argument("--version-code", type=int, help="Android version code (default from the version + export)")
    p.set_defaults(func=cmd_release)
    p = sub.add_parser("all", help="export + check + engine build")
    export_options(p)
    p.set_defaults(func=cmd_all)

    a = ap.parse_args()
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main() or 0)
