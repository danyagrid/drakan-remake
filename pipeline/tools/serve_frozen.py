"""Serve a FROZEN engine build plus an exported bundle (testing guide 19mm): long test runs keep running while the
live dev server reloads on every engine edit. Python 3 standard library only.

Build the frozen copy (dev hooks on, so the test scripts find window.__engine), from the project folder:
    cd engine && NODE_ENV=development ./node_modules/.bin/vite build --mode development --outDir ../pipeline/tmp/frozen_<name>
Then:
    python pipeline/tools/serve_frozen.py --build pipeline/tmp/frozen_<name> --bundle pipeline/tmp/w24 --port 5193
and open http://127.0.0.1:5193/?level=ruined_village

Both folders must lie inside the project folder (pipeline/SAFEGUARDS.md); the server only reads files, binds to
127.0.0.1, and answers 404 for anything outside the two folders.
"""
import argparse
import functools
import http.server
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def inside(p, flag):
    q = (ROOT / p).resolve() if not Path(p).is_absolute() else Path(p).resolve()
    if q != ROOT and ROOT not in q.parents:
        sys.exit("refused: %s %s is outside the project folder (pipeline/SAFEGUARDS.md)" % (flag, q))
    if not q.is_dir():
        sys.exit("no folder %s" % q)
    return q


class Handler(http.server.SimpleHTTPRequestHandler):
    bundle = None

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/export/"):
            base, rel = self.bundle, clean[len("/export/"):]
        else:
            base, rel = Path(self.directory), clean.lstrip("/")
        from urllib.parse import unquote
        target = (base / unquote(rel)).resolve()
        if target != base and base not in target.parents:
            return str(base / "__refused__")  # 404
        return str(target)

    def log_message(self, *args):
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--build", required=True, help="frozen engine build folder (inside the project)")
    ap.add_argument("--bundle", required=True, help="exported bundle served at /export/ (inside the project)")
    ap.add_argument("--port", type=int, default=5193)
    a = ap.parse_args()
    build, bundle = inside(a.build, "--build"), inside(a.bundle, "--bundle")
    if not (bundle / "manifest.json").is_file():
        sys.exit("no manifest.json in %s" % bundle)
    Handler.bundle = bundle
    Handler.extensions_map.update({".js": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary",
                                   ".wav": "audio/wav", ".mjs": "text/javascript"})
    http.server.ThreadingHTTPServer.request_queue_size = 256  # with the default of 5 it refused connections in bursts, and a level did not load
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), functools.partial(Handler, directory=str(build)))
    print("serving %s + %s at http://127.0.0.1:%d/   (Ctrl+C stops)" % (build.relative_to(ROOT), bundle.relative_to(ROOT), a.port))
    srv.serve_forever()


if __name__ == "__main__":
    main()
