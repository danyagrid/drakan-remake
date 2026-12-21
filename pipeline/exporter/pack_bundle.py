"""Pack an exported bundle folder into one zip, optionally without sounds (for size limits, e.g. a 100 MB upload).

    python pipeline/exporter/pack_bundle.py --bundle pipeline/tmp/v8all --zip-out pipeline/dist/export_v8_no_audio.zip --no-audio

--no-audio leaves out every .wav/.ogg (sounds and music). The JSON files still name them; the manifest gets
fallbacks.audio = "omitted" and lists only the files that are in the zip, so engines play nothing instead of
failing (contract: missing audio must not crash). The bundle folder itself is only read, never changed.
"""
import argparse
import json
import os
import zipfile

AUDIO = (".wav", ".ogg")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--bundle", required=True, help="exported bundle folder (has manifest.json)")
    ap.add_argument("--zip-out", required=True, help="new .zip file; an existing file or folder is never replaced")
    ap.add_argument("--no-audio", action="store_true", help="leave out all sounds and music")
    args = ap.parse_args()
    if not args.zip_out.lower().endswith(".zip") or os.path.exists(args.zip_out):
        raise SystemExit("--zip-out must be a new .zip file; an existing file or folder is never replaced")
    with open(os.path.join(args.bundle, "manifest.json"), encoding="ascii") as f:
        manifest = json.load(f)
    files = [rel for rel in manifest["files"] if rel != "manifest.json"]
    if args.no_audio:
        files = [rel for rel in files if not rel.endswith(AUDIO)]
        manifest["fallbacks"]["audio"] = "omitted"
    manifest["files"] = files + ["manifest.json"] if "manifest.json" in manifest["files"] else files
    with zipfile.ZipFile(args.zip_out, "x", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr("manifest.json", json.dumps(manifest, indent=1) + "\n")
        for rel in files:
            z.write(os.path.join(args.bundle, *rel.split("/")), rel)
    with zipfile.ZipFile(args.zip_out) as z:
        assert z.testzip() is None
    print("%s: %d files, %.2f MB" % (args.zip_out, len(files) + 1, os.path.getsize(args.zip_out) / 1e6))


if __name__ == "__main__":
    main()
