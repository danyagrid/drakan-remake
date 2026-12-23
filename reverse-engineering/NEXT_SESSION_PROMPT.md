# Next session prompt

Continue the Drakan reverse-engineering mission. Follow `pipeline/SAFEGUARDS.md` and `CLAUDE.md`; existing project
methods stay in force (add, never replace). Read `reverse-engineering/PROJECT_STATE.md` and
`reverse-engineering/handoff/HANDOFF_TO_CLAUDE.md`.

If the owner has approved checkpoints 1 and 2: install capstone into `pipeline/tmp/pylib` as approved, add the two
lines to `pipeline/tmp/tools/python/python315._pth`, run `pipeline\tmp\tools\run_retrokit.cmd --help` and `doctor`,
verify that settings, cache and temp files appear only under `pipeline/tmp/`, then `info` and `analyze` the retail
`dragon.rfl` and `drakan.exe` into `pipeline/tmp/reverse-engineering/retrokit/`. If checkpoint 3 is approved, write
`.mcp.json` as in `tooling/MCP_STATUS.md` and test real queries. Then work through `handoff/NEXT_ACTIONS.md`, starting
with GetRFLInterface and the class factory. Stop for owner review after the first-pass analysis.
