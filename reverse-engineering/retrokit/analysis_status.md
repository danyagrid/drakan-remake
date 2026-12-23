# Retrokit analysis status

No workspace yet (tools not run before approval). Planned workspaces, all under the git-ignored
`pipeline/tmp/reverse-engineering/retrokit/`:

| Workspace | Binary | Why |
|---|---|---|
| `dragon_rfl_retail_analysis` | `pipeline/tmp/game/dragon.rfl` | game code: entities, AI, Rynn, Arokh, modules (priority 1) |
| `drakan_exe_retail_analysis` | `pipeline/tmp/game/drakan.exe` | Riot engine: resources, collision, renderer, sound, sequencer |
| `dragon_rfl_aio_analysis` | AiO `Dragon.rfl` | later: diff against retail (patch changes) |
| `engine_exe_editor_analysis` | Editor `Engine.exe` | later: Oct 1999 engine build, cross-check |
| `level_editor_analysis` | Editor `Level Editor.exe` + `Control.rfl` | later: how the editor reads class and field descriptions |

Earlier work (before Retrokit) already found facts in retail `dragon.rfl` with a small capstone script; they are in
`pipeline/ORIGINAL_ENGINE_NOTES.md` and must be re-checked in the Ghidra workspace, not copied as confirmed.
