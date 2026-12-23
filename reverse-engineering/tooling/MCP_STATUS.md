# Retrokit MCP status

**Current state (23 Dec 2026, second machine):** `.mcp.json` rewritten in the project root for the tracked launcher
`pipeline/tools/re/rk.py` (servers `retrokit-rfl`, `retrokit-exe`; still git-ignored). The proposal further down shows the
OLD launcher; do not copy it. Command: `pipeline/tmp/tools/rkenv/Scripts/python.exe`, arguments
`pipeline/tools/re/rk.py mcp <workspace>`, all under `${CLAUDE_PROJECT_DIR:-.}`. Claude Code reads the file at the start of
a session and asks the owner to approve the servers; loading it there was NOT tested in this session. Tested instead
over the same protocol: `<that python> pipeline/tools/re/mcp_call.py exe workspace_info` (also `rfl`, `--list`, `--batch`).
Working on `drakan.exe`: workspace_info, call_graph, xrefs, list_functions, get_function, search_code.

## First setup (kept as history)

State (23 Dec 2026): **`.mcp.json` written by hand in the project root (checkpoint 3 approved by the owner).** No
`claude` command was run and no Claude Code settings file was changed. The servers are verified by a stdio client
(`pipeline/tmp/re/mcp_probe.py`, run on the local Python) that speaks the same JSON-RPC as Claude Code: initialize,
tools/list (17 tools), and real calls: workspace_info, list_functions, xrefs, call_graph, disassemble, get_function,
search_code, strings, propose_names, with both workspaces and with the relative paths of `.mcp.json`.
Owner approved the two project servers (23 Dec 2026); they become available to Claude in a new session.
`.mcp.json` is not committed (it points at git-ignored tools); the owner decides.

## Proposal for checkpoint 3 (no `claude mcp` command needed)
Write `.mcp.json` by hand in the project root (project scope, the same file `claude mcp add --scope project` writes):

```json
{
  "mcpServers": {
    "retrokit-rfl": {
      "command": "cmd",
      "args": ["/c", "${CLAUDE_PROJECT_DIR:-.}\\pipeline\\tmp\\tools\\run_retrokit.cmd", "mcp",
               "${CLAUDE_PROJECT_DIR:-.}\\pipeline\\tmp\\reverse-engineering\\retrokit\\dragon_rfl_retail_analysis"]
    },
    "retrokit-exe": {
      "command": "cmd",
      "args": ["/c", "${CLAUDE_PROJECT_DIR:-.}\\pipeline\\tmp\\tools\\run_retrokit.cmd", "mcp",
               "${CLAUDE_PROJECT_DIR:-.}\\pipeline\\tmp\\reverse-engineering\\retrokit\\drakan_exe_retail_analysis"]
    }
  }
}
```

No absolute paths, so no user-folder path ends up in the file. `${CLAUDE_PROJECT_DIR:-.}` is the documented form for
project-scoped entries. Retrokit can also serve several workspaces from one server; two names keep them apart.

## Where Claude Code keeps related state (official docs, read only)
- Project scope is stored in `.mcp.json` in the project root (code.claude.com/docs/en/mcp).
- Approving project servers: the settings `enabledMcpjsonServers` / `enableAllProjectMcpServers` may be in any settings
  file; the docs say approvals are also applied from an untracked `.claude/settings.local.json` in the project. That
  is the place proposed here (`"enabledMcpjsonServers": ["retrokit-rfl", "retrokit-exe"]`), and it can only be written
  by you or with your consent.
- The docs do not say which file the interactive approval prompt writes. `~/.claude.json` (outside the project) holds
  "per-project state such as trust decisions" and already exists for this project. `CLAUDE_CONFIG_DIR` relocates
  `~/.claude` (settings, sessions, plugins), but the docs don't say it relocates `~/.claude.json`, so it is not a
  verified way to keep that state inside the project.

## Harmless test plan
1. Note the modification time of `.claude/` files in the project (existence and times only).
2. Write `.mcp.json` by hand; do not run `claude mcp add`.
3. You approve the two servers (or add them to `.claude/settings.local.json` yourself).
4. In a new session, call one read tool (workspace info, one function, its callers) and record the result here.
5. Check that the server wrote only inside `pipeline/tmp/` (the workspace `notes/` and the sandbox folders).
