# Creative Vision — Visuals, Skins, HUD & Easter Eggs

Concise creative spec guiding `engine/src/render/` and `engine/src/ui/` for `drakan-remake`.

## 1. Visual Pillars
- **Respect the 1999 Silhouette:** Preserve Drakan's dark-fantasy silhouettes, warm torch/gold accents, and iconic red-orb HUD before layering modern refinements.
- **Zero Extra Binary Assets for Skins:** All alternate looks are generated at runtime by recolouring original textures in memory and caching them per texture (`SkinCatalog.ts` + `Skins.ts`). No copyrighted textures or extra binaries are shipped.
- **Readable on Desktop & Mobile:** High figure-ground contrast, crisp typography, and honest pre-alpha status badges (`v0.1.0-pre-alpha` in UI, internal `bundle r<N>` confined to `F3`).

---

## 2. Rynn & Arokh Skin Presets

Registered in `engine/src/render/SkinCatalog.ts` and applied through `engine/src/render/Skins.ts`. Cycling works via `F7` (Rynn) / `Shift+F7` (Arokh) or the Options menu swatch cards.

### Rynn (`body` sheet >= 256 px, `face/hair` sheets < 256 px)
Skin tones remain preserved by luminance/red-channel masking; only leather/cloth and hair pixels shift.

| Preset ID | Name | Palette (`swatch`) | Texture & Material Rules |
| --- | --- | --- | --- |
| `original` | Original | `#5c3d28` `#c88c66` `#3d281c` | Restores retail textures, roughness, and metalness unchanged. |
| `adventurer` | Adventurer | `#648068` `#704622` `#e28452` | Sage-green upper top (`v < 0.30`), olive-brown shorts, warm skin-toned lower legs (`u < 0.64 && v > 0.66`), chestnut hair. |
| `order_knight` | Order of the Flame Knight | `#b8bec8` `#8c2228` `#d4a64a` | Burnished silver upper armor, deep crimson lower leather, dark auburn hair, subtle gold trim emissive (`0.45`), `roughness: 0.42`, `metalness: 0.48`. |
| `shadow_stalker` | Shadow Stalker | `#2c3038` `#44304c` `#181a20` | Matte charcoal torso, muted plum leggings, raven hair, `roughness: 0.72`, `metalness: 0.12`. |

### Arokh (body sheets vs. 2:1 wing sheets)
Wing sheets (`width === 2 * height`) tint bones and membranes separately and do not emit glow. Body sheets shift scales and apply optional emissive glow to the brightest `3.5–4.5%` pixels.

| Preset ID | Name | Palette (`swatch`) | Texture & Material Rules |
| --- | --- | --- | --- |
| `original` | Original Red | `#9b2c20` `#6e1f17` `#d18a3a` | Restores retail crimson scales and wing leather unchanged. |
| `black_dragon` | Black Dragon | `#181518` `#d94814` `#6b7078` | Soot-black iron plates, crimson wing membranes, molten orange/yellow emissive seams (`1.6`), brushed steel lower jaw plate shader, `roughness: 0.45`, `metalness: 0.35`. |
| `frost_wyrm` | Frost Wyrm | `#4b7a9b` `#8ed8f8` `#c8e9ff` | Glacial slate-blue scales, frosted ice wing membranes, pale cyan edge glow (`1.35`, `4.5%` share), `roughness: 0.38`, `metalness: 0.28`. |
| `ancient_gold` | Ancient Gold | `#b8882e` `#6f4818` `#ffd26a` | Sun-forged bronze/gold plates, warm chestnut wing bones, soft amber edge glow (`1.15`, `4.0%` share), `roughness: 0.36`, `metalness: 0.62`. |

---

## 3. Modern-Retro HUD & Level Loading Screen

### In-Game HUD Redesign Direction
- **Identity:** Dark obsidian-bronze plates framed by thin antique gold hairlines (already supported in `retro.css` when `menu/icons/*.png` exist; clean flat dark-glass fallback otherwise).
- **Status Anchor (Bottom-Left):** Iconic red health orb held by the gold claw, compact weapon name + potion chips + active key pills. Armor pill hugs the orb rim.
- **Flight HUD (Bottom-Center):** Safe DOM builder (`engine/src/ui/FlightHud.ts`, zero `innerHTML`) sharing `FLIGHT_HUD_HINT` from `KeyLegend.ts` with crimson HP and amber flame-energy bars.
- **Version Honesty (Top-Left / Menu):** Game version `v0.1.0-pre-alpha` on a crisp badge; exporter bundle revision (`bundle r9`) shown strictly inside `F3` alongside draw-call and culled-mesh stats.
- **Browser-Safe Main Menu:** `Quit` works from both title and pause screens via a dismissible dark-gold card explaining tab closure vs. resume.
- **Future Additions:** Compact enemy health bar on lock/hit, subtle compass ticks for quest exits, and an unobtrusive weapon wheel/empty-hands slot.

### Level Loading Screen Concept
- **Full-Bleed Original Artwork:** Display the target level's `menu/` chapter image (darkened with radial vignette and warm amber edge glow) instead of a plain `"Loading..."` line.
- **Progress Strip:** Thin gold-rimmed determinate bar bottom-center tracking `world.glb` -> `world_visual.glb` -> entity/audio warm-up stages, with stage label (`Loading geometry...`, `Preparing actors...`).
- **Title & Control Card:** Centered serif chapter title (`RUINED VILLAGE`) plus one concise rotating tip (e.g., Firefox-safe `Alt`/`C` dodge, `T` to summon Arokh, `F7` for looks). Smooth `200 ms` fade-out on frame ready.

---

## 4. Creative Easter Egg — Geralt the White Bunny

- **Module:** `engine/src/render/GeraltBunny.ts` (self-contained, zero external assets, zero per-frame allocations).
- **Silhouette & Charm:**
  - Plump fluffy white body, rounded haunches, chest fluff, four tucked paws, round cotton tail.
  - Big puffy white cheeks, tiny blush-pink nose, tall upright ears with pale pink inner strips.
  - **Signature vertical white fur crest/tuft** standing upright on top of his head (3 overlapping tapered spikes).
  - **Stern little dark eyes** beneath angled brow ridges for an adorably serious monster-hunter glare.
  - **Two miniature crossed swords** strapped across his back on a dark leather cross-harness with a tiny chest medallion: one gleaming **silver** sword (V-shaped crossguard) and one darker **steel** sword (straight crossguard).
- **Behavior:**
  - **Idle:** Gentle breathing cycle, subtle head bob, asymmetric ear twitches, tiny tail sway.
  - **`pet()` / `onPet()`:** Two joyful parabolic hops with squash-and-stretch, playful 360-degree turn, perked ear wiggle, and 3 preallocated golden/rose sparkle octahedrons orbiting upward.
- **Planned Placement:** Tucked in a quiet cozy corner of Ruined Village (next to a ruined cottage garden or hay bales) with an `[E] Pet Geralt` interactable prompt in the next core wiring pass.
