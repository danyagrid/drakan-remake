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
  /** Touching an upward-facing surface too steep to stand on (the original's slide state); optional. */
  slideContact?: boolean;
}

interface CollisionChunk {
  geometry: THREE.BufferGeometry;
  bvh: MeshBVH;
  /** Surface of each original triangle (index into surfaceNames), from glTF material extras.surface. */
  surfaceOf: Uint8Array | null;
  /** 1 for each original triangle that is the floor of a layer; null for objects. */
  floorOf: Uint8Array | null;
  /** Nobody can stand on it or slide down it, it only stands in the way (trees). */
  noFooting: boolean;
  /** Where its trunks stand, for many trees in one. */
  trunks?: number[][];
  /** The level's own ground and rooms, not an object standing in it: another slope limit (see footing). */
  land: boolean;
  /** A lying body: its mound may tilt with a hillside without becoming too steep to walk over. */
  mound: boolean;
}

/** The original's slope limits for Rynn (normal y): the land (dragon.rfl 0x100827dc, sqrt 0.7: 33 degrees) and objects (0x100089c0: 45 degrees).
 *  Objects are the original's again; the land stays looser, 45 degrees (it was 53, objects 60: she hopped up the sides of the ruins, owner,
 *  26 Dec 2026: "you can still climb 80 degree sides on ruins"). Why looser at all: the owner, 25 Dec 2026: "blocks some good UX and doesn't let reach certain objects. Make it isn't that strict". */
const LAND_LIMIT = 0.7; // the original: sqrt 0.7
/** Ground this close under her feet carries her. */
const NEAR_GROUND_M = 0.15;
const OBJECT_LIMIT = 0.7;

const MAX_SOLVE_ITERATIONS = 3;
// The original's limit (dragon.rfl, Rynn's ground update near 0x1005b67b: a surface whose normal y is below 0.47 is
// too steep, she slides on it): about 62 degrees. Was 0.6, an estimate.
const WALKABLE_NORMAL_Y = 0.47;
/** Original (dragon.rfl 0x1005b5b3-0x1005b5e2): in her ground state Rynn stays on the surface under her while her feet
 *  are at most 110 wu above it (110/2048 lu = 0.215 m), however steep it is; a steep one (normal y < 0.47) is a slide.
 *  Higher than that she switches to the air state. */
const GROUND_FOLLOW_M = (110 / 2048) * 4;
/** Original (0x10062f14-0x10062fa7): falling in the air state, she lands once her feet are within 105 wu of the surface
 *  below (0.205 m), however steep; then she is in the ground state (a slide on a steep surface). */
