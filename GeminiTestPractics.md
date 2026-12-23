# GeminiTestPractics — Neural-Model Testing Playbook for `drakan-remake`

Practical testing practices designed for how a multimodal neural model (Gemini / Antigravity) actually perceives, reasons about, and verifies a 1999 PC port running on TypeScript + Three.js + Vite + multi-file release packs + Android WebView.

This complements (and does not duplicate or replace) `pipeline/handbook/TESTING_GUIDE.txt`, `pipeline/TESTING.md`, `pipeline/BEHAVIOUR_CHECKS.md`, and `pipeline/SAFEGUARDS.md`.

---

## 1. Neural-Model Testing Philosophy

### 1.1 Original-First Parity (Not "Looks Plausible")
- Every check asks: **"Does this match 1999 *Drakan: Order of the Flame*?"**, not "does it look cool or plausible?".
- Ground truth priority order:
  1. Exported original game data (clip flags, keys, root motion, class fields, scene records, `balance.json`).
  2. Original gameplay video (via the owner, for questions files cannot answer).
  3. OpenDrakan docs (read-only reference only — never copy code).
  4. Marked estimates (`"verified": false`) or `"unknown"`.
- **Unasked additions count as bugs:** idle pickup spin/bob, unrequested glow/pulse, altered skin tones, or invented motion transitions must be flagged and removed unless explicitly approved.

### 1.2 Strict Evidence Tagging
Every claim in a test report must carry exactly one label:
- **`confirmed`** — read directly in data or source code.
- **`measured`** — computed by a script/probe with numeric output.
- **`seen`** — observed directly in a non-black screenshot or contact sheet.
- **`unknown`** — not verified yet; never guess or mark "fixed" without re-running the check that found it.

### 1.3 Neural-Model Blind Spots & Engineering Mitigations

| Neural-Model Blind Spot | Failure Mode in This Port | Required Mitigation |
| --- | --- | --- |
| **Temporal blindness** | Single screenshots hide T-pose snaps, loop-seam hitches, foot skate, and 1-frame overlay pops. | Render **6–8 frame contact sheets (filmstrips)** around transitions and pair with scripted time-series measurements (`stutter.js`, `posewatch.js`, `animtiming.js`). |
| **Audio deafness** | Models cannot listen to distortion, NaN silence, clipping, wrong pitch, or broken DLS loops. | Verify audio programmatically via `OfflineAudioContext` / `AnalyserNode` (RMS, peak, NaN count, loop seam delta, crossfade ramp linearity). |
| **Hidden-tab throttling** | Background panes run at 1.5–10 fps while reporting visible, skewing AI swing counts and timers. | Use deterministic paused-loop stepping (`e.setPaused(true)` + fixed `dt` ticks) or `&bgtick` for timing/AI checks; record measured FPS alongside every live run. |
| **2D occlusion illusion** | A model looking at `onCamera === true` assumes an actor is visible, missing walls/terrain in front of them. | Cast a ray from the active camera to the actor against drawn terrain before accepting an `onCamera` pass/fail flag. |
| **Plausibility bias** | Neural models rationalise glowing pickups, fast combat clips, or hovering debris as "fine". | Compare every number against original class fields (`1 LU = 4 m`) and `balance.json`; flag deviations even if they feel modern. |
| **Context loss during edits** | Re-editing engine code while a browser test runs triggers Vite HMR and invalidates the run. | Freeze code edits during each test batch, run scripts against a stable build/serve instance, and never mix fixes with baseline captures. |

### 1.4 The 5-Step Verification Loop
1. **Hypothesize** — state the exact invariant, source-of-truth value, and what failure would look like.
2. **Sweep cheaply** — run a headless/scripted probe across every actor, scene, prop, or viewport before grabbing screenshots.
3. **Inspect targeted filmstrips** — capture compact multi-frame strips only at flagged timestamps or key transitions (never dump hundreds of raw screenshots).
4. **Fix & re-measure** — re-run the *exact same* failing check (same level, scene, logic state, and sampling step).
5. **Regress neighbors** — retest adjacent controls (e.g., blocking, weapon switch, dodging, and moving swings after any combat or animation edit).

