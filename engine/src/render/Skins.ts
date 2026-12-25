import * as THREE from 'three';
import { placeUniforms } from './SurfaceLight';
import {
  getNextSkinId,
  getSkinPreset,
  isValidSkinId,
  SKIN_CATALOG,
  type ArokhPalette,
  type RGBTuple,
  type RynnPalette,
  type SkinTarget,
} from './SkinCatalog';

/**
 * Optional looks for Rynn and Arokh, made at runtime by recolouring the original textures in memory (no files are
 * written or shipped). Preset metadata and palettes live in SkinCatalog.ts; "original" restores the game's look.
 * The choice is kept in localStorage under "drakan.skins" (game data only).
 */

export type { SkinTarget } from './SkinCatalog';

export const SKINS: Record<SkinTarget, readonly { id: string; label: string }[]> = {
  rynn: SKIN_CATALOG.rynn.map((preset) => ({ id: preset.id, label: preset.label })),
  arokh: SKIN_CATALOG.arokh.map((preset) => ({ id: preset.id, label: preset.label })),
};

const STORAGE_KEY = 'drakan.skins';

export function loadSkinChoice(): Record<SkinTarget, string> {
  const fallback = { rynn: 'original', arokh: 'original' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Record<SkinTarget, unknown>> | null;
    const pick = (t: SkinTarget): string => (isValidSkinId(t, raw?.[t]) ? raw[t] : 'original');
    return raw ? { rynn: pick('rynn'), arokh: pick('arokh') } : fallback;
  } catch {
    return fallback;
  }
}

export function saveSkinChoice(choice: Record<SkinTarget, string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // storage full or blocked: the choice lasts until the page closes
  }
}

/** Next skin of a target (for the quick keys). */
export function nextSkin(target: SkinTarget, current: string): string {
  return getNextSkinId(target, current);
}

interface Original {
  map: THREE.Texture | null;
  emissive: THREE.Color | null;
  emissiveMap: THREE.Texture | null;
  emissiveIntensity: number;
  roughness: number | undefined;
  metalness: number | undefined;
}

type PixelRGBA = [number, number, number, number];
type Recolour = (
  r: number,
  g: number,
  b: number,
  a: number,
  v: number,
  u: number,
  out: PixelRGBA,
) => void;
/** Makes a recolour for a sheet: its width, the brightness threshold for glow pixels, and its height. */
type RecolourFactory = (width: number, bright: number, height: number) => Recolour;

/** Where the trouser legs lie on Rynn's body sheet: left of SHORTS_U, and below SHORTS_V the legs are bare. */
const SHORTS_U = 0.64;
/** The top is the upper part of the sheet only; the belt and the seat of the trousers below it stay brown. */
const TOP_V = 0.3;
const SHORTS_V = 0.66;
/** Default share of each dragon sheet that glows as bright cracks/edges. */
const GLOW_SHARE = 0.035;

function writeMix(
  out: PixelRGBA,
  ar: number,
  ag: number,
  ab: number,
  br: number,
  bg: number,
  bb: number,
  t: number,
): void {
  out[0] = ar + (br - ar) * t;
  out[1] = ag + (bg - ag) * t;
  out[2] = ab + (bb - ab) * t;
}

/** Rynn "Adventurer": exact preserved tomb-explorer recolour. */
function adventurer(texWidth: number): Recolour {
  const body = texWidth >= 256;
  return (r, g, b, _a, v, u, out) => {
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (!body) {
      const hair = Math.min(1, Math.max(0, (150 - r) / 60));
      writeMix(out, r, g, b, lum * 0.9 + 18, lum * 0.55 + 8, lum * 0.3 + 4, hair);
      return;
    }
    const cloth = Math.min(1, Math.max(0, (150 - r) / 50));
    const k = Math.min(1.6, 0.35 + lum / 70);
    if (v < TOP_V) {
      writeMix(out, r, g, b, 100 * k, 128 * k, 104 * k, cloth);
      return;
    }
    if (u < SHORTS_U && v > SHORTS_V) {
      const s = 0.75 + Math.min(0.35, lum / 160);
      writeMix(out, r, g, b, 226 * s, 132 * s, 82 * s, cloth);
      return;
    }
    writeMix(out, r, g, b, 112 * k, 70 * k, 34 * k, cloth);
  };
}

