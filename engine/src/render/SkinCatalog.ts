/**
 * Typed skin palette and material preset catalog for Rynn and Arokh.
 * Implements the designs documented in docs/CREATIVE_VISION.md with zero extra binary assets
 * and zero per-frame allocations (frozen static registries + pre-indexed Map lookups).
 */

export type SkinTarget = 'rynn' | 'arokh';

export type RynnSkinId = 'original' | 'adventurer' | 'order_knight' | 'shadow_stalker';
export type ArokhSkinId = 'original' | 'black_dragon' | 'frost_wyrm' | 'ancient_gold';
export type SkinId = RynnSkinId | ArokhSkinId;

export type RGBTuple = readonly [number, number, number];

export interface SkinMaterialTuning {
  readonly roughness?: number;
  readonly metalness?: number;
  readonly emissiveIntensity?: number;
  readonly steelJawPlate?: boolean;
}

export interface RynnPalette {
  readonly kind: 'rynn';
  /** Upper torso garment tint base (0..255). */
  readonly topRgb: RGBTuple;
  /** Lower garment / trousers / greaves tint base (0..255). */
  readonly bottomRgb: RGBTuple;
  /** Optional bare lower-leg skin tone (Adventurer shorts silhouette). */
  readonly bareLegRgb?: RGBTuple;
  /** Hair & eyebrow tint base (0..255). */
  readonly hairRgb: RGBTuple;
  /** Optional subtle emissive trim color on brightest garment highlights. */
  readonly accentEmissiveRgb?: RGBTuple;
}

export interface ArokhPalette {
  readonly kind: 'arokh';
  /** Base shadow floor added to scale plates (0..255). */
  readonly plateBaseRgb: RGBTuple;
  /** Luminance scale multiplier applied across body scales. */
  readonly plateLumScale: number;
  /** Extra RGB shift driven by warm channel delta (r - b). */
  readonly warmShiftRgb: RGBTuple;
  /** Wing bone RGB (darkest veins/bones on 2:1 wing sheets). */
  readonly wingBoneRgb: RGBTuple;
  /** Wing membrane RGB tint base. */
  readonly wingMembraneRgb: RGBTuple;
  /** Optional emissive seam/edge glow color (0..255). */
  readonly glowRgb?: RGBTuple;
  /** Fraction of brightest sheet pixels receiving glow (default 0.035). */
  readonly glowShare?: number;
}

export interface SkinPreset<TTarget extends SkinTarget = SkinTarget> {
  readonly id: TTarget extends 'rynn' ? RynnSkinId : ArokhSkinId;
  readonly target: TTarget;
  readonly label: string;
  readonly subtitle: string;
  readonly description: string;
  readonly swatch: readonly [string, string, string];
  readonly isOriginal: boolean;
  readonly material: SkinMaterialTuning;
  readonly palette?: TTarget extends 'rynn' ? RynnPalette : ArokhPalette;
}

export const RYNN_SKINS: readonly SkinPreset<'rynn'>[] = Object.freeze([
  {
    id: 'original',
    target: 'rynn',
    label: 'Original',
    subtitle: 'Classic leather & steel',
    description: 'Restores the original retail leather armor, warm skin tones, and dark hair.',
    swatch: ['#5c3d28', '#c88c66', '#3d281c'],
    isOriginal: true,
    material: {},
  },
  {
    id: 'adventurer',
    target: 'rynn',
    label: 'Adventurer',
    subtitle: 'Sage-green top & brown shorts',
    description: 'Tomb-explorer silhouette with sage-green top, olive-brown shorts, and chestnut hair.',
    swatch: ['#648068', '#704622', '#e28452'],
    isOriginal: false,
    material: {},
    palette: {
      kind: 'rynn',
      topRgb: [100, 128, 104],
      bottomRgb: [112, 70, 34],
      bareLegRgb: [226, 132, 82],
      hairRgb: [230, 140, 77],
    },
  },
  {
    id: 'order_knight',
    target: 'rynn',
    label: 'Order of the Flame Knight',
    subtitle: 'Silver plate, crimson & gold',
    description: 'Ceremonial Order look with burnished steel torso, deep crimson lower leather, and warm gold trim.',
    swatch: ['#b8bec8', '#8c2228', '#d4a64a'],
    isOriginal: false,
    material: {
      roughness: 0.42,
      metalness: 0.48,
      emissiveIntensity: 0.45,
    },
    palette: {
      kind: 'rynn',
      topRgb: [176, 184, 198],
      bottomRgb: [126, 32, 36],
      hairRgb: [96, 56, 36],
      accentEmissiveRgb: [220, 152, 54],
    },
  },
  {
    id: 'shadow_stalker',
    target: 'rynn',
    label: 'Shadow Stalker',
    subtitle: 'Charcoal leather & deep plum',
    description: 'Low-contrast stealth outfit in matte charcoal, muted plum leggings, and raven hair.',
    swatch: ['#2c3038', '#44304c', '#181a20'],
    isOriginal: false,
    material: {
      roughness: 0.72,
      metalness: 0.12,
    },
    palette: {
      kind: 'rynn',
      topRgb: [46, 50, 62],
      bottomRgb: [62, 42, 72],
      hairRgb: [36, 38, 48],
    },
  },
]);

