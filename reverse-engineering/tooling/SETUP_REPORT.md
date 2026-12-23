# Tooling setup report

State (23 Dec 2026): **checkpoints 1-3 approved by the owner** ("download and use local python"; local Java allowed;
"all dependencies should be local"). Tools run through the launcher; redirection verified (below).

## Environment (detected inside the project only)
- Windows 11 Pro 64-bit, x86-64, 20 logical CPUs, 31.8 GB RAM, about 130 GB free on the project drive.
- No Ghidra, JDK, Retrokit or project-local Python existed in the project before. No `.mcp.json` existed.
- A system-wide Python 3.15.3 exists. It has been the project pipeline's interpreter all along. In this mission it ran
  only my own read-only scripts (release metadata, hashing, safe unzip, inventory). It will **not** run Retrokit.

## Downloads (each in its own folder under `pipeline/tmp/downloads/`, data only)
| Item | Version | Source (official) | SHA-256 (verified against) |
|---|---|---|---|
| Ghidra | 12.2 (`ghidra_12.2_PUBLIC_20261016.zip`) | github.com/NationalSecurityAgency/ghidra releases | `2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67` (GitHub release digest) |
| JDK | Temurin 21.0.13.1+2, Windows x64 zip | github.com/adoptium/temurin21-binaries releases | `bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2` (published .sha256.txt) |
| Python (portable) | 3.15.3 embeddable amd64 zip | python.org/ftp | `7a81e95e5d28752c0a22b3eb6511738ce22749c78d58785bcd41678477b1be50` (python.org release API) |
| capstone | 5.0.9 `py3-none-win_amd64` wheel | PyPI | `732cedbbb56d42e723f14d7af6387f1454194a820b4b96b56d1e53f865ef85d0` (PyPI digest) |
| Retrokit | v0.2.1 source (tag archive) | github.com/nautilusbits/retrokit | `18eeb3f0ba172691e05b1a2b13d53aa30d877f03bf6607f2b02c925128a7c01e` (no published checksum; recorded) |

Unpacked (unpacking only, entries checked for path escapes) to `pipeline/tmp/tools/ghidra/ghidra_12.2_PUBLIC/`,
`pipeline/tmp/tools/jdk/jdk-21.0.13.1+2/`, `pipeline/tmp/tools/python/` and
`pipeline/tmp/downloads/retrokit-src/retrokit-0.2.1/`.

## Retrokit inspection (nothing run)
- Repository: Apache-2.0, personal account, created 13 Oct 2026, 58 stars, 5 forks, releases v0.1.0-v0.2.1.
  **Young and lightly adopted**: reviewed by reading the code paths below, not trusted by reputation.
- Build: `pyproject.toml` with setuptools; **no `setup.py`/`setup.cfg`, no install hooks**. Pure Python, so it can run from
  the inspected folder on the import path with **no build or install step**.
- Dependencies: `capstone>=5` (only), optional `Pillow` (not needed). capstone is a widely used disassembler library
  (capstone-engine.org) with a binary wheel for 64-bit Windows.
- Entry point: `retrokit = retrokit.cli:main`. MCP server: `retrokit/mcp_server.py`, stdio JSON-RPC, no third-party
  packages; read tools read the workspace export, writes only to the workspace `notes/`; `reexport` needs `confirm=true`.
- Network: none (one URL appears only in a doctor message).
- Processes: Ghidra `analyzeHeadless.bat`, `java -version`, its own helper scripts with the same interpreter; `ffmpeg`,
  Watcom `wlib`/`wlink` only in media/signature commands we do not use.
- Home and temp: `~/.retrokit/cache` and `~/.retrokit/sigs` (expanduser), Python `tempfile`. Both redirected by the launcher.
- Deletes: only `*.log` in the workspace `logs/` and `*.lock*` in its own Ghidra project; `install-loader` replaces
  `Ghidra/Extensions/<loader>` and rewrites `x86.ldefs` in the Ghidra copy. That command is only for DOS LE/LX and is
  blocked by the guard.
- **Default output is next to the game executable** (`<exe dir>/<exe>_analysis`). The guard refuses `analyze` without
  `-o` inside `pipeline/tmp/`.