/** Generic palette-driven recolour for Rynn outfits (Order Knight, Shadow Stalker, future presets). */
function makeRynnPaletteRecolour(palette: RynnPalette): RecolourFactory {
  return (texWidth) => {
    const body = texWidth >= 256;
    const [tr, tg, tb] = palette.topRgb;
    const [br, bg, bb] = palette.bottomRgb;
    const [hr, hg, hb] = palette.hairRgb;
    const bare = palette.bareLegRgb;
    return (r, g, b, _a, v, u, out) => {
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      if (!body) {
        const hair = Math.min(1, Math.max(0, (150 - r) / 60));
        const hk = 0.35 + lum / 110;
        writeMix(out, r, g, b, hr * hk, hg * hk, hb * hk, hair);
        return;
      }
      const cloth = Math.min(1, Math.max(0, (150 - r) / 50));
      const k = Math.min(1.6, 0.35 + lum / 70);
      if (v < TOP_V) {
        writeMix(out, r, g, b, tr * k, tg * k, tb * k, cloth);
        return;
      }
      if (bare && u < SHORTS_U && v > SHORTS_V) {
        const s = 0.75 + Math.min(0.35, lum / 160);
        writeMix(out, r, g, b, bare[0] * s, bare[1] * s, bare[2] * s, cloth);
        return;
      }
      writeMix(out, r, g, b, br * k, bg * k, bb * k, cloth);
    };
  };
}

/** Subtle emissive accent trim for high-luminance armor details on Rynn's body sheet. */
function makeRynnAccentGlow(rgb: RGBTuple): RecolourFactory {
  return (texWidth, bright) => {
    const body = texWidth >= 256;
    const [gr, gg, gb] = rgb;
    return (r, g, b, _a, v, _u, out) => {
      if (!body || v >= TOP_V + 0.08) {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        return;
      }
      const cloth = Math.min(1, Math.max(0, (150 - r) / 50));
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const edge = Math.min(1, Math.max(0, (lum - bright * 0.72) / 36)) * cloth;
      out[0] = gr * edge;
      out[1] = gg * edge;
      out[2] = gb * edge;
    };
  };
}

/** Arokh "Black Dragon": exact preserved soot-black iron & crimson wings recolour. */
function blackDragon(texWidth: number, _bright: number, texHeight = texWidth): Recolour {
  const wing = texWidth === 2 * texHeight;
  return (r, g, b, _a, _v, _u, out) => {
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (wing) {
      const membrane = Math.min(1, Math.max(0, (lum - 3) / 14));
      const k = Math.min(1.3, 0.6 + lum / 50);
      writeMix(out, 8, 5, 5, 112 * k, 10 * k, 12 * k, membrane);
      return;
    }
    const iron = 6 + lum * 0.15;
    const warm = Math.max(0, r - b) / 255;
    out[0] = iron + 28 * warm;
    out[1] = iron * 0.8;
    out[2] = iron * 0.85;
  };
}

function blackDragonGlow(texWidth: number, bright: number, texHeight = texWidth): Recolour {
  const wing = texWidth === 2 * texHeight;
  return (r, g, b, _a, _v, _u, out) => {
    if (wing) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      return;
    }
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    const hot = Math.min(1, Math.max(0, (lum - bright) / 30));
    out[0] = 255 * hot;
    out[1] = (90 + 90 * hot) * hot;
    out[2] = 20 * hot * hot;
  };
}

/** Generic palette-driven recolour for Arokh dragon skins (Frost Wyrm, Ancient Gold, future presets). */
function makeArokhPaletteRecolour(palette: ArokhPalette): RecolourFactory {
  return (texWidth, _bright, texHeight = texWidth) => {
    const wing = texWidth === 2 * texHeight;
    const [pbr, pbg, pbb] = palette.plateBaseRgb;
    const [wsr, wsg, wsb] = palette.warmShiftRgb;
    const [wbr, wbg, wbb] = palette.wingBoneRgb;
    const [wmr, wmg, wmb] = palette.wingMembraneRgb;
    const lumScale = palette.plateLumScale;
    return (r, g, b, _a, _v, _u, out) => {
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      if (wing) {
        const membrane = Math.min(1, Math.max(0, (lum - 3) / 14));
        const k = Math.min(1.35, 0.55 + lum / 48);
        writeMix(out, wbr, wbg, wbb, wmr * k, wmg * k, wmb * k, membrane);
        return;
      }
      const warm = Math.max(0, r - b) / 255;
      out[0] = pbr + lum * lumScale + wsr * warm;
      out[1] = pbg + lum * lumScale * 0.92 + wsg * warm;
      out[2] = pbb + lum * lumScale * 0.88 + wsb * warm;
    };
  };
}

