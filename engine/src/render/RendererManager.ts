import * as THREE from 'three';
import type { LevelLighting, TorchLightSpec } from '../core/types';
import type { QualityConfig } from './QualityManager';

interface ManagedTorch {
  light: THREE.PointLight;
  baseIntensity: number;
  flicker: boolean;
  phase: number;
}

export interface RenderStats {
  drawCalls: number;
  triangles: number;
  dpr: number;
}

const DEFAULT_LIGHTING: LevelLighting = {
  timeOfDay: 'night',
  ambientColor: '#1e2738',
  fogColor: '#0c111a',
  fogNear: 18,
  fogFar: 95,
};

/** The exported night level is too dark to read on a phone screen. */
const BRIGHTNESS = 2.4;

export class RendererManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly torchGroup = new THREE.Group();
  private readonly torches: ManagedTorch[] = [];

  private currentQuality: QualityConfig;
  private currentLighting: LevelLighting = DEFAULT_LIGHTING;
  private underwater = false;
  private currentDpr = 1;
  private lastShadowEnabled = false;
  private lastShadowMapSize = 0;

  private readonly baseFogColor = new THREE.Color('#0c111a');
  private readonly baseBgColor = new THREE.Color('#0a0f18');
  private readonly underwaterFogColor = new THREE.Color('#0d3b4c');
  private readonly ambientColorTmp = new THREE.Color();
  private readonly keyOffset = new THREE.Vector3(18, 28, 16);

  constructor(canvas: HTMLCanvasElement, initialQuality: QualityConfig) {
    this.currentQuality = initialQuality;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialQuality.exposure * BRIGHTNESS;

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(DEFAULT_LIGHTING.fogColor, DEFAULT_LIGHTING.fogNear, DEFAULT_LIGHTING.fogFar);
    this.scene.fog = this.fog;
    this.scene.background = this.baseBgColor;

    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, Math.max(1, width) / Math.max(1, height), 0.15, initialQuality.cameraFar);

    this.ambientLight = new THREE.AmbientLight('#26324a', 0.85);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#5c7aa8', '#1f1c18', 0.75);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#b7cff7', initialQuality.moonIntensity);
    this.keyLight.position.copy(this.keyOffset);
    this.keyLight.target.position.set(0, 0, 0);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.torchGroup.name = 'torch_light_pool';
    this.scene.add(this.torchGroup);

    this.applyLevelLighting(DEFAULT_LIGHTING);
    this.applyQuality(initialQuality);
    this.resize(width, height);
  }

  applyLevelLighting(lighting: LevelLighting): void {
    this.currentLighting = lighting;
    this.ambientColorTmp.set(lighting.ambientColor);
    this.baseFogColor.set(lighting.fogColor);

    if (lighting.timeOfDay === 'night') {
      this.baseBgColor.copy(this.baseFogColor).multiplyScalar(0.88);
      this.ambientLight.color.copy(this.ambientColorTmp);
      this.ambientLight.intensity = 1.15;
      this.hemiLight.color.set('#6c8bc0');
      this.hemiLight.groundColor.set('#221f1c');
      this.hemiLight.intensity = 0.85;
      this.keyLight.color.set('#a8c4f0');
      this.keyLight.intensity = this.currentQuality.moonIntensity;
    } else {
      this.baseBgColor.set('#7fa8d4');
      this.ambientLight.color.copy(this.ambientColorTmp);
      this.ambientLight.intensity = 0.9;
      this.hemiLight.color.set('#b8d7f7');
      this.hemiLight.groundColor.set('#474238');
      this.hemiLight.intensity = 1.0;
      this.keyLight.color.set('#fff3db');
      this.keyLight.intensity = this.currentQuality.moonIntensity * 2.1;
    }

    this.syncFogAndBackground();
  }

  registerTorches(specs: readonly TorchLightSpec[]): void {
    this.clearTorches();

    for (let i = 0; i < specs.length; i += 1) {
      const spec = specs[i];
      // Scale physical PointLight intensity for Three.js modern lighting while keeping radius affordable.
      const scaledIntensity = spec.intensity * 3.5;
      const light = new THREE.PointLight(spec.color, scaledIntensity, spec.distance, 1.2);
      light.position.set(spec.position[0], spec.position[1], spec.position[2]);
      light.castShadow = this.currentQuality.torchCastShadow;
      light.visible = i < this.currentQuality.maxTorches;
      this.torchGroup.add(light);

      // Deterministic phase derived from index + coordinates to keep flicker organic without Math.random in hot loop.
      const phase = i * 1.93 + spec.position[0] * 0.37 + spec.position[2] * 0.21;
      this.torches.push({
        light,
        baseIntensity: scaledIntensity,
        flicker: spec.flicker,
        phase,
      });
    }
  }

  clearTorches(): void {
    for (let i = 0; i < this.torches.length; i += 1) {
      const entry = this.torches[i];
      this.torchGroup.remove(entry.light);
      entry.light.dispose();
    }
    this.torches.length = 0;
  }

  updateTorches(elapsedSec: number): void {
    const count = this.torches.length;
    for (let i = 0; i < count; i += 1) {
      const entry = this.torches[i];
      if (!entry.light.visible || !entry.flicker) {
        continue;
      }
      const p = entry.phase;
      const wave =
        Math.sin(elapsedSec * 7.3 + p) * 0.08 +
        Math.sin(elapsedSec * 13.7 + p * 1.7) * 0.05;
      entry.light.intensity = entry.baseIntensity * (1.0 + wave);
    }
  }

  applyQuality(config: QualityConfig): void {
    this.currentQuality = config;
    const rawDpr = window.devicePixelRatio || 1;
    const clampedDpr = Math.min(config.maxDpr, Math.max(config.minDpr, rawDpr * config.dprScale));
    this.currentDpr = clampedDpr;
    this.renderer.setPixelRatio(clampedDpr);
    this.renderer.toneMappingExposure = config.exposure * BRIGHTNESS;

    const shadowToggleChanged = this.lastShadowEnabled !== config.shadowsEnabled;
    const shadowSizeChanged = this.lastShadowMapSize !== config.shadowMapSize;

    this.renderer.shadowMap.enabled = config.shadowsEnabled;
    this.renderer.shadowMap.type = config.shadowType;
    this.keyLight.castShadow = config.shadowsEnabled;

    if (config.shadowsEnabled && config.shadowMapSize > 0) {
      if (shadowSizeChanged || shadowToggleChanged) {
        this.keyLight.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
        if (this.keyLight.shadow.map) {
          this.keyLight.shadow.map.dispose();
          this.keyLight.shadow.map = null;
        }
      }
    } else if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }

    this.lastShadowEnabled = config.shadowsEnabled;
    this.lastShadowMapSize = config.shadowMapSize;

    if (this.currentLighting.timeOfDay === 'night') {
      this.keyLight.intensity = config.moonIntensity;
    } else {
      this.keyLight.intensity = config.moonIntensity * 2.1;
    }

    for (let i = 0; i < this.torches.length; i += 1) {
      const entry = this.torches[i];
      entry.light.castShadow = config.torchCastShadow;
      entry.light.visible = i < config.maxTorches;
    }

    this.camera.far = config.cameraFar;
    this.camera.updateProjectionMatrix();
    this.syncFogAndBackground();

    if (shadowToggleChanged) {
      this.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) {
            for (let i = 0; i < mat.length; i += 1) {
              mat[i].needsUpdate = true;
            }
          } else if (mat) {
            mat.needsUpdate = true;
          }
        }
      });
    }
  }

  setUnderwaterEffect(active: boolean): void {
    if (this.underwater === active) {
      return;
    }
    this.underwater = active;
    this.syncFogAndBackground();
  }

  updateShadowFocus(targetPos: THREE.Vector3): void {
    if (!this.currentQuality.shadowsEnabled) {
      return;
    }
    this.keyLight.target.position.copy(targetPos);
    this.keyLight.position.copy(targetPos).add(this.keyOffset);
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  getStats(out: RenderStats): void {
    out.drawCalls = this.renderer.info.render.calls;
    out.triangles = this.renderer.info.render.triangles;
    out.dpr = this.currentDpr;
  }

  dispose(): void {
    this.clearTorches();
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    this.renderer.dispose();
  }

  private syncFogAndBackground(): void {
    if (this.underwater) {
      this.fog.color.copy(this.underwaterFogColor);
      this.fog.near = 1.5;
      this.fog.far = 22.0;
      this.scene.background = this.underwaterFogColor;
      return;
    }

    this.fog.color.copy(this.baseFogColor);
    this.fog.near = this.currentLighting.fogNear * this.currentQuality.fogNearScale;
    this.fog.far = this.currentLighting.fogFar * this.currentQuality.fogFarScale;
    // Nothing is visible behind the fog, so do not draw it either.
    this.camera.far = Math.min(this.currentQuality.cameraFar, this.fog.far + 2);
    this.camera.updateProjectionMatrix();
    this.scene.background = this.baseBgColor;
  }
}