export const AROKH_SKINS: readonly SkinPreset<'arokh'>[] = Object.freeze([
  {
    id: 'original',
    target: 'arokh',
    label: 'Original Red',
    subtitle: 'Classic Order crimson',
    description: 'Restores Arokh’s iconic crimson scales and weathered leathery wings.',
    swatch: ['#9b2c20', '#6e1f17', '#d18a3a'],
    isOriginal: true,
    material: {},
  },
  {
    id: 'black_dragon',
    target: 'arokh',
    label: 'Black Dragon',
    subtitle: 'Molten seams & steel jaw',
    description: 'Cataclysm-inspired soot-black iron armor plates, glowing magma cracks, crimson wings, and steel jaw plate.',
    swatch: ['#181518', '#d94814', '#6b7078'],
    isOriginal: false,
    material: {
      roughness: 0.45,
      metalness: 0.35,
      emissiveIntensity: 1.6,
      steelJawPlate: true,
    },
    palette: {
      kind: 'arokh',
      plateBaseRgb: [6, 5, 5],
      plateLumScale: 0.15,
      warmShiftRgb: [28, 0, 0],
      wingBoneRgb: [8, 5, 5],
      wingMembraneRgb: [112, 10, 12],
      glowRgb: [255, 130, 20],
      glowShare: 0.035,
    },
  },
  {
    id: 'frost_wyrm',
    target: 'arokh',
    label: 'Frost Wyrm',
    subtitle: 'Glacial slate & cyan aura',
    description: 'Cool glacial steel-blue scales with frosted wing membranes and pale cyan energy seams.',
    swatch: ['#4b7a9b', '#8ed8f8', '#c8e9ff'],
    isOriginal: false,
    material: {
      roughness: 0.38,
      metalness: 0.28,
      emissiveIntensity: 1.35,
    },
    palette: {
      kind: 'arokh',
      plateBaseRgb: [26, 48, 72],
      plateLumScale: 0.58,
      warmShiftRgb: [24, 66, 98],
      wingBoneRgb: [18, 28, 42],
      wingMembraneRgb: [78, 156, 198],
      glowRgb: [120, 224, 255],
      glowShare: 0.045,
    },
  },
  {
    id: 'ancient_gold',
    target: 'arokh',
    label: 'Ancient Gold',
    subtitle: 'Sun-forged bronze & amber',
    description: 'Metallic gold-bronze scales with warm chestnut wing bones and soft amber edge highlights.',
    swatch: ['#b8882e', '#6f4818', '#ffd26a'],
    isOriginal: false,
    material: {
      roughness: 0.36,
      metalness: 0.62,
      emissiveIntensity: 1.15,
    },
    palette: {
      kind: 'arokh',
      plateBaseRgb: [48, 32, 10],
      plateLumScale: 0.65,
      warmShiftRgb: [110, 74, 18],
      wingBoneRgb: [36, 22, 8],
      wingMembraneRgb: [164, 114, 34],
      glowRgb: [255, 206, 86],
      glowShare: 0.04,
    },
  },
]);

export const SKIN_CATALOG: {
  readonly rynn: readonly SkinPreset<'rynn'>[];
  readonly arokh: readonly SkinPreset<'arokh'>[];
} = Object.freeze({
  rynn: RYNN_SKINS,
  arokh: AROKH_SKINS,
});

const RYNN_INDEX = new Map<string, SkinPreset<'rynn'>>(RYNN_SKINS.map((preset) => [preset.id, preset]));
const AROKH_INDEX = new Map<string, SkinPreset<'arokh'>>(AROKH_SKINS.map((preset) => [preset.id, preset]));

export function getSkinsForTarget<T extends SkinTarget>(target: T): readonly SkinPreset<T>[] {
  return SKIN_CATALOG[target] as readonly SkinPreset<T>[];
}

export function getSkinPreset<T extends SkinTarget>(target: T, id: string): SkinPreset<T> | undefined {
  return (target === 'rynn' ? RYNN_INDEX.get(id) : AROKH_INDEX.get(id)) as SkinPreset<T> | undefined;
}

export function isValidSkinId(target: SkinTarget, id: unknown): id is string {
  return typeof id === 'string' && (target === 'rynn' ? RYNN_INDEX.has(id) : AROKH_INDEX.has(id));
}

export function getNextSkinId(target: SkinTarget, currentId: string): string {
  const list = SKIN_CATALOG[target];
  const index = list.findIndex((preset) => preset.id === currentId);
  return list[(index + 1) % list.length].id;
}
