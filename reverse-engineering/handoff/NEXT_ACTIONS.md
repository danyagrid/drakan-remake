# Next actions (in order)

**Current list (23 Dec 2026, after stage 2 part 6). Owner, 23 Dec: go ahead without asking.**
A. (done, 23 Dec night) Port's step limit set to the original's 0.495 m above the ground (guide 4.21).
B. The two stair-like models with sphere bounds only ("Stairs" in Ruined Village and Alwarren): are they placed, and can
   the original's Rynn walk on them? Data check, no binary work.
C. Rest of 0x100657f0: slides, jumps, moving platforms (support object +0x10c).
D. Second animation pass 0x00417a20 and what starts step sounds.
E. Message 0x20; layer picker 0x10002c60; layer loader.
F. Then the priority table below (rows 5, 11, 13-18). Rows 1-4, 8 and 9 are answered; row 12 is answered for Rynn.
Items 2a and 2b below are done.

## Earlier plan (history)

Steps 1-4 of the first plan are done (23 Dec 2026): tools approved and verified, both retail binaries analysed,
`.mcp.json` written and tested. Owner review done; stage 2 under way (commit c92014f).

0. (done) Owner, 23 Dec: MCP servers approved (they load in a new session); `.mcp.json` stays out of git (in
   `.gitignore`).
Done 23 Dec (stage 2): message numbers (1/2/4/8), field registration (resource OBJECTS/ROC), see
   `structures/classes.md`. Remaining, in order:
1. (done) Message numbers: list the `case` values of a few class handlers (Rynn 0x10068470, a counter, a door) and the
   engine sites that send messages (calls through the object vtable at +0x7c ... +0xa4 in `drakan.exe`).
2. Vtable slot 2 (0x10013600) and the global 0x1017ae98: the engine object handed to the game.
Done 23 Dec (stage 2, part 2): 2 (world pointer, LIKELY), 2c (LANDTYPES), and the stair-field part of 2b (no
   read of the Stairs fields; see `functions/player.md`). Next, in order:
2a. Ground / step response: Rynn's frame code 0x10069500 callees that touch position (engine object +8..+0x10),
   the layer column queries 0x10002680 / 0x10002010 / 0x100021d0 (table row 8), and the engine's sphere tests;
   find the step height and whether the foot sphere takes part.
2b. (in part done) Movement and collision: inside Rynn's message 4 (0x10068470 -> 0x10069500 and its callees), find the
   ground / step / sphere code; this is the way to the stair-climbing question (foot sphere 0.16 m vs 0.26-0.53 m
   steps). Then the second animation pass 0x00417a20 and how clips drive step sounds.
2c. Decode LANDTYPES (76 entries) and compare with the terrain flags the exporter reads.
3. (done) Field registration: where a class's 0x0102 field descriptors are produced (string search for field names
   such as "Fall Death Speed" in `dragon.rfl`, then callers).
4. Then the priority targets below, through the class table instead of single addresses:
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
7. Extra scope (owner approved, 23 Dec 2026), after the retail work above or when the retail build runs out of
   answers. Never mix addresses between builds (`inventory/hashes.sha256`):
   a. Patch 1.445: extract the InstallShield payload (`.cab`) of `drakan_patch445_eng` into `pipeline/tmp/` with a
      local, approved extractor (data only, nothing from it is run), hash the patched `Dragon.rfl` / `Drakan.exe`,
      and diff their functions against retail (what 1.445 changed in gameplay).
   b. AiO 2.170 binaries (community patch on 1.445, rebased): use only to confirm or date retail findings.
   c. Editor (Oct 1999 tools: `Level Editor.exe`, `Engine.exe`, `DEM.dll`, `Control.rfl`, `Modeler.exe`): the
      editor knows the field and resource layouts by name, so it can confirm field meanings (for example the
      unknown second argument 1/2/3 of the field accessor) and the ROC / LANDTYPES editor colours.

