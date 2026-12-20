import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type {
  EntityDef,
  LevelData,
  TorchLightSpec,
  WaterQueryResult,
} from '../core/types';
import type { CollisionWorld } from './CollisionWorld';
import { buildProceduralArena, type ProceduralArenaResult } from './ProceduralArena';

export interface LoadedWorldInfo {
  level: LevelData;
  torches: TorchLightSpec[];
  usedProceduralFallback: boolean;
}

interface AnimatedFlame {
  mesh: THREE.Mesh;
  baseScaleY: number;
  baseY: number;
  phase: number;
}

const ENTITY_PLACEHOLDER_COLORS: Record<string, string> = {
  enemy_spider: '#c2410c',
  enemy_scavenger: '#dc2626',
  enemy_wartok: '#991b1b',
  pickup_weapon: '#38bdf8',
  pickup_potion: '#22c55e',
  pickup_key: '#eab308',
  pickup_armor: '#94a3b8',
  lever: '#f59e0b',
  door: '#64748b',
  prop_destructible: '#854d0e',
  prop_static: '#6b7280',
};

export class WorldManager {
  public readonly rootGroup = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly assetProvider: IAssetProvider;
  private readonly collisionWorld: CollisionWorld;

  private activeLevel: LevelData | null = null;
  private arenaFallback: ProceduralArenaResult | null = null;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly loadedRoots: THREE.Object3D[] = [];
  private readonly waterMeshes: THREE.Mesh[] = [];
  private readonly animatedFlames: AnimatedFlame[] = [];
  private readonly torchSpecs: TorchLightSpec[] = [];

  constructor(
    scene: THREE.Scene,
    assetProvider: IAssetProvider,
    collisionWorld: CollisionWorld,
  ) {
    this.scene = scene;
    this.assetProvider = assetProvider;
    this.collisionWorld = collisionWorld;
    this.rootGroup.name = 'world_root';
    this.scene.add(this.rootGroup);
  }

  getLevel(): LevelData | null {
    return this.activeLevel;
  }

