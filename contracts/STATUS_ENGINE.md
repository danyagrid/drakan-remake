# Engine Status (Antigravity — Architect / Creative & Visual Lead)

- **Game Version:** `v0.1.0-pre-alpha` (`engine/package.json`). Exporter revision (`manifest.exportVersion`) labeled `bundle r<N>` in `F3` only.
- **Build:** `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes with 0 errors.
- **Workflow:** Hub-and-spoke active. `GEMINI.md` rewritten (`pipeline/SAFEGUARDS.md` binding); `engine/TO_CLAUDE.md` and `engine/src/gameplay/.gitkeep` deleted.
- **Docs:** `docs/ROADMAP.md` rewritten (versioning policy + Working / Broken / Planned); `docs/CREATIVE_VISION.md` added (4 Rynn + 4 Arokh skins, HUD/loading redesign, Geralt bunny).
- **UI Polish (`engine/src/ui/`):**
  - `HudManager.ts`: honest `v0.1.0-pre-alpha` badge, `bundle r<N>` + culled-mesh stats in `F3`.
  - `MainMenu.ts` + `dragon.css`: version watermark, browser-safe dismissible `Quit` overlay (title + in-game), Options skin swatch cards.
  - `KeyLegend.ts`: Firefox-safe `Alt`/`C` dodge notes + shared `FLIGHT_HUD_HINT`.
  - `FlightHud.ts`: zero-`innerHTML` DOM builder ready for `FlightMode.ts:111` (Claude's `modes/` scope).
- **Render & Creative (`engine/src/render/`):**
  - `QualityManager.ts` + `RendererManager.ts`: `DistanceCullThresholds` + zero-alloc Layer-2 distance-culling hooks and nearest-torch prioritization for `low` preset.
  - `SkinCatalog.ts` + `Skins.ts`: typed 4 Rynn (`original`, `adventurer`, `order_knight`, `shadow_stalker`) and 4 Arokh (`original`, `black_dragon`, `frost_wyrm`, `ancient_gold`) runtime presets.
  - `GeraltBunny.ts`: standalone zero-asset procedural Geralt the White Bunny (tuft, big cheeks, stern eyes, crossed silver/steel swords) with idle & happy-hop `pet()` animation.
- **Handoff Notes for Owner / Tech Lead:** Wire `createFlightHud()` into `FlightMode.ts:111`, optionally register dense prop roots with `rendererManager.registerCullableRoot()`, and place `createGeraltBunny()` in Ruined Village during next wiring pass.
