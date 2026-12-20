import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { QualityPreset } from '../core/types';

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
    fogFarScale: 0.75,
    cameraFar: 110,
    exposure: 1.05,
    moonIntensity: 0.65,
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
  },
};

export class QualityManager {
  private readonly eventBus: EventBus;
  private currentPreset: QualityPreset;

  constructor(eventBus: EventBus, initialPreset: QualityPreset = 'medium') {
    this.eventBus = eventBus;
    this.currentPreset = initialPreset;
  }

  getPreset(): QualityPreset {
    return this.currentPreset;
  }

  getConfig(): QualityConfig {
    return QUALITY_CONFIGS[this.currentPreset];
  }

  setPreset(preset: QualityPreset): QualityConfig {
    if (preset === this.currentPreset) {
      return QUALITY_CONFIGS[this.currentPreset];
    }
    this.currentPreset = preset;
    this.eventBus.emit('quality:changed', { preset });
    return QUALITY_CONFIGS[this.currentPreset];
  }
}