---

## 2. The 6-Layer Testing Pyramid

### Layer 1 — Static, Contract & Hygiene Gates (Fast, Every Change)
- **Type & bundle gate:** `npm --prefix engine run build` (`tsc --noEmit && vite build`) — 0 errors, strict TypeScript (`noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`).
- **Bundle validation:** `python pipeline/drakan.py check --bundle <bundle>` — validates contract `v1.3`, paths (lowercase ASCII + `/`), and missing files without ever committing exports.
- **DOM injection hygiene:** grep modified UI/render files for `innerHTML`, `outerHTML`, `insertAdjacentHTML` — must be zero code usages (DOM nodes built via `document.createElement` / `textContent` / `replaceChildren`).
- **Hot-path allocation audit:** grep `update()`, `fixedUpdate()`, `sampleCurrentAt()`, and `spawnBurst()` for `new THREE.`, `new Set`, `new Map`, `new Array`, `.filter(`. Allocations belong strictly in init/registration or one-time caches.
- **Clip-name collision check:** guard against substring collisions in `AnimationSystem` clip mapping (e.g., a clip containing `"guard"` stealing the `"block"` slot).
- **Safeguards & privacy check:** before every commit, confirm `git status --short` contains only owned paths, zero binaries/exports/keys/personal paths/emails in `git diff`, and everything stays inside the project folder (`pipeline/SAFEGUARDS.md`).

