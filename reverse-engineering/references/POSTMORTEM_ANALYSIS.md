# Postmortem analysis — Drakan: Order of the Flame

## 1. Document identification

| Item | Value |
|---|---|
| Title | Postmortem: Surreal Software's *Drakan: Order of the Flame* |
| Author | Stuart Denman, lead programmer on Drakan, co-founder of Surreal Software (per the article's author note) |
| Publication | Game Developer (gamedeveloper.com), dated 18 April 2000 |
| Local copy | `drakan-refs/Postmortem_ Surreal Software's Drakan_ Order of the Flame.pdf` (git-ignored folder) |
| Format | PDF print of the web page, 14 pages; article text on pages 1-11, site navigation and unrelated links on 12-14 |
| Read | All 14 pages, 23 Dec 2026 |
| Readability | Complete; text layer present on every page |

Everything below is a summary in our own words. Short quotations are marked. The article is a design history, not a
technical specification: every statement is a **historical claim** until a binary confirms it (Section 8).

## 2. Technical statements made by the developers

Grouped by subject, with the page of the PDF.

### 2.1 Engine and tools philosophy (p. 2-3)
- Surreal kept the rights to its engine and tools so that several games could be built on one generic technology and
  the technology could be licensed (p. 2).
- They chose a landscape-style renderer instead of a Doom-style engine (p. 3).
- The toolset was designed so that **every game-specific property and behaviour is provided by the game code**, and
  the editor is only a generic interface to those game specifics (p. 3).

### 2.2 Rendering and world (p. 3-4, 7)
- Real-time lighting effects were added under Psygnosis (p. 3).
- The simple height-field landscape grew into a "seamless indoor/outdoor layer technology" (p. 3).
- Software rendering was dropped. The game requires 3D hardware through Direct3D, with true-colour textures, higher
  polygon counts and arbitrary geometry in the worlds (p. 3). Direct3D driver bugs were a major compatibility cost.
- The engine's code name is **Riot** (p. 4).
- "Flexible reuse": texture and geometry data are shared between objects, and art can be scaled and rotated
  arbitrarily. Combining art components with different behaviours builds new structures (p. 4).
- Layers are small height fields forming floors and ceilings. They are cheap in memory and are used for visibility
  culling of large environments (p. 7).
- Imported models (buildings, objects) are **not** part of the visibility calculation; only layers are (p. 7).
- Designers built landscapes and caves and painted them with tileable textures that have variations and transitions
  (p. 4).

### 2.3 Code organisation (p. 5)
- Written in C++.
- Game-specific source and engine source were **separate projects**; no game-specific code was allowed in the
  engine.
- Game-specific code includes the user interface, AI and game entities, and has no platform-specific code.
- The engine is split into many classes that are the interfaces through which game code reaches the engine. Examples
  named: a sound class, a texture class, a sequencing class for scripted cutscenes.
- These engine classes also serve as the porting layer for system-specific functions.
- Further games were being built on the engine "with little or no code changes to the engine project".
- There were coding guidelines, plus classes that catch array-boundary violations and memory-allocation problems.

### 2.4 Module-based event system (p. 6)
- Drakan has **no scripting language**.
- Programmers write modules; designers connect them visually to build scripted events.
- Named modules: triggers, switches, timers, counters, doors, enemy creatures, weapons.
- Modules have programmer-defined parameters. A parameter can be a number, a list of options, a sound, a texture,
  another module, and so on.
- Designers combined modules in ways the programmers never intended. Example: the ice-sword particle effect
  (particles collect on an object's mesh for a time, then fall and stick). Designers reused it for ghost auras
  (large particles, endless stick time), snow on invisible platforms as a guide, and ice dropped behind arrows. All
  timings and the particle texture are parameters.

### 2.5 Resource management (p. 6)
- Hundreds of megabytes of data run on the minimum of 32 MB RAM through a caching system.
- Rynn and Arokh have more than 20 MB of animations, plus 12 MB of sounds including in-game cutscenes.
- The cache keeps the most recently used sounds and animations and frees memory not used for a long time.
- Animations are shared between characters with the same skeleton, even with completely different skins.
- Only the data that is needed is loaded, when it is needed. Unused textures, sounds and models left in a database
  cost nothing.

### 2.6 Editor (p. 6)
- The engine is integrated into the editor. Geometry, texture-mapping and lighting changes show at once in the 3D
  view (WYSIWYG).

### 2.7 Collision (p. 9-10)
- Every model had to be bounded by its artist in Surreal's custom modelling tool, about 20 % of modelling time.
- The bounding is a **hierarchy (tree) of bounding spheres or oriented bounding boxes (OBBs)** approximating the
  model's polygons. It is fast and accurate, but a mistake in the tree breaks collision for that model.
- The collision system was not designed for some of the detailed meshes the artists made.
- Some AI used the bounding information at the lowest level. **Rynn's collision response used a polygon-accurate
  analysis**, which did not work perfectly on some complex models.
- Frame-rate differences gave different collision results on different machines.
- The indoor/outdoor layer system caused collision problems that were not foreseen.

### 2.8 Multiplayer (p. 10)
- Development started on DirectPlay and hit crashes, clock slow-down on early Windows 98, firewall problems and
  message-queue pile-ups.
- The shipped design used only the TCP/IP part of DirectPlay, with a Winsock front end to talk to the master server.
- The full Winsock conversion shipped as a downloadable patch about a month after release.
- Weapons were shared between single and multiplayer, and several were not "network aware".
- The level editor and mods were released later.

### 2.9 Content and schedule (p. 7-8, 11)
- There was a 175-page design document covering AI behaviours, weapons and level flows. It was not kept up to date
  after feature creep.
- Of 14 planned levels, the 10 best were enlarged. The dart gun and boomerang were cut, though mostly coded.
- AI first followed the design document, then was reworked with the designers for combat.
- Cutscenes were built last, after levels were "geometry complete"; late scenes were rushed or cut.
- Release slipped from February 1999 by six months. A patch was needed for bugs let through to gold master.

## 3. Engine architecture findings (historical)

1. One generic engine (Riot) with service classes: sound, texture, sequencing, "numerous others".
2. The engine owns platform-specific code (Direct3D, Windows, files, sound devices, networking).
3. Landscape = layers (height fields as floors and ceilings), plus arbitrary models placed in the world.
4. Visibility is computed from layers only.
5. Real-time lighting, true-colour textures, Direct3D hardware rendering only.
6. A resource cache with recently-used retention and eviction; on-demand loading; animation sharing by skeleton.
7. A sequencer for scripted cutscenes.
8. Collision built on per-model bounding trees (spheres or OBBs), with a polygon-accurate path for Rynn.

## 4. Game-specific architecture findings (historical)

1. Game code is a separate project: UI, AI, game entities. No platform code.
2. Game code defines every entity type (module) and its parameters; the editor only displays them.
3. Gameplay logic is built from module instances connected by designers (no script language).
4. Shared weapon code serves single and multiplayer.

## 5. Important technical systems named

Layers and visibility; Direct3D renderer; lighting; texture sharing and transforms; module and parameter system;
sequencer (cutscenes); sound class; resource cache; animation sharing; bounding-tree collision; Rynn's
polygon-accurate response; AI; multiplayer (DirectPlay TCP/IP + Winsock master-server front end, later full
Winsock); editor with integrated engine; custom modelling tool that produced the bounding trees.

## 6. Development tools and workflows

- A custom modelling tool that generated bounding hierarchies.
- A level editor with the engine embedded (WYSIWYG), released to the public after launch.
- Designers placed objects, built landscapes and caves, painted terrain, and wired modules.
- Bugs were tracked in Outlook forms on Exchange internally; the publisher used an Oracle database exported to Excel.

## 7. Known technical limitations

- Collision depended on hand-built bounding trees; artist mistakes caused holes.
- Rynn's polygon-accurate response struggled on complex models.
- Collision results depended on frame rate.
- The layer system produced unforeseen collision cases.
- Imported models do not take part in visibility.
- Weapons were not reliably network aware.
- Direct3D driver incompatibilities; no software fallback.

## 8. Statements that can guide binary research

Each line: claim, where to look, what would confirm it. Facts from our earlier work are marked [known].

| # | Claim | Where to look | Confirmation |
|---|---|---|---|
| G1 | Engine and game are separate projects | `drakan.exe` (engine) vs `dragon.rfl` (game). [known] `dragon.rfl` imports only KERNEL32, ADVAPI32 and USER32, so it reaches the engine through interface pointers, not imports | An exported entry point in `dragon.rfl` that receives an engine interface table; engine calls through vtables |
| G2 | The editor is a generic interface; the game code supplies every property | Editor folder of the AiO patch: `Engine.exe`, `Level Editor.exe`, `DEM.dll`, `Control.rfl` | The editor loading an `.rfl` and reading class and field descriptions from it |
| G3 | Modules with typed parameters (number, option list, sound, texture, other module) | Class records (0x0102) in the databases: field types 0x02 float, 0x03-0x0E references, 0x0F colour, 0x1000 arrays [known, `pipeline/exporter/srsc.py`] | The code that registers field descriptors per class and the factory that creates instances per RFL class id [known: factory at 0x1001ac14 / 0x1001aaa0 in `dragon.rfl`] |
| G4 | Modules are connected visually | Object links in the level file (`links` per object) [known] and the messages they carry | The function that sends a message along an object's links, and per-class message handlers |
| G5 | Sound, texture and sequencer engine classes | `drakan.exe` vtables; calls from `dragon.rfl` through the engine interface | A sequencer class driving actor keys, and a sound class with play / stop / 3D position |
| G6 | Cache of recent sounds and animations, eviction | Engine resource manager in `drakan.exe` | Reference counts and last-use time stamps on cached records |
| G7 | Animation sharing by skeleton | Animation records (0x0500-0x0503) [known] and how a character binds clips | Clips referenced by several character models with one skeleton |
| G8 | Bounding tree of spheres or OBBs per model | Model records (bounding records next to 0x0203 vertices) [known: character spheres in 0x0208 per LOD] | A tree traversal in collision code; OBB record layout |
| G9 | Rynn uses polygon-accurate collision response | Rynn's movement code in `dragon.rfl` and the engine collision calls it makes | A per-polygon test called only for the player class |
| G10 | Visibility from layers only | Layer records (0x0001) [known] and the renderer's culling | Culling code that walks layers but not models |
| G11 | Multiplayer: DirectPlay TCP/IP + Winsock master server; later full Winsock | Imports of retail `drakan.exe` vs AiO patch `Drakan.exe` and `DrakanServer.exe` | DPLAYX / WSOCK32 imports differing between versions |

## 9. Statements that must be independently verified

- The split between "engine" and "game" in the shipped binaries. The source projects need not map one-to-one onto
  `drakan.exe` and `dragon.rfl`.
- That the editor's `Engine.exe` and `DEM.dll` are the same engine as the retail `drakan.exe`, and from which build.
- That no scripting exists in the shipped game: confirm there is no interpreter, bytecode or script file format.
- The cache policy (recently used, eviction) and the memory figures.
- The bounding representation: whether a model uses spheres, OBBs or both, and how the tree is stored.
- Rynn's polygon-accurate response (and the open question from our own work: how the original lifts her over steps
  higher than her 0.16 m foot sphere).
- Which multiplayer path a given executable uses (retail versus patches).
- Visibility from layers only.

## 10. Relevance to open items in the browser port (for later, not this research stage)

- Stairs: G9 points at a polygon-accurate response for Rynn. That could explain how she climbs steps higher than her
  foot sphere.
- Event system: G3 and G4 are the module and message system the port's logic graph already follows from the data.
- Breakable floors and particle effects: parameters drive behaviour (G3); the order of pieces should be a parameter
  or class code, not invented.
