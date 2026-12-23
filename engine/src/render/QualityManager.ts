import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { QualityPreset } from '../core/types';

export interface DistanceCullThresholds {
  enabled: boolean;
  detailCullDistance: number;
  propCullDistance: number;
  smallObjectMaxRadius: number;
  propMaxRadius: number;
  torchCullDistance: number;
  cullIntervalFrames: number;
}

export interface QualityConfig {
  preset: QualityPreset;
  dprScale: number;
  minDpr: number;
  maxDpr: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowType: THREE.ShadowMapType;
  torchCastShadow: boolean;
  maxTorches: number;
  fogNearScale: number;
  fogFarScale: number;
  cameraFar: number;
  exposure: number;
  moonIntensity: number;
  /** Smooth edges; fixed when the page loads, so a change of preset takes it over on the next load. */
  antialias: boolean;
  /** Plain Lambert shading instead of the physical one (render/CheapMaterials.ts). */
  cheapMaterials: boolean;
  culling: DistanceCullThresholds;
}

const QUALITY_CONFIGS: Record<QualityPreset, QualityConfig> = {
  // For computers without a usable graphics card (software rendering, virtual machines) and for quick tests.
  potato: {
    preset: 'potato',
    dprScale: 0.5,
    minDpr: 0.5,
    maxDpr: 0.5,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowType: THREE.BasicShadowMap,
    torchCastShadow: false,
    maxTorches: 2,
    fogNearScale: 0.8,
    fogFarScale: 0.5,
    cameraFar: 60,
    exposure: 1.15,
    moonIntensity: 0.8,
    antialias: false,
    cheapMaterials: true,
    culling: {
      enabled: true,
      detailCullDistance: 20,
      propCullDistance: 42,
      smallObjectMaxRadius: 1.8,
      propMaxRadius: 12.0,
      torchCullDistance: 30,
      cullIntervalFrames: 4,
    },
  },
  low: {
    preset: 'low',
    dprScale: 0.85,
    minDpr: 0.75,
    maxDpr: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowType: THREE.BasicShadowMap,
    torchCastShadow: false,
    maxTorches: 8,
    fogNearScale: 0.8,
    fogFarScale: 0.5,
    cameraFar: 85,
    exposure: 1.05,
    moonIntensity: 0.65,
    antialias: true,
    cheapMaterials: false,
    culling: {
      enabled: true,
      detailCullDistance: 28,
      propCullDistance: 56,
      smallObjectMaxRadius: 1.8,
      propMaxRadius: 12.0,
      torchCullDistance: 36,
      cullIntervalFrames: 4,
    },
  },
  medium: {
    preset: 'medium',
    dprScale: 1.0,
    minDpr: 1.0,
    maxDpr: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowType: THREE.PCFShadowMap,
    torchCastShadow: false,
    maxTorches: 16,
    fogNearScale: 1.0,
    fogFarScale: 1.0,
    cameraFar: 220,
    exposure: 1.1,
    moonIntensity: 0.85,
    antialias: true,
    cheapMaterials: false,
    culling: {
      enabled: true,
      detailCullDistance: 55,
      propCullDistance: 115,
      smallObjectMaxRadius: 1.4,
      propMaxRadius: 10.0,
      torchCullDistance: 75,
      cullIntervalFrames: 6,
    },
  },
  high: {
    preset: 'high',
    dprScale: 1.0,
    minDpr: 1.0,
    maxDpr: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    torchCastShadow: false,
    maxTorches: 24,
    fogNearScale: 1.1,
    fogFarScale: 1.35,
    cameraFar: 400,
    exposure: 1.18,
    moonIntensity: 1.1,
    antialias: true,
    cheapMaterials: false,
    culling: {
      enabled: false,
      detailCullDistance: 140,
      propCullDistance: 260,
      smallObjectMaxRadius: 1.2,
      propMaxRadius: 8.0,
      torchCullDistance: 140,
      cullIntervalFrames: 10,
    },
  },
  ultra: {
    preset: 'ultra',
    dprScale: 1.0,
    minDpr: 1.0,
    maxDpr: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    torchCastShadow: false,
    maxTorches: 32,
    fogNearScale: 1.15,
    fogFarScale: 1.6,
    cameraFar: 600,
    exposure: 1.22,
    moonIntensity: 1.2,
    antialias: true,
    cheapMaterials: false,
    culling: {
      enabled: false,
      detailCullDistance: 240,
      propCullDistance: 450,
      smallObjectMaxRadius: 1.0,
      propMaxRadius: 8.0,
      torchCullDistance: 220,
      cullIntervalFrames: 12,
    },
  },
};

const STORAGE_KEY = 'drakan_quality';

function asPreset(value: string | null): QualityPreset | null {
  return value !== null && Object.hasOwn(QUALITY_CONFIGS, value) ? (value as QualityPreset) : null;
}

/** True when the browser draws on the processor (no graphics card, a virtual machine, a blocked driver). */
export function isSoftwareRenderer(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|basic render|llvmpipe|softpipe|software/i.test(name);
  } catch {
    return false;
  }
}

/**
 * The preset to start with: `?quality=potato` in the address (this visit only), else the player's last choice, else
 * potato on a software renderer, else `fallback`.
 */
export function initialQualityPreset(fallback: QualityPreset): QualityPreset {
  const asked = asPreset(new URLSearchParams(window.location.search).get('quality'));
  if (asked) {
    return asked;
  }
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // storage blocked: start as if nothing was chosen
  }
  return asPreset(saved) ?? (isSoftwareRenderer() ? 'potato' : fallback);
}

export function rememberQualityPreset(preset: QualityPreset): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, preset);
  } catch {
    // storage blocked: the choice lasts for this visit
  }
}

let activeQualityPreset: QualityPreset = 'medium';

export function getCurrentQualityPreset(): QualityPreset {
  return activeQualityPreset;
}

export class QualityManager {
  private readonly eventBus: EventBus;
  private currentPreset: QualityPreset;

  constructor(eventBus: EventBus, initialPreset: QualityPreset = 'medium') {
    this.eventBus = eventBus;
    this.currentPreset = initialPreset;
    activeQualityPreset = initialPreset;
  }

  getPreset(): QualityPreset {
    return this.currentPreset;
  }

  getConfig(): QualityConfig {
    return QUALITY_CONFIGS[this.currentPreset];
  }

  getCullThresholds(): DistanceCullThresholds {
    return QUALITY_CONFIGS[this.currentPreset].culling;
  }

  setPreset(preset: QualityPreset): QualityConfig {
    if (preset === this.currentPreset) {
      return QUALITY_CONFIGS[this.currentPreset];
    }
    this.currentPreset = preset;
    activeQualityPreset = preset;
    this.eventBus.emit('quality:changed', { preset });
    return QUALITY_CONFIGS[this.currentPreset];
  }
}