function makeArokhGlowRecolour(glowRgb: RGBTuple): RecolourFactory {
  return (texWidth, bright, texHeight = texWidth) => {
    const wing = texWidth === 2 * texHeight;
    const [gr, gg, gb] = glowRgb;
    return (r, g, b, _a, _v, _u, out) => {
      if (wing) {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        return;
      }
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const hot = Math.min(1, Math.max(0, (lum - bright) / 30));
      out[0] = gr * hot;
      out[1] = gg * hot;
      out[2] = gb * hot;
    };
  };
}

function recolour(src: THREE.Texture, fn: RecolourFactory, glowShare = GLOW_SHARE): THREE.Texture | null {
  const img = src.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width || !img.height) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return null;
  }
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    hist[Math.min(255, Math.round(0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]))] += 1;
  }
  let bright = 255;
  for (let seen = 0, need = (px.length / 4) * glowShare; bright > 0 && seen < need; bright -= 1) {
    seen += hist[bright];
  }
  const f = fn(canvas.width, bright, canvas.height);
  const out: PixelRGBA = [0, 0, 0, 255];
  for (let i = 0; i < px.length; i += 4) {
    const n = i / 4;
    const y = Math.floor(n / canvas.width);
    const x = n - y * canvas.width;
    out[0] = px[i];
    out[1] = px[i + 1];
    out[2] = px[i + 2];
    out[3] = px[i + 3];
    // glTF textures are not flipped: row 0 is the top of the sheet (v = 0)
    f(px[i], px[i + 1], px[i + 2], px[i + 3], y / canvas.height, x / canvas.width, out);
    px[i] = out[0];
    px[i + 1] = out[1];
    px[i + 2] = out[2];
    px[i + 3] = out[3];
  }
  ctx.putImageData(data, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = src.flipY;
  tex.wrapS = src.wrapS;
  tex.wrapT = src.wrapT;
  tex.magFilter = src.magFilter;
  tex.minFilter = src.minFilter;
  tex.colorSpace = src.colorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Cache of recoloured textures per original texture and skin, so switching back and forth costs nothing. */
const cache = new WeakMap<THREE.Texture, Map<string, THREE.Texture | null>>();

function cached(src: THREE.Texture, key: string, make: () => THREE.Texture | null): THREE.Texture | null {
  let m = cache.get(src);
  if (!m) {
    m = new Map();
    cache.set(src, m);
  }
  if (!m.has(key)) {
    m.set(key, make());
  }
  return m.get(key) ?? null;
}

/**
 * Marks the lower jaw as attribute "steel" (0..1): the black dragon wears a steel plate there. Arokh's jaw bone moves
 * no vertices, so the jaw is found by shape: vertices that follow the head bone and lie low on the head (bind pose).
 */
function markJaw(mesh: THREE.SkinnedMesh): boolean {
  const geo = mesh.geometry;
  if (geo.getAttribute('steel')) {
    return true;
  }
  const skeleton = mesh.skeleton;
  const head = skeleton?.bones.findIndex((bone) => /head/i.test(bone.name)) ?? -1;
  const idx = geo.getAttribute('skinIndex');
  const wt = geo.getAttribute('skinWeight');
  const pos = geo.getAttribute('position');
  if (head < 0 || !idx || !wt || !pos) {
    return false;
  }
  const pivotY = new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[head].clone().invert()).y;
  const steel = new Float32Array(idx.count);
  for (let i = 0; i < idx.count; i += 1) {
    let w = 0;
    for (let k = 0; k < 4; k += 1) {
      if (idx.getComponent(i, k) === head) {
        w += wt.getComponent(i, k);
      }
    }
    const below = pivotY - pos.getY(i);
    steel[i] = w * Math.min(1, Math.max(0, (below - 0.1) / 0.08));
  }
  geo.setAttribute('steel', new THREE.BufferAttribute(steel, 1));
  return true;
}

/** Mixes the texture towards brushed steel where the "steel" attribute is set (keeps the old texture's detail). */
function steelShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
  placeUniforms(shader);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float steel;\nvarying float vSteel;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSteel = steel;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSteel;')
    .replace(
      '#include <map_fragment>',
      '#include <map_fragment>\n' +
        'float plate = clamp(vSteel * 1.5, 0.0, 1.0);\n' +
        'float grain = clamp(dot(diffuseColor.rgb, vec3(0.6, 0.3, 0.1)) * 6.0, 0.0, 1.0);\n' +
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.47) * (0.55 + 0.6 * grain), plate);',
    )
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - clamp(vSteel * 1.5, 0.0, 1.0);',
    );
}

