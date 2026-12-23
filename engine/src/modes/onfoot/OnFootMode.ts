import { CAPSULE_HEIGHT, CAPSULE_RADIUS, MAX_STEP_HEIGHT } from './rynnBody';
import * as THREE from 'three';
import { applySkin } from '../../render/Skins';
import { findLadder, LADDER_HANG_DISTANCE, type LadderContact, type LadderDef } from '../../gameplay/Ladders';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AudioManager } from '../../audio/AudioManager';
import type { EventBus } from '../../core/EventBus';
import type { InputManager, MouseDelta } from '../../core/InputManager';
import type {
  ModeDebugInfo,
  ModeTransferState,
  PlayerBalance,
  PlayerLocomotionState,
  RaycastHit,
  SpawnTransform,
  WaterQueryResult,
} from '../../core/types';
import type { AnimationSystem } from '../../render/AnimationSystem';
import { makePocketClip } from '../../render/pocketClip';
import type { RendererManager } from '../../render/RendererManager';
import type { CapsuleResolution, CollisionWorld } from '../../world/CollisionWorld';
import type { WorldManager } from '../../world/WorldManager';
import type { IControlMode } from '../ControlModeManager';

/** m/s: slower than this when a swing starts, it is the standing (planted) one. */
const PLANTED_SPEED = 0.8;
/** An ankle this far above its rest pose is in the air; back below the second value the foot is down (planted, her
 * clips hold it 0.08-0.11 above). In her running, strafing and backward clips each foot does this once per cycle. */
const FOOT_UP = 0.22;
const FOOT_DOWN = 0.14;
const HEAD_HEIGHT = 1.62;
const SWIM_ENTER_DEPTH = 1.05;
const SWIM_EXIT_HEIGHT = 0.95;
const PIVOT_HEIGHT = 1.45;
const DODGE_DURATION = 0.3;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER_TIME = 0.1;
/** Metres per second up or down a ladder. */
const CLIMB_SPEED = 1.7;
const DOWN = new THREE.Vector3(0, -1, 0);
/** Off the ground this long without jumping (a ledge, not a step down a stair) before she shows the in-air pose. */
const AIR_POSE_DELAY = 0.25;
/** Turning faster than this while standing plays the turn clips (rad/s; estimate, the original's threshold is not traced). */
const TURN_CLIP_RATE = 0.6;
const TURN_CLIP_HOLD = 0.25; // s
const MOUSE_SENSITIVITY = 0.0028;
const ZOOM_MIN = 2.4;
const ZOOM_MAX = 6.5;
const ZOOM_DEFAULT = 4.2;
const CAM_MIN_DIST = 0.45;
const CAM_WALL_PADDING = 0.25;

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function impactSpeedNow(v: THREE.Vector3): number {
  return v.length();
}

export class OnFootMode implements IControlMode {
  public readonly id = 'on_foot' as const;

  private readonly input: InputManager;
  private readonly collisionWorld: CollisionWorld;
  private readonly worldManager: WorldManager;
  private readonly rendererManager: RendererManager;
  private readonly animationSystem: AnimationSystem;
  private readonly audioManager: AudioManager;
  private readonly eventBus: EventBus;
  private readonly scene: THREE.Scene;
  private balance: PlayerBalance;

  // Lightweight procedural Rynn placeholder avatar.
  private readonly avatarGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly weaponPivot = new THREE.Group();
  private readonly weaponBladeMesh: THREE.Mesh;
  private readonly capeMesh: THREE.Mesh;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // Simulation state.
  private readonly prevFeetPos = new THREE.Vector3();
  private readonly feetPos = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly dodgeDir = new THREE.Vector3();
  private facingYaw = 0;
  private prevFacingYaw = 0;
  private grounded = false;
  private swimming = false;
  private submerged = false;
  private inWater = false;
  private wasInWater = false;
  private oxygen = 30;
  private maxOxygen = 30;
  private dodgeTimer = 0;
  private dodgeCooldownTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private ladders: LadderDef[] = [];
  private readonly _ladderProbe = new THREE.Vector3();
  private readonly _ladderHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  /** Dev cheat (dev/Cheats.ts): fly through walls. */
  noClip = false;
  /** The ladder she is on, or null. */
  private climb: LadderContact | null = null;
  /**
   * True after she stepped onto a ladder from the ledge above while walking forward: as long as forward stays held it
   * takes her down (she turned round to face the rungs, so "forward" would otherwise send her straight back up).
   */
  private climbDownLatch = false;
  /** -1..1: how fast she climbs (for the clip speed). */
  private climbRate = 0;
  /** Time off the ground, and whether that began with a jump (for the jump, in-air and landing clips). */
  private airTime = 0;
  private jumped = false;
  private pendingFallImpactSpeed = 0;
  /**
   * Falling faster than the original's "Fall Death Speed": the landing will kill her, and as in the original she can
   * no longer steer. The original plays its air-death clips here (airdeathstart / loop / impact); they are made for a
   * 50-joint skeleton, not Rynn's 33, so they need retargeting first. `onFatalFall` is the hook for them, once they
   * exist and AnimationSystem can play a named full-body clip (Gemini, C3).
   */
  private fatalFall = false;
  /** On a surface too steep to stand on: the original keeps her in its ground state and she slides (no landing). */
  private slideState = false;
  onFatalFall: ((phase: 'start' | 'impact') => void) | null = null;
  private blocking = false;
  /** The swing started from standing: Rynn stays put until it ends. */
  private attackPlanted = false;
  private wantedSpeed = 0;
  private attackTimer = 0;
  private dead = false;
  private locomotionState: PlayerLocomotionState = 'ground';

  // Camera state.
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private targetCamDist = ZOOM_DEFAULT;
  private zoomMin = ZOOM_MIN;
  private currentCamDist = ZOOM_DEFAULT;
  /** River currents (atmosphere.json): fills the water's velocity at a point, false outside every current. */
  private currentSampler: ((p: Readonly<THREE.Vector3>, out: THREE.Vector3) => boolean) | null = null;
  private readonly _current = new THREE.Vector3();
  private readonly _currentProbe = new THREE.Vector3();
  private blendActive = false;
  private blendElapsed = 0;
  private blendDuration = 0.7;
  private readonly blendStartPos = new THREE.Vector3();
  private readonly blendStartQuat = new THREE.Quaternion();

