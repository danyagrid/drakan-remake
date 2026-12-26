import * as THREE from 'three';
import { litByPlace } from './SurfaceLight';
import type { LevelLighting, TorchLightSpec } from '../core/types';
import { CheapMaterials } from './CheapMaterials';
import type { QualityConfig } from './QualityManager';

interface ManagedTorch {
  id: string;
  enabled: boolean;
  position: THREE.Vector3;
  color: THREE.Color;
  distance: number;
  baseIntensity: number;
  flicker: boolean;
  pulse: number;
  phase: number;
}

export interface RenderStats {
  drawCalls: number;
  triangles: number;
  dpr: number;
  culledMeshes?: number;
  cullDistance?: number;
}

interface CullEntry {
  mesh: THREE.Mesh;
  localX: number;
  localY: number;
  localZ: number;
  radius: number;
  isChunkMesh: boolean;
  customMaxDist: number | undefined;
  culled: boolean;
}

/** Layer used to hide distance-culled meshes from the camera without mutating mesh.visible. */
const DIST_CULL_LAYER = 2;

const DEFAULT_LIGHTING: LevelLighting = {
  timeOfDay: 'night',
  ambientColor: '#1e2738',
  fogColor: '#0c111a',
  fogNear: 18,
  fogFar: 95,
};

// The original's picture: texture times light, cut off at full, then the screen gamma ("Gamma" in its settings, 1.2).
// The original draws light on a surface as its own colour times the light, nothing more. The shading used from "low" up also mirrors light at glancing
// angles, on every material: a torch in front of Rynn drew yellow strips down the sides of her ponytail and on rocks in the Wartok canyons.
// Materials without a shine of their own (roughness 1, all exported ones) mirror nothing; skins and debris that ask for a shine keep it.
THREE.ShaderChunk.lights_physical_fragment = THREE.ShaderChunk.lights_physical_fragment
  .replace(/material\.specularColor = vec3\( 0\.04 \);([\s\S]*?)material\.specularF90 = 1\.0;/, (_all, between: string) =>
    `float ownShine = roughnessFactor < 0.999 ? 1.0 : metalnessFactor;\n\tmaterial.specularColor = vec3( 0.04 * ownShine );${between}material.specularF90 = ownShine;`);

THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { return pow( saturate( color ), vec3( 1.0 / toneMappingExposure ) ); }',
);
/** three.js divides by pi for a matt surface; with this a light of full white shows the texture as it is. */
const FULL = Math.PI;
/** The lamps' strength was set for the brighter picture there was before; this keeps their pools of light. */
const LAMPS = 1.6;
/** How much of the light with a direction our cast shadows take away. */
const SHADOW = 0.4;