/** Put a skin on a loaded model (Rynn's avatar or Arokh). Safe to call again with another skin or "original". */
export function applySkin(root: THREE.Object3D, target: SkinTarget, skin: string): void {
  const preset = getSkinPreset(target, skin);
  const useSteelJaw = Boolean(preset?.material.steelJawPlate);

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) {
      return;
    }
    const plated =
      target === 'arokh' &&
      useSteelJaw &&
      (mesh as THREE.SkinnedMesh).isSkinnedMesh &&
      markJaw(mesh as THREE.SkinnedMesh);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const m = mat as THREE.MeshStandardMaterial;
      if (!('map' in m)) {
        continue;
      }
      const orig = (m.userData.skinOriginal ??= {
        map: m.map ?? null,
        emissive: m.emissive ? m.emissive.clone() : null,
        emissiveMap: m.emissiveMap ?? null,
        emissiveIntensity: m.emissiveIntensity ?? 1,
        roughness: m.roughness,
        metalness: m.metalness,
      }) as Original;

      if (orig.roughness !== undefined) {
        m.roughness = orig.roughness;
      }
      if (orig.metalness !== undefined) {
        m.metalness = orig.metalness;
      }
      m.map = orig.map;
      if (orig.emissive && m.emissive) {
        m.emissive.copy(orig.emissive);
      }
      m.emissiveMap = orig.emissiveMap;
      m.emissiveIntensity = orig.emissiveIntensity;

      if (preset && !preset.isOriginal && orig.map) {
        const srcMap = orig.map;
        if (target === 'rynn') {
          if (skin === 'adventurer') {
            m.map = cached(srcMap, skin, () => recolour(srcMap, adventurer)) ?? srcMap;
          } else if (preset.palette?.kind === 'rynn') {
            const rynnPalette = preset.palette;
            m.map =
              cached(srcMap, skin, () => recolour(srcMap, makeRynnPaletteRecolour(rynnPalette))) ?? srcMap;
            if (rynnPalette.accentEmissiveRgb && m.emissive) {
              const glowRgb = rynnPalette.accentEmissiveRgb;
              const glow = cached(srcMap, `${skin}:glow`, () => recolour(srcMap, makeRynnAccentGlow(glowRgb)));
              if (glow) {
                m.emissiveMap = glow;
                m.emissive.setRGB(1, 1, 1);
                m.emissiveIntensity = preset.material.emissiveIntensity ?? 0.45;
              }
            }
          }
        } else if (target === 'arokh') {
          if (skin === 'black_dragon') {
            m.map = cached(srcMap, skin, () => recolour(srcMap, blackDragon)) ?? srcMap;
            const glow = cached(srcMap, `${skin}:glow`, () => recolour(srcMap, blackDragonGlow));
            if (glow && m.emissive) {
              m.emissiveMap = glow;
              m.emissive.setRGB(1, 1, 1);
              m.emissiveIntensity = preset.material.emissiveIntensity ?? 1.6;
            }
          } else if (preset.palette?.kind === 'arokh') {
            const arokhPalette = preset.palette;
            const glowShare = arokhPalette.glowShare ?? GLOW_SHARE;
            m.map =
              cached(srcMap, skin, () => recolour(srcMap, makeArokhPaletteRecolour(arokhPalette), glowShare)) ?? srcMap;
            if (arokhPalette.glowRgb && m.emissive) {
              const glowRgb = arokhPalette.glowRgb;
              const glow = cached(srcMap, `${skin}:glow`, () => recolour(srcMap, makeArokhGlowRecolour(glowRgb), glowShare));
              if (glow) {
                m.emissiveMap = glow;
                m.emissive.setRGB(1, 1, 1);
                m.emissiveIntensity = preset.material.emissiveIntensity ?? 1.2;
              }
            }
          }
        }

        const srcImg = orig.map.image as { width?: number } | undefined;
        const applySurfaceTuning = target !== 'rynn' || (srcImg?.width ?? 0) >= 256;
        if (applySurfaceTuning && orig.roughness !== undefined && preset.material.roughness !== undefined) {
          m.roughness = preset.material.roughness;
        }
        if (applySurfaceTuning && orig.metalness !== undefined && preset.material.metalness !== undefined) {
          m.metalness = preset.material.metalness;
        }
      }

      // The steel jaw plate of the black dragon (the shader reads 0 where a mesh has no "steel" attribute).
      m.onBeforeCompile = plated ? steelShader : placeUniforms;
      m.customProgramCacheKey = () => (plated ? 'skin-steel-jaw' : '');
      m.needsUpdate = true;
    }
  });
}
