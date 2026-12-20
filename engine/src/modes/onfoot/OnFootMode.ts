import * as THREE from 'three';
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
import type { RendererManager } from '../../render/RendererManager';
import type { CapsuleResolution, CollisionWorld } from '../../world/CollisionWorld';
import type { WorldManager } from '../../world/WorldManager';
import type { IControlMode } from '../ControlModeManager';

const CAPSULE_RADIUS = 0.35;
const CAPSULE_HEIGHT = 1.75;
const HEAD_HEIGHT = 1.62;
const SWIM_ENTER_DEPTH = 1.05;
const SWIM_EXIT_HEIGHT = 0.95;
const MAX_STEP_HEIGHT = 0.42;
const PIVOT_HEIGHT = 1.45;
const DODGE_DURATION = 0.3;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER_TIME = 0.1;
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
  private blocking = false;
  private dead = false;
  private locomotionState: PlayerLocomotionState = 'ground';

  // Camera state.
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private targetCamDist = ZOOM_DEFAULT;
  private currentCamDist = ZOOM_DEFAULT;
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

  registerAnimation(): void {
    this.animationSystem.registerActor('player', this.avatarGroup, undefined, {
      bodyPivot: this.bodyPivot,
      weaponPivot: this.weaponPivot,
      capeMesh: this.capeMesh,
    });
  }

  setEquippedWeaponVisual(weaponId: string | null): void {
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

  placeAtSpawn(spawn: SpawnTransform): void {
    this.feetPos.set(spawn.position[0], spawn.position[1], spawn.position[2]);
    this.prevFeetPos.copy(this.feetPos);
    this.velocity.set(0, 0, 0);
    this.facingYaw = spawn.rotationY;
    this.prevFacingYaw = spawn.rotationY;
    this.cameraYaw = spawn.rotationY;
    this.cameraPitch = 0.28;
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

  setBlocking(blocking: boolean): void {
    this.blocking = blocking;
  }

  setDead(dead: boolean): void {
    this.dead = dead;
    if (dead) {
      this.blocking = false;
      this.dodgeTimer = 0;
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  applyKnockback(vx: number, vz: number): void {
    this.velocity.x += vx;
    this.velocity.z += vz;
  }

  enter(transfer?: ModeTransferState): void {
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
    this.prevFeetPos.copy(this.feetPos);
    this.prevFacingYaw = this.facingYaw;

    const wantForward = this.dead
      ? 0
      : (this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp') ? 1 : 0) -
        (this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown') ? 1 : 0);
    const wantRight = this.dead
      ? 0
      : (this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight') ? 1 : 0) -
        (this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft') ? 1 : 0);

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

    if (this.swimming) {
      this.stepSwimming(dt, inputLenSq > 1e-5);
    } else {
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
      } else if (this.grounded && horizSpeed > 0.35) {
        const isRunning = horizSpeed > this.balance.walkSpeed.value * 1.15;
        const speedNorm = this.balance.runSpeed.value > 0 ? horizSpeed / this.balance.runSpeed.value : 0.5;
        this.animationSystem.setLocomotion('player', isRunning ? 'run' : 'walk', speedNorm);
      } else {
        this.animationSystem.setLocomotion('player', 'idle', 0);
      }
    }
  }

  private stepOnGround(dt: number, hasMoveInput: boolean): void {
    const walkSpeed = this.balance.walkSpeed.value;
    const runSpeed = this.balance.runSpeed.value;
    const dodgeSpeed = this.balance.dodgeSpeed.value;
    const dodgeCooldown = this.balance.dodgeCooldown.value;
    const jumpVelocity = this.balance.jumpVelocity.value;
    const gravity = this.balance.gravity.value;

    const shiftHeld = !this.dead && (this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight'));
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
      this.dodgeTimer = DODGE_DURATION;
      this.dodgeCooldownTimer = dodgeCooldown;
      this.blocking = false;
      this.animationSystem.setGuarding('player', false);
      if (hasMoveInput) {
        this.dodgeDir.copy(this._moveInput);
      } else {
        this.dodgeDir.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw));
      }
      this.facingYaw = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
      this.animationSystem.playAction('player', 'dodge', DODGE_DURATION);
    }

    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      this.velocity.x = this.dodgeDir.x * dodgeSpeed;
      this.velocity.z = this.dodgeDir.z * dodgeSpeed;
      this.locomotionState = 'dodge';
    } else {
      const targetSpeed = this.blocking
        ? walkSpeed * 0.55
        : shiftHeld
          ? runSpeed
          : walkSpeed;
      const targetVx = hasMoveInput ? this._moveInput.x * targetSpeed : 0;
      const targetVz = hasMoveInput ? this._moveInput.z * targetSpeed : 0;
      const accel = this.grounded ? 18.0 : 7.0;
      const blend = Math.min(1, accel * dt);
      this.velocity.x += (targetVx - this.velocity.x) * blend;
      this.velocity.z += (targetVz - this.velocity.z) * blend;

      if (this.blocking) {
        this.facingYaw += shortestAngleDiff(this.facingYaw, this.cameraYaw) * Math.min(1, 14.0 * dt);
      } else if (hasMoveInput) {
        const targetYaw = Math.atan2(-this._moveInput.x, -this._moveInput.z);
        this.facingYaw += shortestAngleDiff(this.facingYaw, targetYaw) * Math.min(1, 14.0 * dt);
      }
    }

    if (!this.blocking && this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.dodgeTimer <= 0) {
      this.velocity.y = jumpVelocity;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    this.velocity.y -= gravity * dt;

    const wasGrounded = this.grounded;
    this.feetPos.addScaledVector(this.velocity, dt);
    this.collisionWorld.resolveCapsule(
      this.feetPos,
      this.velocity,
      CAPSULE_RADIUS,
      CAPSULE_HEIGHT,
      MAX_STEP_HEIGHT,
      wasGrounded,
      this._capsuleResult,
    );
    this.grounded = this._capsuleResult.grounded;

    if (this.dodgeTimer <= 0) {
      this.locomotionState = this.grounded ? 'ground' : 'air';
    }
  }

  private stepSwimming(dt: number, hasMoveInput: boolean): void {
    this.dodgeTimer = 0;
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

    const wheel = this.input.consumeWheelDelta();
    if (wheel !== 0) {
      this.targetCamDist = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.targetCamDist + wheel * 0.004));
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
