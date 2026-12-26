import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type {
  EntityDef,
  LevelData,
  TorchLightSpec,
  WaterQueryResult,
  WaterVolumeDef,
} from '../core/types';
import { freeSkeletons } from '../render/AnimationSystem';
import type { CollisionWorld } from './CollisionWorld';
import { FlowingSurfaces } from './FlowingSurfaces';
import { buildProceduralArena, type ProceduralArenaResult } from './ProceduralArena';

export interface SpawnedEntity {
  def: EntityDef;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  weaponPivot?: THREE.Group;
  handlePivot?: THREE.Group;
  clips: THREE.AnimationClip[];
  usedPlaceholder: boolean;
}

export interface LoadedWorldInfo {
  level: LevelData;
  torches: TorchLightSpec[];
  spawnedEntities: SpawnedEntity[];
  usedProceduralFallback: boolean;
}

interface AnimatedFlame {
  mesh: THREE.Mesh;
  baseScaleY: number;
  baseY: number;
  phase: number;
}

interface PlaceholderParts {
  weaponPivot?: THREE.Group;
  handlePivot?: THREE.Group;
}

/**
 * Water height of a volume at (x, z), or -Infinity outside it. A volume with corners is one terrain cell whose
 * surface is the water layer's own triangles (the original reads the layer's height at the point, dragon.rfl
 * 0x100021d0); a volume without corners is flat at surfaceY.
 */
export function waterSurfaceOf(vol: WaterVolumeDef, x: number, z: number): number {
  const b = vol.bounds;
  if (x < b[0][0] || x > b[1][0] || z < b[0][2] || z > b[1][2]) {
    return -Infinity;
  }
  const c = vol.corners;
  if (!c) {
    return vol.surfaceY;
  }
  const u = (x - b[0][0]) / Math.max(1e-6, b[1][0] - b[0][0]);
  const v = (z - b[0][2]) / Math.max(1e-6, b[1][2] - b[0][2]);
  const [a, bb, cc, d] = c;
  const mask = vol.triangles ?? 3;
  if (vol.diagonal === 'ad') {
    if (v >= u) {
      return mask & 1 ? a + (cc - a) * v + (d - cc) * u : -Infinity;
    }
    return mask & 2 ? a + (bb - a) * u + (d - bb) * v : -Infinity;
  }
  if (u + v <= 1) {
    return mask & 1 ? a + (bb - a) * u + (cc - a) * v : -Infinity;
  }
  return mask & 2 ? d + (cc - d) * (1 - u) + (bb - d) * (1 - v) : -Infinity;
}

/** Standing trees: she cannot climb them (owner, 24 Dec 2026). A felled one ("push tree", "Log") is a way across. */
const TREES = /\btree|^(large|med|small) ?tree|fan palm/i;

/** A thing nobody stands on. Every place that puts a thing's collision back must ask: the village's trees lost this when a script hid and showed them. */
export function hasNoFooting(def: object): boolean {
  return TREES.test(String((def as { className?: unknown }).className ?? ''));
}

export class WorldManager {
  public readonly rootGroup = new THREE.Group();
  public readonly decorativePropsGroup = new THREE.Group();
  public readonly torchVisualsGroup = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly assetProvider: IAssetProvider;
  private readonly collisionWorld: CollisionWorld;

  private activeLevel: LevelData | null = null;
  private arenaFallback: ProceduralArenaResult | null = null;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly loadedRoots: THREE.Object3D[] = [];
  private readonly waterMeshes: THREE.Mesh[] = [];
  private flowing: FlowingSurfaces | null = null;
  private readonly animatedFlames: AnimatedFlame[] = [];
  private readonly torchSpecs: TorchLightSpec[] = [];
  private readonly spawnedEntities: SpawnedEntity[] = [];

  constructor(
    scene: THREE.Scene,
    assetProvider: IAssetProvider,
    collisionWorld: CollisionWorld,
  ) {
    this.scene = scene;
    this.assetProvider = assetProvider;
    this.collisionWorld = collisionWorld;
    this.rootGroup.name = 'world_root';
    this.decorativePropsGroup.name = 'world_decorative_props';
    this.torchVisualsGroup.name = 'world_torch_visuals';
    this.rootGroup.add(this.decorativePropsGroup);
    this.rootGroup.add(this.torchVisualsGroup);
    this.scene.add(this.rootGroup);
  }

  getLevel(): LevelData | null {
    return this.activeLevel;
  }

