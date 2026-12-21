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
  culling: DistanceCullThresholds;
}

const QUALITY_CONFIGS: Record<QualityPreset, QualityConfig> = {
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