const AIR_LAND_M = (105 / 2048) * 4;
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
  private readonly _upRay = new THREE.Ray();
  private readonly _origFeet = new THREE.Vector3();
  private readonly _candidateFeet = new THREE.Vector3();
  private readonly _moveDelta = new THREE.Vector3();
  private readonly _stepVel = new THREE.Vector3();
  private readonly _bestProbeNormal = new THREE.Vector3(0, 1, 0);
  private readonly _stepSolveResult: CapsuleResolution = {
    grounded: false,
    hitWall: false,
    hitCeiling: false,
    groundNormal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _upHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, -1, 0),
  };
  private readonly _downHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _probeHit: RaycastHit = {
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
  private _activeChunk: CollisionChunk | null = null;
  /** The rays that look for ground pass through what nobody can stand on. */
  private _groundRays = false;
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

  constructor() {
    this._depenerateCallbacks = {
      intersectsBounds: (box) => box.intersectsBox(this._activeBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(this._activeSeg, this._triPoint, this._capPoint);
        if (dist < this._activeRadius) {
          const depth = this._activeRadius - dist;
          let steepFace = false;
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

          if (this._activeChunk?.noFooting && this._pushDir.y > 0) {
            // A leaning trunk or a branch pushes her aside, never up.
            const flat = Math.hypot(this._pushDir.x, this._pushDir.z);
            if (flat > 0.2) this._pushDir.set(this._pushDir.x / flat, 0, this._pushDir.z / flat);
            else {
              const box = this._activeChunk.geometry.boundingBox, at = this._activeSeg.start;
              let ax = box ? at.x - (box.min.x + box.max.x) / 2 : 1;
              let az = box ? at.z - (box.min.z + box.max.z) / 2 : 0;
              for (const [tx, , tz] of this._activeChunk.trunks ?? []) {
                if (ax * ax + az * az <= (at.x - tx) ** 2 + (at.z - tz) ** 2) continue;
                ax = at.x - tx;
                az = at.z - tz;
              }
              const len = Math.hypot(ax, az);
              this._pushDir.set(len > 1e-3 ? ax / len : 1, 0, len > 1e-3 ? az / len : 0);
            }
          }

          // Walkable ground pushes straight up (by depth / normal y, which clears the same plane). Pushed out along
          // a slope's normal, gravity and the push-out together crept anyone standing on a slope downhill every frame
          // (Wave 6, F3: Rynn slid 0.08 m/s standing or blocking on a 14 degree slope, 2 m in 12 s; no hit involved).
          if (this._pushDir.y >= WALKABLE_NORMAL_Y) this._delta.set(0, depth / this._pushDir.y, 0);
          else {
            this._delta.copy(this._pushDir).multiplyScalar(depth);
            // A face too steep to stand on pushes her aside, never up: walking on against it lifted her step by step, and she hung 0.4 to 0.7 m in the
            // air in her falling pose (found 26 Dec 2026 at the banks of the lakes). The edge of a step still lets her round bottom roll over it.
            if (this._offGround && this._pushDir.y > 0.05) {
              tri.getNormal(this._faceNormal);
              const flat = Math.hypot(this._pushDir.x, this._pushDir.z);
              if (Math.abs(this._faceNormal.dot(this._pushDir)) > 0.985 && flat > 0.3) {
                this._delta.set(this._pushDir.x, 0, this._pushDir.z).multiplyScalar(depth / (flat * flat));
                steepFace = true;
              }
            }
          }
          this._activeAccumFeet.add(this._delta);
          this._activeSeg.start.add(this._delta);
          this._activeSeg.end.add(this._delta);
          this._activeBox.translate(this._delta);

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
            this._activeWallSteep = steepFace;
          }
        }
      },
    };
  }

  addChunk(chunkId: string, root: THREE.Object3D, noFooting = false, land = false, mound = false, trunks?: number[][]): void {
    this.removeChunk(chunkId);
    root.updateMatrixWorld(true);

    const meshes: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible && obj.parent?.visible !== false) {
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
    const floorOf = land ? new Uint8Array(totalFloats / 9) : null;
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
      if (floorOf && (mesh.name.startsWith('terrain_floor') || mesh.parent?.name.startsWith('terrain_floor'))) {
        floorOf.fill(1, firstTriangle, firstTriangle + (index ? index.count : pos.count) / 3);
      }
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
    const chunk: CollisionChunk = { geometry: merged, bvh, surfaceOf: anySurface ? surfaceOf : null, floorOf, noFooting, land, mound, trunks };
    if (noFooting) merged.computeBoundingBox();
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
    this._groundRays = true;
    this.resolveCapsuleNow(feetPos, velocity, radius, height, maxStepHeight, wasGrounded, outResult);
    this._groundRays = false;
  }

  /**
   * What lies under Rynn's feet, for the original's slope rule: height, normal and whether it is too steep to stand on.
   * Null when nothing lies there within `far` below `up` above the point. The result is reused.
   */
  footing(x: number, y: number, z: number, up: number, far: number): { y: number; normal: THREE.Vector3; steep: boolean } | null {
    this._groundRays = true;
    this._downRay.origin.set(x, y + up, z);
    this._downRay.direction.set(0, -1, 0);
    this.raycastInternal(this._downRay, up + far, this._probeHit);
    this._groundRays = false;
    if (!this._probeHit.hit) return null;
    const f = this._footing;
    f.y = this._probeHit.point.y;
    f.normal.copy(this._probeHit.normal);
    f.steep = f.normal.y <= (this._hitMound ? WALKABLE_NORMAL_Y : this._hitLand ? this.landLimit : this.objectLimit);
    return f;
  }

  /**
   * The height of the ground itself (the layers of the level, no object) nearest to `y`, from `up` above it to `down` below;
   * null where there is none. For creatures that take no notice of things.
   */
  layerHeight(x: number, y: number, z: number, up: number, down: number): number | null {
    this._downRay.origin.set(x, y + up, z);
    this._downRay.direction.set(0, -1, 0);
    let best: number | null = null;
    for (const chunk of this.chunkList) {
      if (!chunk.floorOf) continue;
      const index = chunk.geometry.getIndex();
      for (const hit of chunk.bvh.raycast(this._downRay, THREE.DoubleSide, 0, up + down)) {
        if (hit.faceIndex === undefined || hit.faceIndex === null || !index || !hit.face || Math.abs(hit.face.normal.y) < 0.02) continue;
        if (!chunk.floorOf[Math.floor(index.getX(hit.faceIndex * 3) / 3)]) continue;
        if (best === null || Math.abs(hit.point.y - y) < Math.abs(best - y)) best = hit.point.y;
      }
    }
    return best;
  }

  /** Whether the last ray met the ground itself (a layer), not an object. */
  lastHitLand(): boolean {
    return this._hitLand;
  }

  /** Whether steep faces push her aside only (a field, so that a check can compare). */
  steepAside = true;
  /** She swims: a bank may lift her. */
  swims = false;
  /** Whether running down a slope keeps her at the height at which she rests on it (a field, so that a check can compare). */
  restOnSlope = true;
  private _activeWallSteep = false;
  private _offGround = false;
  private readonly _faceNormal = new THREE.Vector3();
  /** From which slope on ground stops her. Fields, so that a check can compare other limits. */
  landLimit = LAND_LIMIT;
  objectLimit = OBJECT_LIMIT;

  private readonly _footing = { y: 0, normal: new THREE.Vector3(), steep: false };
  private _hitLand = false;
  private _hitMound = false;

  private resolveCapsuleNow(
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
    outResult.slideContact = false;
    outResult.groundNormal.set(0, 1, 0);

    if (this.chunkList.length === 0) {
      return;
    }

    // No tree is a step, a ledge or ground here: she went up them root by root (owner: "you can climb on trees again").
    this._groundRays = true;
    this._origFeet.copy(feetPos);
    const preHorizX = velocity.x;
    const preHorizZ = velocity.z;
    const horizSpeedSq = preHorizX * preHorizX + preHorizZ * preHorizZ;
    const preY = velocity.y;

    // With ground close under her feet the plain push is right (in the corner of a floor and a wall the other one made her shiver).
    this._offGround = this.steepAside && !this.swims;
    if (this._offGround) {
      this._downRay.origin.set(feetPos.x, feetPos.y + 0.3, feetPos.z);
      this._downRay.direction.set(0, -1, 0);
      this.raycastInternal(this._downRay, 0.3 + NEAR_GROUND_M, this._downHit);
      this._offGround = !(this._downHit.hit && this._downHit.normal.y >= WALKABLE_NORMAL_Y);
    }
    this.depenetrateCapsule(feetPos, velocity, radius, height, MAX_SOLVE_ITERATIONS, outResult);
    this._offGround = false;

    // 3-stage Quake/Source-style capsule stair sweep when grounded and blocked by a riser.
    if (wasGrounded && outResult.hitWall && maxStepHeight > 0 && horizSpeedSq > 0.01) {
      const horizLen = Math.sqrt(horizSpeedSq);
      const dirX = preHorizX / horizLen;
      const dirZ = preHorizZ / horizLen;

      // Stage A: check ceiling headroom before lifting the capsule.
      this._upRay.origin.set(feetPos.x, feetPos.y + Math.max(radius, height - radius), feetPos.z);
      this._upRay.direction.set(0, 1, 0);
      this.raycastInternal(this._upRay, maxStepHeight + 0.06, this._upHit);
      const actualLift = Math.min(
        maxStepHeight,
        this._upHit.hit ? Math.max(0, this._upHit.distance - 0.05) : maxStepHeight,
      );

      if (actualLift >= 0.04) {
        // Stage B: lift capsule, advance forward, and depenetrate (allows grazing handrails/risers).
        const probeMove = Math.min(0.24, Math.max(0.08, horizLen * (1 / 60) + 0.03));
        this._candidateFeet.set(feetPos.x + dirX * probeMove, feetPos.y + actualLift, feetPos.z + dirZ * probeMove);
        this._stepVel.set(preHorizX, 0, preHorizZ);
        this.depenetrateCapsule(
          this._candidateFeet,
          this._stepVel,
          radius,
          height,
          MAX_SOLVE_ITERATIONS,
          this._stepSolveResult,
        );

        // Stage C: 3-point downward foot probe (center, mid-front, leading edge) onto stair tread.
        let foundStep = false;
        let bestStepY = -Infinity;
        this._downRay.direction.set(0, -1, 0);
        const probeDist = actualLift + 0.12;
        const minValidY = feetPos.y + 0.015;
        // The limit counts from the ground under her, not from her feet: touching the riser lifts them up to 0.015 m
        // for a frame, which let her climb more than the limit, depending on where she started.
        this._downRay.origin.set(feetPos.x, feetPos.y + 0.15, feetPos.z);
        this.raycastInternal(this._downRay, 0.3, this._downHit);
        const groundY = this._downHit.hit ? Math.min(feetPos.y, this._downHit.point.y) : feetPos.y;
        const maxValidY = Math.min(feetPos.y + actualLift + 0.03, groundY + maxStepHeight + 0.003);

        for (let p = 0; p < 3; p += 1) {
          const offset = p === 0 ? 0 : p === 1 ? radius * 0.5 : radius * 0.9;
          this._downRay.origin.set(
            this._candidateFeet.x + dirX * offset,
            this._candidateFeet.y + 0.04,
            this._candidateFeet.z + dirZ * offset,
          );
          this.raycastInternal(this._downRay, probeDist, this._probeHit);
          if (
            this._probeHit.hit &&
            this._probeHit.normal.y >= WALKABLE_NORMAL_Y &&
            this._probeHit.point.y >= minValidY &&
            this._probeHit.point.y <= maxValidY &&
            this._probeHit.point.y > bestStepY
          ) {
            bestStepY = this._probeHit.point.y;
            this._bestProbeNormal.copy(this._probeHit.normal);
            foundStep = true;
          }
        }

        // Stage D: settle on tread, run one depenetration pass, and verify valid forward climb.
        if (foundStep) {
          this._candidateFeet.y = bestStepY;
          this.depenetrateCapsule(this._candidateFeet, null, radius, height, 1, this._stepSolveResult);
          const forwardProgress =
            (this._candidateFeet.x - feetPos.x) * dirX + (this._candidateFeet.z - feetPos.z) * dirZ;
          if (
            !this._stepSolveResult.hitCeiling &&
            this._candidateFeet.y > feetPos.y + 0.01 &&
            this._candidateFeet.y <= this._origFeet.y + maxStepHeight + 0.05 &&
            forwardProgress > 0.005
          ) {
            feetPos.copy(this._candidateFeet);
            outResult.grounded = true;
            outResult.hitWall = false;
            outResult.groundNormal.copy(this._bestProbeNormal);
            velocity.x = this._stepVel.x;
            velocity.z = this._stepVel.z;
            if (velocity.y < 0) {
              velocity.y = 0;
            }
          }
        }
      }
    }

    // Whoever walks rises no faster than the ground under the feet does. The round bottom of the capsule on the edge of a step
    // turned running speed into speed upward (up to 1.7 m/s): she took off on every step (owner: "going upstairs make rynn look
    // like she's flying").
    if (wasGrounded && velocity.y > 0 && velocity.y > preY) {
      this._downRay.origin.set(feetPos.x, feetPos.y + 0.15, feetPos.z);
      this._downRay.direction.set(0, -1, 0);
      this.raycastInternal(this._downRay, maxStepHeight + 0.3, this._downHit);
      const n = this._downHit.normal;
      const climbs = this._downHit.hit && n.y >= WALKABLE_NORMAL_Y ? Math.max(0, -(velocity.x * n.x + velocity.z * n.z) / n.y) : this._downHit.hit ? velocity.y : 0;
      velocity.y = Math.min(velocity.y, Math.max(preY, climbs));
    }

    // Snap smoothly down slopes and stair treads without bouncing.
    if (!outResult.grounded && velocity.y <= 0) {
      const snapDist = Math.max(SLOPE_SNAP_DISTANCE, maxStepHeight > 0 ? maxStepHeight + 0.08 : SLOPE_SNAP_DISTANCE);
      this._downRay.origin.set(feetPos.x, feetPos.y + 0.15, feetPos.z);
      this._downRay.direction.set(0, -1, 0);
      this.raycastInternal(this._downRay, Math.max(snapDist, GROUND_FOLLOW_M + radius * 9) + 0.15, this._downHit);
      if (this._downHit.hit && this._downHit.normal.y < WALKABLE_NORMAL_Y && this._downHit.normal.y > 0) {
        // Too steep to stand on: on the ground she keeps to it within 110 wu, falling she lands on it within 105 wu,
        // and she slides (GROUND_FOLLOW_M, AIR_LAND_M). How fast the original slides is not traced: gravity acts
        // along the slope here.
        const drop = feetPos.y - this._downHit.point.y;
        // The original measures from one point at her feet; our capsule rests on a steep slope by the side of its
        // round bottom, which holds its centre radius * (1 / normal y - 1) higher: added so the distances match.
        const rest = radius * (1 / this._downHit.normal.y - 1);
        if (drop >= -0.02 && drop <= (wasGrounded ? GROUND_FOLLOW_M : AIR_LAND_M) + rest) {
          // Only ever down to it: on a nearly upright face `rest` is metres (as in OnFootMode.checkSlope, where it took her through a vault).
          feetPos.y = Math.min(feetPos.y, this._downHit.point.y + rest);
          outResult.slideContact = true;
          outResult.groundNormal.copy(this._downHit.normal);
          if (velocity) {
            const into = velocity.dot(this._downHit.normal);
            if (into < 0) velocity.addScaledVector(this._downHit.normal, -into);
          }
        }
      } else if (wasGrounded && this._downHit.hit && this._downHit.normal.y >= WALKABLE_NORMAL_Y) {
        const drop = feetPos.y - this._downHit.point.y;
        if (drop > 0.05 && this.edgeSupport(feetPos, radius)) {
          // Her centre is past a ledge but the rim of her feet still rests on it (just stepped up onto a sill):
          // she stays up there instead of being snapped back to the floor below (engine fix, no original rule).
          outResult.grounded = true;
          velocity.y = 0;
        } else if (drop > 0.05 && drop <= snapDist && this.restOnSlope && this.wouldLift(feetPos, this._downHit.point.y, this._downHit.normal.y, radius, height)) {
          outResult.grounded = true; // she leans on something low: pulled down into it she was lifted again, every other frame
          velocity.y = 0;
        } else if (drop >= -0.02 && drop <= snapDist) {
          // At the height at which the round bottom of her body rests on the slope. Set down to the point under her feet she was lifted again in the next
          // step: running down a hill she went up and down by 0.1 to 0.2 m every other frame (found 26 Dec 2026).
          feetPos.y = this._downHit.point.y + (this.restOnSlope ? radius * (1 / this._downHit.normal.y - 1) : 0);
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

    this._groundRays = false;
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

  /**
   * Whether the middle line of a body that went from `from` to `to` in one step passed a face of the world; its normal, against her way, or null. Wedged
   * between two faces she was pushed out on the far side of one of them (0.7 to 0.9 m in a step: Alwarren, Grotto, found 26 Dec 2026).
   */
  passed(from: THREE.Vector3, to: THREE.Vector3, radius: number, height: number): THREE.Vector3 | null {
    this._ray.direction.subVectors(to, from);
    const far = this._ray.direction.length();
    if (far < 1e-4 || far > 3) return null;
    this._ray.direction.divideScalar(far);
    for (let k = 0; k < 3; k += 1) {
      this._ray.origin.copy(from);
      this._ray.origin.y += radius + ((height - 2 * radius) * k) / 2;
      this.raycastInternal(this._ray, far, this._probeHit);
      if (this._probeHit.hit) return this._probeHit.normal;
    }
    return null;
  }

  /** Whether a body stands free there: nothing would push it further than 2 cm (or `most`). */
  standsFree(feet: THREE.Vector3, radius: number, height: number, most = 0.02): boolean {
    this._candidateFeet.copy(feet);
    this.depenetrateCapsule(this._candidateFeet, null, radius, height, MAX_SOLVE_ITERATIONS, this._stepSolveResult);
    return this._candidateFeet.distanceToSquared(feet) < most * most;
  }

  private depenetrateCapsule(
    feetPos: THREE.Vector3,
    velocity: THREE.Vector3 | null,
    radius: number,
    height: number,
    maxIterations: number,
    outResult: CapsuleResolution,
  ): void {
    outResult.grounded = false;
    outResult.hitWall = false;
    outResult.hitCeiling = false;
    outResult.slideContact = false;
    outResult.groundNormal.set(0, 1, 0);

    this._activeRadius = radius;
    this._activeBestGroundY = -1;
    this._activeGroundNormal.set(0, 1, 0);
    this._activeWallNormal.set(0, 0, 0);
    this._activeCeilingNormal.set(0, -1, 0);

    for (let iter = 0; iter < maxIterations; iter += 1) {
      this.setCapsuleBounds(feetPos, radius, height, this._tempSegment, this._tempBox);
      this._activeBox = this._tempBox;
      this._activeSeg = this._tempSegment;
      this._activeAccumFeet = feetPos;

      this._iterGroundHit = false;
      this._iterWallHit = false;
      this._iterCeilingHit = false;

      for (let c = 0; c < this.chunkList.length; c += 1) {
        this._activeChunk = this.chunkList[c];
        this.chunkList[c].bvh.shapecast(this._depenerateCallbacks);
      }

      if (this._iterGroundHit) {
        outResult.grounded = true;
        outResult.groundNormal.copy(this._activeGroundNormal);
      }
      if (this._iterWallHit) {
        outResult.hitWall = true;
        if (velocity) {
          if (this._activeWallSteep) {
            // Her own way into it ends there; only her fall slides down along it.
            const n = this._activeWallNormal, flat = Math.hypot(n.x, n.z), into = (velocity.x * n.x + velocity.z * n.z) / flat;
            if (into < 0) {
              velocity.x -= (into * n.x) / flat;
              velocity.z -= (into * n.z) / flat;
            }
          }
          const dot = velocity.dot(this._activeWallNormal);
          if (dot < 0) {
            velocity.addScaledVector(this._activeWallNormal, -dot);
          }
        }
      }
      if (this._iterCeilingHit) {
        outResult.hitCeiling = true;
        if (velocity) {
          const dot = velocity.dot(this._activeCeilingNormal);
          if (dot < 0) {
            velocity.addScaledVector(this._activeCeilingNormal, -dot);
          }
        }
      }
      if (!this._iterGroundHit && !this._iterWallHit && !this._iterCeilingHit) {
        break;
      }
    }
  }

  /** How far she would be pushed up if her feet were set down at height `y`. */
  private liftFrom(feetPos: THREE.Vector3, y: number, radius: number, height: number): number {
    this._candidateFeet.set(feetPos.x, y, feetPos.z);
    this.depenetrateCapsule(this._candidateFeet, null, radius, height, MAX_SOLVE_ITERATIONS, this._stepSolveResult);
    return this._candidateFeet.y - y;
  }

  /** Whether something other than the slope itself would push her up again to where she is. */
  private wouldLift(feetPos: THREE.Vector3, y: number, normalY: number, radius: number, height: number): boolean {
    const lift = this.liftFrom(feetPos, y, radius, height);
    const rest = radius * (1 / normalY - 1);
    const drop = feetPos.y - y;
    return lift > rest + 0.05 || (drop > rest + 0.02 && lift >= drop - 0.03);
  }

  /** True when a walkable surface at her feet's height lies under the rim of her feet (8 rays at 0.9 radius). */
  private edgeSupport(feetPos: THREE.Vector3, radius: number): boolean {
    this._downRay.direction.set(0, -1, 0);
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4;
      this._downRay.origin.set(feetPos.x + Math.sin(a) * radius * 0.9, feetPos.y + 0.15, feetPos.z + Math.cos(a) * radius * 0.9);
      this.raycastInternal(this._downRay, 0.2, this._probeHit);
      if (this._probeHit.hit && this._probeHit.normal.y >= WALKABLE_NORMAL_Y && Math.abs(this._probeHit.point.y - feetPos.y) <= 0.03) {
        return true;
      }
    }
    return false;
  }

  private raycastInternal(ray: THREE.Ray, maxDistance: number, outHit: RaycastHit): void {
    outHit.hit = false;
    outHit.surface = '';
    outHit.distance = maxDistance;

    let closest = maxDistance;
    for (let i = 0; i < this.chunkList.length; i += 1) {
      if (this._groundRays && this.chunkList[i].noFooting) continue;
      const hit = this.chunkList[i].bvh.raycastFirst(ray, THREE.DoubleSide, 0, closest);
      if (hit && hit.distance < closest) {
        closest = hit.distance;
        this._hitLand = this.chunkList[i].land;
        this._hitMound = this.chunkList[i].mound;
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