  getTorches(): readonly TorchLightSpec[] {
    return this.torchSpecs;
  }

  getSpawnedEntities(): readonly SpawnedEntity[] {
    return this.spawnedEntities;
  }

  getEntityParams(entityId: string): Record<string, unknown> | null {
    const found = this.spawnedEntities.find((e) => e.def.id === entityId);
    return found ? (found.def.params as Record<string, unknown>) : null;
  }

  async loadLevel(levelId: string): Promise<LoadedWorldInfo> {
    this.clearLevel();

    const levelPath = `levels/${levelId}/level.json`;
    const level = await this.assetProvider.loadJson<LevelData>(levelPath);
    if (!level) {
      throw new Error(`Failed to load level definition: ${levelPath}`);
    }
    this.activeLevel = level;

    let usedProceduralFallback = false;
    let flows = false;
    this.flowing ??= new FlowingSurfaces(this.assetProvider);

    for (let i = 0; i < level.chunks.length; i += 1) {
      const chunk = level.chunks[i];
      const gltf = await this.assetProvider.loadGltf(chunk.mesh);
      if (gltf) {
        const chunkRoot = gltf.scene.clone(true);
        chunkRoot.name = `chunk_${chunk.id}`;
        chunkRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            // Original: terrain cells with the invisible texture ref (0xfffe) are solid but never drawn. The exporter
            // puts them in the `terrain_invisible` node: kept for collision (it reads obj.visible), hidden by material.
            if (obj.name.startsWith('terrain_invisible') || obj.parent?.name.startsWith('terrain_invisible')) {
              const mats = Array.isArray((obj as THREE.Mesh).material)
                ? ((obj as THREE.Mesh).material as THREE.Material[])
                : [(obj as THREE.Mesh).material as THREE.Material];
              for (const m of mats) m.visible = false;
              obj.castShadow = false;
            }
          }
        });
        if (await this.flowing.apply(chunkRoot)) flows = true;
        this.rootGroup.add(chunkRoot);
        this.loadedRoots.push(chunkRoot);
        if (chunk.collision) {
          // Trees that are part of the level stand in the way, nobody stands on them (owner: "you can climb on trees again"). Taken out of the land.
          const trees: THREE.Object3D[] = [];
          chunkRoot.traverse((obj) => { if (obj.userData.footing === false) trees.push(obj); });
          for (const t of trees) t.visible = false;
          this.collisionWorld.addChunk(chunk.id, chunkRoot, false, true);
          trees.forEach((t, k) => {
            t.visible = true;
            this.collisionWorld.addChunk(`${chunk.id}_trees${k}`, t, true, false, false, t.userData.trunks as number[][] | undefined);
          });
        }
      } else if (!usedProceduralFallback) {
        usedProceduralFallback = true;
        this.arenaFallback = buildProceduralArena(level);
        this.rootGroup.add(this.arenaFallback.collidableGroup);
        this.rootGroup.add(this.arenaFallback.visualOnlyGroup);
        for (let m = 0; m < this.arenaFallback.waterMeshes.length; m += 1) {
          this.waterMeshes.push(this.arenaFallback.waterMeshes[m]);
        }
        if (chunk.collision) {
          this.collisionWorld.addChunk(`${chunk.id}_procedural`, this.arenaFallback.collidableGroup);
        }
      }
    }

    // (bundles before v37 do not say how the water flows: a plain sheet of our own stands in)
    if (!usedProceduralFallback && !flows && level.waterVolumes.some((v) => !v.unseen)) {
      this.createWaterSurfaceVisuals(level);
    }

    await this.populateEntities(level.entities);

    return {
      level,
      torches: this.torchSpecs,
      spawnedEntities: this.spawnedEntities,
      usedProceduralFallback,
    };
  }

  spawnDynamicEntity(def: EntityDef): SpawnedEntity {
    const root = new THREE.Group();
    root.name = def.id;
    root.position.set(def.position[0], def.position[1], def.position[2]);
    root.rotation.set(def.rotation[0], def.rotation[1], def.rotation[2]);
    root.scale.set(def.scale[0], def.scale[1], def.scale[2]);

    const bodyPivot = new THREE.Group();
    bodyPivot.name = `${def.id}_body`;
    root.add(bodyPivot);

    const parts = this.buildDistinctPlaceholder(def, bodyPivot, this.spawnedEntities.length);
    this.rootGroup.add(root);
    this.loadedRoots.push(root);
    if (def.model) {
      // A drop with an exported model (an enemy's potion or key): show it once loaded, the placeholder until then.
      void this.assetProvider.loadGltf(def.model).then((gltf) => {
        if (!gltf || !root.parent) {
          return;
        }
        bodyPivot.clear();
        const obj = gltf.scene.clone(true);
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = true;
          }
        });
        bodyPivot.add(obj);
      });
    }

    const spawned: SpawnedEntity = {
      def,
      root,
      bodyPivot,
      weaponPivot: parts.weaponPivot,
      handlePivot: parts.handlePivot,
      clips: [],
      usedPlaceholder: true,
    };
    this.spawnedEntities.push(spawned);
    return spawned;
  }

  removeDynamicObject(obj: THREE.Object3D): void {
    obj.removeFromParent();
  }

  /**
   * The highest water surface under (x, z) that is not far above `belowY` (so a lake on a ledge above a cave does not
   * count). -Infinity where there is no water.
   */
  waterSurfaceAt(x: number, z: number, belowY: number): number {
    let surface = -Infinity;
    for (const vol of this.activeLevel?.waterVolumes ?? []) {
      const s = waterSurfaceOf(vol, x, z);
      if (s < belowY + 6 && s > surface) {
        surface = s;
      }
    }
    return surface;
  }

  queryWater(
    x: number,
    feetY: number,
    headY: number,
    z: number,
    out: WaterQueryResult,
  ): void {
    out.inWater = false;
    out.submerged = false;
    out.surfaceY = -Infinity;
    out.bottomY = -Infinity;
    out.volumeId = '';

    const level = this.activeLevel;
    if (!level) {
      return;
    }

    const volumes = level.waterVolumes;
    for (let i = 0; i < volumes.length; i += 1) {
      const vol = volumes[i];
      const b = vol.bounds;
      const s = waterSurfaceOf(vol, x, z);
      if (feetY <= s && headY >= b[0][1]) {
        out.inWater = true;
        out.surfaceY = s;
        out.bottomY = b[0][1];
        out.volumeId = vol.id;
        out.submerged = headY < s;
        return;
      }
    }
  }

  /** `seen`: only water one can see (the original also has undrawn surfaces, over the rifts). */
  isPointUnderwater(x: number, y: number, z: number, seen = false): boolean {
    const level = this.activeLevel;
    if (!level) {
      return false;
    }
    const volumes = level.waterVolumes;
    for (let i = 0; i < volumes.length; i += 1) {
      const vol = volumes[i];
      if (y >= vol.bounds[0][1] && !(seen && vol.unseen) && y < waterSurfaceOf(vol, x, z)) {
        return true;
      }
    }
    return false;
  }

  update(elapsedSec: number): void {
    this.flowing?.update(elapsedSec);
    for (let i = 0; i < this.animatedFlames.length; i += 1) {
      const flame = this.animatedFlames[i];
      if ((flame.mesh.layers.mask & 1) === 0) {
        continue;
      }
      const s = 1.0 + Math.sin(elapsedSec * 9.5 + flame.phase) * 0.16;
      flame.mesh.scale.set(1, flame.baseScaleY * s, 1);
      flame.mesh.position.y = flame.baseY + (s - 1.0) * 0.08;
    }

    for (let i = 0; i < this.waterMeshes.length; i += 1) {
      const mat = this.waterMeshes[i].material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.4 + Math.sin(elapsedSec * 1.4 + i) * 0.08;
    }
  }

  clearLevel(): void {
    this.collisionWorld.clear();

    if (this.arenaFallback) {
      this.rootGroup.remove(this.arenaFallback.collidableGroup);
      this.rootGroup.remove(this.arenaFallback.visualOnlyGroup);
      this.arenaFallback.dispose();
      this.arenaFallback = null;
    }

    for (let i = 0; i < this.loadedRoots.length; i += 1) {
      this.loadedRoots[i].removeFromParent();
      freeSkeletons(this.loadedRoots[i]);
    }
    this.loadedRoots.length = 0;

    for (let i = 0; i < this.ownedGeometries.length; i += 1) {
      this.ownedGeometries[i].dispose();
    }
    this.ownedGeometries.length = 0;

    for (let i = 0; i < this.ownedMaterials.length; i += 1) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedMaterials.length = 0;

    this.waterMeshes.length = 0;
    this.animatedFlames.length = 0;
    this.torchSpecs.length = 0;
    this.spawnedEntities.length = 0;
    this.activeLevel = null;
  }

  /** Water and lava under `root` start to flow, as the level's own do. */
  setFlowing(root: THREE.Object3D): Promise<boolean> {
    return this.flowing?.apply(root) ?? Promise.resolve(false);
  }

  dispose(): void {
    this.clearLevel();
    this.flowing?.dispose();
    this.scene.remove(this.rootGroup);
  }

  private createWaterSurfaceVisuals(level: LevelData): void {
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#1b607a',
      emissive: '#082532',
      emissiveIntensity: 0.45,
      roughness: 1, // smooth it mirrored the sun as a white spot, even in caves; the original's water has no such light (Grotto, 25 Dec 2026)
      metalness: 0,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ownedMaterials.push(waterMat);

    // All surfaces share one mesh, so water costs a single draw call.
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < level.waterVolumes.length; i += 1) {
      const vol = level.waterVolumes[i];
      if (vol.unseen) continue; // the original has it for its effects only (owner: "Why there's water everywhere?")
      const { bounds: [lo, hi], surfaceY } = vol;
      const base = positions.length / 3;
      if (!vol.corners) {
        positions.push(lo[0], surfaceY, lo[2], lo[0], surfaceY, hi[2], hi[0], surfaceY, hi[2], hi[0], surfaceY, lo[2]);
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        continue;
      }
      // A sloped or half-water cell: its own triangles, as the original draws the water layer (and as
      // waterSurfaceAt reads it). A flat quad at the highest corner drew water in the air (Wartok Canyons' cave).
      const [ya, yb, yc, yd] = vol.corners;
      positions.push(lo[0], ya, lo[2], hi[0], yb, lo[2], lo[0], yc, hi[2], hi[0], yd, hi[2]); // a b c d
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      const mask = vol.triangles ?? 3;
      const [a, bb, c, d] = [base, base + 1, base + 2, base + 3];
      if (vol.diagonal === 'ad') {
        if (mask & 1) indices.push(a, c, d);
        if (mask & 2) indices.push(a, d, bb);
      } else {
        if (mask & 1) indices.push(a, c, bb);
        if (mask & 2) indices.push(bb, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    this.ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, waterMat);
    this.rootGroup.add(mesh);
    this.loadedRoots.push(mesh);
    this.waterMeshes.push(mesh);
  }

  private async populateEntities(entities: readonly EntityDef[]): Promise<void> {
    for (let i = 0; i < entities.length; i += 1) {
      const entity = entities[i];

      if (entity.type === 'light_torch') {
        const color = typeof entity.params.color === 'string' ? entity.params.color : '#ff9944';
        const intensity = typeof entity.params.intensity === 'number' ? entity.params.intensity : 2.2;
        const distance = typeof entity.params.distance === 'number' ? entity.params.distance : 14.0;
        const flicker = entity.params.flicker !== false;

        this.torchSpecs.push({
          id: entity.id,
          position: entity.position,
          color,
          intensity,
          distance,
          flicker,
          pulse: typeof entity.params.pulse === 'number' ? entity.params.pulse : undefined,
          enabled: entity.params.hidden !== true,
        });
      }

      if (entity.type === 'trigger' || entity.type === 'checkpoint') {
        const root = new THREE.Group();
        root.name = entity.id;
        root.position.set(entity.position[0], entity.position[1], entity.position[2]);
        const bodyPivot = new THREE.Group();
        this.spawnedEntities.push({
          def: entity,
          root,
          bodyPivot,
          clips: [],
          usedPlaceholder: true,
        });
        continue;
      }

      const root = new THREE.Group();
      root.name = entity.id;
      root.position.set(entity.position[0], entity.position[1], entity.position[2]);
      root.rotation.set(entity.rotation[0], entity.rotation[1], entity.rotation[2]);
      root.scale.set(entity.scale[0], entity.scale[1], entity.scale[2]);

      const bodyPivot = new THREE.Group();
      bodyPivot.name = `${entity.id}_body`;
      root.add(bodyPivot);

      let loadedGltf = false;
      let clips: THREE.AnimationClip[] = [];
      let parts: PlaceholderParts = {};

      if (entity.model) {
        const gltf = await this.assetProvider.loadGltf(entity.model);
        if (gltf) {
          const obj = gltf.animations.length > 0
            ? SkeletonUtils.clone(gltf.scene)
            : gltf.scene.clone(true);
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          await this.flowing?.apply(obj);
          bodyPivot.add(obj);
          clips = gltf.animations;
          loadedGltf = true;
        }
      }

      if (!loadedGltf) {
        parts = this.buildDistinctPlaceholder(entity, bodyPivot, i);
      }

      if (entity.type === 'prop_static') {
        this.decorativePropsGroup.add(root);
      } else if (entity.type === 'light_torch') {
        this.torchVisualsGroup.add(root);
      } else {
        this.rootGroup.add(root);
      }
      this.loadedRoots.push(root);

      if (entity.type === 'prop_static' && entity.params.collidable === true) {
        this.collisionWorld.addChunk(`prop_${entity.id}`, root, hasNoFooting(entity));
      }

      this.spawnedEntities.push({
        def: entity,
        root,
        bodyPivot,
        weaponPivot: parts.weaponPivot,
        handlePivot: parts.handlePivot,
        clips,
        usedPlaceholder: !loadedGltf,
      });
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  private addShadowMesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildDistinctPlaceholder(
    entity: EntityDef,
    bodyPivot: THREE.Group,
    index: number,
  ): PlaceholderParts {
    if (entity.type === 'light_torch' && entity.params.lightOnly === true) return {}; // a script-switched light, no body
    switch (entity.type) {
      case 'light_torch': {
        const stickGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.07, 0.85, 6));
        const stickMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.9 }));
        const stick = new THREE.Mesh(stickGeo, stickMat);
        stick.position.y = -0.45;
        bodyPivot.add(stick);

        const flameGeo = this.trackGeo(new THREE.ConeGeometry(0.14, 0.36, 7));
        const flameMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffb048' }));
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.y = 0.08;
        bodyPivot.add(flame);

        this.animatedFlames.push({
          mesh: flame,
          baseScaleY: 1,
          baseY: 0.08,
          phase: index * 1.37,
        });
        return {};
      }

      case 'enemy_spider':
        this.buildSpiderPlaceholder(bodyPivot);
        return {};

      case 'enemy_scavenger':
        return { weaponPivot: this.buildScavengerPlaceholder(bodyPivot) };

      case 'enemy_wartok': {
        const variant = entity.params.variant === 'plate' ? 'plate' : 'leather';
        return { weaponPivot: this.buildWartokPlaceholder(bodyPivot, variant) };
      }

      case 'pickup_weapon': {
        const weaponId = typeof entity.params.weaponId === 'string' ? entity.params.weaponId.toLowerCase() : 'sword';
        this.buildWeaponPlaceholder(bodyPivot, weaponId);
        return {};
      }

      case 'pickup_potion': {
        const healAmount = typeof entity.params.healAmount === 'number' ? entity.params.healAmount : 25;
        this.buildPotionPlaceholder(bodyPivot, healAmount);
        return {};
      }

      case 'pickup_key':
        this.buildKeyPlaceholder(bodyPivot);
        return {};

      case 'pickup_armor':
        this.buildArmorPlaceholder(bodyPivot);
        return {};

      case 'lever':
        return { handlePivot: this.buildLeverPlaceholder(bodyPivot) };

      case 'door':
        this.buildDoorPlaceholder(bodyPivot);
        return {};

      case 'zone_portal':
        return {}; // a level transition has no model in the original: invisible (the grey box was a stand-in)

      case 'prop_destructible': {
        const bounds = entity.params.bounds as [number[], number[]] | undefined;
        if (Array.isArray(bounds)) {
          // Nothing to see in the original either, but it can be hit (the Volcano's burning target).
          const [lo, hi] = bounds;
          const mesh = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])),
            this.trackMat(new THREE.MeshBasicMaterial({ visible: false })),
          );
          mesh.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
          bodyPivot.add(mesh);
          return {};
        }
        const isCrate = (entity.className ?? '').toLowerCase().includes('crate');
        this.buildDestructiblePlaceholder(bodyPivot, isCrate);
        return {};
      }

      default: {
        const geo = this.trackGeo(new THREE.BoxGeometry(0.8, 0.8, 0.8));
        const mat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.82, metalness: 0.08 }));
        this.addShadowMesh(bodyPivot, geo, mat, 0, 0.4, 0);
        return {};
      }
    }
  }

  private buildSpiderPlaceholder(parent: THREE.Group): void {
    const carapaceMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.72, metalness: 0.15 }));
    const chitinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#9a3412', roughness: 0.65, metalness: 0.1 }));
    const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.4, roughness: 0.3 }));

    const abdomenGeo = this.trackGeo(new THREE.SphereGeometry(0.32, 10, 8));
    abdomenGeo.scale(1.1, 0.72, 1.35);
    this.addShadowMesh(parent, abdomenGeo, chitinMat, 0, 0.32, 0.25);

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.22, 10, 8));
    headGeo.scale(1.1, 0.75, 1.0);
    this.addShadowMesh(parent, headGeo, carapaceMat, 0, 0.28, -0.22);

    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.045, 6, 6));
    this.addShadowMesh(parent, eyeGeo, eyeMat, -0.09, 0.32, -0.4);
    this.addShadowMesh(parent, eyeGeo, eyeMat, 0.09, 0.32, -0.4);

    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.55, 0.06, 0.06));
    const zOffsets = [-0.22, 0.02, 0.24];
    for (let i = 0; i < zOffsets.length; i += 1) {
      const z = zOffsets[i];
      const yawSpread = (i - 1) * 0.34;

      const leftLeg = this.addShadowMesh(parent, legGeo, carapaceMat, -0.42, 0.22, z);
      leftLeg.rotation.set(0, -yawSpread, 0.38);

      const rightLeg = this.addShadowMesh(parent, legGeo, carapaceMat, 0.42, 0.22, z);
      rightLeg.rotation.set(0, yawSpread, -0.38);
    }
  }

  private buildScavengerPlaceholder(parent: THREE.Group): THREE.Group {
    const ragMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.85, metalness: 0.05 }));
    const skinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#84a98c', roughness: 0.78 }));
    const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 1.2 }));
    const bladeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.75, roughness: 0.35 }));

    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.28, 0.65, 5, 8));
    this.addShadowMesh(parent, torsoGeo, ragMat, 0, 0.78, 0);

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.2, 10, 8));
    this.addShadowMesh(parent, headGeo, skinMat, 0, 1.38, -0.06);

    const shoulderGeo = this.trackGeo(new THREE.BoxGeometry(0.82, 0.2, 0.3));
    this.addShadowMesh(parent, shoulderGeo, ragMat, 0, 1.12, 0);

    const eyeGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.03, 0.04));
    this.addShadowMesh(parent, eyeGeo, eyeMat, -0.07, 1.4, -0.24);
    this.addShadowMesh(parent, eyeGeo, eyeMat, 0.07, 1.4, -0.24);

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0.45, 0.96, -0.08);
    const handleGeo = this.trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.38, 6));
    const handleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.9 }));
    this.addShadowMesh(weaponPivot, handleGeo, handleMat, 0, 0.1, -0.18).rotation.x = Math.PI * 0.42;

    const cleaverGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.62));
    this.addShadowMesh(weaponPivot, cleaverGeo, bladeMat, 0, 0.22, -0.46);
    parent.add(weaponPivot);
    return weaponPivot;
  }

  private buildWartokPlaceholder(parent: THREE.Group, variant: 'leather' | 'plate'): THREE.Group {
    const isPlate = variant === 'plate';
    const skinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4d6b41', roughness: 0.8 }));
    const armorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlate ? '#64748b' : '#7f1d1d',
        metalness: isPlate ? 0.78 : 0.12,
        roughness: isPlate ? 0.32 : 0.84,
      }),
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlate ? '#cbd5e1' : '#b45309',
        metalness: isPlate ? 0.82 : 0.35,
        roughness: 0.36,
      }),
    );
    const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ea580c', emissiveIntensity: 1.3 }));
    const tuskMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.45 }));

    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.5, 0.95, 6, 10));
    this.addShadowMesh(parent, torsoGeo, armorMat, 0, 1.05, 0);

    const chestGeo = this.trackGeo(new THREE.BoxGeometry(1.18, 0.68, 0.72));
    this.addShadowMesh(parent, chestGeo, armorMat, 0, 1.28, 0);

    const pauldronGeo = this.trackGeo(new THREE.SphereGeometry(0.32, 8, 8));
    this.addShadowMesh(parent, pauldronGeo, trimMat, -0.68, 1.48, 0);
    this.addShadowMesh(parent, pauldronGeo, trimMat, 0.68, 1.48, 0);

    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.46));
    this.addShadowMesh(parent, headGeo, skinMat, 0, 1.88, -0.06);

    if (isPlate) {
      const helmGeo = this.trackGeo(new THREE.BoxGeometry(0.52, 0.24, 0.52));
      this.addShadowMesh(parent, helmGeo, trimMat, 0, 2.08, -0.06);
    } else {
      const browGeo = this.trackGeo(new THREE.BoxGeometry(0.5, 0.12, 0.2));
      this.addShadowMesh(parent, browGeo, armorMat, 0, 1.98, -0.22);
    }

    const eyeGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.04, 0.04));
    this.addShadowMesh(parent, eyeGeo, eyeMat, -0.12, 1.9, -0.29);
    this.addShadowMesh(parent, eyeGeo, eyeMat, 0.12, 1.9, -0.29);

    const tuskGeo = this.trackGeo(new THREE.ConeGeometry(0.045, 0.18, 5));
    const tuskL = this.addShadowMesh(parent, tuskGeo, tuskMat, -0.14, 1.72, -0.32);
    tuskL.rotation.x = -0.35;
    const tuskR = this.addShadowMesh(parent, tuskGeo, tuskMat, 0.14, 1.72, -0.32);
    tuskR.rotation.x = -0.35;

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0.76, 1.25, -0.1);
    const shaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.55, 6));
    const shaftMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.9 }));
    const shaft = this.addShadowMesh(weaponPivot, shaftGeo, shaftMat, 0, 0.15, -0.45);
    shaft.rotation.x = Math.PI * 0.4;

    const axeHeadGeo = this.trackGeo(new THREE.BoxGeometry(0.1, 0.56, 0.44));
    const axeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.28 }));
    this.addShadowMesh(weaponPivot, axeHeadGeo, axeMat, 0, 0.36, -0.92);
    parent.add(weaponPivot);
    return weaponPivot;
  }

  private buildWeaponPlaceholder(parent: THREE.Group, weaponId: string): void {
    const isBroad = weaponId.includes('broad') || weaponId.includes('great');
    const bladeLen = isBroad ? 1.05 : 0.82;
    const bladeW = isBroad ? 0.13 : 0.085;

    const bladeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dbeafe',
        emissive: '#38bdf8',
        emissiveIntensity: 0.25,
        metalness: 0.88,
        roughness: 0.22,
      }),
    );
    const guardMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.78, roughness: 0.3 }),
    );
    const gripMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.9 }),
    );

    const holder = new THREE.Group();
    holder.position.y = 0.6;
    holder.rotation.z = -0.35;

    const bladeGeo = this.trackGeo(new THREE.BoxGeometry(bladeW, bladeLen, 0.032));
    this.addShadowMesh(holder, bladeGeo, bladeMat, 0, bladeLen * 0.5, 0);

    const tipGeo = this.trackGeo(new THREE.ConeGeometry(bladeW * 0.58, 0.18, 4));
    const tip = this.addShadowMesh(holder, tipGeo, bladeMat, 0, bladeLen + 0.09, 0);
    tip.rotation.y = Math.PI * 0.25;

    const guardGeo = this.trackGeo(new THREE.BoxGeometry(isBroad ? 0.4 : 0.3, 0.05, 0.08));
    this.addShadowMesh(holder, guardGeo, guardMat, 0, 0, 0);

    const gripGeo = this.trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 6));
    this.addShadowMesh(holder, gripGeo, gripMat, 0, -0.14, 0);

    const pommelGeo = this.trackGeo(new THREE.SphereGeometry(0.045, 8, 8));
    this.addShadowMesh(holder, pommelGeo, guardMat, 0, -0.28, 0);

    parent.add(holder);
  }

  private buildPotionPlaceholder(parent: THREE.Group, healAmount: number): void {
    const isBlue = healAmount >= 75;
    const liquidColor = isBlue ? '#3b82f6' : '#ef4444';
    const emissiveColor = isBlue ? '#1d4ed8' : '#b91c1c';

    const flaskMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: liquidColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.65,
        roughness: 0.18,
        metalness: 0.1,
      }),
    );
    const corkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 }));

    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.2, 12, 10));
    this.addShadowMesh(parent, bulbGeo, flaskMat, 0, 0.25, 0);

    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.065, 0.09, 0.18, 8));
    this.addShadowMesh(parent, neckGeo, flaskMat, 0, 0.46, 0);

    const corkGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.055, 0.08, 8));
    this.addShadowMesh(parent, corkGeo, corkMat, 0, 0.56, 0);
  }

  private buildKeyPlaceholder(parent: THREE.Group): void {
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#a16207',
        emissiveIntensity: 0.45,
        metalness: 0.85,
        roughness: 0.26,
      }),
    );
    const holder = new THREE.Group();
    holder.position.y = 0.55;
    holder.rotation.z = 0.35;

    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.13, 0.032, 6, 12));
    this.addShadowMesh(holder, ringGeo, goldMat, 0, 0.2, 0);

    const shaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6));
    this.addShadowMesh(holder, shaftGeo, goldMat, 0, -0.1, 0);

    const toothGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 0.045, 0.04));
    this.addShadowMesh(holder, toothGeo, goldMat, 0.06, -0.22, 0);
    this.addShadowMesh(holder, toothGeo, goldMat, 0.06, -0.3, 0);

    parent.add(holder);
  }

  private buildArmorPlaceholder(parent: THREE.Group): void {
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        emissive: '#334155',
        emissiveIntensity: 0.2,
        metalness: 0.82,
        roughness: 0.28,
      }),
    );
    const cuirassGeo = this.trackGeo(new THREE.BoxGeometry(0.48, 0.54, 0.24));
    this.addShadowMesh(parent, cuirassGeo, steelMat, 0, 0.45, 0);

    const shoulderGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.28));
    this.addShadowMesh(parent, shoulderGeo, steelMat, -0.28, 0.68, 0);
    this.addShadowMesh(parent, shoulderGeo, steelMat, 0.28, 0.68, 0);
  }

  private buildLeverPlaceholder(parent: THREE.Group): THREE.Group {
    const ironMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.42 }));
    const knobMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#b45309', emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.35 }));

    const baseGeo = this.trackGeo(new THREE.BoxGeometry(0.44, 0.16, 0.32));
    this.addShadowMesh(parent, baseGeo, ironMat, 0, 0.08, 0);

    const handlePivot = new THREE.Group();
    handlePivot.position.set(0, 0.14, 0);
    handlePivot.rotation.x = -0.55;

    const rodGeo = this.trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 0.78, 8));
    this.addShadowMesh(handlePivot, rodGeo, ironMat, 0, 0.39, 0);

    const knobGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 10, 8));
    this.addShadowMesh(handlePivot, knobGeo, knobMat, 0, 0.8, 0);

    parent.add(handlePivot);
    return handlePivot;
  }

  private buildDoorPlaceholder(parent: THREE.Group): void {
    const ironMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.74, roughness: 0.44 }));
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4b3621', roughness: 0.88 }));

    const frameGeo = this.trackGeo(new THREE.BoxGeometry(3.0, 3.4, 0.24));
    this.addShadowMesh(parent, frameGeo, woodMat, 0, 1.7, 0);

    const crossGeo = this.trackGeo(new THREE.BoxGeometry(3.08, 0.22, 0.32));
    this.addShadowMesh(parent, crossGeo, ironMat, 0, 0.5, 0);
    this.addShadowMesh(parent, crossGeo, ironMat, 0, 1.7, 0);
    this.addShadowMesh(parent, crossGeo, ironMat, 0, 2.95, 0);

    const barGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 3.35, 6));
    for (let b = -1.2; b <= 1.21; b += 0.6) {
      this.addShadowMesh(parent, barGeo, ironMat, b, 1.7, 0.12);
    }
  }

  private buildDestructiblePlaceholder(parent: THREE.Group, isCrate: boolean): void {
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#854d0e', roughness: 0.86 }));
    const hoopMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.68, roughness: 0.48 }));

    if (isCrate) {
      const boxGeo = this.trackGeo(new THREE.BoxGeometry(0.88, 0.88, 0.88));
      this.addShadowMesh(parent, boxGeo, woodMat, 0, 0.44, 0);
      const braceGeo = this.trackGeo(new THREE.BoxGeometry(0.92, 0.1, 0.92));
      this.addShadowMesh(parent, braceGeo, hoopMat, 0, 0.14, 0);
      this.addShadowMesh(parent, braceGeo, hoopMat, 0, 0.74, 0);
      return;
    }

    const bodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.38, 0.36, 0.92, 10));
    this.addShadowMesh(parent, bodyGeo, woodMat, 0, 0.46, 0);

    const hoopGeo = this.trackGeo(new THREE.TorusGeometry(0.39, 0.032, 6, 12));
    const hoopTop = this.addShadowMesh(parent, hoopGeo, hoopMat, 0, 0.74, 0);
    hoopTop.rotation.x = Math.PI * 0.5;
    const hoopBot = this.addShadowMesh(parent, hoopGeo, hoopMat, 0, 0.2, 0);
    hoopBot.rotation.x = Math.PI * 0.5;
  }
}
