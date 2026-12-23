# STATUS_PIPELINE (Claude) — 23 Dec 2026: binary reverse-engineering mission, stage 0 (setup, inventory)
- New `reverse-engineering/` notes: postmortem analysis (read in full), setup report, MCP status, binary inventory
  (46 modules, SHA-256, by header), dependency tables (imports/exports, graph, interaction map), state and handoff.
- Tools downloaded from official sources into git-ignored `pipeline/tmp/` and checksum-verified: Ghidra 12.2,
  Temurin JDK 21.0.13.1+2, portable Python 3.15.3, capstone 5.0.9 wheel, Retrokit 0.2.1 source (inspected by reading).
  Nothing downloaded has been run: approval checkpoints 1-3 are open (launcher + guard written, not run).
- Inventory tool: `pipeline/tools/re/pe_inventory.py` + `inventory_rules.json` (metadata only, no code bytes).
- Findings (PE tables): retail `drakan.exe` 2 Aug 1999 / `dragon.rfl` 3 Aug 1999 (MSVC 6); dragon.rfl imports no DirectX
  or network API and exports GetRFLInterface; no RTTI for game classes; DirectPlay not imported (COM likely); Winsock
  already in retail. AiO 2.170 binaries are community-patched 1.445 builds (rebased); 1.445 payload sits in
  InstallShield cabinets (not extracted).
- Level 1 work: all committed and pushed (b7ee358). Open items (stair climbing, step timing, breakable floor order,
  music fades, walk-run enemies) moved into the research priority list.
