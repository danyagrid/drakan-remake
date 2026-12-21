# Engine Status (Antigravity — Architect / Creative & Visual Lead)

- **Wave 5B (21 Dec 2026), `v0.1.0-pre-alpha` on `main`.** `npm --prefix engine run build` (`tsc --noEmit && vite build`) passes, 0 errors.
- **Boundaries & Hygiene:** Edited only `engine/src/{audio,render,ui}/**`, `engine/src/style.css`, `docs/ROADMAP.md`, `contracts/STATUS_ENGINE.md`. Zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`, zero hot-path `new THREE.*` allocations, zero personal data; skins untouched.
- **On-Demand Level Architecture:** `MusicPlayer`, `AtmospherePlayer`, and `MapOverlay` load strictly per active level via `IAssetProvider` and clear buffers/blob URLs on `unloadLevel()`; silent no-op in mock/`--no-audio` bundles. `docs/ROADMAP.md` records planned folder-based release architecture.
- **Wave 5C Wiring APIs (all ready on `main`):**
  - `AudioManager.getContext(): AudioContext | null` (optional shared context for music + atmosphere).
  - `createMusicPlayer(assets, { getContext?, initialVolume?, muted? })` -> `{ currentSongId, isPlaying, playSong(id, fadeIn?, fadeOut?), stop(fadeOut?), unloadLevel(), update(dt), setVolume(v), getVolume(), setMuted(m), isMuted(), dispose() }`.
  - `createAtmospherePlayer(assets, { getContext?, musicPlayer?, onMusicZoneChange?, initialVolume?, muted? })` -> `{ levelId, loaded, loadLevel(id), unloadLevel(), update(dt, pos, fwd?, up?), triggerSoundNode(nodeId), sampleCurrentAt(pos, outVel), getActiveMusicZone(), setVolume(v), getVolume(), setMuted(m), isMuted(), dispose() }`.
  - `createMapOverlay(parent, assets)` -> `{ element, isOpen(), open(), close(), toggle(), setLevel(id, name?), unloadLevel(), setObjectives(list), updatePlayerPos(x, z, bounds, yaw?), dispose() }`.
  - `createHazardFx(scene)` -> `{ group, auraCount, glintCount, addAltarAura(pos, colorOrOpts?), addBladeGlint(target, opts?), update(dt), clear(), dispose() }`.
  - `createDebrisFx(scene, opts?)` -> `{ group, activeCount, spawnBurst(origin, 'barrel'|'crate', count?), update(dt, resolveBounce?), clear(), dispose() }`.
  - `createRespawnOverlay(parent)` -> `{ element, phase, playFallen(ms?), playRise(label?), hide(), dispose() }`.
  - `HudManager`: `hud.setEnemyTarget(target | null, holdSec?)`, `hud.clearEnemyTarget()`, or 14th arg in `hud.update(..., enemyTarget?)`.
  - `MainMenu`: `menu.onQuality = (p) => engine.setQuality(p)`, `menu.getQuality = () => qualityManager.getPreset()`.
- **KeyNote (`KeyLegend.ts`):** Documents `M` (Parchment Map & Objectives), live Arokh `RMB` flame breath, and `F2`/`F4`/`F6`/`F8` cheats (deduplicated against `CHEAT_KEYS`). Wave 5C should reconcile `KeyM` (currently mute in `Engine.ts`) when wiring `MapOverlay`.