export class RendererManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly torchGroup = new THREE.Group();
  /**
   * The lights that show the nearest torches. Their number stays fixed while playing: three.js rebuilds every shader
   * when the number of visible lights changes (measured: a 2.1 s freeze), so an unused light is set to intensity 0.
   */
  private readonly torchPool: THREE.PointLight[] = [];
  private readonly cheapMaterials = new CheapMaterials();
  private readonly torches: ManagedTorch[] = [];
  private readonly torchDistSq: number[] = [];
  private readonly torchOrder: number[] = [];

  private readonly cullEntries: CullEntry[] = [];
  private readonly customCullRoots = new Map<THREE.Object3D, number | undefined>();
  private readonly _cullCenter = new THREE.Vector3();
  private readonly _cullScale = new THREE.Vector3();
  private worldRootRef: THREE.Object3D | null = null;
  private cullIndexDirty = true;
  private cullFrameCounter = 0;
  private lastWorldChildCount = -1;
  private lastCulledCount = 0;
  private distanceCullingOverride: boolean | null = null;

  private currentQuality: QualityConfig;
  private currentLighting: LevelLighting = DEFAULT_LIGHTING;
  private underwater = false;
  private currentDpr = 1;
  private lastShadowEnabled = false;
  private lastShadowMapSize = 0;

  private readonly baseFogColor = new THREE.Color('#0c111a');
  private readonly baseBgColor = new THREE.Color('#0a0f18');
  /** Under-water fog takes the original camera filter colour (Water Properties, common/fx) once it is known. */
  private readonly underwaterFogColor = new THREE.Color('#5788ec');
  /** The original under-water camera filter: a full-screen tint (colour and alpha from Water Properties). */
  private readonly underwaterFilter: HTMLDivElement;
  private readonly ambientColorTmp = new THREE.Color();
  private readonly keyOffset = new THREE.Vector3(18, 28, 16);

  constructor(canvas: HTMLCanvasElement, initialQuality: QualityConfig) {
    this.currentQuality = initialQuality;
    this.underwaterFilter = document.createElement('div');
    this.underwaterFilter.style.cssText =
      'position:absolute;inset:0;pointer-events:none;display:none;background:#5788ec;opacity:0.25;';
    canvas.insertAdjacentElement('afterend', this.underwaterFilter);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialQuality.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = this.gamma;

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(DEFAULT_LIGHTING.fogColor, DEFAULT_LIGHTING.fogNear, DEFAULT_LIGHTING.fogFar);
    this.scene.fog = this.fog;
    litByPlace(this.scene);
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
    // Cast shadows are ours: with the original's low ambient light full ones would be black holes.
    this.keyLight.shadow.intensity = SHADOW;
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

    if (lighting.fogVerified) {
      // The level's own values; the light comes from the layer she stands on (setPlaceLight).
      this.baseBgColor.copy(this.baseFogColor);
      this.hemiLight.intensity = 0;
      this.ambientLight.color.copy(this.ambientColorTmp).multiplyScalar(0.25);
      this.ambientLight.intensity = FULL;
      this.keyLight.color.set('#424a62');
      this.keyLight.intensity = FULL;
    } else if (lighting.timeOfDay === 'night') {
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
    this.invalidateCullIndex();
  }

  /** The light of the place she is in (PlaceLight), for what SurfaceLight.ts leaves to the scene's lights. */
  setPlaceLight(ambient: THREE.Color, light: THREE.Color, towards: THREE.Vector3): void {
    if (!this.currentLighting.fogVerified) return;
    this.ambientLight.color.copy(ambient);
    this.keyLight.color.copy(light);
    // Light from below (lava, the rift) throws no shadow on the ground.
    this.keyLight.shadow.intensity = SHADOW * THREE.MathUtils.clamp(towards.y * 4, 0, 1);
    this.keyOffset.copy(towards).setLength(37);
    if (!this.currentQuality.shadowsEnabled) this.keyLight.position.copy(this.keyLight.target.position).add(this.keyOffset);
  }

  private gamma = 1.2;

  /** The original's "Gamma" setting: 1 as the files are, 1.2 its default. */
  setGamma(gamma: number): void {
    this.gamma = gamma;
    this.renderer.toneMappingExposure = gamma;
  }

  registerTorches(specs: readonly TorchLightSpec[]): void {
    this.clearTorches();

    for (let i = 0; i < specs.length; i += 1) {
      const spec = specs[i];
      // Scale physical PointLight intensity for Three.js modern lighting while keeping radius affordable.
      const scaledIntensity = spec.intensity * 3.5 * LAMPS;

      // Deterministic phase derived from index + coordinates to keep flicker organic without Math.random in hot loop.
      const phase = i * 1.93 + spec.position[0] * 0.37 + spec.position[2] * 0.21;
      this.torches.push({
        id: spec.id,
        enabled: spec.enabled !== false,
        position: new THREE.Vector3(spec.position[0], spec.position[1], spec.position[2]),
        color: new THREE.Color(spec.color),
        distance: spec.distance,
        baseIntensity: scaledIntensity,
        flicker: spec.flicker,
        pulse: spec.pulse ?? 0,
        phase,
      });
      this.torchDistSq.push(0);
      this.torchOrder.push(i);
    }
    this.syncTorchPool();
  }

  /** As many lights as the preset allows and the level needs; changes only with the level or the preset. */
  private syncTorchPool(): void {
    const wanted = Math.min(this.currentQuality.maxTorches, this.torches.length);
    while (this.torchPool.length > wanted) {
      const light = this.torchPool.pop() as THREE.PointLight;
      this.torchGroup.remove(light);
      light.dispose();
    }
    while (this.torchPool.length < wanted) {
      const light = new THREE.PointLight('#ffffff', 0, 1, 1.2);
      this.torchPool.push(light);
      this.torchGroup.add(light);
    }
    for (const light of this.torchPool) {
      light.castShadow = this.currentQuality.torchCastShadow;
    }
  }

  /** A scripted torch is lit or put out (a visibility toggler showing or hiding its flame). */
  setTorchEnabled(id: string, enabled: boolean): void {
    for (const entry of this.torches) {
      if (entry.id === id) {
        entry.enabled = enabled;
      }
    }
  }

  /** A torch carried by a moving group shines from where it is now. */
  moveTorch(id: string, to: THREE.Vector3): void {
    for (const entry of this.torches) if (entry.id === id) entry.position.copy(to);
  }

  clearTorches(): void {
    this.torches.length = 0;
    this.torchDistSq.length = 0;
    this.torchOrder.length = 0;
  }

  updateTorches(elapsedSec: number): void {
    const count = this.torches.length;
    if (count === 0) {
      return;
    }

    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;

    for (let i = 0; i < count; i += 1) {
      const pos = this.torches[i].position;
      const dx = pos.x - camX;
      const dy = pos.y - camY;
      const dz = pos.z - camZ;
      this.torchDistSq[i] = dx * dx + dy * dy + dz * dz;
      this.torchOrder[i] = i;
    }

    // In-place insertion sort keeps torch prioritization strictly allocation-free.
    for (let i = 1; i < count; i += 1) {
      const key = this.torchOrder[i];
      const keyDist = this.torchDistSq[key];
      let j = i - 1;
      while (j >= 0 && this.torchDistSq[this.torchOrder[j]] > keyDist) {
        this.torchOrder[j + 1] = this.torchOrder[j];
        j -= 1;
      }
      this.torchOrder[j + 1] = key;
    }

    let used = 0;
    const torchCullDist = this.currentQuality.culling.torchCullDistance;
    const torchCullDistSq = torchCullDist * torchCullDist;

    for (let i = 0; i < count && used < this.torchPool.length; i += 1) {
      const idx = this.torchOrder[i];
      if (this.torchDistSq[idx] > torchCullDistSq) {
        break;
      }
      const entry = this.torches[idx];
      if (!entry.enabled) {
        continue;
      }
      const light = this.torchPool[used];
      used += 1;
      light.position.copy(entry.position);
      light.color.copy(entry.color);
      light.distance = entry.distance;
      const p = entry.phase;
      const wave = entry.flicker
        ? Math.sin(elapsedSec * 7.3 + p) * 0.08 + Math.sin(elapsedSec * 13.7 + p * 1.7) * 0.05
        : 0;
      const lit = entry.pulse > 0 ? Math.abs(1 - ((elapsedSec / entry.pulse) % 2)) : 1; // 0x10015a00
      light.intensity = entry.baseIntensity * (1.0 + wave) * lit;
    }
    for (let i = used; i < this.torchPool.length; i += 1) {
      this.torchPool[i].intensity = 0;
    }
  }

  /** Register an object subtree for explicit distance culling (e.g. dense prop clusters). */
  registerCullableRoot(root: THREE.Object3D, maxDistance?: number): void {
    this.customCullRoots.set(root, maxDistance);
    this.invalidateCullIndex();
  }

  /** Remove a previously registered distance-culling subtree and restore its layers. */
  unregisterCullableRoot(root: THREE.Object3D): void {
    if (this.customCullRoots.delete(root)) {
      this.invalidateCullIndex();
    }
  }

  /** Request a lazy rebuild of the static mesh cull index on the next sweep. */
  invalidateCullIndex(): void {
    this.cullIndexDirty = true;
    this.cullFrameCounter = 0;
  }

  /** Explicitly force distance culling on/off, or pass null to follow the active quality preset. */
  setDistanceCullingEnabled(enabled: boolean | null): void {
    this.distanceCullingOverride = enabled;
    this.cullFrameCounter = 0;
    if (!this.isDistanceCullingActive()) {
      this.restoreCulledMeshes();
      this.lastCulledCount = 0;
    }
  }

  /**
   * Zero-allocation distance culling pass using Three.js Layer 2 so mesh.visible stays
   * strictly under gameplay ownership (EnemyAI, InteractableSystem, Cutscenes, FlightMode).
   */
  updateDistanceCulling(focusPos: THREE.Vector3 = this.camera.position): number {
    if (!this.isDistanceCullingActive()) {
      if (this.lastCulledCount !== 0) {
        this.restoreCulledMeshes();
        this.lastCulledCount = 0;
      }
      return 0;
    }

    if (!this.worldRootRef || !this.worldRootRef.parent) {
      this.worldRootRef = this.scene.getObjectByName('world_root') ?? null;
    }
    const worldChildCount = this.worldRootRef ? this.worldRootRef.children.length : 0;
    if (this.cullIndexDirty || worldChildCount !== this.lastWorldChildCount) {
      this.rebuildCullIndex(worldChildCount);
    }

    const cfg = this.currentQuality.culling;
    const fogLimit = this.fog.far + 2;
    const fx = focusPos.x;
    const fy = focusPos.y;
    const fz = focusPos.z;
    let culledCount = 0;

    for (let i = 0; i < this.cullEntries.length; i += 1) {
      const entry = this.cullEntries[i];
      if (!entry.mesh.parent) {
        continue;
      }

      let maxDist: number;
      if (entry.customMaxDist !== undefined) {
        maxDist = entry.customMaxDist;
      } else if (entry.isChunkMesh) {
        maxDist = entry.radius <= 1.2 ? Math.min(this.fog.far, cfg.propCullDistance) : fogLimit;
      } else {
        maxDist =
          entry.radius <= cfg.smallObjectMaxRadius
            ? Math.min(cfg.detailCullDistance, fogLimit)
            : Math.min(cfg.propCullDistance, fogLimit);
      }

      this._cullCenter.set(entry.localX, entry.localY, entry.localZ).applyMatrix4(entry.mesh.matrixWorld);
      const dx = this._cullCenter.x - fx;
      const dy = this._cullCenter.y - fy;
      const dz = this._cullCenter.z - fz;
      const limit = maxDist + entry.radius;
      const shouldCull = dx * dx + dy * dy + dz * dz > limit * limit;

      if (shouldCull !== entry.culled) {
        entry.culled = shouldCull;
        entry.mesh.layers.set(shouldCull ? DIST_CULL_LAYER : 0);
      }
      if (shouldCull) {
        culledCount += 1;
      }
    }

    this.lastCulledCount = culledCount;
    return culledCount;
  }

  applyQuality(config: QualityConfig): void {
    this.currentQuality = config;
    const rawDpr = window.devicePixelRatio || 1;
    const clampedDpr = Math.min(config.maxDpr, Math.max(config.minDpr, rawDpr * config.dprScale));
    this.currentDpr = clampedDpr;
    this.renderer.setPixelRatio(clampedDpr);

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

    if (this.currentLighting.fogVerified) {
      this.keyLight.intensity = FULL;
    } else if (this.currentLighting.timeOfDay === 'night') {
      this.keyLight.intensity = config.moonIntensity;
    } else {
      this.keyLight.intensity = config.moonIntensity * 2.1;
    }

    this.syncTorchPool();

    this.camera.far = config.cameraFar;
    this.camera.updateProjectionMatrix();
    this.syncFogAndBackground();

    if (!this.isDistanceCullingActive()) {
      this.restoreCulledMeshes();
      this.lastCulledCount = 0;
    }
    this.invalidateCullIndex();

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
    this.underwaterFilter.style.display = active ? 'block' : 'none';
    this.syncFogAndBackground();
  }

  isUnderwaterEffect(): boolean {
    return this.underwater;
  }

  /** The original under-water camera filter (Water Properties: "Underwater Camera Filter Color" / "Alpha (0-1)"). */
  setUnderwaterFilter(color: string, alpha: number): void {
    this.underwaterFilter.style.background = color;
    this.underwaterFilter.style.opacity = String(Math.max(0, Math.min(1, alpha)));
    this.underwaterFogColor.set(color);
    if (this.underwater) {
      this.syncFogAndBackground();
    }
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
    if (this.isDistanceCullingActive()) {
      if (this.cullFrameCounter <= 0 || this.cullIndexDirty) {
        this.updateDistanceCulling(this.camera.position);
        this.cullFrameCounter = Math.max(1, this.currentQuality.culling.cullIntervalFrames);
      } else {
        this.cullFrameCounter -= 1;
      }
    }
    if (this.currentQuality.cheapMaterials) {
      this.cheapMaterials.render(this.renderer, this.scene, this.camera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Hands the whole level to the graphics card while the loading screen is still up: every model, picture and shader, seen or not. Otherwise
   * each one goes over in the frame it is first looked at, felt as small hitches after loading (Grotto: 159 of 187 pictures were still waiting
   * when play began, 25 Dec 2026). Drawn into a single pixel; lamps keep their state, because their number is part of every shader.
   */
  warmUp(): void {
    if (window.matchMedia('(pointer: coarse)').matches) { // a phone has no room for every picture of a level: only the shaders
      this.renderer.compile(this.scene, this.camera);
      return;
    }
    const was: Array<[THREE.Object3D, boolean, boolean]> = [];
    this.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) return;
      was.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    const layers = this.camera.layers.mask;
    this.camera.layers.enableAll(); // what is too far away waits on a layer of its own
    try {
      this.renderer.setScissor(0, 0, 1, 1);
      this.renderer.setScissorTest(true);
      if (this.currentQuality.cheapMaterials) this.cheapMaterials.render(this.renderer, this.scene, this.camera);
      else this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.setScissorTest(false);
      this.camera.layers.mask = layers;
      for (const [o, visible, culled] of was) {
        o.visible = visible;
        o.frustumCulled = culled;
      }
    }
  }

  getStats(out: RenderStats): void {
    out.drawCalls = this.renderer.info.render.calls;
    out.triangles = this.renderer.info.render.triangles;
    out.dpr = this.currentDpr;
    out.culledMeshes = this.lastCulledCount;
    out.cullDistance = this.isDistanceCullingActive() ? this.currentQuality.culling.propCullDistance : 0;
  }

  dispose(): void {
    this.restoreCulledMeshes();
    this.cullEntries.length = 0;
    this.customCullRoots.clear();
    this.worldRootRef = null;
    this.clearTorches();
    this.syncTorchPool();
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    this.renderer.dispose();
  }

  private isDistanceCullingActive(): boolean {
    return this.distanceCullingOverride ?? this.currentQuality.culling.enabled;
  }

  private restoreCulledMeshes(): void {
    for (let i = 0; i < this.cullEntries.length; i += 1) {
      const entry = this.cullEntries[i];
      if (entry.culled) {
        entry.culled = false;
        entry.mesh.layers.set(0);
      }
    }
  }

  private rebuildCullIndex(worldChildCount: number): void {
    this.restoreCulledMeshes();
    this.cullEntries.length = 0;
    this.lastWorldChildCount = worldChildCount;
    this.cullIndexDirty = false;
    this.scene.updateMatrixWorld(false);
    this.collectCullEntries(this.scene, false, undefined, false);
  }

  private collectCullEntries(
    obj: THREE.Object3D,
    isChunkMesh: boolean,
    customMaxDist: number | undefined,
    inCustomRoot: boolean,
  ): void {
    const nextChunk = isChunkMesh || obj.name.startsWith('chunk_');
    let nextInCustom = inCustomRoot;
    let nextCustomDist = customMaxDist;
    if (this.customCullRoots.has(obj)) {
      nextInCustom = true;
      nextCustomDist = this.customCullRoots.get(obj);
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      const isSkinned = (obj as THREE.SkinnedMesh).isSkinnedMesh === true;
      const geo = mesh.geometry;
      if (!isSkinned && obj.frustumCulled && obj.userData.noDistanceCull !== true && geo) {
        if (!geo.boundingSphere) {
          geo.computeBoundingSphere();
        }
        const sphere = geo.boundingSphere;
        if (sphere && sphere.radius > 0) {
          this._cullScale.setFromMatrixScale(mesh.matrixWorld);
          const maxScale = Math.max(
            Math.abs(this._cullScale.x),
            Math.abs(this._cullScale.y),
            Math.abs(this._cullScale.z),
          );
          const worldRadius = sphere.radius * (maxScale || 1);
          if (nextCustomDist !== undefined || worldRadius <= this.currentQuality.culling.propMaxRadius) {
            this.cullEntries.push({
              mesh,
              localX: sphere.center.x,
              localY: sphere.center.y,
              localZ: sphere.center.z,
              radius: worldRadius,
              isChunkMesh: nextChunk,
              customMaxDist: nextInCustom ? nextCustomDist : undefined,
              culled: false,
            });
          }
        }
      }
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i += 1) {
      this.collectCullEntries(children[i], nextChunk, nextCustomDist, nextInCustom);
    }
  }

  private fogTint: THREE.Color | null = null;

  /** A level's own fog zones change its colour (SkySystem); null: the level's fog. */
  setFogTint(color: THREE.Color | null): void {
    this.fogTint = color ? (this.fogTint ?? new THREE.Color()).copy(color) : null;
    if (!this.underwater) this.fog.color.copy(this.fogTint ?? this.baseFogColor);
  }

  private syncFogAndBackground(): void {
    if (this.underwater) {
      this.fog.color.copy(this.underwaterFogColor);
      this.fog.near = 1.5;
      this.fog.far = 22.0;
      this.scene.background = this.underwaterFogColor;
      return;
    }

    this.fog.color.copy(this.fogTint ?? this.baseFogColor);
    const own = this.currentLighting.fogVerified === true;
    // The level's own fog as it is; only the two smallest presets see less far.
    this.fog.near = this.currentLighting.fogNear * (own ? Math.min(1, this.currentQuality.fogFarScale) : this.currentQuality.fogNearScale);
    this.fog.far = this.currentLighting.fogFar * (own ? Math.min(1, this.currentQuality.fogFarScale) : this.currentQuality.fogFarScale);
    // Nothing is visible behind the fog, so do not draw it either.
    this.camera.far = Math.min(this.currentQuality.cameraFar, this.fog.far + 2);
    this.camera.updateProjectionMatrix();
    this.scene.background = this.baseBgColor;
  }
}
