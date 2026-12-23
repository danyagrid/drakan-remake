# Retrokit MCP status

State: **not configured.** No `claude` command has been run and no `.mcp.json` exists. It waits for the first
workspace (after checkpoints 1 and 2) and for approval checkpoint 3.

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