### Layer 2 — Deterministic Gameplay, Physics & Animation Sweeps
- **Real input only:** dispatch keyboard/mouse/wheel events on the canvas (never bypass via direct state-setter shortcuts for control tests).
- **Locomotion & speed parity:** compare measured horizontal speed against active leg clip and original class fields (`1 LU = 4 m`: Rynn walk `0.4 LU/s = 1.6 m/s`, run `1.1 LU/s = 4.4 m/s`, strafe `0.5 LU/s = 2.0 m/s`, back `-0.27 LU/s`). Flag any movement without a matching leg clip as sliding.
- **Logic-first scene setup:** before probing a scene, fire its prerequisite level logic (e.g., Soul Crystal -> toggler -> timer -> temple floor/stairs) so movers, doors, and floors sit where real play puts them.
- **Collision, reach & wall-leak checks:** test doors, gates (including dropped cell gates), ladders (grab angle + climb up/down onto ledges), push blocks (`1/5` of Rynn's speed), pickup reach through walls/barrels, and `leak.js` crossings.
- **Animation timing & seams:** run `stutter.js`, `animtiming.js`, `posewatch.js`, and `airscan.js` for loop-seam pops, unrequested time-scaling (> 1x or clipped ends), frozen holds, floating/sinking, and root snaps.
- **Upper-body overlay test matrix (`AnimationSystem.playUpperBody` / `stopUpperBody`):**
  - Moving swing (`run` / `walk` / `strafe`) keeps lower-body leg phase continuous while `j_01_upperbody` subtree tracks animate.
  - Weight ramp follows `share / (1 - share)` capped at `40` — verify no 1-frame upper-body snap at start or end.
  - Rapid combo chaining crossfades outgoing -> incoming upper-body action without weight stacking or dipping into idle.
  - Immediate cancel & zero leaked weights on `death`, `dodge`, `hit`, `lunge`, `land`, standing attacks, cutscene hide (`stopUpperBody('player')`), and `unregisterActor()` / `clear()`.
  - Graceful silent no-op when `clip` or `rootJoint` is missing (base locomotion keeps playing).
  - Cache reuse check: repeated swings hit `upperBodyActions` / `WeakMap` cache with zero new `AnimationClip` allocations; `wearBody()` armor swaps re-register safely.
- **Enemy AI & level playthroughs:** verify sight cone, line of sight, run-only hearing, patrol waypoints, flee threshold, spacing/acceleration, death-drop items, and full staged level runs (`playthrough_l1.js`) including pit death zones (without `&god`).
- **Save/load & checkpoint retention:** save mid-air, mid-flight (Arokh HP/energy/saddle), and after scenes; verify dying right after loading resumes at the loaded checkpoint instead of restarting the level; verify old saves still load and overwrite asks `YES`/`NO`.

### Layer 3 — Multimodal Visual & Filmstrip Audits
- **Paused-loop contact sheets:** capture 6–8 frames across a transition (swing, dodge, overlay blend-in, stair ascent, cutscene cut) while the loop is paused (`e.setPaused(true)`). Trigger an explicit `renderer.render(scene, camera)` and read back a small `gl.readPixels` patch to verify the canvas is non-black before interpreting the image.
- **Multi-angle views:** pair (1) player POV camera, (2) foot-level side profile (for stair toe-vs-tread and ground gap), and (3) elevated overhead shot (for overlap/spacing/duplicate actors).
- **Skin & material mask checks:** inspect Rynn (`body` >= 256 px vs `face/hair` < 256 px) and Arokh (`2:1` wing sheets vs body sheets) across every skin preset (`original`, `adventurer`, `order_knight`, `shadow_stalker`, `black_dragon`, `frost_wyrm`, `ancient_gold`) to verify skin tones stay preserved and emissive seams never bleed onto matte faces or wings. Do not tweak palette colors without owner reference images.
- **Responsive HUD & non-overlap matrix:** measure bounding boxes (`getBoundingClientRect()`) and visually inspect screenshots in both default obsidian-gold and `body.retro` modes across:
  - Desktop 16:9: `1920x1080`, `1280x720`
  - Compact laptop / split pane: `900x700`
  - Mobile portrait: `375x812`
  - Touch landscape (`.touch`): `844x390`
  - Verify `.hud-status-cluster`, `.hud-armor-pill`, `.hud-weapon-key`, `.hud-target-bar`, `.arokh-hud`, `.hud-objectives`, `.hud-prompt`, `MapOverlay`, `RespawnOverlay`, `LoadingScreen`, and Options panel never overlap or clip, and `.touch body.retro` stays dominant over `retro.css`.
- **Video-comparison discipline:** when asking the owner to compare with original YouTube footage, ask one precise question (level/scene, timestamp, exact detail). Never judge animation smoothness or jerkiness from 1 fps video sampling.

### Layer 4 — Programmatic Audio & Atmosphere Testing (Solving Model Deafness)
- **Offline synthesis verification (`MusicPlayer.ts`):** render test segments (using synthetic/fixture song JSON + WAVs, never committing real game audio) into `OfflineAudioContext`:
  - Confirm finite samples (`NaN`/`Infinity` count === 0), non-zero RMS on valid fixtures, and peak `< 0.99` (no clipping).
  - Verify DLS pitch ratio (`rootKey`, `fineTuneCents`, `transpose`), region key-range selection, envelope ramp order, and seamless `loop[0]..loop[1]` wrap without DC jumps.
  - Verify dual-deck crossfade monotonicity (outgoing gain descends, incoming rises, evicted deck clears `samples` map).
- **Atmosphere & 3D spatial checks (`AtmospherePlayer.ts`):**
  - Verify `PannerNode` / listener position & orientation sync, loop activate/stop hysteresis (`28 m` / `34 m`, cap `12` loops), ambient transition slot switching, music zone callbacks, and `sampleCurrentAt()` writing into pooled `outVelocity` with zero allocations.
- **Autoplay & graceful degradation:**
  - Trigger `playSong()` while `AudioContext.state === 'suspended'` -> verify it queues and starts after the first `pointerdown`/`keydown`.
  - Test mock mode and `--no-audio` bundles -> verify completely silent, error-free no-op with zero console spam.
- **Motion-to-audio & caption parity:** verify footstep triggers match ground contact & surface type, unarmed (`V`) swings emit no blade swoosh or slash arc, and cutscene captions never display sound-effect filenames.

### Layer 5 — Adversarial State-Machine & Combinatorial Input Fuzzing
- **Combat & movement interleaves:** `block -> attack`, `attack -> dodge`, `attack -> block`, `block -> switch weapon` (wheel, `[`/`]`, `V`), `attack while turning`, `attack -> death`, `climb -> fall -> land`, `swim -> surface -> jump`.
- **Cutscene, death & menu interrupts:** press `Esc`, `F5`, `F9`, `T` (call Arokh before/after awakening), `M`, `Tab`/`J`, `F1`, and `F7` during cutscenes, mid-jump, mid-ride, mid-mover, and on the death screen. Confirm scene input lock blocks every action and cleanly restores controls (including `consumeStepEdges()`) afterwards.
- **Modal stack & pointer-lock recovery:** open/close `MainMenu`, `Options`, `KeyLegend` (`F1`), `MapOverlay` (`M`), and `Quit` card in nested orders; confirm `Esc` dismisses only the top overlay and never drops pointer lock into a dead/frozen state.
- **Browser compatibility:** verify Firefox-safe dodge/descend (`Alt` / `C` alongside `Ctrl`) and verify `Quit` card explains tab closure rather than calling broken `window.close()`.

### Layer 6 — Performance, Memory, On-Demand Packs & Mobile Readiness
- **Frame-rate parity (`fpsdiff`):** run identical deterministic scenes/actions at `60 fps`, `30 fps`, and `20 fps` (simulating phone load) and diff actor poses, travel distances, trap timings, and falling heights.
- **`F3` telemetry budgets:** inspect `drawCalls`, `triangles`, `culledMeshes`, `dpr`, and frame-time p95/p99 across `Low`, `Med`, and `High` presets. Verify distance culling skips animating culled torch flames and keeps `Low` targeting 60 FPS on integrated GPUs.
- **On-demand pack & memory soak test:** cycle across 5+ levels (`loadLevel` -> `unloadLevel` repeatedly) and verify:
  - `EmbeddedBundle` keeps `data/shared.js` plus only the 2 most recent `data/levels/<id>.js` packs.
  - `MapOverlay.unloadLevel()` revokes `blob:` URLs (`URL.revokeObjectURL`).
  - `MusicPlayer.unloadLevel()` and `AtmospherePlayer.unloadLevel()` stop voices and clear buffer caches.
  - `DebrisFx.clear()` and `HazardFx.clear()` return `activeCount`/`auraCount`/`glintCount` to `0` and detach external glint nodes.
  - Note backlog item: verify `gltfCache` growth on level switches once cache eviction is implemented.
- **Distribution smoke tests:** verify multi-file release folder runs via `file://` double-click (classic scripts, zero CORS failures) and inside Android WebView (`file:///android_asset/index.html`) with touch hit-targets >= 44×44 px and safe-area insets respected.

---

## 3. Existing Toolkit Mapping & High-Value Next Checks

### Existing Tools (`pipeline/tools/scenecheck/`)
| Tool | What It Covers |
| --- | --- |
| `probe.js` + `runall.js` | Per-frame scene check across all scenes of a level (T-pose, swing, frozen, sunk, float, carrier, duplicates). |
| `stutter.js` | Angular-speed pops/jerk, loop-seam pops, clip rewind/stall, root stop-go, foot skate, 30 vs 60 fps, live frame-time/pixel diffs. |
| `animtiming.js` | Clips played faster/slower than recorded or cut off early. |
| `posewatch.js` | Props, foot slide, T-pose blends, paused finished clips stuck under later ones, `onCamera` status. |
| `airscan.js` | Airborne/floating walking actors (e.g., Wartoks floating above ground). |
| `behaviour.js` | Rynn's controls with real canvas input (`block`, `attack`, movement, weapon switches). |
| `enemy.js` | Enemy spacing, acceleration, running on the spot, overlap, floating. |
| `collide.js` + `leak.js` | Walk-into checks for doors, gates, solid props, and wall-leak crossings. |
| `reach.js` | Use/pickup reach checks against walls and unbroken barrels. |
| `playthrough_l1.js` | Staged end-to-end Level 1 run through real logic, traps, saves, and death zones. |
| `baseline.js` | Before/after whole-scene trace comparison (requires identical sampling step). |
| `overlaps.py` + `modelcheck.py` + `restrule.py` + `cliptail.py` | Static geometry overlap, model integrity, resting key heights, and clip tail diagnostics. |

### Next High-Value Automated Checks (Closing Current Gaps)
1. **Upper-body overlay harness:** tests `playUpperBody` / `stopUpperBody` during running swings, combo chains, interrupts, missing joints, and `wearBody()` swaps while asserting continuous hip/leg bone motion.
2. **HUD viewport overlap & cascade audit:** headless DOM sweep asserting zero bounding-box collisions across the 5 viewport presets in default, `body.retro`, and `.touch body.retro` modes.
3. **Web Audio offline harness:** tests `MusicPlayer` & `AtmospherePlayer` against minimal synthetic fixtures (RMS/peak/NaN, loop seam delta, crossfade ramp, silent `--no-audio` fallback).
4. **Destructible debris & hazard FX smoke check:** confirms `DebrisFx` bounces/settles with `resolveBounce`, recycles cleanly at pool cap, and `HazardFx` detaches all glints cleanly on `clear()`.
5. **Cross-level switch & resource-leak soak:** switches levels repeatedly while recording `performance.memory` (when available), active Web Audio nodes, active `THREE` geometries/materials, and `blob:` URL revocations.
6. **Remaining `TESTING_GUIDE` gameplay gaps:** enemies vs walls/doors/props, water/swimming/drowning, Arokh flight collisions & flame breath cone, ladders post-fix, touch controls on real hardware, and the 32 scenes lacking dedicated cameras.

---

## 4. Hard-Won Traps & Anti-Patterns

- **Do not edit engine code while a browser test runs:** Vite HMR reloads the page and corrupts/loses the run.
- **Throttled panes lie:** hidden/background tabs can run at 1.5–10 fps while reporting visible, producing bogus counts (e.g., 83 swings for one Wartok).
- **Paused-loop screenshots can be black:** confirm with an explicit `renderer.render()` + `gl.readPixels()` check before reporting a black screen.
- **Advancing scenes while checking them:** pause the loop (`e.setPaused(true)`) while a checker drives the scene, then unpause afterwards.
- **`onCamera` is frustum-only, not occlusion:** always cast a camera-to-actor ray against drawn terrain before calling an actor visible/hidden.
- **`&god` breaks death-zone tests:** never leave `&god` enabled when validating fall damage, pits, or respawn transitions.
- **Keep export directories clean:** foreign `zz_*` helper files copied into a bundle cause the exporter/validator to refuse the folder — remove them immediately after use.
- **Match `baseline.js` sampling steps:** comparing traces sampled at different `dt` values produces false diffs.
- **Watch substring clip matching:** generic clip names (e.g., `crouch_guard` matching `"guard"`) can silently hijack unrelated actions.
- **Save determinism around movers:** saving while a mover is in motion produces reload diffs unless paused or verified across exact mover phase.
- **Scene checker ground ray vs roofs:** rays starting at head height can hit eaves/roofs and misreport indoor actors as sunk.
- **`stutter.js` stale output:** if a scene fails to start, `stutter.js` can repeat the prior result — always verify the scene ID and frame count.
- **Do not commit test artifacts:** temporary scripts/logs/screenshots belong in gitignored `pipeline/tmp/`, never in git or outside the project folder.

---

## 5. Compact Owner-Ready Test Report Template

```markdown
### Test Report — <scope> (`<commit>` · `v<version>` · `<bundle rev>`)
- **Serve link:** `http://127.0.0.1:5191/?level=<id>&cheats` (measured `<fps>` fps / `<mode>`)
- **Gates:** `build` pass/fail · `check` pass/fail · `innerHTML` 0 · hot-path allocs 0 · privacy clean

| Check | Result | Value / Detail | Evidence (`confirmed`/`measured`/`seen`/`unknown`) | vs Original |
| --- | --- | --- | --- | --- |
| `<case>` | Pass/Fail | `<exact numbers, bone angles, speed, drawCalls>` | `measured` / `seen` / `confirmed` | matches / differs / unknown |

- **New findings (bugs only, no guesses):**
  1. `<level/scene, timestamp/coords, actor, symptom, repro steps, cause or "unknown">`
- **Regressions checked:** `<list adjacent controls/views retested>`
- **Open owner question (if files can't answer):** `<one precise video timestamp + what to look at>`
```