## Launcher (written, not run): `pipeline/tmp/tools/run_retrokit.cmd` + `rk_guard.py`
For its own process only it sets: `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME`,
`XDG_DATA_HOME` to `pipeline/tmp/home/...`; `TMP`, `TEMP`, `TMPDIR` to `pipeline/tmp/temp`; `PIP_CACHE_DIR`;
`JAVA_HOME` (project JDK); `GHIDRA_INSTALL_DIR` (project Ghidra); `JAVA_TOOL_OPTIONS` with `-Duser.home`,
`-Djava.io.tmpdir`, `-Dapplication.settingsdir`, `-Dapplication.cachedir`, `-Dapplication.tempdir` (option names
confirmed in Ghidra 12.2 `support/launch.properties`) and `-XX:-UsePerfData`; `PYTHONPATH`,
`PYTHONDONTWRITEBYTECODE=1`; a `PATH` of the JDK plus the Windows system folder. It runs the portable Python with `-B`.
Ghidra's `launch.bat` sets `user.home` from `USERPROFILE`, which points to the sandbox.

The portable Python ignores `PYTHONPATH` (its `python315._pth` fixes the import path), so two lines must be added
to `pipeline/tmp/tools/python/python315._pth`: `..\..\pylib` and `..\..\downloads\retrokit-src\retrokit-0.2.1`.

## Planned commands after approval
1. Put capstone in `pipeline/tmp/pylib`: **option A (recommended)** unzip the PyPI-verified wheel (no code runs);
   option B the mission's `python -m pip install --target pipeline/tmp/pylib --no-cache-dir --only-binary=:all: capstone==5.0.9`,
   which needs the system Python (the portable one has no pip).
2. Edit `python315._pth` (two lines above).
3. `pipeline\tmp\tools\run_retrokit.cmd --help` and `run_retrokit.cmd doctor` (first execution).
4. Verify redirection: new files only under `pipeline/tmp/home`, `pipeline/tmp/temp`; list
   `%APPDATA%\ghidra`, `%LOCALAPPDATA%\ghidra`, `%USERPROFILE%\.retrokit` (existence check only) before and after.
5. `run_retrokit.cmd info <binary>` for the 2 retail and 3 key AiO/editor binaries, then
   `run_retrokit.cmd analyze pipeline/tmp/game/dragon.rfl -o pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis`
   and the same for `drakan.exe` (`drakan_exe_retail_analysis`); later the AiO and editor builds in their own workspaces.

## Known limits of the redirection check
- Java's preferences API on Windows writes to the registry (`HKCU\Software\JavaSoft\Prefs`), not to files. Headless
  Ghidra is not expected to use it, but it can't be ruled out by reading. In this app, reading HKCU back may show a
  private copy, so a registry check from here is not conclusive.
- Windows itself may record program starts (Prefetch and similar). That is outside any tool's control.

## Results so far
- Successful: downloads, checksum verification, unpacking, inspection, launcher written, binary inventory (own code).
- Not yet run: every downloaded tool (checkpoints 1 and 2), `retrokit doctor`, workspaces, MCP (checkpoint 3).

## After the analyses (23 Dec 2026)
- `dragon.rfl` and `drakan.exe` analysed (counts in `retrokit/analysis_status.md`).
- Redirection rechecked afterwards, same existence checks: none of the user-folder locations exist, the user pip cache
  is unchanged, no ghidra / retrokit / hsperfdata / capstone entries in the system temp folder, no workspace next to
  the game files. Ghidra's cache (`fscache2`, `packed-db-cache`) and Retrokit's cache are in `pipeline/tmp/home/`.
- `.mcp.json` written by hand; both servers tested (see `MCP_STATUS.md`).

## After approval (23 Dec 2026)
- **Java**: Ghidra 12.2 requires Java 25 (`Ghidra/application.properties`: `application.java.min=25`), not 21 as the
  mission assumed. Downloaded Temurin **25.0.5.1+2** Windows x64 zip from github.com/adoptium/temurin25-binaries,
  SHA-256 `849d380ab0a64d9098e7d3a2de28beb73841c3b255c8284f019ccd8748c5eb5b` (matches the published .sha256.txt),
  unpacked to `pipeline/tmp/tools/jdk25/jdk-25.0.5.1+2/`; the launcher uses it. JDK 21 stays unused in `pipeline/tmp/tools/jdk/`.