  getTorches(): readonly TorchLightSpec[] {
    return this.torchSpecs;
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
          }
        });
        this.rootGroup.add(chunkRoot);
        this.loadedRoots.push(chunkRoot);
        if (chunk.collision) {
          this.collisionWorld.addChunk(chunk.id, chunkRoot);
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

    // If a real level had waterVolumes but no procedural arena, render translucent surfaces for visibility.
    if (!usedProceduralFallback && level.waterVolumes.length > 0) {
      this.createWaterSurfaceVisuals(level);
    }

    await this.populateEntities(level.entities);

    return {
      level,
      torches: this.torchSpecs,
      usedProceduralFallback,
    };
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
      if (
        x >= b[0][0] &&
        x <= b[1][0] &&
        z >= b[0][2] &&
        z <= b[1][2] &&
        feetY <= vol.surfaceY &&
        headY >= b[0][1]
      ) {
        out.inWater = true;
        out.surfaceY = vol.surfaceY;
        out.bottomY = b[0][1];
        out.volumeId = vol.id;
        out.submerged = headY < vol.surfaceY;
        return;
      }
    }
  }

  isPointUnderwater(x: number, y: number, z: number): boolean {
    const level = this.activeLevel;
    if (!level) {
      return false;
    }
    const volumes = level.waterVolumes;
    for (let i = 0; i < volumes.length; i += 1) {
      const vol = volumes[i];
      const b = vol.bounds;
      if (
        x >= b[0][0] &&
        x <= b[1][0] &&
        z >= b[0][2] &&
        z <= b[1][2] &&
        y >= b[0][1] &&
        y < vol.surfaceY
      ) {
        return true;
      }
    }
    return false;
  }

  update(elapsedSec: number): void {
    for (let i = 0; i < this.animatedFlames.length; i += 1) {
      const flame = this.animatedFlames[i];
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
      this.rootGroup.remove(this.loadedRoots[i]);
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
    this.activeLevel = null;
  }

  dispose(): void {
    this.clearLevel();
    this.scene.remove(this.rootGroup);
  }

  private createWaterSurfaceVisuals(level: LevelData): void {
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#1b607a',
      emissive: '#082532',
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.15,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ownedMaterials.push(waterMat);

    for (let i = 0; i < level.waterVolumes.length; i += 1) {
      const vol = level.waterVolumes[i];
      const w = vol.bounds[1][0] - vol.bounds[0][0];
      const d = vol.bounds[1][2] - vol.bounds[0][2];
      const geo = new THREE.PlaneGeometry(w, d);
      geo.rotateX(-Math.PI * 0.5);
      this.ownedGeometries.push(geo);

      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.position.set(
        (vol.bounds[0][0] + vol.bounds[1][0]) * 0.5,
        vol.surfaceY,
        (vol.bounds[0][2] + vol.bounds[1][2]) * 0.5,
      );
      this.rootGroup.add(mesh);
      this.loadedRoots.push(mesh);
      this.waterMeshes.push(mesh);
    }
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
        });
      }

      if (entity.type === 'trigger' || entity.type === 'checkpoint') {
        continue;
      }

      if (entity.model) {
        const gltf = await this.assetProvider.loadGltf(entity.model);
        if (gltf) {
          const obj = gltf.scene.clone(true);
          obj.name = entity.id;
          obj.position.set(entity.position[0], entity.position[1], entity.position[2]);
          obj.rotation.set(entity.rotation[0], entity.rotation[1], entity.rotation[2]);
          obj.scale.set(entity.scale[0], entity.scale[1], entity.scale[2]);
          this.rootGroup.add(obj);
          this.loadedRoots.push(obj);
          continue;
        }
      }

      const placeholder = this.createEntityPlaceholder(entity, i);
      this.rootGroup.add(placeholder);
      this.loadedRoots.push(placeholder);
    }
  }

  private createEntityPlaceholder(entity: EntityDef, index: number): THREE.Object3D {
    const group = new THREE.Group();
    group.name = `placeholder_${entity.id}`;
    group.position.set(entity.position[0], entity.position[1], entity.position[2]);
    group.rotation.set(entity.rotation[0], entity.rotation[1], entity.rotation[2]);
    group.scale.set(entity.scale[0], entity.scale[1], entity.scale[2]);

    if (entity.type === 'light_torch') {
      const stickGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.85, 6);
      const stickMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.9 });
      const stick = new THREE.Mesh(stickGeo, stickMat);
      stick.position.y = -0.45;
      group.add(stick);

      const flameGeo = new THREE.ConeGeometry(0.14, 0.36, 7);
      const flameMat = new THREE.MeshBasicMaterial({ color: '#ffb048' });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 0.08;
      group.add(flame);

      this.ownedGeometries.push(stickGeo, flameGeo);
      this.ownedMaterials.push(stickMat, flameMat);
      this.animatedFlames.push({
        mesh: flame,
        baseScaleY: 1,
        baseY: 0.08,
        phase: index * 1.37,
      });
      return group;
    }

    const color = ENTITY_PLACEHOLDER_COLORS[entity.type] ?? '#64748b';
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1 });
    let geo: THREE.BufferGeometry;
    let offsetY = 0.4;

    if (entity.type === 'door') {
      geo = new THREE.BoxGeometry(3.0, 3.4, 0.35);
      offsetY = 1.7;
    } else if (entity.type === 'pickup_weapon') {
      geo = new THREE.BoxGeometry(0.12, 0.95, 0.08);
      offsetY = 0.48;
      mat.metalness = 0.65;
      mat.roughness = 0.3;
    } else if (entity.type === 'prop_destructible') {
      geo = new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10);
      offsetY = 0.48;
    } else if (entity.type === 'lever') {
      geo = new THREE.BoxGeometry(0.2, 0.75, 0.2);
      offsetY = 0.38;
    } else if (entity.type === 'enemy_spider') {
      geo = new THREE.SphereGeometry(0.48, 10, 8);
      geo.scale(1.2, 0.55, 1.2);
      offsetY = 0.3;
    } else if (entity.type === 'enemy_wartok') {
      geo = new THREE.CapsuleGeometry(0.55, 1.35, 6, 10);
      offsetY = 1.22;
    } else {
      geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
      offsetY = 0.3;
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = offsetY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    this.ownedGeometries.push(geo);
    this.ownedMaterials.push(mat);
    return group;
  }
}
