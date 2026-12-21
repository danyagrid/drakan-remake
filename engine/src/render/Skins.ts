import * as THREE from 'three';

/**
 * Optional looks for Rynn and Arokh, made at runtime by recolouring the original textures in memory (no files are
 * written or shipped). Our own designs, inspired by famous adventurers and dragons; "original" restores the game's look.
 *  - Rynn "Adventurer": sage-green top, olive-khaki trousers, dark brown hair, a tomb-explorer look.
 *  - Arokh "Black Dragon": soot-black armour plates with glowing molten seams, a cataclysm-dragon look.
 * The choice is kept in localStorage under "drakan.skins" (game data only).
 */

export type SkinTarget = 'rynn' | 'arokh';

export const SKINS: Record<SkinTarget, readonly { id: string; label: string }[]> = {
  rynn: [
    { id: 'original', label: 'Original' },
    { id: 'adventurer', label: 'Adventurer (tomb explorer)' },
  ],
  arokh: [
    { id: 'original', label: 'Original' },
    { id: 'black_dragon', label: 'Black Dragon (molten seams)' },
  ],
};

const STORAGE_KEY = 'drakan.skins';

export function loadSkinChoice(): Record<SkinTarget, string> {
  const fallback = { rynn: 'original', arokh: 'original' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Record<SkinTarget, unknown>> | null;
    const pick = (t: SkinTarget): string =>
      typeof raw?.[t] === 'string' && SKINS[t].some((s) => s.id === raw[t]) ? (raw[t] as string) : 'original';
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
  const list = SKINS[target];
  const i = list.findIndex((s) => s.id === current);
  return list[(i + 1) % list.length].id;
}

interface Original {
  map: THREE.Texture | null;
  emissive: THREE.Color | null;
  emissiveMap: THREE.Texture | null;
  emissiveIntensity: number;
  roughness: number | undefined;
  metalness: number | undefined;
}

type Recolour = (r: number, g: number, b: number, a: number, v: number, u: number) => [number, number, number, number?];
/** Makes a recolour for a sheet: its width, and the brightness above which its brightest few percent of pixels (GLOW_SHARE) lie. */
type RecolourFactory = (width: number, bright: number, height: number) => Recolour;

/** Rynn: the bright pixels are skin and stay; the dark leather becomes a sage-green top above the waist and brown
 * shorts below: the lower trouser legs are painted in her skin tone (the model keeps full-length legs). */
function adventurer(texWidth: number): Recolour {
  const body = texWidth >= 256; // the body sheet; smaller sheets are face and hair
  return (r, g, b, _a, v, u) => {
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (!body) {
      // hair and brows: deep chestnut; the face (bright) stays
      const hair = Math.min(1, Math.max(0, (150 - r) / 60));
      return mix([r, g, b], [lum * 0.9 + 18, lum * 0.55 + 8, lum * 0.3 + 4], hair);
    }
    const cloth = Math.min(1, Math.max(0, (150 - r) / 50)); // 0 = skin, 1 = leather
    const k = Math.min(1.6, 0.35 + lum / 70);
    if (v < TOP_V) {
      return mix([r, g, b], [100 * k, 128 * k, 104 * k], cloth); // sage-green top
    }
    if (u < SHORTS_U && v > SHORTS_V) {
      // bare legs below the shorts: skin shaded by the old folds
      const s = 0.75 + Math.min(0.35, lum / 160);
      return mix([r, g, b], [226 * s, 132 * s, 82 * s], cloth);
    }
    return mix([r, g, b], [112 * k, 70 * k, 34 * k], cloth); // brown shorts
  };
}

/** Where the trouser legs lie on Rynn's body sheet: left of SHORTS_U, and below SHORTS_V the legs are bare. */
const SHORTS_U = 0.64;
/** The top is the upper part of the sheet only; the belt and the seat of the trousers below it stay brown. */
const TOP_V = 0.3;
const SHORTS_V = 0.66;

/** Arokh: everything turns to dark iron; the brightest scales glow like lava between black plates. */
function blackDragon(texWidth: number, _bright: number, texHeight = texWidth): Recolour {
  const wing = texWidth === 2 * texHeight; // the wing sheets are the only 2:1 ones
  return (r, g, b) => {
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (wing) {
      // blood-red membrane between black bones
      // the original wing sheet is very dark (median brightness 10 of 255): only the darkest lines are bones
      const membrane = Math.min(1, Math.max(0, (lum - 3) / 14));
      const k = Math.min(1.3, 0.6 + lum / 50);
      return mix([8, 5, 5], [112 * k, 10 * k, 12 * k], membrane); // dark crimson
    }
    // black plates; the warm parts of the old scales turn to a deep red
    // near-black plates with only a hint of deep red in the warm parts of the old scales
    const iron = 6 + lum * 0.15;
    const warm = Math.max(0, r - b) / 255;
    return [iron + 28 * warm, iron * 0.8, iron * 0.85];
  };
}

function blackDragonGlow(texWidth: number, bright: number, texHeight = texWidth): Recolour {
  const wing = texWidth === 2 * texHeight; // the red wings do not glow
  return (r, g, b) => {
    if (wing) {
      return [0, 0, 0];
    }
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    const hot = Math.min(1, Math.max(0, (lum - bright) / 30)); // the brightest scales and edges of each sheet glow
    return [255 * hot, (90 + 90 * hot) * hot, 20 * hot * hot]; // lava: orange, yellow at the hottest
  };
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function recolour(src: THREE.Texture, fn: RecolourFactory): THREE.Texture | null {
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
  for (let seen = 0, need = (px.length / 4) * GLOW_SHARE; bright > 0 && seen < need; bright -= 1) {
    seen += hist[bright];
  }
  const f = fn(canvas.width, bright, canvas.height);
  for (let i = 0; i < px.length; i += 4) {
    const n = i / 4;
    const y = Math.floor(n / canvas.width);
    const x = n - y * canvas.width;
    // glTF textures are not flipped: row 0 is the top of the sheet (v = 0)
    const [r, g, b, a] = f(px[i], px[i + 1], px[i + 2], px[i + 3], y / canvas.height, x / canvas.width);
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
    if (a !== undefined) {
      px[i + 3] = a;
    }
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
/** Share of each dragon sheet that glows as lava cracks (only a few places). */
const GLOW_SHARE = 0.035;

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
    const below = pivotY - pos.getY(i); // the head spans about 0.25 m above to 0.28 m below its pivot
    steel[i] = w * Math.min(1, Math.max(0, (below - 0.1) / 0.08));
  }
  geo.setAttribute('steel', new THREE.BufferAttribute(steel, 1));
  return true;
}

/** Mixes the texture towards brushed steel where the "steel" attribute is set (keeps the old texture's detail). */
function steelShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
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
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - clamp(vSteel * 1.5, 0.0, 1.0);');
}

/** Put a skin on a loaded model (Rynn's avatar or Arokh). Safe to call again with another skin or "original". */
export function applySkin(root: THREE.Object3D, target: SkinTarget, skin: string): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) {
      return;
    }
    const plated = target === 'arokh' && skin === 'black_dragon' && (mesh as THREE.SkinnedMesh).isSkinnedMesh
      && markJaw(mesh as THREE.SkinnedMesh);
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
      // back to the original first
      m.map = orig.map;
      if (orig.emissive && m.emissive) {
        m.emissive.copy(orig.emissive);
      }
      m.emissiveMap = orig.emissiveMap;
      m.emissiveIntensity = orig.emissiveIntensity;
      if (skin !== 'original' && orig.map) {
        if (target === 'rynn' && skin === 'adventurer') {
          m.map = cached(orig.map, skin, () => recolour(orig.map as THREE.Texture, adventurer)) ?? orig.map;
        } else if (target === 'arokh' && skin === 'black_dragon') {
          m.map = cached(orig.map, skin, () => recolour(orig.map as THREE.Texture, blackDragon)) ?? orig.map;
          const glow = cached(orig.map, `${skin}:glow`, () => recolour(orig.map as THREE.Texture, blackDragonGlow));
          if (glow && m.emissive) {
            m.emissiveMap = glow;
            m.emissive.setRGB(1, 1, 1);
            m.emissiveIntensity = 1.6;
          }
          if (orig.roughness !== undefined) {
            m.roughness = 0.45; // slightly glossy plates
            m.metalness = 0.35;
          }
        }
      }
      // the steel jaw plate of the black dragon (the shader reads 0 where a mesh has no "steel" attribute)
      m.onBeforeCompile = plated ? steelShader : () => {};
      m.customProgramCacheKey = () => (plated ? 'skin-steel-jaw' : '');
      m.needsUpdate = true;
    }
  });
}
