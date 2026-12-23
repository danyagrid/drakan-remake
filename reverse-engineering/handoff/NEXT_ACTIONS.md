# Next actions (in order)

1. Owner approval of checkpoints 1 and 2 (see `tooling/SETUP_REPORT.md`): capstone into `pipeline/tmp/pylib`
   (unzip of the verified wheel recommended), two lines in `python315._pth`, first runs `--help` and `doctor`.
2. Verify the redirection after the first run; record it in `tooling/SETUP_REPORT.md`.
3. `info` on all relevant PE modules; `analyze` retail `dragon.rfl` and `drakan.exe` into
   `pipeline/tmp/reverse-engineering/retrokit/`.
4. Checkpoint 3: `.mcp.json` by hand (`tooling/MCP_STATUS.md`); test function, callers and xref queries.
5. Priority research (retail `dragon.rfl` unless noted; addresses are VAs at base 0x10000000):

| # | Target | Address | Why | Expected discovery | Confidence it matters |
|---|---|---|---|---|---|
| 1 | `GetRFLInterface` | RVA 0x15650 | the engine / game handover | interface table, class registration list | high |
| 2 | engine call site of LoadLibrary("dragon.rfl") (drakan.exe) | via imports | which engine interface is passed | the engine-service vtable(s) | high |
| 3 | class factory (earlier notes) | 0x1001ac14, 0x1001aaa0 | creates objects by RFL class id | module types, constructors, vtables | high |
| 4 | field-descriptor registration per class | from #1/#3 | the "programmer-defined parameters" | how 0x0102 fields map to code slots | high |
| 5 | message send along object links | from waypoint / trigger code | the visual module wiring | message ids, dispatch, handlers | high |
| 6 | Rynn's code range | 0x10070000-0x1007c000 | player states, ladders (clips read at 0x10078400-0x10079000) | state machine, input | high |
| 7 | jump take-off | 0x1005c428, 0x1005c784-0x1005c908 | gravity and jump use | movement integration | medium |
| 8 | layer column query | 0x10002680, 0x10002010, 0x100021d0 | terrain and water tests | layer collision interface | high |
| 9 | Foot Sphere reads | 0x100397a2, 0x1006b973, 0x1006b9e3, 0x1006ba73 | open Level 1 question: stair climbing | step-up rule, foot probe | high |
| 10 | push / roll object | 0x10079380 | 0.2 velocity factor | object pushing | medium |
| 11 | water classification | 0x10024d40, 0x10054fcb, 0x100540cc | water, currents | atmosphere use | medium |
| 12 | engine collision calls used by Rynn vs AI | from #6 | postmortem: Rynn polygon-accurate, AI bounding only | collision API split | high |
| 13 | sequencer (cutscene) engine class | drakan.exe | scene playback, music actions | key timing, actions | medium |
| 14 | resource cache (drakan.exe) | via file APIs | postmortem cache and sharing | ownership, eviction | medium |
| 15 | sound class (drakan.exe) | DSOUND users | step sounds, 3D sound | trigger and volume rules | medium |
| 16 | breakable floor class | from #3 | open: piece-by-piece break order | Pause, single/collective sounds | medium |
| 17 | music zone / fade | from #3 | open: fade semantics | fade rule | medium |
| 18 | Arokh flight | class from #3 | priority 4 | flight model | medium |

6. Correlate with `pipeline/FORMAT_NOTES.md` and OpenDrakan's documentation (read only, GPL: never copy code) in
   `resources/` (phase 6), only after the core architecture is mapped.
