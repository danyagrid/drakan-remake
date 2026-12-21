import * as THREE from 'three';
import {
  MeshBVH,
  type ExtendedTriangle,
  type ShapecastCallbacks,
} from 'three-mesh-bvh';
import type { RaycastHit } from '../core/types';

export interface CapsuleResolution {
  grounded: boolean;
  hitWall: boolean;
  hitCeiling: boolean;
  groundNormal: THREE.Vector3;
}

interface CollisionChunk {
  geometry: THREE.BufferGeometry;
  bvh: MeshBVH;
  /** Surface of each original triangle (index into surfaceNames), from glTF material extras.surface. */
  surfaceOf: Uint8Array | null;
}

const MAX_SOLVE_ITERATIONS = 3;
const WALKABLE_NORMAL_Y = 0.67; // ~48 degrees
const CEILING_NORMAL_Y = -0.5;
const SLOPE_SNAP_DISTANCE = 0.3;
const EPSILON = 1e-6;

export class CollisionWorld {
  /** Surface names seen so far; index 0 means none. */
  private readonly surfaceNames: string[] = [''];
  private readonly chunks = new Map<string, CollisionChunk>();
  private readonly chunkList: CollisionChunk[] = [];

  // Pooled temporaries for zero-allocation queries inside hot simulation loops.
  private readonly _tempBox = new THREE.Box3();
  private readonly _tempSegment = new THREE.Line3();
  private readonly _triPoint = new THREE.Vector3();
  private readonly _capPoint = new THREE.Vector3();
  private readonly _delta = new THREE.Vector3();
  private readonly _pushDir = new THREE.Vector3();
  private readonly _ray = new THREE.Ray();
  private readonly _downRay = new THREE.Ray();
  private readonly _stepSegment = new THREE.Line3();
  private readonly _stepBox = new THREE.Box3();
  private readonly _origFeet = new THREE.Vector3();
  private readonly _candidateFeet = new THREE.Vector3();
  private readonly _moveDelta = new THREE.Vector3();
  private readonly _horizPush = new THREE.Vector3();
  private readonly _stepGroundNormal = new THREE.Vector3();
  private readonly _downHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };

  // Scratch state read/written by pre-allocated shapecast callbacks.
  private _activeRadius = 0.35;
  private _activeBox: THREE.Box3 = this._tempBox;
  private _activeSeg: THREE.Line3 = this._tempSegment;
  private _activeAccumFeet: THREE.Vector3 = this._candidateFeet;
  private _activeBlocked = false;
  private _iterGroundHit = false;
  private _iterWallHit = false;
  private _iterCeilingHit = false;
  private _activeBestGroundY = -1;
  private _activeGroundNormal = new THREE.Vector3(0, 1, 0);
  private _activeWallNormal = new THREE.Vector3();
  private _activeCeilingNormal = new THREE.Vector3();

  private readonly _depenerateCallbacks: ShapecastCallbacks & {
    intersectsTriangle: (tri: ExtendedTriangle) => boolean | void;
  };
  private readonly _overlapCallbacks: ShapecastCallbacks & {
    intersectsTriangle: (tri: ExtendedTriangle) => boolean | void;
  };

  constructor() {
    this._depenerateCallbacks = {
      intersectsBounds: (box) => box.intersectsBox(this._activeBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(this._activeSeg, this._triPoint, this._capPoint);
        if (dist < this._activeRadius) {
          const depth = this._activeRadius - dist;
          this._delta.subVectors(this._capPoint, this._triPoint);
          const lenSq = this._delta.lengthSq();
          if (lenSq > EPSILON) {
            this._pushDir.copy(this._delta).divideScalar(Math.sqrt(lenSq));
          } else {
            tri.getNormal(this._pushDir);
            if (this._pushDir.lengthSq() < EPSILON) {
              this._pushDir.set(0, 1, 0);
            }
          }

          this._activeAccumFeet.addScaledVector(this._pushDir, depth);
          this._activeSeg.start.addScaledVector(this._pushDir, depth);
          this._activeSeg.end.addScaledVector(this._pushDir, depth);
          this._activeBox.translate(this._delta.copy(this._pushDir).multiplyScalar(depth));

          if (this._pushDir.y >= WALKABLE_NORMAL_Y) {
            this._iterGroundHit = true;
            if (this._pushDir.y > this._activeBestGroundY) {
              this._activeBestGroundY = this._pushDir.y;
              this._activeGroundNormal.copy(this._pushDir);
            }
          } else if (this._pushDir.y <= CEILING_NORMAL_Y) {
            this._iterCeilingHit = true;
            this._activeCeilingNormal.copy(this._pushDir);
          } else {
            this._iterWallHit = true;
            this._activeWallNormal.copy(this._pushDir);
          }
        }
      },
    };

    this._overlapCallbacks = {
      intersectsBounds: (box) => box.intersectsBox(this._activeBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(this._activeSeg, this._triPoint, this._capPoint);
        if (dist < this._activeRadius - 0.025) {
          this._activeBlocked = true;
          return true;
        }
        return false;
      },
    };
  }

  addChunk(chunkId: string, root: THREE.Object3D): void {
    this.removeChunk(chunkId);
    root.updateMatrixWorld(true);

    const meshes: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible) {
        meshes.push(obj as THREE.Mesh);
      }
    });

    if (meshes.length === 0) {
      return;
    }

    let totalFloats = 0;
    for (let i = 0; i < meshes.length; i += 1) {
      const geo = meshes[i].geometry;
      const pos = geo.getAttribute('position');
      if (!pos) {
        continue;
      }
      const index = geo.getIndex();
      totalFloats += (index ? index.count : pos.count) * 3;
    }

    if (totalFloats === 0) {
      return;
    }

    const positions = new Float32Array(totalFloats);
    const surfaceOf = new Uint8Array(totalFloats / 9);
    let anySurface = false;
    const v = new THREE.Vector3();
    let offset = 0;

    for (let i = 0; i < meshes.length; i += 1) {
      const mesh = meshes[i];
      const geo = mesh.geometry;
      const pos = geo.getAttribute('position');
      if (!pos) {
        continue;
      }
      const index = geo.getIndex();
      const matrix = mesh.matrixWorld;
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const surfaceName = typeof material?.userData?.surface === 'string' ? (material.userData.surface as string) : '';
      let surfaceId = surfaceName ? this.surfaceNames.indexOf(surfaceName) : 0;
      if (surfaceId < 0 && this.surfaceNames.length < 255) {
        surfaceId = this.surfaceNames.push(surfaceName) - 1;
      }
      surfaceId = Math.max(0, surfaceId);
      anySurface ||= surfaceId > 0;
      const firstTriangle = offset / 9;
      surfaceOf.fill(surfaceId, firstTriangle, firstTriangle + (index ? index.count : pos.count) / 3);
      if (index) {
        const count = index.count;
        for (let j = 0; j < count; j += 1) {
          const idx = index.getX(j);
          v.fromBufferAttribute(pos, idx).applyMatrix4(matrix);
          positions[offset++] = v.x;
          positions[offset++] = v.y;
          positions[offset++] = v.z;
        }
      } else {
        const count = pos.count;
        for (let j = 0; j < count; j += 1) {
          v.fromBufferAttribute(pos, j).applyMatrix4(matrix);
          positions[offset++] = v.x;
          positions[offset++] = v.y;
          positions[offset++] = v.z;
        }
      }
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bvh = new MeshBVH(merged);
    const chunk: CollisionChunk = { geometry: merged, bvh, surfaceOf: anySurface ? surfaceOf : null };
    this.chunks.set(chunkId, chunk);
    this.chunkList.push(chunk);
  }

  removeChunk(chunkId: string): void {
    const existing = this.chunks.get(chunkId);
    if (!existing) {
      return;
    }
    this.chunks.delete(chunkId);
    const idx = this.chunkList.indexOf(existing);
    if (idx >= 0) {
      this.chunkList.splice(idx, 1);
    }
    existing.geometry.dispose();
  }

  clear(): void {
    for (let i = 0; i < this.chunkList.length; i += 1) {
      this.chunkList[i].geometry.dispose();
    }
    this.chunkList.length = 0;
    this.chunks.clear();
  }

  resolveCapsule(
    feetPos: THREE.Vector3,
    velocity: THREE.Vector3,
    radius: number,
    height: number,
    maxStepHeight: number,
    wasGrounded: boolean,
    outResult: CapsuleResolution,
  ): void {
    outResult.grounded = false;
    outResult.hitWall = false;
    outResult.hitCeiling = false;
    outResult.groundNormal.set(0, 1, 0);

    if (this.chunkList.length === 0) {
      return;
    }

    this._origFeet.copy(feetPos);
    const preHorizX = velocity.x;
    const preHorizZ = velocity.z;
    const horizSpeedSq = preHorizX * preHorizX + preHorizZ * preHorizZ;

    this._activeRadius = radius;
    this._activeBestGroundY = -1;
    this._activeGroundNormal.set(0, 1, 0);
    this._activeWallNormal.set(0, 0, 0);
    this._activeCeilingNormal.set(0, -1, 0);

    for (let iter = 0; iter < MAX_SOLVE_ITERATIONS; iter += 1) {
      this.setCapsuleBounds(feetPos, radius, height, this._tempSegment, this._tempBox);
      this._activeBox = this._tempBox;
      this._activeSeg = this._tempSegment;
      this._activeAccumFeet = feetPos;

      this._iterGroundHit = false;
      this._iterWallHit = false;
      this._iterCeilingHit = false;

      for (let c = 0; c < this.chunkList.length; c += 1) {
        this.chunkList[c].bvh.shapecast(this._depenerateCallbacks);
      }

      if (this._iterGroundHit) {
        outResult.grounded = true;
        outResult.groundNormal.copy(this._activeGroundNormal);
      }
      if (this._iterWallHit) {
        outResult.hitWall = true;
        const dot = velocity.dot(this._activeWallNormal);
        if (dot < 0) {
          velocity.addScaledVector(this._activeWallNormal, -dot);
        }
      }
      if (this._iterCeilingHit) {
        outResult.hitCeiling = true;
        const dot = velocity.dot(this._activeCeilingNormal);
        if (dot < 0) {
          velocity.addScaledVector(this._activeCeilingNormal, -dot);
        }
      }
      if (!this._iterGroundHit && !this._iterWallHit && !this._iterCeilingHit) {
        break;
      }
    }

    // Attempt stair step-up when grounded and blocked horizontally by a low riser.
    if (wasGrounded && outResult.hitWall && maxStepHeight > 0 && horizSpeedSq > 0.01) {
      const horizLen = Math.sqrt(horizSpeedSq);
      const stepDist = Math.min(0.18, Math.max(0.05, horizLen * (1 / 60) + 0.04));
      this._horizPush.set(preHorizX / horizLen, 0, preHorizZ / horizLen).multiplyScalar(stepDist);

      this._candidateFeet.copy(this._origFeet);
      this._candidateFeet.y += maxStepHeight;
      this._candidateFeet.add(this._horizPush);

      if (!this.isCapsuleBlocked(this._candidateFeet, radius, height)) {
        const rayStartY = this._candidateFeet.y;
        const maxDrop = maxStepHeight + 0.05;
        this._downRay.origin.set(this._candidateFeet.x, rayStartY, this._candidateFeet.z);
        this._downRay.direction.set(0, -1, 0);
        this.raycastInternal(this._downRay, maxDrop, this._downHit);

        if (
          this._downHit.hit &&
          this._downHit.normal.y >= WALKABLE_NORMAL_Y &&
          this._downHit.point.y >= this._origFeet.y + 0.02 &&
          this._downHit.point.y <= this._origFeet.y + maxStepHeight + 0.01
        ) {
          feetPos.set(this._candidateFeet.x, this._downHit.point.y, this._candidateFeet.z);
          this._stepGroundNormal.copy(this._downHit.normal);
          outResult.grounded = true;
          outResult.hitWall = false;
          outResult.groundNormal.copy(this._stepGroundNormal);
          if (velocity.y < 0) {
            velocity.y = 0;
          }
          // Restore forward speed that wall-sliding stripped during the failed lower hit.
          velocity.x = preHorizX;
          velocity.z = preHorizZ;
        }
      }
    }

    // Snap smoothly down slopes/stairs when walking off a gentle descent.
    if (wasGrounded && !outResult.grounded && velocity.y <= 0) {
      this._downRay.origin.set(feetPos.x, feetPos.y + 0.15, feetPos.z);
      this._downRay.direction.set(0, -1, 0);
      this.raycastInternal(this._downRay, SLOPE_SNAP_DISTANCE + 0.15, this._downHit);
      if (this._downHit.hit && this._downHit.normal.y >= WALKABLE_NORMAL_Y) {
        const drop = feetPos.y - this._downHit.point.y;
        if (drop >= -0.02 && drop <= SLOPE_SNAP_DISTANCE) {
          feetPos.y = this._downHit.point.y;
          outResult.grounded = true;
          outResult.groundNormal.copy(this._downHit.normal);
          velocity.y = 0;
        }
      }
    }

    // Cancel downward velocity while firmly grounded.
    if (outResult.grounded && velocity.y < 0) {
      velocity.y = 0;
    }

    // Prevent drift reference warnings.
    this._moveDelta.subVectors(feetPos, this._origFeet);
  }

  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    outHit: RaycastHit,
  ): void {
    this._ray.origin.copy(origin);
    this._ray.direction.copy(direction);
    this.raycastInternal(this._ray, maxDistance, outHit);
  }

  private raycastInternal(ray: THREE.Ray, maxDistance: number, outHit: RaycastHit): void {
    outHit.hit = false;
    outHit.surface = '';
    outHit.distance = maxDistance;

    let closest = maxDistance;
    for (let i = 0; i < this.chunkList.length; i += 1) {
      const hit = this.chunkList[i].bvh.raycastFirst(ray, THREE.DoubleSide, 0, closest);
      if (hit && hit.distance < closest) {
        closest = hit.distance;
        outHit.hit = true;
        outHit.distance = hit.distance;
        outHit.point.copy(hit.point);
        outHit.surface = this.surfaceAt(this.chunkList[i], hit.faceIndex ?? undefined);
        if (hit.face) {
          outHit.normal.copy(hit.face.normal).normalize();
          if (outHit.normal.dot(ray.direction) > 0) {
            outHit.normal.negate();
          }
        } else {
          outHit.normal.copy(ray.direction).negate();
        }
      }
    }
  }

  /** The BVH reorders the index; the first vertex of a merged, unindexed triangle t is 3 t. */
  private surfaceAt(chunk: CollisionChunk, faceIndex: number | undefined): string {
    const index = chunk.geometry.getIndex();
    if (!chunk.surfaceOf || faceIndex === undefined || !index) {
      return '';
    }
    return this.surfaceNames[chunk.surfaceOf[Math.floor(index.getX(faceIndex * 3) / 3)]] ?? '';
  }

  private isCapsuleBlocked(feetPos: THREE.Vector3, radius: number, height: number): boolean {
    this.setCapsuleBounds(feetPos, radius, height, this._stepSegment, this._stepBox);
    this._activeRadius = radius;
    this._activeSeg = this._stepSegment;
    this._activeBox = this._stepBox;
    this._activeBlocked = false;

    for (let i = 0; i < this.chunkList.length; i += 1) {
      this.chunkList[i].bvh.shapecast(this._overlapCallbacks);
      if (this._activeBlocked) {
        return true;
      }
    }
    return false;
  }

  private setCapsuleBounds(
    feetPos: THREE.Vector3,
    radius: number,
    height: number,
    outSeg: THREE.Line3,
    outBox: THREE.Box3,
  ): void {
    const segLowY = feetPos.y + radius;
    const segHighY = feetPos.y + Math.max(radius, height - radius);
    outSeg.start.set(feetPos.x, segLowY, feetPos.z);
    outSeg.end.set(feetPos.x, segHighY, feetPos.z);

    outBox.min.set(feetPos.x - radius, feetPos.y, feetPos.z - radius);
    outBox.max.set(feetPos.x + radius, feetPos.y + Math.max(radius * 2, height), feetPos.z + radius);
  }
}