- **pip for the local Python**: the portable Python has no pip, so the official wheel `pip-26.3.1-py3-none-any.whl`
  (PyPI, SHA-256 `5a08f47025d7d2502ca1434017098ba9ad26ab253cbfde8065aa4accc0d22afb`) was run directly by the local
  Python: `install --target pipeline/tmp/pylib --no-cache-dir --only-binary=:all: capstone==5.0.9`, with TMP, TEMP,
  home, AppData and the pip cache pointed into `pipeline/tmp/`. `pipeline/tmp/pylib` already held capstone 5.0.9 from
  earlier project work; pip kept it. All 64 files match its RECORD hashes. (capstone reports "5.0.7": its C library's
  own version constants; the package is 5.0.9.)
- **Path file**: `python315._pth` gained `..\..\pylib` and `..\..\downloads\retrokit-src\retrokit-0.2.1`
  (original kept as `pipeline/tmp/re/python315._pth.orig`).
- **Downloads used curl from Git for Windows** (`/ucrt64/bin/curl`). From now on: Windows' own `System32\curl.exe`
  (Safeguards section 6).
- **`retrokit --help`**: lists doctor, install-loader, info, analyze, reexport, names, show, tables, entries, modules,
  classes, libs, sigs, mcp, convert, strings, match, rnc, flic, le (matches the docs).
- **`retrokit doctor`**: ok Python 3.15.3, capstone, Ghidra 12.2 (project copy), Java 25, JDK tools, 17 Ghidra scripts.
  FAIL LE/LX loader and Watcom cspecs (DOS only, not needed for these PE files; `install-loader` stays blocked).
  warn ffmpeg and Pillow (not needed).
- **Redirection check** after pip, `--help`, both `doctor` runs and `info`: of the tool locations in user folders
  (`AppData\Roaming\ghidra`, `AppData\Local\ghidra`, `.ghidra`, `.retrokit`, `AppData\Roaming\Python`, `.java`,
  `.capstone`) none exists, as before; the existing user pip cache is untouched (last written the day before); no
  ghidra / retrokit / hsperfdata entries in the system temp folder. The sandbox folders `pipeline/tmp/home/...` and
  `pipeline/tmp/temp` were created. Rechecked after the Ghidra analyses (see below).
- **`retrokit info`**: `drakan.exe` and `dragon.rfl` are PE i386, VC++ 6.0 by the Rich header; libraries found in the
  engine: DirectX and **zlib 1.0.2**.

## Second machine and tracked launcher (23 Dec 2026, later)
The first launcher, its guard and the small helper scripts lived only in git-ignored `pipeline/tmp/`, so a fresh copy
of the repository had none of them. Replaced by tracked scripts:
- `pipeline/tools/re/rk.py`: starts Retrokit with home, AppData, temp, Java and Ghidra settings inside `pipeline/tmp/`;
  refuses `install-loader`, and `analyze` without `-o` inside `pipeline/tmp/`.
- `pipeline/tools/re/mcp_call.py`: asks a Retrokit MCP server from the command line (replaces `mcp_probe.py`).
- `pipeline/tools/re/model_bounds.py`: decodes the collision bounds in the model archives.

Rebuild from nothing (all into `pipeline/tmp/`; checksums in the tables above):
1. Ghidra 12.2 -> `tools/ghidra/ghidra_12.2_PUBLIC/`; Temurin JDK 25.0.5.1+2 -> `tools/jdk25/jdk-25.0.5.1+2/`; Retrokit
   0.2.1 source -> `downloads/retrokit-src/retrokit-0.2.1/`. All three matched the recorded SHA-256 again.
2. `python -m venv pipeline/tmp/tools/rkenv`, capstone 5.0.9 into it, and a `retrokit-src.pth` file in its
   `site-packages` with the path of the Retrokit source folder. (System Python 3.14.11 here; the first machine used
   a portable 3.15.3. Both work.)
3. `pipeline/tmp/tools/rkenv/Scripts/python.exe pipeline/tools/re/rk.py doctor`. The LE/LX loader and Watcom lines fail:
   DOS only, not needed.
4. Retail files: `python pipeline/exporter/cab_extract.py --mdx Drakan/DRAKAN.mdx --work-dir pipeline/tmp/game`. The two
   analysed binaries were also copied to `pipeline/tmp/re-bin/retail/`; both match `inventory/hashes.sha256`.
5. Analyses: see `retrokit/analysis_status.md`.
Machine: a virtual machine with 16 logical CPUs, 17 GB RAM and no graphics card.
