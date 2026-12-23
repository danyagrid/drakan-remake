# Tooling setup report

State: **downloaded and verified, not yet run.** Approval checkpoints 1 and 2 are open (see the end).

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
