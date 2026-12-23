# Next session prompt

Continue the Drakan reverse-engineering mission. Follow `pipeline/SAFEGUARDS.md` (section 6: tools only through the
project-local launcher, all dependencies local) and `CLAUDE.md`; existing project methods stay in force (add, never
replace). Read `reverse-engineering/PROJECT_STATE.md`, `reverse-engineering/handoff/HANDOFF_TO_CLAUDE.md` and
`pipeline/handbook/LOGGING_METHODS.txt`.

State: retail `dragon.rfl` and `drakan.exe` are analysed (workspaces in `pipeline/tmp/reverse-engineering/retrokit/`);
the MCP servers `retrokit-rfl` and `retrokit-exe` are in `.mcp.json` (if they are not connected, use
`pipeline/tmp/re/mcp_probe.py` on the project Python, or ask the owner to approve them). The engine / game interface
and the class table are mapped (`functions/modules.md`). Only after the owner's review: work through
`handoff/NEXT_ACTIONS.md` from the first open item (2a, the ground / step response, as of 23 Dec 2026). Log every step as LOGGING_METHODS.txt says (full guide
section, then rebuild `REVERSE_ENGINEERING_LOG.txt`). No decompiled code in git; no mass decompilation dumps.
