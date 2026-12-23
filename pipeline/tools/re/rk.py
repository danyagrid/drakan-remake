#!/usr/bin/env python3
"""Start Retrokit (Ghidra headless + MCP server) with everything it writes kept inside pipeline/tmp/.

    pipeline/tmp/tools/rkenv/Scripts/python.exe pipeline/tools/re/rk.py doctor
    ... rk.py info pipeline/tmp/re-bin/retail/dragon.rfl
    ... rk.py analyze pipeline/tmp/re-bin/retail/dragon.rfl -o pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis
    ... rk.py mcp pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis

This file is tracked in git on purpose: the first launcher lived in pipeline/tmp/ and was lost with that folder.
Setup steps and checksums: reverse-engineering/tooling/SETUP_REPORT.md.

For the child process only, home, settings, cache and temp folders point into pipeline/tmp/. `analyze` is refused
without -o inside pipeline/tmp/ (Retrokit's default is a folder next to the game file), and `install-loader` is
refused (it changes the Ghidra copy and is only for DOS programs).
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TMP = ROOT / "pipeline" / "tmp"
TOOLS = TMP / "tools"


def one(folder, pattern):
    found = sorted(folder.glob(pattern))
    if not found:
        sys.exit("rk: nothing matches %s in %s (see SETUP_REPORT.md)" % (pattern, folder))
    return found[-1]


def guard(args):
    if args and args[0] == "install-loader":
        sys.exit("rk: refused: install-loader is only for DOS LE/LX programs")
    if args and args[0] == "analyze":
        out = None
        for i, a in enumerate(args):
            if a in ("-o", "--out") and i + 1 < len(args):
                out = args[i + 1]
            elif a.startswith("--out="):
                out = a.split("=", 1)[1]
        if out is None or TMP not in (Path.cwd() / out).resolve().parents:
            sys.exit("rk: refused: analyze needs -o <folder inside pipeline/tmp/>")


def environment():
    env = dict(os.environ)
    home = TMP / "home"
    folders = {"HOME": home, "USERPROFILE": home, "APPDATA": home / "appdata", "LOCALAPPDATA": home / "localappdata",
               "XDG_CONFIG_HOME": home / "config", "XDG_CACHE_HOME": home / "cache", "XDG_DATA_HOME": home / "data",
               "TEMP": TMP / "temp", "TMP": TMP / "temp", "TMPDIR": TMP / "temp"}
    for name, folder in folders.items():
        folder.mkdir(parents=True, exist_ok=True)
        env[name] = str(folder)
    jdk = one(TOOLS / "jdk25", "jdk-25*")
    java = {"user.home": home, "java.io.tmpdir": TMP / "temp", "application.settingsdir": home / "ghidra-settings",
            "application.cachedir": home / "ghidra-cache", "application.tempdir": TMP / "temp"}
    env.update(JAVA_HOME=str(jdk), GHIDRA_INSTALL_DIR=str(one(TOOLS / "ghidra", "ghidra_12*")),
               JAVA_TOOL_OPTIONS=" ".join('-D%s="%s"' % kv for kv in java.items()) + " -XX:-UsePerfData",
               PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1")
    env["PATH"] = str(jdk / "bin") + os.pathsep + env.get("PATH", "")
    return env


def main():
    args = sys.argv[1:]
    guard(args)
    return subprocess.call([sys.executable, "-m", "retrokit"] + args, env=environment())


if __name__ == "__main__":
    sys.exit(main())