  // Pre-allocated pooled temporaries (zero heap allocations inside hot loops).
  private readonly _mouseDelta: MouseDelta = { x: 0, y: 0 };
  private readonly _interpFeet = new THREE.Vector3();
  private readonly _pivotPos = new THREE.Vector3();
  private readonly _idealCamOffset = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _finalCamPos = new THREE.Vector3();
  private readonly _targetCamQuat = new THREE.Quaternion();
  private readonly _camLookMat = new THREE.Matrix4();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);
  private readonly _moveInput = new THREE.Vector3();
  /** Keys in Rynn's own frame (original controls): +1 forward / -1 backward, +1 right / -1 left. */
  private wantForward = 0;
  private wantRight = 0;
  /** Which way she moves relative to where she faces, for the clip: forward, backward or a side. */
  private moveSide: 'fwd' | 'back' | 'left' | 'right' = 'fwd';
  private turnRate = 0;
  private readonly _camForward = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();
  private readonly _rayHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
  };
  private readonly _capsuleResult: CapsuleResolution = {
    grounded: false,
    hitWall: false,
    hitCeiling: false,
    groundNormal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _waterResult: WaterQueryResult = {
    inWater: false,
    submerged: false,
    surfaceY: -Infinity,
    bottomY: -Infinity,
    volumeId: '',
  };

  constructor(
    scene: THREE.Scene,
    input: InputManager,
    collisionWorld: CollisionWorld,
    worldManager: WorldManager,
    rendererManager: RendererManager,
    animationSystem: AnimationSystem,
    audioManager: AudioManager,
    eventBus: EventBus,
    balance: PlayerBalance,
  ) {
    this.scene = scene;
    this.input = input;
    this.collisionWorld = collisionWorld;
    this.worldManager = worldManager;
    this.rendererManager = rendererManager;
    this.animationSystem = animationSystem;
    this.audioManager = audioManager;
    this.eventBus = eventBus;
    this.balance = balance;
    this.maxOxygen = balance.oxygenSeconds.value;
    this.oxygen = this.maxOxygen;

    this.avatarGroup.name = 'player_onfoot_avatar';
    this.avatarGroup.add(this.bodyPivot);

    const torsoGeo = new THREE.CapsuleGeometry(0.28, 0.72, 6, 10);
    const torsoMat = new THREE.MeshStandardMaterial({ color: '#6b2c32', roughness: 0.65, metalness: 0.1 });
    const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
    torsoMesh.position.y = 0.85;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.bodyPivot.add(torsoMesh);

    const headGeo = new THREE.SphereGeometry(0.2, 10, 10);
    const headMat = new THREE.MeshStandardMaterial({ color: '#e2c0a3', roughness: 0.6 });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.position.y = 1.5;
    headMesh.castShadow = true;
    this.bodyPivot.add(headMesh);

    const hairGeo = new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const hairMat = new THREE.MeshStandardMaterial({ color: '#2b1b14', roughness: 0.85 });
    const hairMesh = new THREE.Mesh(hairGeo, hairMat);
    hairMesh.position.set(0, 1.53, 0.02);
    this.bodyPivot.add(hairMesh);

    const capeGeo = new THREE.BoxGeometry(0.42, 0.68, 0.06);
    const capeMat = new THREE.MeshStandardMaterial({ color: '#8f242c', roughness: 0.82 });
    this.capeMesh = new THREE.Mesh(capeGeo, capeMat);
    this.capeMesh.position.set(0, 0.92, 0.25);
    this.capeMesh.rotation.x = 0.14;
    this.capeMesh.castShadow = true;
    this.bodyPivot.add(this.capeMesh);

    // Subtle front crest to read facing direction clearly against night backgrounds.
    const crestGeo = new THREE.BoxGeometry(0.14, 0.08, 0.14);
    const crestMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.3 });
    const crestMesh = new THREE.Mesh(crestGeo, crestMat);
    crestMesh.position.set(0, 1.24, -0.24);
    this.bodyPivot.add(crestMesh);

    // Right-hand weapon pivot driven procedurally by AnimationSystem.
    this.weaponPivot.name = 'player_weapon_pivot';
    this.weaponPivot.position.set(0.36, 0.98, -0.18);
    this.weaponPivot.rotation.set(-0.35, 0, 0);

    const bladeGeo = new THREE.BoxGeometry(0.065, 0.04, 0.9);
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.88, roughness: 0.22 });
    this.weaponBladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
    this.weaponBladeMesh.position.set(0, 0, -0.5);
    this.weaponBladeMesh.castShadow = true;
    this.weaponPivot.add(this.weaponBladeMesh);

    const guardGeo = new THREE.BoxGeometry(0.24, 0.05, 0.06);
    const guardMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.78, roughness: 0.3 });
    const guardMesh = new THREE.Mesh(guardGeo, guardMat);
    guardMesh.position.set(0, 0, -0.05);
    this.weaponPivot.add(guardMesh);

    const gripGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.2, 6);
    gripGeo.rotateX(Math.PI * 0.5);
    const gripMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.9 });
    const gripMesh = new THREE.Mesh(gripGeo, gripMat);
    gripMesh.position.set(0, 0, 0.08);
    this.weaponPivot.add(gripMesh);

    this.weaponPivot.visible = false;
    this.bodyPivot.add(this.weaponPivot);

    this.ownedGeometries.push(torsoGeo, headGeo, hairGeo, capeGeo, crestGeo, bladeGeo, guardGeo, gripGeo);
    this.ownedMaterials.push(torsoMat, headMat, hairMat, capeMat, crestMat, bladeMat, guardMat, gripMat);

    this.avatarGroup.visible = false;
    this.scene.add(this.avatarGroup);
  }

  private avatarClips: THREE.AnimationClip[] | undefined;
  private handNode: THREE.Object3D | null = null;
  private avatarBody: THREE.Object3D | null = null;
  private heldWeapon: THREE.Object3D | null = null;
  private heldWeaponId: string | null = null;
  private weaponLoader: ((id: string) => Promise<THREE.Object3D | null>) | null = null;

  /** Replace the capsule with the skinned character. The capsule stays when the model is missing. */
  useCharacterModel(gltf: GLTF, loadWeapon: (id: string) => Promise<THREE.Object3D | null>): void {
    for (const child of this.bodyPivot.children) {
      child.visible = false;
    }
    gltf.scene.traverse((child) => {
      child.castShadow = true;
      child.frustumCulled = false;
    });
    this.bodyPivot.add(gltf.scene);
    const pocket = makePocketClip(gltf.scene, gltf.animations);
    this.avatarClips = pocket ? [...gltf.animations, pocket] : gltf.animations;
    this.avatarBody = gltf.scene;
    this.findFeet(gltf.scene);
    this.handNode = gltf.scene.getObjectByName('weapon_r') ?? null;
    this.weaponLoader = loadWeapon;
  }

  /** Change the visible body. Every body shares the skeleton's node names, so the clips keep working. */
  /** Rynn's look (render/Skins.ts); kept when she changes armour. */
  setSkin(skin: string): void {
    this.skin = skin;
    if (this.avatarBody) {
      applySkin(this.avatarBody, 'rynn', skin);
    }
  }

  private skin = 'original';

  wearBody(gltf: GLTF): void {
    if (!this.avatarClips || this.avatarBody === gltf.scene) {
      return;
    }
    gltf.scene.traverse((child) => {
      child.castShadow = true;
      child.frustumCulled = false;
    });
    this.avatarBody?.removeFromParent();
    this.avatarBody = gltf.scene;
    this.findFeet(gltf.scene);
    applySkin(gltf.scene, 'rynn', this.skin);
    this.bodyPivot.add(gltf.scene);
    this.handNode = gltf.scene.getObjectByName('weapon_r') ?? null;
    if (this.heldWeapon) {
      this.handNode?.add(this.heldWeapon);
    }
    this.registerAnimation();
  }

  /** The body and clips that FlightMode puts into the saddle. */
  getRider(): { body: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null {
    return this.avatarBody && this.avatarClips ? { body: this.avatarBody, clips: this.avatarClips } : null;
  }

  faceTowards(dx: number, dz: number): void {
    this.facingYaw = Math.atan2(-dx, -dz);
  }

  isSafeGround(): boolean {
    return this.grounded && !this.inWater && !this.dead && this.dodgeTimer <= 0;
  }

  private holdWeapon(weaponId: string | null): void {
    if (weaponId === this.heldWeaponId) {
      return;
    }
    this.heldWeaponId = weaponId;
    this.heldWeapon?.removeFromParent();
    this.heldWeapon = null;
    if (weaponId && this.weaponLoader) {
      void this.weaponLoader(weaponId).then((model) => {
        if (model && this.heldWeaponId === weaponId) {
          this.heldWeapon = model;
          this.handNode?.add(model);
        }
      });
    }
  }

  registerAnimation(): void {
    this.animationSystem.registerActor('player', this.avatarGroup, this.avatarClips, {
      bodyPivot: this.bodyPivot,
      weaponPivot: this.weaponPivot,
      capeMesh: this.capeMesh,
    });
  }

  setEquippedWeaponVisual(weaponId: string | null): void {
    if (this.handNode) {
      this.holdWeapon(weaponId);
      return;
    }
    if (!weaponId) {
      this.weaponPivot.visible = false;
      return;
    }
    this.weaponPivot.visible = true;
    const isBroad = weaponId.includes('broad') || weaponId.includes('great');
    this.weaponBladeMesh.scale.set(isBroad ? 1.4 : 1.0, 1.0, isBroad ? 1.24 : 1.0);
    this.weaponBladeMesh.position.z = isBroad ? -0.6 : -0.5;
  }

  setBalance(balance: PlayerBalance): void {
    this.balance = balance;
    this.maxOxygen = balance.oxygenSeconds.value;
    if (this.oxygen > this.maxOxygen) {
      this.oxygen = this.maxOxygen;
    }
  }

  /** The level's own gravity (original Level Properties; the book and the intro use 4096 wu/s^2), m/s^2. */
  private levelGravity: number | null = null;

  setLevelGravity(g: number | null): void {
    this.levelGravity = g !== null && Number.isFinite(g) && g > 0 ? g : null;
  }

  setCurrentSampler(fn: ((p: Readonly<THREE.Vector3>, out: THREE.Vector3) => boolean) | null): void {
    this.currentSampler = fn;
  }

  /** The water's velocity where Rynn swims (m/s), zero outside every current. */
  getCurrentVelocity(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this._current);
  }

  placeAtSpawn(spawn: SpawnTransform): void {
    this.feetPos.set(spawn.position[0], spawn.position[1], spawn.position[2]);
    this.prevFeetPos.copy(this.feetPos);
    this.velocity.set(0, 0, 0);
    this.climb = null;
    this.airTime = 0;
    this.jumped = false;
    this.pendingFallImpactSpeed = 0;
    this.fatalFall = false;
    this.facingYaw = spawn.rotationY;
    this.prevFacingYaw = spawn.rotationY;
    this.cameraYaw = spawn.rotationY;
    this.cameraPitch = 0.28;
    // The original's start view: 2.15 m behind and 0.68 m above (Rynn's class fields), as an orbit distance and pitch.
    const camBack = this.balance.cameraDistance?.value;
    const camUp = this.balance.cameraHeight?.value;
    if (camBack && camBack > 0.5) {
      this.cameraPitch = Math.atan2(camUp ?? 0, camBack);
      this.targetCamDist = this.currentCamDist = Math.hypot(camBack, camUp ?? 0);
      this.zoomMin = Math.min(ZOOM_MIN, this.targetCamDist);
    }
    this.grounded = false;
    this.swimming = false;
    this.submerged = false;
    this.inWater = false;
    this.wasInWater = false;
    this.oxygen = this.maxOxygen;
    this.dodgeTimer = 0;
    this.dodgeCooldownTimer = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.blocking = false;
    this.dead = false;
    this.locomotionState = 'ground';
    this.avatarGroup.position.copy(this.feetPos);
    this.avatarGroup.rotation.y = this.facingYaw;
    this.avatarGroup.visible = true;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.registerAnimation();
  }

  blendFromCamera(pos: THREE.Vector3, quat: THREE.Quaternion, durationSec = 0.75): void {
    this.blendStartPos.copy(pos);
    this.blendStartQuat.copy(quat);
    this.blendElapsed = 0;
    this.blendDuration = Math.max(0.05, durationSec);
    this.blendActive = true;
  }

  /** The walking direction the player asks for this frame (unit or zero), e.g. for pushing blocks. */
  getMoveInput(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this._moveInput);
  }

  /** m/s: the ground speed her input asks for this step (walk or run; 0 while blocking or planted in a swing). */
  getWantedSpeed(): number {
    return this.wantedSpeed;
  }

  isGrounded(): boolean {
    return this.grounded;
  }

  /** Moved by what she stands on (a lift, a rising floor): the platform's own movement this step. */
  carry(delta: THREE.Vector3): void {
    this.feetPos.add(delta);
    this.prevFeetPos.add(delta);
  }

  getFeetPosition(out: THREE.Vector3): void {
    out.copy(this.feetPos);
  }

  getAvatarPosition(out: THREE.Vector3): void {
    out.copy(this._interpFeet);
  }

  getAvatarGroup(): THREE.Group {
    return this.avatarGroup;
  }

  getForward(out: THREE.Vector3): void {
    out.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw));
  }

  getFacingYaw(): number {
    return this.facingYaw;
  }

  faceCameraForward(): void {
    this.facingYaw = this.cameraYaw;
  }

  isDodging(): boolean {
    return this.dodgeTimer > 0;
  }

  isInvulnerable(): boolean {
    return this.dodgeTimer > 0.04;
  }

  isSwimming(): boolean {
    return this.swimming;
  }

  isSubmerged(): boolean {
    return this.submerged;
  }

  getOxygen(): number {
    return this.oxygen;
  }

  /** Walking or running on the ground (wanted speed, not the push of a landing). */
  isMovingOnGround(): boolean {
    return this.grounded && this._moveInput.lengthSq() > 0.25;
  }

  consumeFallImpactSpeed(): number {
    const speed = this.pendingFallImpactSpeed;
    this.pendingFallImpactSpeed = 0;
    return speed;
  }

  setBlocking(blocking: boolean): void {
    this.blocking = blocking;
  }

  isBlocking(): boolean {
    return this.blocking;
  }

  /**
   * A swing started. The original has standing attacks (full body, Rynn stays put) and running or strafing ones whose
   * legs keep moving (its "UB" upper-body clips): standing she is rooted, moving she keeps going at walking pace.
   */
  /**
   * How she moves as a swing starts, relative to the way she faces: 'planted' (standing; full-body swing), 'forward'
   * (running on; upper-body swing over the run) or 'left' / 'right' (strafing; the original's strafe swings).
   */
  swingMotion(): 'planted' | 'forward' | 'left' | 'right' {
    const vx = this.velocity.x;
    const vz = this.velocity.z;
    if (this.attackTimer > 0 ? this.attackPlanted : Math.hypot(vx, vz) < PLANTED_SPEED) return 'planted';
    const fx = -Math.sin(this.facingYaw);
    const fz = -Math.cos(this.facingYaw);
    const side = vx * -fz + vz * fx; // + to her right
    const ahead = vx * fx + vz * fz;
    if (Math.abs(side) > Math.abs(ahead) * 1.2) return side > 0 ? 'right' : 'left';
    return 'forward';
  }

  startAttack(seconds: number): void {
    if (this.attackTimer <= 0) {
      // A swing from standing is the full-body one: she stays planted through it, whatever key is pressed meanwhile
      // (she ran on during it). From a run or strafe she keeps going at walking pace (owner's testing).
      this.attackPlanted = Math.hypot(this.velocity.x, this.velocity.z) < PLANTED_SPEED;
    }
    this.attackTimer = Math.max(this.attackTimer, seconds);
  }

  setDead(dead: boolean): void {
    this.dead = dead;
    if (dead) {
      this.blocking = false;
      this.dodgeTimer = 0;
      this.climb = null;
      this.pendingFallImpactSpeed = 0;
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  applyKnockback(vx: number, vz: number): void {
    this.velocity.x += vx;
    this.velocity.z += vz;
  }

  enter(transfer?: ModeTransferState): void {
    this.pendingFallImpactSpeed = 0;
    if (transfer) {
      this.feetPos.copy(transfer.position);
      this.prevFeetPos.copy(transfer.position);
      this.facingYaw = transfer.yaw;
      this.prevFacingYaw = transfer.yaw;
      this.cameraYaw = transfer.yaw;
      this.velocity.set(0, 0, 0);
    }
    this.avatarGroup.visible = true;
  }

  exit(outTransfer?: ModeTransferState): void {
    if (outTransfer) {
      outTransfer.position.copy(this.feetPos);
      outTransfer.yaw = this.facingYaw;
    }
    this.avatarGroup.visible = false;
    this.rendererManager.setUnderwaterEffect(false);
  }

  fixedUpdate(dt: number): void {
    // Turn rate of the last step (rad/s), smoothed over a few steps: picks the turn-on-the-spot clips.
    const turned = shortestAngleDiff(this.prevFacingYaw, this.facingYaw) / Math.max(1e-3, dt);
    this.turnRate += (turned - this.turnRate) * Math.min(1, 12 * dt);
    this.prevFeetPos.copy(this.feetPos);
    this.prevFacingYaw = this.facingYaw;

    const wantForward = this.dead
      ? 0
      : (this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp') ? 1 : 0) -
        (this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown') ? 1 : 0) +
        this.input.getTouchMoveY();
    const wantRight = this.dead
      ? 0
      : (this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight') ? 1 : 0) -
        (this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft') ? 1 : 0) +
        this.input.getTouchMoveX();

    this.wantForward = Math.max(-1, Math.min(1, wantForward));
    this.wantRight = Math.max(-1, Math.min(1, wantRight));
    this._camForward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this._camRight.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this._moveInput.set(0, 0, 0);
    if (wantForward !== 0) {
      this._moveInput.addScaledVector(this._camForward, wantForward);
    }
    if (wantRight !== 0) {
      this._moveInput.addScaledVector(this._camRight, wantRight);
    }
    const inputLenSq = this._moveInput.lengthSq();
    if (inputLenSq > 1e-5) {
      this._moveInput.divideScalar(Math.sqrt(inputLenSq));
    }
    if (this.fatalFall) this._moveInput.set(0, 0, 0);

    const headY = this.feetPos.y + HEAD_HEIGHT;
    this.worldManager.queryWater(this.feetPos.x, this.feetPos.y, headY, this.feetPos.z, this._waterResult);
    this.inWater = this._waterResult.inWater;
    this.submerged = this._waterResult.submerged;

    if (this.inWater && !this.wasInWater && !this.dead) {
      this.audioManager.play('splash', 0.85);
      this.eventBus.emit('water:entered', { volumeId: this._waterResult.volumeId });
    }
    this.wasInWater = this.inWater;

    if (!this.dead) {
      if (this.submerged) {
        this.oxygen = Math.max(0, this.oxygen - dt);
      } else {
        this.oxygen = Math.min(this.maxOxygen, this.oxygen + dt * 6.0);
      }
    }

    if (this.inWater && this.feetPos.y + SWIM_ENTER_DEPTH < this._waterResult.surfaceY) {
      this.swimming = true;
    } else if (this.swimming) {
      if (!this.inWater || (this.grounded && this.feetPos.y + SWIM_EXIT_HEIGHT >= this._waterResult.surfaceY)) {
        this.swimming = false;
      }
    }

    if (this.dodgeCooldownTimer > 0) {
      this.dodgeCooldownTimer = Math.max(0, this.dodgeCooldownTimer - dt);
    }

    if (this.noClip) {
      const up = (this.input.isKeyDown('Space') ? 1 : 0) - (this.input.isKeyDown('KeyC') ? 1 : 0);
      const speed = this.input.isKeyDown('ShiftLeft') ? 4 : 14;
      this.feetPos.addScaledVector(this._moveInput, speed * dt);
      this.feetPos.y += up * speed * dt;
      this.velocity.set(0, 0, 0);
      this.climb = null;
      this.pendingFallImpactSpeed = 0;
      this.grounded = true;
      if (inputLenSq > 1e-5) {
        this.facingYaw = Math.atan2(-this._moveInput.x, -this._moveInput.z);
      }
      return;
    }
    if (!this.climb && !this.swimming && !this.dead && this.ladders.length > 0) {
      this.climb = findLadder(
        this.ladders, this.feetPos.x, this.feetPos.y, this.feetPos.z,
        this._moveInput.x, this._moveInput.z, !this.grounded && this.velocity.y < -1,
      );
      this.climbDownLatch = false;
      if (this.climb && this.grounded && this.climb.up > 0.8) {
        // Walking onto it from the ledge above: hang on the rung face and climb down.
        this.climb.side = -this.climb.side;
        this.climbDownLatch = wantForward > 0;
      }
    }
    if (this.climb && !this.dead) {
      this.stepClimbing(dt, wantForward);
    } else if (this.swimming) {
      this.climb = null;
      this.stepSwimming(dt, inputLenSq > 1e-5);
    } else {
      this.climb = null;
      this.stepOnGround(dt, inputLenSq > 1e-5);
    }

    this.worldManager.queryWater(
      this.feetPos.x,
      this.feetPos.y,
      this.feetPos.y + HEAD_HEIGHT,
      this.feetPos.z,
      this._waterResult,
    );
    this.inWater = this._waterResult.inWater;
    this.submerged = this._waterResult.submerged;

    // Feed locomotion state into AnimationSystem.
    if (!this.dead) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (this.swimming) {
        const swimNorm = this.balance.swimSpeed.value > 0
          ? Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) / this.balance.swimSpeed.value
          : 0;
        this.animationSystem.setLocomotion('player', 'swim', swimNorm);
      } else if (this.climb) {
        this.animationSystem.setLocomotion('player', 'climb', this.climbRate);
      } else if (!this.grounded && (this.jumped || this.airTime > AIR_POSE_DELAY)) {
        // Rising after a jump: the take-off clip; otherwise (falling, or off a ledge) the in-air loop.
        this.animationSystem.setLocomotion('player', this.jumped && this.velocity.y > 0 ? 'jump' : 'fall', 0);
      } else if (this.grounded && horizSpeed > 0.35) {
        const isRunning = horizSpeed > this.balance.walkSpeed.value * 1.15;
        this.turnPose = 0;
        this.footsteps(isRunning);
        const speedNorm = this.balance.runSpeed.value > 0 ? horizSpeed / this.balance.runSpeed.value : 0.5;
        const walkHeld = this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight');
        if (this.originalControls() && this.moveSide !== 'fwd') {
          // Rynn's own clips: Run Backwards; Ground Strafe L / R, or Walk Strafe L / R while walking (Shift).
          const state = this.moveSide === 'back' ? 'backpedal'
            : this.moveSide === 'left' ? (walkHeld ? 'wstrafe_l' : 'gstrafe_l') : (walkHeld ? 'wstrafe_r' : 'gstrafe_r');
          this.animationSystem.setLocomotion('player', state, 1);
        } else {
          // The pace she wants, not the speed of the moment: gaining speed or stopping showed three frames of walk.
          this.slowFor = isRunning ? 0 : this.slowFor + dt;
          if (this.wantedSpeed > 0) this.runPose = this.wantedSpeed > this.balance.walkSpeed.value * 1.15;
          this.animationSystem.setLocomotion('player', this.runPose && this.slowFor < 0.2 ? 'run' : 'walk', speedNorm);
        }
      } else if (this.grounded && this.originalControls() && this.turnsOnTheSpot(dt)) {
        // Standing and turning with the mouse: her turn-on-the-spot clips (yaw grows to her left).
        this.animationSystem.setLocomotion('player', this.turnPose > 0 ? 'turn_l' : 'turn_r', 1);
      } else {
        this.animationSystem.setLocomotion('player', 'idle', 0);
      }
    }
  }

  private slowFor = 0;
  private runPose = false;
  private turnPose = 0;
  private turnPoseFor = 0;

  /** Her turn clip starts at TURN_CLIP_RATE and then stays for a moment: an uneven mouse flipped it on and off. */
  private turnsOnTheSpot(dt: number): boolean {
    this.turnPoseFor += dt;
    const rate = Math.abs(this.turnRate);
    if (this.turnPose !== 0 && (this.turnPoseFor < TURN_CLIP_HOLD || (rate > TURN_CLIP_RATE * 0.4 && Math.sign(this.turnRate) === this.turnPose))) {
      return true;
    }
    const pose = rate > TURN_CLIP_RATE ? Math.sign(this.turnRate) : 0;
    if (pose !== this.turnPose) this.turnPoseFor = 0;
    this.turnPose = pose;
    return pose !== 0;
  }

  // -- footsteps ---------------------------------------------------------------

  /** Surface name -> Rynn's footstep sounds, from fx/fx.json "surfaces" (the retail material classes). */
  private footstepSounds: Record<string, string[]> = {};
  /** File -> gain from its sound record's volume (audio/original.json). */
  private footstepGains: Record<string, number> = {};
  /** Her two ankles, their height in the rest pose, and whether each has left the ground since its last step. */
  private feet: { joint: THREE.Object3D; rest: number; up: boolean }[] = [];
  private lastStep = '';
  private readonly _stepHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _down = new THREE.Vector3(0, -1, 0);
  private readonly _stepFrom = new THREE.Vector3();
  private readonly _footPos = new THREE.Vector3();

  setFootstepSounds(table: Record<string, string[]>, gains: Record<string, number> = {}): void {
    this.footstepSounds = table;
    this.footstepGains = gains;
  }

  private findFeet(body: THREE.Object3D): void {
    this.feet = [];
    body.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || this.feet.length > 0) return;
      mesh.skeleton.bones.forEach((joint, i) => {
        // The rest pose is stored in the skeleton itself; the joints may already be posed.
        if (/_[lr]foot$/.test(joint.name)) this.feet.push({ joint, rest: -mesh.skeleton.boneInverses[i].elements[13], up: false });
      });
    });
  }

  /** True in the moment one of her feet comes down. */
  private footLands(): boolean {
    let landed = false;
    const ground = this.avatarGroup.getWorldPosition(this._footPos).y;
    for (const foot of this.feet) {
      const height = foot.joint.getWorldPosition(this._footPos).y - ground - foot.rest;
      if (height > FOOT_UP) {
        foot.up = true;
      } else if (foot.up && height < FOOT_DOWN) {
        foot.up = false;
        landed = true;
      }
    }
    return landed;
  }

  /** As in the original, Rynn's steps are heard when she runs; walking (Shift) is quiet. */
  private footsteps(running: boolean): void {
    if (!this.footLands() || !running) {
      return;
    }
    let surface = 'dirt';
    if (this.inWater) {
      surface = 'water';
    } else {
      this._stepFrom.copy(this.feetPos).setY(this.feetPos.y + 0.4);
      this.collisionWorld.raycast(this._stepFrom, this._down, 1.2, this._stepHit);
      if (this._stepHit.hit && this._stepHit.surface) {
        surface = this._stepHit.surface;
      }
    }
    const list = this.footstepSounds[surface] ?? this.footstepSounds.dirt;
    if (!list || list.length === 0) {
      return;
    }
    // Never the same file twice in a row, so steps do not sound like a loop.
    let pick = list[Math.floor(Math.random() * list.length)];
    if (pick === this.lastStep && list.length > 1) {
      pick = list[(list.indexOf(pick) + 1) % list.length];
    }
    this.lastStep = pick;
    // The sound record's own volume, at its own pitch (no random pitch: nothing in the original data asks for it).
    this.audioManager.playFile(pick, this.footstepGains[pick] ?? 0.45, 1);
  }

  /** Keyboard and mouse play with the original's controls (Drakan.cfg: Move Forward / Move Backward / Strafe Left /
   * Strafe Right, the mouse turns her); touch keeps the stick, which steers her the way it points. */
  private originalControls(): boolean {
    return !this.input.isTouchMode();
  }

  /**
   * The original's on-foot movement, from Rynn's class: she faces where the mouse turns her; W / S move her forward
   * (Run / Walk Speed) or backward ("Walk Back Speed"), A / D strafe ("Side Strafe Speed"). The forward speed changes
   * at "Throttle Accel" when it grows and "Throttle Decel" when it falls, the sideways speed at "Side Accel" (all
   * lu/s or lu/s^2 in the class, x 4 m). Read from the field names and units; the code that applies them in the
   * class library is not traced yet (estimate: linear change at those rates).
   */
  private stepOriginalControls(dt: number, targetSpeed: number, attacking: boolean): void {
    const b = this.balance;
    if (!attacking) this.facingYaw = this.cameraYaw;
    const yaw = this.facingYaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let vf = this.velocity.x * fx + this.velocity.z * fz;
    let vs = this.velocity.x * rx + this.velocity.z * rz;
    const back = b.walkBackSpeed?.value ?? 1.08;
    const side = b.strafeSpeed?.value ?? 2.0;
    const tf = targetSpeed <= 0 ? 0 : this.wantForward > 0 ? targetSpeed * this.wantForward : this.wantForward < 0 ? back * this.wantForward : 0;
    const ts = targetSpeed <= 0 ? 0 : side * this.wantRight;
    const approach = (v: number, t: number, rate: number): number => (v < t ? Math.min(t, v + rate * dt) : Math.max(t, v - rate * dt));
    const growing = Math.abs(tf) > Math.abs(vf) && tf * vf >= 0;
    vf = approach(vf, tf, growing ? (b.throttleAccel?.value ?? 20) : (b.throttleDecel?.value ?? 40));
    vs = approach(vs, ts, b.sideAccel?.value ?? 64);
    this.velocity.x = fx * vf + rx * vs;
    this.velocity.z = fz * vf + rz * vs;
    this.wantedSpeed = Math.hypot(tf, ts);
    this.moveSide = Math.abs(vs) > Math.abs(vf) ? (vs > 0 ? 'right' : 'left') : vf < -0.05 ? 'back' : 'fwd';
  }

  private stepOnGround(dt: number, hasMoveInput: boolean): void {
    const walkSpeed = this.balance.walkSpeed.value;
    const runSpeed = this.balance.runSpeed.value;
    const dodgeSpeed = this.balance.dodgeSpeed.value;
    const dodgeCooldown = this.balance.dodgeCooldown.value;
    const jumpVelocity = this.balance.jumpVelocity.value;
    const gravity = this.levelGravity ?? this.balance.gravity.value;

    // As in the original: Rynn runs by default, holding Shift walks.
    // On touch the stick decides: pushed far runs, a little walks.
    const walkHeld = this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight');
    const shiftHeld =
      !this.dead &&
      (this.input.isTouchMode() ? this.input.isTouchRunning() : !walkHeld);
    const dodgePressed =
      !this.dead &&
      (this.input.wasKeyPressed('AltLeft') ||
        this.input.wasKeyPressed('AltRight') ||
        this.input.wasKeyPressed('ControlLeft') ||
        this.input.wasKeyPressed('ControlRight'));
    const jumpPressed = !this.dead && this.input.wasKeyPressed('Space');

    if (jumpPressed) {
      this.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (dodgePressed && this.dodgeTimer <= 0 && this.dodgeCooldownTimer <= 0 && this.grounded) {
      // As long as the original roll clip, at its recorded speed (the roll moves her by the clip's own travel).
      const rollTime = this.balance.dodgeDuration?.value ?? DODGE_DURATION;
      this.dodgeTimer = rollTime;
      this.dodgeCooldownTimer = Math.max(dodgeCooldown, rollTime);
      this.blocking = false;
      this.animationSystem.setGuarding('player', false);
      if (hasMoveInput) {
        this.dodgeDir.copy(this._moveInput);
      } else {
        this.dodgeDir.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw));
      }
      this.facingYaw = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
      this.animationSystem.playAction('player', 'dodge', rollTime);
    }

    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      this.velocity.x = this.dodgeDir.x * dodgeSpeed;
      this.velocity.z = this.dodgeDir.z * dodgeSpeed;
      this.locomotionState = 'dodge';
    } else {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const attacking = this.attackTimer > 0;
      // Blocking holds the guard pose, which has no steps in it: she turns but does not walk (she slid on the ground).
      const targetSpeed = attacking
        ? this.attackPlanted
          ? 0
          : walkSpeed
        : this.blocking
          ? 0
          : shiftHeld
            ? runSpeed
            : walkSpeed;
      this.wantedSpeed = hasMoveInput ? targetSpeed : 0;
      if (this.originalControls() && this.grounded) {
        this.stepOriginalControls(dt, targetSpeed, attacking);
      } else {
        const targetVx = hasMoveInput ? this._moveInput.x * targetSpeed : 0;
        const targetVz = hasMoveInput ? this._moveInput.z * targetSpeed : 0;
        const accel = this.grounded ? 18.0 : 7.0;
        const blend = Math.min(1, accel * dt);
        this.velocity.x += (targetVx - this.velocity.x) * blend;
        this.velocity.z += (targetVz - this.velocity.z) * blend;
      }

      if (this.originalControls()) {
        // facing handled with the movement: the mouse turns her
      } else if (attacking) {
        // keeps facing the way she swings
      } else if (this.blocking) {
        this.facingYaw += shortestAngleDiff(this.facingYaw, this.cameraYaw) * Math.min(1, 14.0 * dt);
      } else if (hasMoveInput) {
        const targetYaw = Math.atan2(-this._moveInput.x, -this._moveInput.z);
        this.facingYaw += shortestAngleDiff(this.facingYaw, targetYaw) * Math.min(1, 14.0 * dt);
      }
    }

    if (!this.blocking && this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.dodgeTimer <= 0) {
      this.velocity.y = jumpVelocity;
      this.grounded = false;
      this.jumped = true;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    this.velocity.y -= gravity * dt;

    const wasGrounded = this.grounded;
    const wasTouching = wasGrounded || this.slideState;
    const stairGrounded = wasGrounded || (!this.jumped && this.coyoteTimer > 0 && this.velocity.y <= 0.1);
    const fallSpeed = -this.velocity.y;
    // The original rates a landing by her whole speed, not only its downward part (dragon.rfl 0x1005cfd8).
    const impactSpeed = this.velocity.length();
    this.feetPos.addScaledVector(this.velocity, dt);
    this.collisionWorld.resolveCapsule(
      this.feetPos,
      this.velocity,
      CAPSULE_RADIUS,
      CAPSULE_HEIGHT,
      MAX_STEP_HEIGHT,
      stairGrounded || this.slideState,
      this._capsuleResult,
    );
    this.grounded = this._capsuleResult.grounded;
    // Original (dragon.rfl, Rynn's contact handler 0x1005ce40): touching ground from the air is a landing, rated by
    // her speed, once she has been in the air over 0.1 s; a surface too steep to stand on (normal y < 0.47) keeps
    // her in the ground state and she slides; reaching walkable ground from a slide is no landing. So a slope she
    // slides down does not hurt her (the way down to Arokh's lair).
    const sliding = !this.grounded && !!this._capsuleResult.slideContact;
    if ((this.grounded || sliding) && !wasTouching) {
      const landedInWater =
        this.inWater ||
        this.worldManager.isPointUnderwater(this.feetPos.x, this.feetPos.y + 0.1, this.feetPos.z);
      if (!landedInWater && !this.dead && fallSpeed > 0 && this.airTime > 0.1) {
        this.pendingFallImpactSpeed = Math.max(this.pendingFallImpactSpeed, impactSpeed);
      }
      if (sliding && this.fatalFall) {
        this.fatalFall = false;
        if (!landedInWater) this.onFatalFall?.('impact');
      }
    }
    this.slideState = sliding;
    if (this.grounded) {
      if (!wasGrounded) {
        const landedInWater =
          this.inWater ||
          this.worldManager.isPointUnderwater(this.feetPos.x, this.feetPos.y + 0.1, this.feetPos.z);
        if (this.fatalFall) {
          this.fatalFall = false;
          if (!landedInWater) this.onFatalFall?.('impact');
        }
        // Knees bend as she lands, at the recorded speed; running on, she goes straight into the run (smooth).
        if ((this.jumped || this.airTime > AIR_POSE_DELAY) && fallSpeed > 2 && !this.isMovingOnGround()) {
          this.animationSystem.playAction('player', 'land', this.animationSystem.getClipDuration('player', 'land') ?? 0.3);
        }
      }
      this.airTime = 0;
      this.jumped = false;
    } else {
      this.airTime += dt;
      const deathSpeed = this.balance.fallDeathSpeed?.value ?? Infinity;
      if (!this.fatalFall && !this.dead && !this.inWater && !this.slideState && impactSpeedNow(this.velocity) >= deathSpeed) {
        this.fatalFall = true;
        this.onFatalFall?.('start');
      }
    }

    if (this.dodgeTimer <= 0) {
      this.locomotionState = this.grounded ? 'ground' : 'air';
    }
  }

  /** Set the ladders of the level (level.extras.ladders). */
  getLadders(): readonly LadderDef[] {
    return this.ladders;
  }

  setLadders(ladders: LadderDef[]): void {
    this.ladders = ladders;
    this.climb = null;
  }

  /** Up and down a ladder with forward/back; Space lets go; at the top she climbs onto the ledge behind it. */
  private stepClimbing(dt: number, wantForward: number): void {
    const c = this.climb as LadderContact;
    const { bottom, normal, height } = c.ladder;
    if (this.climbDownLatch && wantForward <= 0) {
      this.climbDownLatch = false; // forward released: normal controls (forward up, back down)
    }
    const rate = Math.max(-1, Math.min(1, this.climbDownLatch ? -wantForward : wantForward));
    this.climbRate = rate;
    c.up += rate * CLIMB_SPEED * dt;
    const nx = normal[0] * c.side;
    const nz = normal[2] * c.side;
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.airTime = 0;
    this.jumped = false;
    this.pendingFallImpactSpeed = 0;
    this.coyoteTimer = 0;
    this.facingYaw = Math.atan2(nx, nz); // facing the rungs

    if (this.input.wasKeyPressed('Space')) {
      this.velocity.set(nx * 3, 2.5, nz * 3); // push off backwards
      this.jumped = true;
      this.climb = null;
      return;
    }
    if (rate > 0) {
      // The strip reaches above the ledge: step over as soon as the feet are at the floor beyond the rungs.
      const feetY = bottom[1] + c.up;
      this._ladderProbe.set(bottom[0] - nx * 0.6, feetY + 1.2, bottom[2] - nz * 0.6);
      this.collisionWorld.raycast(this._ladderProbe, DOWN, 1.6, this._ladderHit);
      const floorY = this._ladderProbe.y - this._ladderHit.distance;
      const ledge = this._ladderHit.hit && floorY > bottom[1] + 0.8 && feetY >= floorY - 0.15; // not the floor at the foot
      if (ledge || c.up >= height) {
        this.feetPos.set(this._ladderProbe.x, ledge ? floorY + 0.05 : feetY, this._ladderProbe.z);
        this.climb = null;
        return;
      }
    }
    if (c.up <= 0 && rate < 0) {
      this.feetPos.y = bottom[1];
      this.climb = null;
      return;
    }
    c.up = Math.max(0, c.up);
    this.feetPos.set(bottom[0] + nx * LADDER_HANG_DISTANCE, bottom[1] + c.up, bottom[2] + nz * LADDER_HANG_DISTANCE);
  }

  private stepSwimming(dt: number, hasMoveInput: boolean): void {
    this.dodgeTimer = 0;
    this.pendingFallImpactSpeed = 0;
    const swimSpeed = this.balance.swimSpeed.value;
    const ascend = !this.dead && this.input.isKeyDown('Space');
    const dive =
      !this.dead &&
      (this.input.isKeyDown('KeyC') ||
        this.input.isKeyDown('ShiftLeft') ||
        this.input.isKeyDown('ShiftRight'));

    const targetVx = hasMoveInput ? this._moveInput.x * swimSpeed : 0;
    const targetVz = hasMoveInput ? this._moveInput.z * swimSpeed : 0;

    let targetVy = 0;
    if (ascend && !dive) {
      targetVy = swimSpeed * 0.9;
    } else if (dive && !ascend) {
      targetVy = -swimSpeed * 0.85;
    } else if (!this.submerged && this.feetPos.y < this._waterResult.surfaceY - 1.35) {
      targetVy = 0.5;
    }

    const blend = Math.min(1, 8.5 * dt);
    this.velocity.x += (targetVx - this.velocity.x) * blend;
    this.velocity.y += (targetVy - this.velocity.y) * blend;
    this.velocity.z += (targetVz - this.velocity.z) * blend;

    if (hasMoveInput) {
      const targetYaw = Math.atan2(-this._moveInput.x, -this._moveInput.z);
      this.facingYaw += shortestAngleDiff(this.facingYaw, targetYaw) * Math.min(1, 9.5 * dt);
    }

    this.feetPos.addScaledVector(this.velocity, dt);
    // A river current carries her along with the water (its box, direction and Speed), on top of her own swimming.
    this._current.set(0, 0, 0);
    if (this.currentSampler) {
      this._currentProbe.copy(this.feetPos);
      this._currentProbe.y += CAPSULE_HEIGHT * 0.5;
      if (this.currentSampler(this._currentProbe, this._current)) {
        this._current.y = 0;
        this.feetPos.addScaledVector(this._current, dt);
      }
    }

    if (!this.grounded && this.velocity.y > 0) {
      const capY = ascend ? this._waterResult.surfaceY - 0.55 : this._waterResult.surfaceY - 1.02;
      if (this.feetPos.y > capY) {
        this.feetPos.y = capY;
        this.velocity.y = 0;
      }
    }

    this.collisionWorld.resolveCapsule(
      this.feetPos,
      this.velocity,
      CAPSULE_RADIUS,
      CAPSULE_HEIGHT,
      0,
      false,
      this._capsuleResult,
    );
    this.grounded = this._capsuleResult.grounded;
    this.locomotionState = this.submerged ? 'swim_underwater' : 'swim_surface';
  }

  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void {
    this.input.consumeMouseDelta(this._mouseDelta);
    this.cameraYaw -= this._mouseDelta.x * MOUSE_SENSITIVITY;
    this.cameraPitch = Math.max(-0.55, Math.min(1.18, this.cameraPitch + this._mouseDelta.y * MOUSE_SENSITIVITY));

    // The wheel changes weapons on foot (Engine); the camera zooms with Page Up / Page Down or numpad + / -.
    const zoomIn = this.input.isKeyDown('PageUp') || this.input.isKeyDown('NumpadAdd');
    const zoomOut = this.input.isKeyDown('PageDown') || this.input.isKeyDown('NumpadSubtract');
    if (zoomIn !== zoomOut) {
      this.targetCamDist = Math.max(this.zoomMin, Math.min(ZOOM_MAX, this.targetCamDist + (zoomOut ? 1 : -1) * 6 * frameDt));
    }

    this._interpFeet.lerpVectors(this.prevFeetPos, this.feetPos, alpha);
    const interpYaw = this.prevFacingYaw + shortestAngleDiff(this.prevFacingYaw, this.facingYaw) * alpha;

    this.avatarGroup.position.copy(this._interpFeet);
    this.avatarGroup.rotation.y = interpYaw;

    // Compute orbital camera position around shoulder pivot with BVH wall-clip raycast.
    this._pivotPos.set(this._interpFeet.x, this._interpFeet.y + PIVOT_HEIGHT, this._interpFeet.z);
    const cosPitch = Math.cos(this.cameraPitch);
    this._idealCamOffset.set(
      Math.sin(this.cameraYaw) * cosPitch * this.targetCamDist,
      Math.sin(this.cameraPitch) * this.targetCamDist,
      Math.cos(this.cameraYaw) * cosPitch * this.targetCamDist,
    );

    const idealLen = this._idealCamOffset.length();
    this._rayDir.copy(this._idealCamOffset).divideScalar(Math.max(0.001, idealLen));
    this.collisionWorld.raycast(this._pivotPos, this._rayDir, idealLen, this._rayHit);

    const desiredDist = this._rayHit.hit
      ? Math.max(CAM_MIN_DIST, this._rayHit.distance - CAM_WALL_PADDING)
      : idealLen;

    if (desiredDist < this.currentCamDist) {
      this.currentCamDist = desiredDist;
    } else {
      this.currentCamDist += (desiredDist - this.currentCamDist) * Math.min(1, frameDt * 8.0);
    }

    this._finalCamPos.copy(this._pivotPos).addScaledVector(this._rayDir, this.currentCamDist);
    this._camLookMat.lookAt(this._finalCamPos, this._pivotPos, this._worldUp);
    this._targetCamQuat.setFromRotationMatrix(this._camLookMat);

    if (this.blendActive) {
      this.blendElapsed += frameDt;
      const u = Math.min(1, this.blendElapsed / this.blendDuration);
      const smooth = u * u * (3 - 2 * u);
      camera.position.lerpVectors(this.blendStartPos, this._finalCamPos, smooth);
      camera.quaternion.slerpQuaternions(this.blendStartQuat, this._targetCamQuat, smooth);
      if (u >= 1) {
        this.blendActive = false;
      }
    } else {
      camera.position.copy(this._finalCamPos);
      camera.quaternion.copy(this._targetCamQuat);
    }

    const camUnderwater = this.worldManager.isPointUnderwater(
      camera.position.x,
      camera.position.y,
      camera.position.z,
    );
    this.rendererManager.setUnderwaterEffect(camUnderwater);
    this.rendererManager.updateShadowFocus(this._interpFeet);
  }

  getDebugInfo(out: ModeDebugInfo): void {
    out.modeId = this.id;
    out.locomotionState = this.locomotionState;
    out.grounded = this.grounded;
    out.inWater = this.inWater;
    out.submerged = this.submerged;
    out.x = this.feetPos.x;
    out.y = this.feetPos.y;
    out.z = this.feetPos.z;
    out.oxygen = this.oxygen;
    out.maxOxygen = this.maxOxygen;
    out.speed = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
  }

  /** Hide the model while a scene shows its own actor in its place. */
  setHidden(hidden: boolean): void {
    this.avatarGroup.visible = !hidden;
    // A hidden actor is not updated, so a running upper-body swing would resume later: drop it (Gemini's 871ec9a note).
    if (hidden) this.animationSystem.stopUpperBody('player');
  }

  dispose(): void {
    this.animationSystem.unregisterActor('player');
    this.scene.remove(this.avatarGroup);
    for (let i = 0; i < this.ownedGeometries.length; i += 1) {
      this.ownedGeometries[i].dispose();
    }
    for (let i = 0; i < this.ownedMaterials.length; i += 1) {
      this.ownedMaterials[i].dispose();
    }
  }
}
