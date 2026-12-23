# Retrokit analysis status

**Current (23 Dec 2026, second machine):** both retail analyses made again from `pipeline/tmp/re-bin/retail/` with
`pipeline/tools/re/rk.py`: `drakan.exe` 2,365 functions, `dragon.rfl` 5,036 functions (1,293 named), 689 strings, 29,691
pointers: the same counts as before. Name proposals so far in this workspace: `notes/names_collision.csv` only (the older
proposal files were lost with the first machine's `pipeline/tmp/`; the names are in `ghidra/function_catalog.csv`).
Command, from the project root (each takes several minutes):
`pipeline/tmp/tools/rkenv/Scripts/python.exe pipeline/tools/re/rk.py analyze pipeline/tmp/re-bin/retail/dragon.rfl -o pipeline/tmp/reverse-engineering/retrokit/dragon_rfl_retail_analysis`
A workspace is complete when it contains `retrokit.json`; delete an unfinished one and start again.

## First machine

Done (23 Dec 2026), under the git-ignored `pipeline/tmp/reverse-engineering/retrokit/`:
- `dragon_rfl_retail_analysis`: 5,036 functions (1,293 named), 9.5 MB decompiled C, 689 strings, 29,691 pointers; about 6 min.
- `drakan_exe_retail_analysis`: 2,365 functions (303 named), 3.3 MB decompiled C, 617 strings; no relocations in the
  exe, so no pointer index (cross references come from code only); DirectX and zlib 1.0.2 recognised.
- `retrokit info` on all 46 inventoried modules: `pipeline/tmp/reverse-engineering/info/`.
- Name proposals: `notes/names_rfl_interface.csv`, `notes/names_rfl_loading.csv` (not yet applied with reexport).
- Known tool limit: `read_bytes` refuses data addresses in `.rdata`/`.data` ("not in a loaded block"); read them
  from the file instead (`pipeline/tmp/re/rfl_read.py`).

Planned / later:

| Workspace | Binary | Why |
|---|---|---|
| `dragon_rfl_retail_analysis` | `pipeline/tmp/game/dragon.rfl` | game code: entities, AI, Rynn, Arokh, modules (priority 1) |
| `drakan_exe_retail_analysis` | `pipeline/tmp/game/drakan.exe` | Riot engine: resources, collision, renderer, sound, sequencer |
| `dragon_rfl_aio_analysis` | AiO `Dragon.rfl` | later: diff against retail (patch changes) |
| `engine_exe_editor_analysis` | Editor `Engine.exe` | later: Oct 1999 engine build, cross-check |
| `level_editor_analysis` | Editor `Level Editor.exe` + `Control.rfl` | later: how the editor reads class and field descriptions |

Earlier work (before Retrokit) already found facts in retail `dragon.rfl` with a small capstone script; they are in
`pipeline/ORIGINAL_ENGINE_NOTES.md` and must be re-checked in the Ghidra workspace, not copied as confirmed.
