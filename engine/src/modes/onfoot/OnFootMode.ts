import { CAPSULE_HEIGHT, CAPSULE_RADIUS, CROUCHED_HEIGHT, LOWEST_HEIGHT, MAX_STEP_HEIGHT, ROLL_HEIGHTS, TO_CROUCH_S } from './rynnBody';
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
  MoveData,
  PlayerBalance,
  PlayerLocomotionState,
  RaycastHit,
  SpawnTransform,
  WaterQueryResult,
} from '../../core/types';
import type { AnimationSystem } from '../../render/AnimationSystem';
import { POCKET_CLIP, makePocketClip } from '../../render/pocketClip';
import type { RendererManager } from '../../render/RendererManager';
import type { CapsuleResolution, CollisionWorld } from '../../world/CollisionWorld';
import type { WorldManager } from '../../world/WorldManager';
import type { IControlMode } from '../ControlModeManager';
import { TapMoves, wayAt } from './Moves';

/** m/s: slower than this when a swing starts, it is the standing (planted) one. */
const PLANTED_SPEED = 0.8;
/** An ankle this far above its rest pose is in the air; back below the second value the foot is down (planted, her
 * clips hold it 0.08-0.11 above). In her running, strafing and backward clips each foot does this once per cycle. */
const FOOT_UP = 0.22;
const FOOT_DOWN = 0.14;
// Under water from 730 wu over her feet (0x1007a5e0; she floats at 705): it was her standing height, 1.62 m, so with her head under she still breathed.
const HEAD_HEIGHT = 730 / 512;
/** "Air Replenishment Rate (%/sec)" 50: full again after 2 s over water. */
const AIR_BACK = 0.5;
const LOOK_DOWN_BY = 0.95;
/** Metres of a deadly fall after which it is asked whether any floor will come at all. */
const BOTTOMLESS_AFTER = 40;
/** How far her own clips carry her (m/s, from their root tracks): strafeL1H / strafeR1H, walkstrafeL / R, runbackwards. */
const RUN_STRAFE_TRAVEL = 3.83;
const WALK_STRAFE_TRAVEL = 0.57;
const RUN_BACK_TRAVEL = 2.56;
/** Forward and sideways together (1448.15 and 599.85 wu/s, 512 wu = 1 m). */
const DIAGONAL_AHEAD = 2.83;
const DIAGONAL_SIDE_LESS = 1.17;
const CURRENT_EASE_S = 0.8;
/** How deep her feet are, m: she wades up to 700 wu (0x10073970) and floats at 705 (0x1007a5e0). Ours swam from 1.05 m and rose to 1.02. */
const SWIM_ENTER_DEPTH = 700 / 512;
const SWIM_EXIT_HEIGHT = 1.3; // a little less, so that she does not change to and fro (ours)
const FLOAT_DEPTH = 705 / 512;
const SWIM_SETTLE = 122.88 / 512;
const PIVOT_HEIGHT = 1.45;
const DODGE_DURATION = 0.3;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER_TIME = 0.1;
/** Metres per second up or down a ladder. */
const CLIMB_SPEED = 1.7;
/** The furthest one contact with a creature moves her (200 wu, dragon.rfl 0x100657f0), m. */
const BODY_PUSH_M = 200 / 512;
const DOWN = new THREE.Vector3(0, -1, 0);
/** Off the ground this long without jumping (a ledge, not a step down a stair) before she shows the in-air pose. */
const AIR_POSE_DELAY = 0.25;
// Her jump as dragon.rfl has it (0x1005a6c0, 0x1005a830, 0x1005b310). Slower than 1000 wu/s ahead: "Jump" begins at once, unblended, she leaves
// the ground 0.3 s later and the clip goes on to its end, then "In Air" over 0.3 s. Faster: off at once, "In Air" over 0.7 s, no crouch.
// In the air forward makes her faster, up to 1.35 times her pace, at half the throttle; the mouse turns her at 0.3; nothing moves her sideways.
const TAKE_OFF_DELAY = 0.3;
const RUNNING_JUMP_FROM = 1000 / 512;
const TAKE_OFF_LIFT = 50 / 512;
/** Seconds one of her clips on the ground needs to blend into the next (0x10069500). */
const CLIP_BLEND = 0.2;
const JUMP_TO_AIR_BLEND = 0.3;
const RUN_TO_AIR_BLEND = 0.7;
const AIR_PACE = 1.35;
const AIR_THROTTLE = 5 * 0.5;
const AIR_TURN = 0.3;
/** Turning faster than this while standing plays the turn clips (rad/s, 0x1006ae47), of a rate that closes TURN_EASE of its gap a second ("Roll Damping"). */
const TURN_CLIP_RATE = 0.1;
const TURN_EASE = 8;
const TURN_CLIP_HOLD = 0.25; // s
const MOUSE_SENSITIVITY = 0.0028;
const ZOOM_MIN = 2.4;
const ZOOM_MAX = 6.5;
const ZOOM_DEFAULT = 4.2;
const CAM_MIN_DIST = 0.12;
/** Half the size of the picture's front edge at the camera, and a little: what has to stay free round it (m). */
const CAM_ROOM = 0.2;
/** Nearer than this the camera is in her head: she is not drawn. */
const CAM_HIDES_HER = 0.42;
/** How long the view takes to the bow and back (ours; the original's camera changes at its own spin speed). */
const EYE_VIEW_S = 0.25;
/** The picture along the bow is taken from the hand at the string, this far ahead and up (0x1002e850). */
const AT_STRING_AHEAD = 30 / 512;
const AT_STRING_UP = 40 / 512;
/** How fast she comes round to the mouse after a move of her own (1/s). */
const YAW_CATCH_UP = 16;
/** ... and never faster than this (rad/s). */
const YAW_MOST = 9;
/** A leg clip that has just begun stays at least this long; she stands once she has been still for so long (s). */
const GAIT_HOLD = 0.22;
const STAND_AFTER = 0.12;
type Gait = 'idle' | 'walk' | 'run' | 'turn_l' | 'turn_r' | 'gstrafe_l' | 'gstrafe_r' | 'wstrafe_l' | 'wstrafe_r' | 'backpedal';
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

/** The end of an upper-body clip blends back over this long (AnimationSystem), with one step to spare. */
const HAND_BLEND_S = 0.2;
const SHEATHE_SOUND_S = 0.2;
const SHEATHE_GONE_S = 0.4;
const DRAW_THERE_S = 0.26;
/** The original has no sound for drawing a blade; the owner asked for one (24 Dec 2026). */
const DRAW_SOUND = 'audio/sword_draw.wav';
const DRAW_SOUND_S = 0.14;
/** What lies lower than this is picked up kneeling (m, an estimate); her hand is there about halfway through the clip. */
const REACH_LOW_M = 0.6;
const TAKE_FROM_M = 327.68 / 512; // 0x1016c9c4: from so far off she takes a thing
const REACH_THERE = 0.5;
const LANDING_POSE_S = 0.6;
/** Damage field of Rynn's class for each special attack. */
const SPECIAL_FIELDS = { thrust: 'Thrust', left: 'Left', right: 'Right', spin: 'Spin', half: 'Swing 180', leap: 'Jump' } as const;
const SLIDE_HEARD_SPEED = 1.5; // m/s
/** A stick this far to the side (sine of the angle, 22.5 degrees) is the original's strafe key. */
const STRAFE_SHARE = 0.38;
const SETTLE_M = 3;
const SLIDE_HEARD_S = 0.25;

interface HandOp {
  kind: 'sheathe' | 'pocket' | 'draw';
  weapon?: string;
  ready?: () => void;
}

/** Up and down in the water without swimming (0.3 lu/s). */
const SWIM_DRIFT = 1.2;
/** Height of her lowest joint over the floor (m), measured: 0.023 standing, 0.057 lying. */
const JOINT_OVER_FLOOR = 0.04;
/** Swimming like Arokh flies (owner, 25 Dec 2026). The steepest way up or down is the original's own (60 degrees, 0x1007a5e0). */
const SWIM_STEEPEST = Math.PI / 3;
/** From FlightMode, the same as Arokh: how quickly the way comes round (1/s), lean per rad/s of turning, the most (rad), and
 *  how quickly lean and pitch follow (1/s). */
const SWIM_TURN = 3.5;
const SWIM_LEAN_PER_TURN = 0.55;
const SWIM_LEAN_MOST = 0.95;
const SWIM_LEAN_EASE = 4;
const SWIM_PITCH_EASE = 3.6;
/** How far down the camera looks unless the mouse moves it (rad). */
const CAMERA_REST = 0.28;
/** How far her body goes along with the view (0x10084360: 0.7 rad). */
const LOOK_MOST = 0.7;
/** Swimming she tilts round her model's own origin (0x1007a5e0), her hips: so high over her feet (m). */
const SWIM_MIDDLE = 0.973;
/** How far beside its outline water still holds a swimmer (m). Ours: the banks leave gaps of up to half a metre. */
const WATER_REACH = 0.7;
const WATER_UNDER_BANK = 2;
/** A river slopes: its next column may lie this much higher or lower and is still the same water, m. */
const SAME_SURFACE = 0.4;
const UP = new THREE.Vector3(0, 1, 0);
/** How far down she must look at the surface before she dives (rad, ours): just below where the camera rests (owner: the direction follows the mouse). */
const SWIM_DIVE_LOOK = -(CAMERA_REST + 0.07);

/** Share of the swimming speed in the course of one stroke (0x1007a5e0): forward strongest at 80 %, on her back at 35 %. */
function strokeShare(t: number, onBack: boolean): number {
  const least = onBack ? 0.3 : 0.25;
  const top = onBack ? 0.35 : 0.8;
  return least + (1 - least) * (t < top ? t / top : (1 - t) / (1 - top));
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
  /** Speed and clip of the roll she is in, and how long it has gone on. */
  private rollPace = 0;
  private rollClip = '';
  private rollFor = 0;
  private rollSecs = 0;
  /** How high her body reaches now: crouched and rolling she is lower. */
  private tall = CAPSULE_HEIGHT;
  /** Something right over her keeps her down although the key is let go. */
  private keptLow = false;
  private readonly _roomAt = new THREE.Vector3();
  private readonly _above: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  /**
   * A move whose clip carries her along its own way: cartwheel, flip (through the air), special attack, ladder ends.
   * `fix`: what is missing at the end of the way to the place she has to reach (spread over the move).
   */
  private travel: {
    clip: string; move: MoveData; t: number; yaw: number; air: boolean; ahead: number; camera: boolean;
    fix: THREE.Vector3 | null; done: (() => void) | null;
    /** How fast the clip runs (a weapon's own speed). */
    rate?: number;
  } | null = null;
  private readonly _way0 = { x: 0, y: 0, z: 0 };
  private readonly _way1 = { x: 0, y: 0, z: 0 };
  private crouched = false;
  private crouchFor = 0;
  private readonly taps = new TapMoves();
  /** On a ladder: the clip she is in ("" = resting), the rungs climbed and the resting pose. */
  private rung = { clip: '', t: 0, from: 0, rest: 'ladder_rest_ul' as 'ladder_rest_ul' | 'ladder_rest_ur' | 'ladder_rest_dr' };
  /** Set by the engine: she leans on a boulder or block now. */
  pushing = false;
  slideSound: string | null = null;
  private stopSlideSound: (() => void) | null = null;
  private topOfFall = 0;
  private diving = false;
  private swimPose: 'swim' | 'tread' | 'uw_rest' | 'backstroke' = 'tread';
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
  /** Crouched to jump: seconds until she leaves the ground. */
  private takeOff = 0;
  /** What is left of the "Jump" clip; 0 on a jump out of a run, which has none. */
  private jumpClipFor = 0;
  /** Her pace when she jumped, and where the mouse pointed at the last step in the air. */
  private airPace = 0;
  private airYaw: number | null = null;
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

  /** Arokh's body pushes hers out. */
  dragonBody: ((feet: THREE.Vector3, radius: number, height: number) => void) | null = null;
  /** The living creatures around her; each pushes her out of its body. */
  creatures: (() => Iterable<{ position: THREE.Vector3; capsuleRadius: number; capsuleHeight: number; state: string }>) | null = null;

  /**
   * Creatures are solid for her, rolling or not (owner, 25 Dec 2026: "she can roll through enemies"): in the original every living body she
   * touches pushes her out, by at most 200 wu for one contact (dragon.rfl 0x100657f0); walls come after it and win. The original has balls on
   * each limb there, we one upright body, so of the big ones, whose legs she can run between, only the middle counts (estimate).
   */
  private giveWay(): void {
    if (!this.creatures || this.dead || this.noClip) return;
    this.dragonBody?.(this.feetPos, CAPSULE_RADIUS, this.tall);
    for (const c of this.creatures()) {
      if (c.state === 'dead') continue;
      if (this.feetPos.y > c.position.y + c.capsuleHeight * 0.9 || this.feetPos.y + this.tall < c.position.y) continue;
      const near = CAPSULE_RADIUS + c.capsuleRadius * (c.capsuleHeight > 4 ? 0.5 : 0.8);
      let dx = this.feetPos.x - c.position.x, dz = this.feetPos.z - c.position.z;
      const far = Math.hypot(dx, dz);
      if (far >= near) continue;
      if (far < 1e-3) { // exactly inside: back the way she came
        dx = Math.sin(this.facingYaw);
        dz = Math.cos(this.facingYaw);
      }
      const push = Math.min(BODY_PUSH_M, near - far) / Math.max(1e-3, Math.hypot(dx, dz));
      this.feetPos.x += dx * push;
      this.feetPos.z += dz * push;
    }
  }
  private blocking = false;
  /** The swing started from standing: Rynn stays put until it ends. */
  private attackPlanted = false;
  /** The attack timer runs for a swing of hers (not for a stagger or picking something up): a jump or a crouch may end it. */
  private swinging = false;
  private brokeOff = false;
  private wantedSpeed = 0;
  private attackTimer = 0;
  private dead = false;
  private locomotionState: PlayerLocomotionState = 'ground';

  // Camera state.
  private cameraYaw = 0;
  private cameraPitch = CAMERA_REST;
  private targetCamDist = ZOOM_DEFAULT;
  private zoomMin = ZOOM_MIN;
  private currentCamDist = ZOOM_DEFAULT;
  /** River currents (atmosphere.json): fills the water's velocity at a point, false outside every current. */
  private currentSampler: ((p: Readonly<THREE.Vector3>, out: THREE.Vector3) => boolean) | null = null;
  private readonly _current = new THREE.Vector3();
  /** 1 while she lies on the ground and the camera looks at her there (SoulReturn), else 0. */
  lookDown = 0;
  private readonly _currentProbe = new THREE.Vector3();
  private readonly _wanted = new THREE.Vector3();
  private readonly currentTarget = new THREE.Vector3();
  private readonly currentRate = new THREE.Vector3();
  private currentEase = 0;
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
  /** Her left hand holds a bow, the right one the arrow. */
  private leftHandNode: THREE.Object3D | null = null;
  private isBow: (weaponId: string) => boolean = () => false;
  private arrow: THREE.Object3D | null = null;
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
    this.ownBody = gltf;
    this.avatarBody = gltf.scene;
    this.findFeet(gltf.scene);
    this.handNode = gltf.scene.getObjectByName('weapon_r') ?? null;
    this.leftHandNode = gltf.scene.getObjectByName('weapon_l') ?? null;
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
  /** Her body without armour. */
  private ownBody: GLTF | null = null;

  /** Her armour is gone: her own clothes again. */
  wearOwnBody(): void {
    if (this.ownBody) this.wearBody(this.ownBody);
  }

  wearBody(gltf: GLTF): void {
    if (!this.avatarClips || this.avatarBody === gltf.scene) {
      return;
    }
    gltf.scene.traverse((child) => {
      child.castShadow = true;
      child.frustumCulled = false;
    });
    this.avatarBody?.removeFromParent();
    this.avatarBody?.traverse((o) => o.layers.set(0)); // (put on again later it was not seen)
    this.avatarBody = gltf.scene;
    this.findFeet(gltf.scene);
    applySkin(gltf.scene, 'rynn', this.skin);
    this.bodyPivot.add(gltf.scene);
    if (this.inHead) gltf.scene.traverse((o) => o.layers.set(1));
    this.handNode = gltf.scene.getObjectByName('weapon_r') ?? null;
    this.leftHandNode = gltf.scene.getObjectByName('weapon_l') ?? null;
    if (this.heldWeapon && this.heldWeaponId) this.handFor(this.heldWeaponId)?.add(this.heldWeapon);
    if (this.arrow) this.handNode?.add(this.arrow);
    this.registerAnimation();
  }

  /** The body and clips that FlightMode puts into the saddle. */
  getRider(): { body: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null {
    return this.avatarBody && this.avatarClips ? { body: this.avatarBody, clips: this.avatarClips } : null;
  }

  getBody(): THREE.Object3D {
    return this.avatarGroup;
  }

  faceTowards(dx: number, dz: number): void {
    this.facingYaw = Math.atan2(-dx, -dz);
  }

  isSafeGround(): boolean {
    return this.grounded && this.takeOff <= 0 && !this.inWater && !this.dead && this.dodgeTimer <= 0;
  }

  setBowTest(isBow: (weaponId: string) => boolean): void {
    this.isBow = isBow;
  }

  private handFor(weaponId: string): THREE.Object3D | null {
    return this.isBow(weaponId) ? this.leftHandNode ?? this.handNode : this.handNode;
  }

  /** The bow is in her hand and nothing else keeps her arms busy. */
  readyToShoot(): boolean {
    return this.heldWeaponId !== null && this.isBow(this.heldWeaponId) && !this.isHandBusy() && !this.inWater && !this.dead && this.dodgeTimer <= 0;
  }

  /** Her upper body follows the view, and holds a bow drawn (AnimationSystem.setLook). */
  private lookAndHold(): void {
    if (this.dead || this.inWater || this.dodgeTimer > 0 || this.travel) return;
    const pitch = Math.max(-LOOK_MOST, Math.min(LOOK_MOST, this.cameraPitch - CAMERA_REST));
    const moving = !this.grounded || this.gait !== 'idle';
    this.animationSystem.setLook('player', pitch, this.readyToShoot() ? { clip: this.crouched ? 'bow_low' : 'bow', moving } : null);
  }

  /** The arrow between her fingers, or none. */
  holdArrow(model: THREE.Object3D | null): void {
    if (this.arrow === model) return;
    this.arrow?.removeFromParent();
    this.arrow = model;
    if (model) this.handNode?.add(model);
  }

  /** Where the arrow leaves: her bow hand. */
  getBowPosition(out: THREE.Vector3): THREE.Vector3 {
    const hand = this.leftHandNode ?? this.handNode;
    if (hand) return hand.getWorldPosition(out);
    return out.copy(this.feetPos).setY(this.feetPos.y + 1.2);
  }

  /** Every surface of her body, for the magic potions' looks. */
  forEachMaterial(visit: (material: THREE.Material) => void): void {
    this.avatarBody?.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (Array.isArray(m)) m.forEach(visit);
      else if (m) visit(m);
    });
  }

  /** Set by the engine: she holds this weapon now; `held` tells for how long. */
  onWeaponInHand: ((weaponId: string, model: THREE.Object3D, held: () => boolean) => void) | null = null;

  private holdWeapon(weaponId: string | null): void {
    if (weaponId === this.heldWeaponId) {
      return;
    }
    this.heldWeaponId = weaponId;
    this.heldWeapon?.removeFromParent();
    this.heldWeapon = null;
    if (weaponId) {
      void this.loadWeapon(weaponId)?.then((model) => {
        if (model && this.heldWeaponId === weaponId && !this.heldWeapon) {
          this.heldWeapon = model;
          this.handFor(weaponId)?.add(model);
          this.onWeaponInHand?.(weaponId, model, () => this.heldWeapon === model);
        }
      });
    }
  }

  /** Her weapon broke: it is out of her hand at once, and a shot ends there (her arms stayed drawn on a bow that was gone). */
  /** Where the weapon in her hand is, for its pieces when it breaks. */
  weaponPlace(at: THREE.Vector3, turn: THREE.Quaternion): boolean {
    if (!this.heldWeapon) return false;
    this.heldWeapon.updateWorldMatrix(true, false);
    this.heldWeapon.matrixWorld.decompose(at, turn, new THREE.Vector3());
    return true;
  }

  breakWeapon(weaponId: string): void {
    if (this.heldWeaponId !== weaponId) return;
    const bow = this.isBow(weaponId);
    this.handOp = null;
    this.handOps.length = 0;
    this.holdArrow(null);
    this.holdWeapon(null);
    if (bow) this.animationSystem.stopUpperBody('player', 0.2);
  }

  private loadWeapon(weaponId: string): Promise<THREE.Object3D | null> | null {
    return this.weaponLoader ? this.weaponLoader(weaponId) : null;
  }

  /**
   * What her weapon hand does, one after the other: put the weapon away, reach into the pocket, draw a weapon. Times from the
   * original (dragon.rfl 0x1006d0d0, 0x1006ce10): the sheathe sound at 0.2 s, the weapon out of her hand at 0.4 s, and the
   * new one in it 0.26 s into "Unsheathe". Reaching into the pocket is the owner's idea for the inventory.
   */
  private readonly handOps: HandOp[] = [];
  private handOp: (HandOp & { t: number; seconds: number; clipName: string | null; did: boolean; sounded: boolean }) | null = null;
  /** The weapon she has equipped; the one in her hand (heldWeaponId) follows as the clips play. */
  private equippedWeaponId: string | null = null;
  private sheatheSound: string | null = null;

  setSheatheSound(file: string | null): void {
    this.sheatheSound = file;
  }

  /** She puts her weapon away as in the original and then reaches into her right pocket; `ready` runs once her hand is back. */
  openPocket(ready: () => void): boolean {
    if (this.dead || !this.grounded || this.takeOff > 0 || this.inWater || this.dodgeTimer > 0 || this.handOp || this.handOps.length) return false;
    if (this.heldWeaponId) this.handOps.push({ kind: 'sheathe' });
    this.handOps.push({ kind: 'pocket', ready });
    return true;
  }

  /** The inventory is done: she draws the weapon that is equipped now, the same or another. */
  closePocket(): void {
    if (this.equippedWeaponId && this.equippedWeaponId !== this.heldWeaponId) {
      this.handOps.push({ kind: 'draw', weapon: this.equippedWeaponId });
      this.loadWeapon(this.equippedWeaponId);
    }
  }

  isHandBusy(): boolean {
    return this.handOp !== null || this.handOps.length > 0;
  }

  private updateHand(dt: number): void {
    const op = this.handOp;
    if (!op) {
      if (this.attackTimer > 0 && !this.dead) return; // after the swing
      const next = this.handOps.shift();
      if (!next) return;
      const clip = next.kind === 'pocket' ? POCKET_CLIP : next.kind === 'sheathe' ? 'sheathe' : 'unsheathe';
      const seconds = this.animationSystem.getClipDuration('player', clip) ?? 0;
      if (seconds > 0) this.animationSystem.playUpperBody('player', clip, seconds);
      this.handOp = { ...next, t: 0, seconds, clipName: seconds > 0 ? this.animationSystem.getUpperBodyClip('player') : null, did: false, sounded: false };
      return;
    }
    op.t += dt;
    const clip = this.animationSystem.getUpperBodyClip('player');
    // A swing, a hit, a roll or a fall took her arms: the weapon she has equipped is in her hand at once.
    if (this.dead || this.inWater || (op.clipName !== null && clip !== op.clipName && op.t < op.seconds - HAND_BLEND_S)) {
      this.finishHandNow();
      return;
    }
    if (op.kind === 'sheathe') {
      if (!op.sounded && op.t >= SHEATHE_SOUND_S) {
        op.sounded = true;
        if (this.sheatheSound) this.audioManager.playFile(this.sheatheSound);
      }
      if (!op.did && op.t >= SHEATHE_GONE_S) {
        op.did = true;
        this.holdWeapon(null);
      }
    } else if (op.kind === 'draw') {
      if (!op.sounded && op.t >= DRAW_SOUND_S) {
        op.sounded = true;
        if (op.weapon && !this.isBow(op.weapon)) this.audioManager.playFile(DRAW_SOUND);
      }
      if (!op.did && op.t >= DRAW_THERE_S) {
        op.did = true;
        this.holdWeapon(op.weapon ?? null);
      }
    }
    if (op.t < op.seconds) return;
    this.handOp = null;
    if (op.kind === 'sheathe' && !op.did) this.holdWeapon(null);
    if (op.kind === 'draw' && !op.did) this.holdWeapon(op.weapon ?? null);
    op.ready?.();
  }

  private finishHandNow(): void {
    this.handOp = null;
    this.handOps.length = 0;
    this.holdWeapon(this.equippedWeaponId);
  }

  registerAnimation(): void {
    this.animationSystem.registerActor('player', this.avatarGroup, this.avatarClips, {
      bodyPivot: this.bodyPivot,
      weaponPivot: this.weaponPivot,
      capeMesh: this.capeMesh,
    });
  }

  /** `animate`: as in the original she first puts the old weapon away, then draws the new one. */
  setEquippedWeaponVisual(weaponId: string | null, animate = false): void {
    if (this.handNode) {
      const same = weaponId === this.equippedWeaponId;
      this.equippedWeaponId = weaponId;
      const reaching = this.handOp?.kind === 'pocket' || this.handOps.some((o) => o.kind === 'pocket');
      if (reaching) return; // closePocket() draws what is equipped by then
      if (animate && same) return;
      if (!animate) {
        this.finishHandNow();
        return;
      }
      // Several quick changes: only the last weapon is drawn.
      for (let i = this.handOps.length - 1; i >= 0; i -= 1) if (this.handOps[i].kind === 'draw') this.handOps.splice(i, 1);
      const away = this.handOp?.kind === 'sheathe' || this.handOps.some((o) => o.kind === 'sheathe');
      if (!away && (this.heldWeaponId || this.handOp?.kind === 'draw')) this.handOps.push({ kind: 'sheathe' });
      if (weaponId) {
        this.handOps.push({ kind: 'draw', weapon: weaponId });
        this.loadWeapon(weaponId);
      }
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

  /** Placed a little above the ground (the end of a scene, a level's start) she stands on it at once: no drop. */
  private settleOnGround(): void {
    this._ladderProbe.copy(this.feetPos).y += 0.6;
    this.collisionWorld.raycast(this._ladderProbe, DOWN, 0.6 + SETTLE_M, this._ladderHit);
    if (!this._ladderHit.hit || this._ladderHit.normal.y < 0.5) return;
    const y = this._ladderHit.point.y;
    if (this.worldManager.isPointUnderwater(this.feetPos.x, y + 1, this.feetPos.z)) return;
    this.feetPos.y = y + 0.02;
  }

  /** While she gets up from the floor: some part of her touches it in every picture, however the poses blend. */
  keepOnFloor(on: boolean, dt: number): void {
    const body = this.avatarBody;
    if (!body) return;
    if (!on) {
      if (body.position.y !== 0) body.position.y = Math.abs(body.position.y) < 0.002 ? 0 : body.position.y * Math.exp(-10 * dt);
      return;
    }
    this.avatarGroup.updateMatrixWorld(true);
    let low = Infinity;
    body.traverse((o) => {
      if ((o as THREE.Bone).isBone && !/weapon|sheath/i.test(o.name)) low = Math.min(low, o.matrixWorld.elements[13]);
    });
    if (Number.isFinite(low)) body.position.y += this.avatarGroup.position.y + JOINT_OVER_FLOOR - low;
  }

  /** Can she be put here now: firm ground (or water) under her and nothing in her way? Lifts, bridges and doors move on
   *  while the place they were at is remembered. */
  canStandAt(position: readonly number[]): boolean {
    const [x, y, z] = position;
    if (![x, y, z].every(Number.isFinite)) return false;
    if (this.worldManager.isPointUnderwater(x, y + 0.9, z)) return true;
    const ground = this.collisionWorld.footing(x, y, z, 0.6, 1.2);
    if (!ground || ground.steep) return false;
    this._standAt.set(x, ground.y + 0.03, z);
    this._standSpeed.set(0, 0, 0);
    this.collisionWorld.resolveCapsule(this._standAt, this._standSpeed, CAPSULE_RADIUS, CAPSULE_HEIGHT, MAX_STEP_HEIGHT, true, this._capsuleResult);
    return Math.hypot(this._standAt.x - x, this._standAt.z - z) < 0.3 && Math.abs(this._standAt.y - ground.y) < 0.4;
  }

  private readonly _standAt = new THREE.Vector3();
  private readonly _standSpeed = new THREE.Vector3();

  placeAtSpawn(spawn: SpawnTransform): void {
    this.feetPos.set(spawn.position[0], spawn.position[1], spawn.position[2]);
    this.settleOnGround();
    this.prevFeetPos.copy(this.feetPos);
    this.velocity.set(0, 0, 0);
    this.climb = null;
    this.airTime = 0;
    this.jumped = false;
    this.takeOff = 0;
    this.pendingFallImpactSpeed = 0;
    this.fatalFall = false;
    this.facingYaw = spawn.rotationY;
    this.prevFacingYaw = spawn.rotationY;
    this.cameraYaw = spawn.rotationY;
    this.cameraPitch = CAMERA_REST;
    // The original's start view: 2.15 m behind and 0.68 m above (Rynn's class fields), as an orbit distance and pitch.
    const camBack = this.balance.cameraDistance?.value;
    const camUp = this.balance.cameraHeight?.value;
    if (camBack && camBack > 0.5) {
      this.cameraPitch = Math.atan2(camUp ?? 0, camBack);
      this.targetCamDist = this.currentCamDist = Math.hypot(camBack, camUp ?? 0);
      this.zoomMin = Math.min(ZOOM_MIN, this.targetCamDist);
    }
    this.grounded = this._ladderHit.hit && Math.abs(this._ladderHit.point.y - this.feetPos.y) < 0.05;
    this.swimming = false;
    this.submerged = false;
    this.tall = LOWEST_HEIGHT; // up at once where there is room (a game may be saved under a low rock)
    this.inWater = false;
    this.wasInWater = false;
    this.oxygen = this.maxOxygen;
    this.dodgeTimer = 0;
    this.travel = null;
    this.crouched = false;
    this.rung.clip = '';
    this.diving = false;
    this.dodgeCooldownTimer = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.blocking = false;
    this.dead = false;
    this.locomotionState = 'ground';
    this.bodyGone = false;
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

  /** In the air on a cartwheel or a flip: no swing, no block. */
  isAcrobatic(): boolean {
    return this.travel !== null && this.travel.air;
  }

  isCrouched(): boolean {
    return this.crouched;
  }

  /** The move she is in, for tests: its clip name, or "". */
  currentMove(): string {
    return this.travel?.clip ?? (this.dodgeTimer > 0 ? this.rollClip : this.rung.clip);
  }

  private moveData(clip: string): MoveData | null {
    const move = this.balance.moves?.[clip];
    return move && this.animationSystem.getClipDuration('player', clip) !== null ? move : null;
  }

  /**
   * What the attack button does besides the usual swings (0x1005d990): a cut out of a sideways roll during its first
   * 0.6 s; crouched, the cut on one knee; in the air a cut with the arms, or the leap after jump + down; walking, the
   * thrust after a tap forward; standing still, the special attack of the last taps (0.3 s).
   */
  attackMove(bothHands: boolean): { clip: string; field: string | null; upper: boolean } | null {
    if (this.dodgeTimer > 0) {
      const strike = `${this.rollClip}_strike`;
      return this.canRollStrike() ? { clip: strike, field: null, upper: false } : null;
    }
    if (this.crouched) return { clip: bothHands ? 'th_rl' : 'attack_3', field: null, upper: false };
    const wish = this.specialWish;
    this.specialWish = null;
    if (wish && performance.now() - this.specialAt < 500 && this.moveData(`sa_${wish}`)) return { clip: `sa_${wish}`, field: SPECIAL_FIELDS[wish], upper: wish === 'thrust' && this.wantForward !== 0 };
    const taps = this.originalControls() && this.balance.moves ? this.taps : null;
    if (this.takeOff > 0 || (!this.grounded && !this.slideState && this.airTime > 0.05)) {
      if (taps?.recent(0.7) === 'leap' && this.moveData('sa_leap')) return { clip: 'sa_leap', field: 'Jump', upper: false };
      return this.balance.moves ? { clip: bothHands ? 'th_rh' : 'attack_2', field: null, upper: true } : null;
    }
    const last = taps?.recent(0.3);
    if (!last || last === 'leap') return null;
    if (this.wantForward !== 0 || this.wantRight !== 0) {
      return last === 'thrust' && this.moveData('sa_thrust') ? { clip: 'sa_thrust', field: 'Thrust', upper: true } : null;
    }
    return this.moveData(`sa_${last}`) ? { clip: `sa_${last}`, field: SPECIAL_FIELDS[last], upper: false } : null;
  }

  private specialWish: keyof typeof SPECIAL_FIELDS | null = null;
  private specialAt = 0;

  /**
   * The phone's button for the special attacks, which are quick key taps on the PC: the stick says which one (forward the
   * thrust, left and right the turning cuts, back the half turn, untouched the spin, in the air the leap). The next swing is it.
   */
  wishSpecial(): void {
    this.specialAt = performance.now();
    const f = this.wantForward;
    const r = this.wantRight;
    this.specialWish = this.takeOff > 0 || (!this.grounded && !this.slideState) ? 'leap'
      : Math.abs(f) < 0.2 && Math.abs(r) < 0.2 ? 'spin'
      : Math.abs(r) > Math.abs(f) ? (r < 0 ? 'left' : 'right') : f > 0 ? 'thrust' : 'half';
  }

  /** Her weapon from the grip to its tip, in the world; false with nothing in her hand. */
  bladeLine(grip: THREE.Vector3, tip: THREE.Vector3): boolean {
    if (!this.heldWeapon) return false;
    if (this.bladeOf !== this.heldWeapon) {
      this.bladeOf = this.heldWeapon;
      this.heldWeapon.updateWorldMatrix(true, true);
      const back = new THREE.Matrix4().copy(this.heldWeapon.matrixWorld).invert(), p = new THREE.Vector3();
      this.bladeEnd.set(0, 0, 0);
      this.heldWeapon.traverse((o) => {
        const at = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : null;
        for (let i = 0; at && i < at.count; i += 1) {
          p.fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).applyMatrix4(back);
          if (p.lengthSq() > this.bladeEnd.lengthSq()) this.bladeEnd.copy(p); // the grip is its origin
        }
      });
    }
    this.heldWeapon.updateWorldMatrix(true, false);
    grip.setFromMatrixPosition(this.heldWeapon.matrixWorld);
    tip.copy(this.bladeEnd).applyMatrix4(this.heldWeapon.matrixWorld);
    return true;
  }
  /** The same line as she stands now: her figure is only put there when a picture is drawn. */
  bladeNow(grip: THREE.Vector3, tip: THREE.Vector3, feet: THREE.Vector3): boolean {
    if (!this.bladeLine(grip, tip)) return false;
    grip.sub(this.avatarGroup.position).add(feet);
    tip.sub(this.avatarGroup.position).add(feet);
    return true;
  }
  private bladeOf: THREE.Object3D | null = null;
  private readonly bladeEnd = new THREE.Vector3();

  canRollStrike(): boolean {
    return this.dodgeTimer > 0 && this.rollFor < 0.6 && this.moveData(`${this.rollClip}_strike`) !== null;
  }

  /** The swing `clip` moves and turns her itself. */
  carryAttack(clip: string, rate = 1): void {
    this.dodgeTimer = 0;
    this.taps.clear();
    const move = this.moveData(clip);
    if (move?.path && this.grounded) this.startCarry(clip, move, { camera: true });
    if (this.travel?.clip === clip) this.travel.rate = rate;
  }

  private startCarry(clip: string, move: MoveData, how: { air?: boolean; ahead?: number; camera?: boolean; fix?: THREE.Vector3; yaw?: number; done?: () => void }): void {
    this.travel = {
      clip, move, t: 0, yaw: how.yaw ?? this.facingYaw, air: how.air ?? false, ahead: how.ahead ?? 0,
      camera: how.camera ?? false, fix: how.fix ?? null, done: how.done ?? null,
    };
  }

  private slidFor = 0;

  /** Seconds her last pose of a flip may still last while she falls to the ground. */
  private landingFrom = 0;

  /** One step along the move's own way: sets her speed and heading. */
  private stepCarry(dt: number): void {
    const c = this.travel;
    if (!c) return;
    // A flip's way ends a little before its clip: she falls on from there at the speed she has (she stopped in the air).
    const way = c.air ? c.move.path?.at(-1)?.[0] : undefined;
    const end = way ? Math.min(way, c.move.seconds) : c.move.seconds;
    const t = Math.min(end, c.t + dt * (c.rate ?? 1));
    const step = c.air ? Math.max(1e-4, t - c.t) / (c.rate ?? 1) : dt;
    wayAt(c.move, c.t, this._way0);
    wayAt(c.move, t, this._way1);
    const x = (this._way1.x - this._way0.x) / step, z = (this._way1.z - this._way0.z) / step;
    const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw);
    this.velocity.x = x * cos + z * sin - sin * c.ahead;
    this.velocity.z = -x * sin + z * cos - cos * c.ahead;
    if (c.air || c.fix) this.velocity.y = (this._way1.y - this._way0.y) / step;
    if (c.fix) this.velocity.addScaledVector(c.fix, (t - c.t) / end / dt);
    if (c.move.path) {
      const turn = (c.camera ? c.move.turn : 0) * ((t - c.t) / end);
      this.facingYaw += turn;
      this.cameraYaw += turn;
    }
    c.t = t;
    if (t >= end - 1e-6) {
      this.travel = null;
      if (c.clip === 'flip_forward' && !c.air) this.velocity.set(0, 0, 0);
      if (c.camera && c.move.turn) {
        this.prevFacingYaw = this.facingYaw; // the clip turned her: no turn-on-the-spot step after it
        this.turnRate = 0;
      }
      if (c.air) {
        this.airTime = Math.max(this.airTime, AIR_POSE_DELAY + 0.01); // still up: she falls on from here
        this.landingFrom = LANDING_POSE_S;
      }
      c.done?.();
    }
  }

  private startRoll(clip: string, move: MoveData): void {
    const yaw = this.facingYaw;
    const far = Math.hypot(move.x, move.z);
    this.dodgeDir.set((move.x * Math.cos(yaw) + move.z * Math.sin(yaw)) / far, 0, (-move.x * Math.sin(yaw) + move.z * Math.cos(yaw)) / far);
    this.dodgeTimer = move.seconds;
    this.rollPace = far / move.seconds;
    this.rollSecs = move.seconds;
    this.rollClip = clip;
    this.rollFor = 0;
    this.animationSystem.playMove('player', clip, move.seconds);
  }

  /** Jumping sideways or backwards is a cartwheel or a flip; sneaking (Shift), a flip forward (0x1005a6c0). */
  private tryAcrobatics(sneak: boolean): boolean {
    if (!this.originalControls()) return false;
    const clip = sneak ? 'flip_forward' : this.wantRight < 0 ? 'cartwheel_l' : this.wantRight > 0 ? 'cartwheel_r' : this.wantForward < 0 ? 'flip_back' : '';
    const move = clip ? this.moveData(clip) : null;
    if (!move?.path) return false;
    this.breakOff();
    // The clip's last pose, upright with her feet reaching down, stays until she touches the ground.
    this.animationSystem.playMove('player', clip, move.seconds, false, clip === 'flip_forward' ? undefined : LANDING_POSE_S);
    this.landingFrom = 0;
    // A cartwheel out of a run keeps going forward at 2048 wu/s (4 m/s).
    this.startCarry(clip, move, { air: true, camera: clip === 'flip_forward', ahead: this.wantRight !== 0 && !sneak && this.wantForward > 0 ? 4 : 0 });
    this.crouched = false;
    this.blocking = false;
    return true;
  }

  /** Down (C) held on the ground: she crouches, rolls the way she is steered, or waddles while sneaking (Shift). */
  private stepCrouch(dt: number, sneak: boolean): void {
    const down = this.input.isKeyDown('KeyC') && !this.dead && this.takeOff <= 0 && (this.grounded || this.dodgeTimer > 0);
    if (!this.crouched) {
      if (down && this.grounded && this.dodgeTimer <= 0 && (this.attackTimer <= 0 ? !this.travel : this.swinging) && !this.slideState && this.moveData('to_crouch') &&
          this.animationSystem.getClipDuration('player', 'crouch') !== null) {
        if (this.attackPlanted || this.attackTimer <= 0) this.breakOff();
        this.crouched = true;
        this.crouchFor = 0;
        this.animationSystem.playMove('player', 'to_crouch');
      }
      return;
    }
    this.crouchFor += dt;
    if (this.attackTimer > 0 && this.swinging && down && !this.travel && this.dodgeTimer <= 0 && (this.wantRight !== 0 || this.wantForward !== 0)) this.breakOff();
    if (this.dodgeTimer > 0 || this.travel || this.attackTimer > 0) return;
    // (under a low rock she stays down; what the original does there is not known)
    this.keptLow = !down && this.grounded && !this.dead && !this.roomAbove(CAPSULE_HEIGHT);
    if (this.keptLow) return;
    if (!down) {
      this.crouched = false;
      if (this.grounded && !this.dead && !this.blocking) this.animationSystem.playMove('player', 'to_crouch', undefined, true, 0);
      return;
    }
    if (this.wantRight !== 0 || (this.wantForward !== 0 && !sneak)) {
      const clip = this.wantRight > 0 ? 'tumble_r' : this.wantRight < 0 ? 'tumble_l' : this.wantForward > 0 ? 'dodge' : 'tumble_back';
      const move = this.moveData(clip);
      if (move) this.startRoll(clip, move);
    }
  }

  getBodyHeight(): number {
    return this.tall;
  }

  /** How far up from her feet it is free, at most `height`: over her middle and a little to each side. */
  private freeAbove(height: number): number {
    let free = height;
    for (const [x, z] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
      this._roomAt.set(this.feetPos.x + x, this.feetPos.y + 0.6, this.feetPos.z + z);
      this.collisionWorld.raycast(this._roomAt, UP, height - 0.6, this._above);
      if (this._above.hit) free = Math.min(free, 0.6 + this._above.distance);
    }
    return free;
  }

  private roomAbove(height: number): boolean {
    return this.freeAbove(height) >= height;
  }

  /** Her body follows her pose: down at once, up again only where there is room. */
  private stepBody(): void {
    let wanted = CAPSULE_HEIGHT;
    const roll = this.dodgeTimer > 0 ? ROLL_HEIGHTS[this.rollClip] : undefined;
    if (roll) {
      const at = Math.min(1, this.rollFor / Math.max(0.1, this.rollSecs)) * (roll.length - 1), k = Math.min(roll.length - 2, Math.floor(at));
      wanted = roll[k] + (roll[k + 1] - roll[k]) * (at - k);
    } else if (this.crouched) {
      wanted = CAPSULE_HEIGHT + (CROUCHED_HEIGHT - CAPSULE_HEIGHT) * Math.min(1, this.crouchFor / TO_CROUCH_S);
    }
    wanted = Math.max(LOWEST_HEIGHT, Math.min(CAPSULE_HEIGHT, wanted));
    if (wanted <= this.tall) {
      this.tall = wanted;
      return;
    }
    const free = this.freeAbove(wanted);
    this.tall = Math.max(this.tall, Math.min(wanted, free - 0.02));
    if (free >= wanted) {
      this.tall = wanted;
      return;
    }
    // Knocked or set upright under a low rock: she goes on crouched.
    if (!this.crouched && this.dodgeTimer <= 0 && this.grounded && !this.dead && !this.inWater && !this.travel) {
      this.crouched = true;
      this.keptLow = true;
      this.crouchFor = 1;
    }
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
    return this.grounded && this.takeOff <= 0 && this._moveInput.lengthSq() > 0.25;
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
    // The original goes by the keys: with a strafe key down, W or not, she swings to that side (0x1005d990). By her way over the ground W with A or D
    // counted as straight on, and every swing on the run was the same one (owner: "she attacks only to the left now while running??").
    // (a stick a little off straight ahead is not a strafe key)
    if (Math.abs(this.wantRight) > STRAFE_SHARE * Math.hypot(this.wantRight, this.wantForward)) return this.wantRight > 0 ? 'right' : 'left';
    return 'forward';
  }

  startAttack(seconds: number): void {
    if (this.attackTimer <= 0) {
      // A swing from standing is the full-body one: she stays planted through it, whatever key is pressed meanwhile
      // (she ran on during it). From a run or strafe she keeps going at walking pace (owner's testing).
      this.attackPlanted = Math.hypot(this.velocity.x, this.velocity.z) < PLANTED_SPEED;
    }
    this.swinging = true;
    this.attackTimer = Math.max(this.attackTimer, seconds);
  }

  /** The original ends a swing or the guard when she jumps, crouches or rolls (0x1005ec90 calls 0x1005f960). */
  private breakOff(): void {
    if (this.swinging && this.attackTimer > 0) {
      this.attackTimer = 0;
      this.travel = null;
      this.brokeOff = true;
      this.animationSystem.endSwing('player');
    }
    this.swinging = false;
    this.blocking = false;
    this.animationSystem.setGuarding('player', false);
  }

  /** Once true after a move ended her swing. */
  consumeBreakOff(): boolean {
    const broke = this.brokeOff;
    this.brokeOff = false;
    return broke;
  }

  /** Off the ground in a jump or a fall: no guard there (0x1005d990, state bits 0x210). */
  isInAir(): boolean {
    return this.takeOff > 0 || (!this.grounded && !this.slideState && (this.jumped || this.airTime > AIR_POSE_DELAY));
  }

  /** Nothing keeps her from a flinch: she stands or walks on her feet. */
  canFlinch(): boolean {
    return !this.dead && this.grounded && !this.inWater && this.dodgeTimer <= 0 && !this.travel && !this.climb && !this.slideState;
  }

  /** A heavy blow: she staggers along the clip's own way (struck from the side it turns her round). */
  reel(clip: string, seconds: number): void {
    this.dodgeTimer = 0;
    this.travel = null;
    this.blocking = false;
    this.swinging = false;
    this.attackPlanted = true;
    this.attackTimer = seconds;
    this.velocity.x = this.velocity.z = 0;
    this.carryAttack(clip);
  }

  private bodyGone = false;

  /** Nothing is left of her body (torn apart): unseen until she lives again. */
  hideBody(): void {
    this.bodyGone = true;
    this.avatarGroup.visible = false;
  }

  /** On her way to a thing she is about to take. */
  private goingTo: { x: number; z: number; for: number; stuck: number; air: number; done: (there: boolean | null) => void } | null = null;

  /**
   * She goes up to a thing before she takes it, 327.68 wu from it (0x1006c190 puts her there in one step; here she walks). False: near enough, or
   * she cannot now. `done`: true there, false something is in the way, null she thought better of it.
   */
  goUpTo(x: number, z: number, done: (there: boolean | null) => void): boolean {
    if (this.goingTo || this.dead || !this.grounded || this.takeOff > 0 || this.inWater || this.dodgeTimer > 0 || this.travel || this.attackTimer > 0 || this.climb || this.slideState || this.crouched) return false;
    if (this._moveInput.lengthSq() > 0 || Math.hypot(x - this.feetPos.x, z - this.feetPos.z) <= TAKE_FROM_M) return false;
    this.goingTo = { x, z, for: 0, stuck: 0, air: 0, done };
    return true;
  }

  /** One step of that walk; false when it is over. */
  private stepGoing(dt: number, pace: number): boolean {
    const g = this.goingTo;
    if (!g) return false;
    const end = (there: boolean | null): false => {
      this.goingTo = null;
      this.velocity.x = this.velocity.z = 0;
      g.done(there);
      return false;
    };
    const dx = g.x - this.feetPos.x, dz = g.z - this.feetPos.z, left = Math.hypot(dx, dz);
    if (left <= TAKE_FROM_M) return end(true);
    if (left > 4) return end(null); // a scene or a script has put her elsewhere
    g.for += dt;
    if (g.for > 0.25 && Math.hypot(this.feetPos.x - this.prevFeet.x, this.feetPos.z - this.prevFeet.z) < pace * dt * 0.3) g.stuck += dt;
    if (g.stuck > 0.15 || g.for > 2.5) return end(false);
    this.facingYaw += shortestAngleDiff(this.facingYaw, Math.atan2(-dx, -dz)) * Math.min(1, 14 * dt);
    const v = Math.min(pace, (left - TAKE_FROM_M) / dt + 0.05);
    this.velocity.x = (dx / left) * v;
    this.velocity.z = (dz / left) * v;
    this.wantedSpeed = pace;
    this.moveSide = 'fwd';
    this.prevFeet.copy(this.feetPos);
    return true;
  }
  private readonly prevFeet = new THREE.Vector3();
  /** Steps that would have ended beyond a wall (for checks). */
  heldBack = 0;
  private readonly freeFeet = new THREE.Vector3(1e9, 0, 0);
  private readonly stillFeet = new THREE.Vector3(1e9, 0, 0);
  /** Where she was put back to while she stood still: she rests there until she goes or something moves her. */
  private readonly restAt = new THREE.Vector3(1e9, 0, 0);
  private readonly liftedTo = new THREE.Vector3(1e9, 0, 0);

  /**
   * She takes something that lies `height` metres above her feet: her own pickup clip, kneeling for what lies low. Returns
   * after how many seconds her hand is there, 0 when she takes it at once (moving, in the water, no such clip).
   */
  reachFor(height: number): number {
    if (this.dead || !this.grounded || this.takeOff > 0 || this.inWater || this.dodgeTimer > 0 || this.travel || this.attackTimer > 0 || this.climb) return 0;
    const clip = height < REACH_LOW_M ? 'reach_low' : 'reach_mid';
    const seconds = this.animationSystem.getClipDuration('player', clip) ?? 0;
    if (seconds <= 0) return 0;
    this.blocking = false;
    this.velocity.x = this.velocity.z = 0;
    this.swinging = false;
    this.attackPlanted = true;
    this.attackTimer = seconds;
    this.animationSystem.playAction('player', 'hit', seconds, clip);
    return seconds * REACH_THERE;
  }

  setDead(dead: boolean): void {
    if (dead) this.eyeFov = null;
    if (dead && !this.dead) {
      // Nothing she had begun goes on: she falls where she stands.
      this.dodgeTimer = 0;
      this.attackTimer = 0;
      this.swinging = false;
      this.jumpBufferTimer = 0;
      this.climb = null;
      if (this.grounded) this.velocity.set(0, 0, 0);
    }
    this.dead = dead;
    if (!dead && this.bodyGone) {
      this.bodyGone = false;
      this.avatarGroup.visible = true;
    }
    if (dead) {
      this.blocking = false;
      this.travel = null;
      this.crouched = false;
      this.rung.clip = '';
      this.dodgeTimer = 0;
      this.climb = null;
      this.pendingFallImpactSpeed = 0;
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  getVelocity(): THREE.Vector3 {
    return this.velocity;
  }

  getGravity(): number {
    return this.levelGravity ?? this.balance.gravity.value;
  }

  // -- too steep to stand on (0x10062190, 0x1005b310) --
  private readonly slide = { x: 0, z: 0, n: new THREE.Vector3(0, 1, 0), steepFrom: null as THREE.Vector3 | null, far: 0 };
  private readonly _before = new THREE.Vector3();

  /** Her speed on the slope: pulled down it, held by friction 0.6; the keys only make her faster downhill. */
  private stepSlide(dt: number): void {
    const s = this.slide;
    const ny = s.n.y;
    const g = this.getGravity();
    const speed = Math.hypot(s.x, s.z);
    const downhill = -Math.sin(this.facingYaw) * s.n.x - Math.cos(this.facingYaw) * s.n.z > 0;
    const pushes = (this.wantForward > 0 && downhill) || (this.wantForward < 0 && !downhill);
    const rate = speed / ny > 60 ? -1 : speed / ny < 1.953 || pushes ? 2 : 1;
    s.x += (s.n.x * rate * ny - (speed > 1e-4 ? (s.x / speed) * ny * ny * 0.6 : 0)) * g * dt;
    s.z += (s.n.z * rate * ny - (speed > 1e-4 ? (s.z / speed) * ny * ny * 0.6 : 0)) * g * dt;
    // A jump off the slope only goes the way she slides; above 62 degrees there is none.
    if (this.jumpBufferTimer > 0 && ny >= 0.47 && !this.dead) {
      const now = Math.hypot(s.x, s.z) || 1;
      const flat = Math.hypot(s.n.x, s.n.z) || 1;
      const along = Math.max(0, (s.x * s.n.x + s.z * s.n.z) / (now * flat));
      this.velocity.set(s.x * along, this.balance.jumpVelocity.value, s.z * along);
      this.jumpBufferTimer = 0;
      this.slideState = false;
      this.jumped = true;
      this.flung = true;
      return;
    }
    this.velocity.set(s.x, Math.min(0, -(s.x * s.n.x + s.z * s.n.z) / ny), s.z);
    if (this.velocity.y === 0) this.velocity.y = -0.01;
  }

  /**
   * After a step: ground too steep to stand on stops her like a wall when she walks up to it, and lets her slide when she
   * comes onto it from above or out of the air. True while she slides.
   */
  private checkSlope(wasGrounded: boolean, dt: number): boolean {
    if (this.jumped && this.velocity.y > 0.5) {
      this.grounded = false; // rising past a slope is no landing
      return false;
    }
    if (!this.grounded && !this._capsuleResult.slideContact && !this.slideState) return false;
    const p = this.feetPos;
    const s = this.slide;
    const g = this.collisionWorld.footing(p.x, p.y, p.z, 0.3, 0.215 + 0.4);
    if (!g || !g.steep || p.y - g.y > 0.215 + CAPSULE_RADIUS * (1 / Math.max(0.3, g.normal.y) - 1)) return false;
    const flat = Math.hypot(g.normal.x, g.normal.z);
    if (wasGrounded && flat > 1e-3) {
      const ux = -g.normal.x / flat;
      const uz = -g.normal.z / flat;
      const up = (p.x - this._before.x) * ux + (p.z - this._before.z) * uz;
      if (up > 0) {
        // Uphill: along the foot of the slope at most.
        const x = p.x - ux * up;
        const z = p.z - uz * up;
        const at = this.collisionWorld.footing(x, this._before.y, z, 0.3, 0.6);
        const into = this.velocity.x * ux + this.velocity.z * uz;
        if (into > 0) {
          this.velocity.x -= ux * into;
          this.velocity.z -= uz * into;
        }
        if (at && !at.steep) p.set(x, at.y, z);
        else p.copy(this._before);
        const vy = this.velocity.y;
        this.collisionWorld.resolveCapsule(p, this.velocity, CAPSULE_RADIUS, this.tall, 0, true, this._capsuleResult);
        this.velocity.y = Math.min(0, vy);
        this.grounded = true;
        return false;
      }
    }
    if (!this.slideState) {
      // She keeps 0.7 of her speed.
      s.x = this.velocity.x * 0.7;
      s.z = this.velocity.z * 0.7;
      s.far = 0;
      s.steepFrom = null;
      this.breakOff();
      this.crouched = false;
      this.dodgeTimer = 0;
      if (this.travel) this.animationSystem.endMove('player');
      this.travel = null;
    } else {
      // A wall took some of it.
      const f = Math.hypot(this.velocity.x, this.velocity.z) / Math.max(0.01, Math.hypot(s.x, s.z));
      if (f < 0.98 && dt > 0) { s.x = this.velocity.x; s.z = this.velocity.z; }
    }
    s.n.copy(g.normal);
    // Only ever down to it: on a nearly upright face (a torch bracket under the cellar's vault) the height at which her round body rests is metres up, and
    // she stood 0.9 to 3.7 m higher in one step, above the gate and inside the wall (owner, 26 Dec 2026: "you can go through the wall in the celler").
    p.y = Math.min(p.y, g.y + (g.normal.y < 0.47 ? CAPSULE_RADIUS * (1 / g.normal.y - 1) : 0));
    if (g.normal.y < 0.47) s.steepFrom ??= p.clone();
    else this.endSteep();
    this.grounded = false;
    this.coyoteTimer = 0;
    return true;
  }

  private endSteep(): void {
    const s = this.slide;
    if (s.steepFrom) s.far += s.steepFrom.distanceToSquared(this.feetPos);
    s.steepFrom = null;
  }

  private held: THREE.Vector3 | null = null;
  private flung = false;

  /** A giant holds her at this place (null: it has let go). */
  hold(at: THREE.Vector3 | null): void {
    this.held = at ? (this.held ?? new THREE.Vector3()).copy(at) : null;
    this.velocity.set(0, 0, 0);
  }

  /** Thrown: she flies on this way until she touches something. */
  fling(velocity: THREE.Vector3): void {
    this.held = null;
    this.velocity.copy(velocity);
    this.grounded = false;
    this.dodgeTimer = 0;
    this.flung = true;
    this.feetPos.y += 0.05;
  }

  enter(transfer?: ModeTransferState): void {
    this.goingTo?.done(null);
    this.goingTo = null;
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
    this.endEyeView();
    if (outTransfer) {
      outTransfer.position.copy(this.feetPos);
      outTransfer.yaw = this.facingYaw;
    }
    this.avatarGroup.visible = false;
    this.rendererManager.setUnderwaterEffect(false);
  }

  fixedUpdate(dt: number): void {
    this.lookAndHold();
    this.updateHand(dt);
    // Turn rate of the last step (rad/s), smoothed over a few steps: picks the turn-on-the-spot clips.
    const turned = shortestAngleDiff(this.prevFacingYaw, this.facingYaw) / Math.max(1e-3, dt);
    this.turnRate += (turned - this.turnRate) * Math.min(1, TURN_EASE * dt);
    this.prevFeetPos.copy(this.feetPos);
    this.prevFacingYaw = this.facingYaw;
    this.followedLast = this.follows;
    this.paceYawLast = this.paceYaw;
    this.paceYaw = null;
    this.follows = false;
    this.yawLagBefore = this.yawLag;
    if (this.held && !this.dead) {
      this.feetPos.copy(this.held).y -= 0.9; // held round the middle
      this.velocity.set(0, 0, 0);
      this.grounded = false;
      this.climb = null;
      this.pendingFallImpactSpeed = 0;
      this.animationSystem.setLocomotion('player', 'fall', 0);
      return;
    }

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
    this.taps.step(dt, {
      forward: this.wantForward > 0, back: this.wantForward < 0, left: this.wantRight < 0, right: this.wantRight > 0,
      jump: this.input.isKeyDown('Space'), down: this.input.isKeyDown('KeyC'),
    });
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
    if (this.goingTo) this.goingTo.air = this.grounded ? 0 : this.goingTo.air + dt; // (down a small step she is in the air for a moment)
    if (this.goingTo && (this._moveInput.lengthSq() > 0 || this.dead || this.inWater || this.goingTo.air > 0.3 || this.takeOff > 0 || this.dodgeTimer > 0 || this.travel || this.attackTimer > 0 || this.blocking || this.slideState || this.climb || this.held)) {
      const g = this.goingTo;
      this.goingTo = null;
      g.done(null);
    }

    const headY = this.feetPos.y + HEAD_HEIGHT;
    this.lookForWater(headY);
    this.inWater = this._waterResult.inWater;
    this.submerged = this._waterResult.submerged;

    if (this.inWater && !this.wasInWater && !this.dead) {
      this.audioManager.play('splash');
      this.eventBus.emit('water:entered', { volumeId: this._waterResult.volumeId });
    }
    this.wasInWater = this.inWater;

    if (!this.dead) {
      if (this.submerged) {
        this.oxygen = Math.max(0, this.oxygen - dt);
      } else {
        this.oxygen = Math.min(this.maxOxygen, this.oxygen + dt * AIR_BACK * this.maxOxygen);
      }
    }

    if (this.inWater && this.feetPos.y + SWIM_ENTER_DEPTH < this._waterResult.surfaceY) {
      this.swimming = true;
      if (this.travel?.clip === 'out_of_water') { // she went under again
        this.travel = null;
        this.animationSystem.endMove('player');
      }
    } else if (this.swimming) {
      // On a bank too steep to stand on she keeps swimming. She was put on her feet there, thrown back by the slope and put there again, for good
      // (owner, 25 Dec 2026: "swimming over edges is broken").
      const p = this.feetPos;
      if (!this.inWater || (this.grounded && p.y + SWIM_EXIT_HEIGHT >= this._waterResult.surfaceY && this.collisionWorld.footing(p.x, p.y, p.z, 0.3, 0.6)?.steep !== true)) {
        this.swimming = false;
        // "Swim To Run" at 1.5 times its speed, unless she backs out (0x1007bab0).
        const out = this.moveData('out_of_water');
        if (out && this.grounded && !this.dead && this.wantForward >= 0) {
          const seconds = out.seconds / 1.5;
          this.animationSystem.playMove('player', 'out_of_water', seconds, false, 0);
          // The clip itself carries her ashore, as in the original (it switches her to the clip's own movement: 0x100792e0). At her running speed
          // the slow steps of the clip skated over the ground (owner, 25 Dec 2026: "going out of water has a weird animation").
          this.startCarry('out_of_water', { ...out, seconds }, {});
        }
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
    if (this.grounded || this.swimming) this.offLadder = false;
    if (!this.climb && !this.offLadder && !this.swimming && !this.dead && this.ladders.length > 0) {
      this.climb = findLadder(
        this.ladders, this.feetPos.x, this.feetPos.y, this.feetPos.z,
        this._moveInput.x, this._moveInput.z, !this.grounded && this.velocity.y < -1,
      );
      this.climbDownLatch = false;
      if (this.climb) {
        this.rung.clip = '';
        this.rung.from = -1; // just took hold
      }
      if (this.climb && this.grounded && this.climb.up > 0.8) {
        // Walking onto it from the ledge above: hang on the rung face and climb down.
        this.climb.side = -this.climb.side;
        this.climbDownLatch = wantForward > 0;
      }
    }
    if (this.climb && !this.dead) {
      this.crouched = false;
      this.dodgeTimer = 0;
      if (this.moveData('ladder_up_2') && this.moveData('climb')) this.stepRungs(dt, wantForward);
      else this.stepClimbing(dt, wantForward);
    } else if (this.swimming) {
      this.climb = null;
      this.stepSwimming(dt, inputLenSq > 1e-5);
    } else {
      this.climb = null;
      this.stepOnGround(dt, inputLenSq > 1e-5);
    }

    this.lookForWater(this.feetPos.y + HEAD_HEIGHT);
    this.inWater = this._waterResult.inWater;
    this.submerged = this._waterResult.submerged;

    // A real slide only: touching the edge of a roof or a rock for a few steps started and cut the sound again and again.
    const slips = this.slideState && !this.swimming && !this.climb && !this.dead && this.velocity.length() > SLIDE_HEARD_SPEED;
    this.slidFor = slips ? this.slidFor + dt : Math.max(0, Math.min(SLIDE_HEARD_S, this.slidFor) - dt);
    const slides = slips ? this.slidFor >= SLIDE_HEARD_S || this.stopSlideSound !== null : this.stopSlideSound !== null && this.slidFor > 0;
    if (slides !== (this.stopSlideSound !== null)) {
      this.stopSlideSound?.();
      this.stopSlideSound = slides && this.slideSound ? this.audioManager.playLoop(this.slideSound) : null;
    }


    // Feed locomotion state into AnimationSystem.
    if (!this.dead) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (this.swimming) {
        const swimNorm = this.balance.swimSpeed.value > 0
          ? Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) / this.balance.swimSpeed.value
          : 0;
        this.poseSwimming(swimNorm);
      } else if (this.climb) {
        if (this.moveData('ladder_up_2')) this.animationSystem.setLocomotion('player', this.rung.rest, 0);
        else this.animationSystem.setLocomotion('player', 'climb', this.climbRate);
      } else if (this.slideState && this.moveData('slide_fwd')) {
        // Too steep to stand on: down on her side, forward or backward (0x1005a830, kind 5).
        const ahead = -this.velocity.x * Math.sin(this.facingYaw) - this.velocity.z * Math.cos(this.facingYaw);
        this.animationSystem.setLocomotion('player', ahead >= 0 ? 'slide_fwd' : 'slide_back', 1);
      } else if (this.crouched) {
        // (turning on the spot she shifts her feet as well)
        const shifts = this.grounded && this.originalControls() && this.dodgeTimer <= 0 && this.turnsOnTheSpot(dt);
        this.animationSystem.setLocomotion('player', (horizSpeed > 0.1 && this.dodgeTimer <= 0) || shifts ? 'waddle' : 'crouch', this.wantForward);
      } else if (this.diving) {
        this.animationSystem.setLocomotion('player', 'dive', 1);
      } else if (this.pushing && this.grounded && horizSpeed > 0.05 && this.moveData('push')) {
        this.animationSystem.setLocomotion('player', 'push', 1);
      } else if (this.takeOff > 0 || (!this.grounded && (this.jumped || this.airTime > AIR_POSE_DELAY))) {
        // Jumping: "Jump" to its end, then the in-air loop; out of a run or off a ledge the loop at once.
        const jumping = this.takeOff > 0 || this.jumped;
        if (jumping && this.jumpClipFor > 0) this.animationSystem.setLocomotion('player', 'jump', 0, 0);
        else this.animationSystem.setLocomotion('player', 'fall', 0, !jumping ? undefined : this.jumpClipFor < 0 ? RUN_TO_AIR_BLEND : JUMP_TO_AIR_BLEND);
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
          this.showGait(state, 1, dt);
        } else {
          // The pace she wants, not the speed of the moment: gaining speed or stopping showed three frames of walk.
          this.slowFor = isRunning ? 0 : this.slowFor + dt;
          if (this.wantedSpeed > 0) this.runPose = this.wantedSpeed > this.balance.walkSpeed.value * 1.15;
          this.showGait(this.runPose && this.slowFor < 0.2 ? 'run' : 'walk', speedNorm, dt);
        }
      } else if (this.grounded && this.originalControls() && this.turnsOnTheSpot(dt)) {
        // Standing and turning with the mouse: her turn-on-the-spot clips (yaw grows to her left).
        this.showGait(this.turnPose > 0 ? 'turn_l' : 'turn_r', 1, dt);
      } else {
        this.showGait('idle', 0, dt);
      }
      this.gaitFresh = this.gaitShown;
      this.gaitShown = false;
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
    if (this.turnPose !== 0 && (this.turnPoseFor < TURN_CLIP_HOLD || (rate > TURN_CLIP_RATE && Math.sign(this.turnRate) === this.turnPose))) {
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
  /** Her two ankles, their height in the rest pose, and whether each has left the ground since its last step. */
  private feet: { joint: THREE.Object3D; rest: number; up: boolean }[] = [];
  private lastStep = '';
  private readonly _stepHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _down = new THREE.Vector3(0, -1, 0);
  private readonly _stepFrom = new THREE.Vector3();
  private readonly _footPos = new THREE.Vector3();

  setFootstepSounds(table: Record<string, string[]>): void {
    this.footstepSounds = table;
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
    this.audioManager.playFile(pick);
    this.onStep?.(pick, this.feetPos);
  }

  /** Creatures can hear her steps. */
  onStep: ((file: string, at: THREE.Vector3) => void) | null = null;

  /** Keyboard and mouse play with the original's controls (Drakan.cfg: Move Forward / Move Backward / Strafe Left /
   * Strafe Right, the mouse turns her); touch keeps the stick, which steers her the way it points. */
  private originalControls(): boolean {
    return !this.input.isTouchMode();
  }

  /**
   * The original's on-foot movement, from Rynn's class: she faces where the mouse turns her; W / S move her forward
   * (Run / Walk Speed) or backward ("Walk Back Speed"), A / D strafe. "Throttle Accel" and "Side Accel" play no part
   * on the ground: the first counts in the air only, the second is never read.
   */
  private stepOriginalControls(dt: number, targetSpeed: number, attacking: boolean): void {
    const b = this.balance;
    if (!(attacking && this.attackPlanted) && !this.dead) this.followMouse(dt); // (the dead do not turn with the mouse)
    const yaw = this.facingYaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    // Her clips carry her, so her pace turns with her (0x10069500): what she had is measured along where she faced in the last step. (Kept in the
    // world's directions it ran on the old way after a turn at a run and died down over seconds: owner, "tokio drift".)
    const was = this.paceYawLast ?? yaw, wx = -Math.sin(was), wz = -Math.cos(was);
    let vf = this.velocity.x * wx + this.velocity.z * wz;
    let vs = this.velocity.x * -wz + this.velocity.z * wx;
    this.paceYaw = yaw;
    // Sideways and backwards she moves as far as her clips carry her (0x10069500). With forward held as well she keeps the
    // sidestep clip and goes at an even diagonal: forward 1448.15 wu/s, sideways the clip's travel less 599.85 wu/s.
    const f = this.wantForward;
    const r = this.wantRight;
    const runs = targetSpeed > b.walkSpeed.value * 1.15;
    const back = b.walkBackSpeed?.value ?? 1.08;
    const ahead = f > 0 ? (r !== 0 && runs ? DIAGONAL_AHEAD : targetSpeed) : r === 0 && runs ? RUN_BACK_TRAVEL : back;
    const side = runs ? RUN_STRAFE_TRAVEL - (f > 0 ? DIAGONAL_SIDE_LESS : 0) : f > 0 ? 0 : WALK_STRAFE_TRAVEL;
    const tf = targetSpeed <= 0 ? 0 : ahead * f;
    const ts = targetSpeed <= 0 ? 0 : side * r;
    // Her clips carry her, so a change of speed takes as long as one clip needs to blend into the next, starting and stopping (0x10069500).
    // The same out of a fall or a roll: what is left of it is gone within that blend (at the rate from before, she slid on sideways for a second after landing).
    if (this.paceYawLast === null || tf !== this.paceTo.f || ts !== this.paceTo.s) this.paceTo = { f: tf, s: ts, df: Math.abs(tf - vf) / CLIP_BLEND, ds: Math.abs(ts - vs) / CLIP_BLEND };
    const approach = (v: number, t: number, rate: number): number => (v < t ? Math.min(t, v + rate * dt) : Math.max(t, v - rate * dt));
    vf = approach(vf, tf, Math.max(this.paceTo.df, Math.abs(tf) / CLIP_BLEND, 2));
    vs = approach(vs, ts, Math.max(this.paceTo.ds, Math.abs(ts) / CLIP_BLEND, 2));
    this.velocity.x = fx * vf + rx * vs;
    this.velocity.z = fz * vf + rz * vs;
    this.wantedSpeed = Math.hypot(tf, ts);
    const sidestep = ts !== 0 ? ts : Math.abs(vs) > Math.abs(vf) ? vs : 0;
    this.moveSide = sidestep !== 0 ? (sidestep > 0 ? 'right' : 'left') : vf < -0.05 ? 'back' : 'fwd';
  }

  /**
   * She faces where the mouse points. After a planted swing, a roll or a turn of her own she comes round to it in a moment (she was put there in one
   * picture). `yawLag` is what is left of that way.
   */
  private followMouse(dt: number): void {
    if (this.followedLast) this.yawLag = Math.abs(this.yawLag) < 0.005 ? 0 : this.yawLag - Math.sign(this.yawLag) * Math.min(YAW_MOST * dt, Math.abs(this.yawLag) * (1 - Math.exp(-YAW_CATCH_UP * dt)));
    else this.yawLagBefore = this.yawLag = shortestAngleDiff(this.cameraYaw, this.facingYaw);
    this.facingYaw = this.cameraYaw + this.yawLag;
    this.follows = true;
  }

  private leaveGround(speed: number): void {
    this.takeOff = 0;
    this.velocity.y = speed;
    this.feetPos.y += TAKE_OFF_LIFT;
    this.coyoteTimer = this.jumpBufferTimer = 0; // (Space hammered launched her a second time in the air)
    this.grounded = false;
    this.jumped = true;
  }

  /** From the crouch of a jump until she lands (0x10069500, 0x1005b310). */
  private steerInAir(dt: number): void {
    const turn = this.airYaw === null ? 0 : shortestAngleDiff(this.airYaw, this.cameraYaw) * AIR_TURN;
    this.airYaw = this.cameraYaw;
    const from = this.facingYaw;
    let ahead = -this.velocity.x * Math.sin(from) - this.velocity.z * Math.cos(from);
    const side = this.velocity.x * Math.cos(from) - this.velocity.z * Math.sin(from);
    ahead += ((this.wantForward > 0 && !this.dead ? this.airPace : 0) - ahead) * Math.min(1, AIR_THROTTLE * dt);
    if (!this.dead) this.facingYaw += turn;
    const s = Math.sin(this.facingYaw), c = Math.cos(this.facingYaw);
    this.velocity.x = -s * ahead + c * side;
    this.velocity.z = -c * ahead - s * side;
    this.wantedSpeed = Math.abs(ahead);
  }

  private paceTo = { f: 0, s: 0, df: 0, ds: 0 };
  /** Where she faced when her pace was set in this step and in the last one; null: something else moved her. */
  private paceYaw: number | null = null;
  private paceYawLast: number | null = null;
  private yawLag = 0;
  private yawLagBefore = 0;
  private follows = false;
  private followedLast = false;

  /**
   * Which leg clip shows. Tapping keys asked for another one every few pictures, and each began at its first picture: her legs never got going (owner:
   * "spamming WA breaks animation"). One that has just begun stays for GAIT_HOLD, and she only stands still once she has not moved for STAND_AFTER.
   */
  private showGait(state: Gait, pace: number, dt: number): void {
    this.gaitFor += dt;
    this.standsFor = state === 'idle' ? this.standsFor + dt : 0;
    const moves = this.gait !== 'idle' && this.gait !== 'turn_l' && this.gait !== 'turn_r';
    const keeps = this.gaitFresh && moves && state !== this.gait && (state === 'idle' ? this.standsFor < STAND_AFTER && this.gaitFor < 1 : this.gaitFor < GAIT_HOLD);
    if (!keeps && state !== this.gait) {
      this.gait = state;
      this.gaitFor = 0;
    }
    this.gaitFresh = true;
    this.gaitShown = true;
    this.animationSystem.setLocomotion('player', this.gait, pace);
  }

  private gait: Gait = 'idle';
  private gaitFor = 0;
  private standsFor = 0;
  /** The gait was shown in the last step too (no jump, slide or swim between). */
  private gaitFresh = false;
  private gaitShown = false;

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

    this.stepCrouch(dt, walkHeld);
    // Straight to a side or back she rolls that way without turning (Rynn's own roll clips).
    const sideRoll = !this.originalControls() || (this.wantRight !== 0 && this.wantForward !== 0) ? null
      : this.wantRight > 0 ? 'tumble_r' : this.wantRight < 0 ? 'tumble_l' : this.wantForward < 0 ? 'tumble_back' : null;
    const sideMove = sideRoll ? this.moveData(sideRoll) : null;
    if (dodgePressed && sideRoll && sideMove && this.dodgeTimer <= 0 && !this.travel && this.dodgeCooldownTimer <= 0 && this.grounded && this.takeOff <= 0) {
      this.dodgeCooldownTimer = Math.max(dodgeCooldown, sideMove.seconds);
      this.blocking = false;
      this.animationSystem.setGuarding('player', false);
      this.startRoll(sideRoll, sideMove);
    } else if (dodgePressed && this.dodgeTimer <= 0 && !this.travel && this.dodgeCooldownTimer <= 0 && this.grounded && this.takeOff <= 0) {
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
      this.rollPace = dodgeSpeed;
      this.rollSecs = rollTime;
      this.rollClip = 'dodge';
      this.rollFor = 0;
      this.animationSystem.playAction('player', 'dodge', rollTime);
    }

    if (this.slideState) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      this.stepSlide(dt);
    } else if (this.travel) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      this.stepCarry(dt);
    } else if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      this.rollFor += dt;
      this.velocity.x = this.dodgeDir.x * this.rollPace;
      this.velocity.z = this.dodgeDir.z * this.rollPace;
      this.locomotionState = 'dodge';
    } else {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const attacking = this.attackTimer > 0;
      // Blocking holds the guard pose, which has no steps in it: she turns but does not walk (she slid on the ground).
      const targetSpeed = attacking
        ? this.attackPlanted
          ? 0
          : shiftHeld // a swing on the run is the arms' alone: her legs go on as before (owner: "running and attacking causes slow walking")
            ? runSpeed
            : walkSpeed
        : this.blocking
          ? 0
          : shiftHeld
            ? runSpeed
            : walkSpeed;
      this.wantedSpeed = hasMoveInput ? targetSpeed : 0;
      if (this.goingTo && this.stepGoing(dt, walkSpeed)) {
        // (she walks up to what she is about to take)
      } else if (this.crouched && this.grounded) {
        // Still, or waddling at the clip's own pace while sneaking (Shift + forward or back, 0x100603b0).
        const pace = (walkHeld || this.keptLow) && !attacking && !this.blocking && this.crouchFor > 0.25 ? this.wantForward * Math.abs(this.balance.moves?.waddle?.z ?? 0.5) : 0;
        if (!attacking && !this.dead) this.followMouse(dt);
        this.velocity.x = -Math.sin(this.facingYaw) * pace;
        this.velocity.z = -Math.cos(this.facingYaw) * pace;
        this.wantedSpeed = Math.abs(pace);
      } else if (this.originalControls() && (this.takeOff > 0 || (!this.grounded && !this.flung))) {
        // (0x10069500: off the ground is off the ground, jumped or walked over an edge)
        this.steerInAir(dt);
      } else if (this.originalControls() && this.grounded) {
        this.stepOriginalControls(dt, targetSpeed, attacking);
      } else {
        const targetVx = hasMoveInput ? this._moveInput.x * targetSpeed : 0;
        const targetVz = hasMoveInput ? this._moveInput.z * targetSpeed : 0;
        if (this.grounded) this.flung = false;
        const accel = this.grounded ? 18.0 : this.flung ? 0 : 7.0;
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

    // Out of a swing or the guard too: back + jump while blocking is the flip backward. A stagger or picking up holds her.
    const mayJump = this.takeOff <= 0 && this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.dodgeTimer <= 0 && (this.attackTimer <= 0 ? !this.travel : this.swinging)
      && (this.tall >= CAPSULE_HEIGHT || this.roomAbove(CAPSULE_HEIGHT)); // (not from under a low rock)
    if (mayJump && this.tryAcrobatics(walkHeld)) {
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.grounded = false;
    }
    if (mayJump && this.jumpBufferTimer > 0) {
      // A swing with the arms only goes on in the air; a planted one ends.
      if (this.attackPlanted || this.attackTimer <= 0) this.breakOff();
      this.crouched = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      const ahead = -this.velocity.x * Math.sin(this.facingYaw) - this.velocity.z * Math.cos(this.facingYaw);
      this.airPace = (shiftHeld ? runSpeed : walkSpeed) * AIR_PACE;
      this.airYaw = this.cameraYaw;
      if (this.originalControls()) { // every jump begins without her sideways speed
        this.velocity.x = -Math.sin(this.facingYaw) * ahead;
        this.velocity.z = -Math.cos(this.facingYaw) * ahead;
      }
      const clip = this.animationSystem.getClipDuration('player', 'jump');
      if (this.grounded && ahead <= RUNNING_JUMP_FROM && clip) {
        this.takeOff = TAKE_OFF_DELAY;
        this.jumpClipFor = clip;
      } else {
        this.jumpClipFor = -1;
        this.leaveGround(jumpVelocity);
      }
    } else if (this.takeOff > 0) {
      this.takeOff -= dt;
      if (this.dead || this.travel || this.dodgeTimer > 0 || this.slideState || this.inWater) this.takeOff = 0;
      else if (this.takeOff <= 1e-6) this.leaveGround(jumpVelocity);
    }
    if (this.jumpClipFor > 0) this.jumpClipFor = Math.max(0, this.jumpClipFor - dt);

    const flying = this.travel?.air === true && this.travel.t > 0;
    if (!flying && !this.slideState && (this.takeOff <= 0 || this.grounded)) this.velocity.y -= gravity * dt; // (nothing pulls her down while she crouches to jump)

    const wasGrounded = this.grounded;
    const wasTouching = wasGrounded || this.slideState;
    const stairGrounded = !flying && (wasGrounded || (!this.jumped && this.coyoteTimer > 0 && this.velocity.y <= 0.1));
    const fallSpeed = -this.velocity.y;
    // The original rates a landing by her whole speed, not only its downward part (dragon.rfl 0x1005cfd8).
    const impactSpeed = this.velocity.length();
    this._before.copy(this.feetPos);
    this.feetPos.addScaledVector(this.velocity, dt);
    this.stepBody();
    this.giveWay();
    const resting = wasGrounded && !flying && Math.hypot(this.velocity.x, this.velocity.z) < 0.05 && Math.hypot(this.feetPos.x - this._before.x, this.feetPos.z - this._before.z) < 0.002;
    this.collisionWorld.resolveCapsule(
      this.feetPos,
      this.velocity,
      CAPSULE_RADIUS,
      this.tall,
      MAX_STEP_HEIGHT,
      stairGrounded || this.slideState,
      this._capsuleResult,
    );
    this.grounded = this._capsuleResult.grounded;
    const steep = !flying && this.checkSlope(wasGrounded, dt);
    // Put back between two rocks she was pushed out bit by bit and put back again, for ever (Grotto 476, 73, 286: a metre a step). Standing still there, she stays.
    if (resting && !steep && this.grounded && this.restAt.distanceToSquared(this._before) < 1e-6 && this.restAt.distanceToSquared(this.feetPos) < 0.01) this.feetPos.copy(this.restAt);
    else if (resting && !steep && this.grounded && this.feetPos.y > this._before.y + 0.001) {
      // On some edges she sinks 3 mm a step and is lifted 2 cm again: lifted twice to the very same place (a lift never does that), she rests there.
      if (this.liftedTo.distanceToSquared(this.feetPos) < 1e-6) this.restAt.copy(this.feetPos);
      this.liftedTo.copy(this.feetPos);
    }
    const face = this.collisionWorld.passed(this._before, this.feetPos, CAPSULE_RADIUS, this.tall);
    if (!face) {
      if (this.collisionWorld.standsFree(this.feetPos, CAPSULE_RADIUS, this.tall)) this.freeFeet.copy(this.feetPos);
      if (this.collisionWorld.standsFree(this.feetPos, CAPSULE_RADIUS, this.tall, 0.004)) this.stillFeet.copy(this.feetPos);
    } else if (this.stillFeet.distanceToSquared(this._before) < 1 && this.collisionWorld.standsFree(this.stillFeet, CAPSULE_RADIUS, this.tall, 0.004)) {
      // First to where nothing pushed her at all: put back into a wedge that pushes her 2 cm a step she went round in it for ever (Wartok Canyons 438, 58, 261).
      this.heldBack += 1;
      this.velocity.addScaledVector(face, -Math.min(0, this.velocity.dot(face)));
      this.feetPos.copy(this.stillFeet);
      if (resting) this.restAt.copy(this.feetPos);
    } else if (this.freeFeet.distanceToSquared(this._before) < 1 && this.collisionWorld.standsFree(this.freeFeet, CAPSULE_RADIUS, this.tall)) {
      // No step ends beyond a face of the world: she is back where her body last stood free, and what drove her against the face is gone. (Without such a
      // place, set down inside a thing or shut in by a door, she gets out as before.)
      this.heldBack += 1;
      const into = this.velocity.dot(face);
      if (into < 0) this.velocity.addScaledVector(face, -into);
      this.feetPos.copy(this.freeFeet);
      if (resting) this.restAt.copy(this.feetPos);
    }
    if (this.travel?.air) {
      // Touching ground ends a cartwheel or flip, but not in its first 0.3 s (0x10060fc0).
      if (this.grounded && this.travel.t > 0.3 && this.velocity.y <= 0.01) {
        if (this.travel.camera && this.travel.t > 1) {
          this.travel.air = false; // the forward flip counts as turned round after 1 s (0x10061510): it ends on the ground
        } else {
          if (this.travel.camera) {
            const turned = this.travel.move.turn * (this.travel.t / this.travel.move.seconds);
            this.facingYaw -= turned;
            this.cameraYaw -= turned;
          }
          this.travel = null;
          this.animationSystem.endMove('player');
        }
      } else if (this.grounded) {
        this.grounded = false;
      }
    }
    // Original (dragon.rfl, Rynn's contact handler 0x1005ce40): touching ground from the air is a landing, rated by
    // her speed, once she has been in the air over 0.1 s; a surface too steep to stand on (normal y < 0.47) keeps
    // her in the ground state and she slides; reaching walkable ground from a slide is no landing. So a slope she
    // slides down does not hurt her (the way down to Arokh's lair).
    const sliding = steep;
    if (this.slideState && !steep) {
      // The original (0x1005ce40): over 8 m down a slope steeper than 62 degrees are deadly once she is off it.
      this.endSteep();
      if (this.slide.far >= 64 && this.grounded && !this.inWater) this.pendingFallImpactSpeed = (this.balance.fallDeathSpeed?.value ?? 20) * 1.05;
    }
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
    if (this.landingFrom > 0) {
      this.landingFrom = this.grounded || sliding || this.dead ? 0 : this.landingFrom - dt;
      if (this.landingFrom <= 0) this.animationSystem.endMove('player');
    }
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
        if ((this.jumped || this.airTime > AIR_POSE_DELAY) && fallSpeed > 2) {
          // The original (0x1005ce40): running on, "Landing Run"; strafing, none; else "Landing" over 3000 wu/s
          // (5.9 m/s) down, "Landing Small" below that.
          const running = this.wantForward > 0 && this.wantRight === 0;
          if (running && this.originalControls() && this.moveData('land_moving')) {
            this.animationSystem.playMove('player', 'land_moving', undefined, false, 0);
          } else if (!this.isMovingOnGround()) {
            const clip = fallSpeed <= 5.86 && this.moveData('land_small') ? 'land_small' : 'land';
            this.animationSystem.playAction('player', 'land', this.animationSystem.getClipDuration('player', clip) ?? 0.3, clip);
          }
        }
      }
      this.airTime = 0;
      this.jumped = false;
      this.diving = false;
      this.topOfFall = this.feetPos.y;
    } else {
      this.airTime += dt;
      this.topOfFall = this.velocity.y > 0 ? Math.max(this.topOfFall, this.feetPos.y) : this.topOfFall;
      if (this.crouched && this.dodgeTimer <= 0 && this.airTime > AIR_POSE_DELAY) this.crouched = false;
      if (!this.diving) this.tryDive();
      const deathSpeed = this.balance.fallDeathSpeed?.value ?? Infinity;
      if (this.inWater) this.fatalFall = false; // water breaks every fall: the mark stayed on her and killed her at the next step on land
      if (!this.fatalFall && !this.dead && !this.inWater && !this.slideState && impactSpeedNow(this.velocity) >= deathSpeed) {
        this.fatalFall = true;
        this.onFatalFall?.('start');
      }
      // Beyond the edge of some places (Mines, Alwarren) there is no floor at all: that fall ends too.
      if (this.fatalFall && !this.dead && this.topOfFall - this.feetPos.y > BOTTOMLESS_AFTER && !this.floorBelow()) {
        this.fatalFall = false;
        this.pendingFallImpactSpeed = deathSpeed * 1.05;
        this.onFatalFall?.('impact');
      }
    }

    if (this.dodgeTimer <= 0) {
      this.locomotionState = this.grounded ? 'ground' : 'air';
    }
  }

  private floorBelow(): boolean {
    this._currentProbe.copy(this.feetPos);
    this.collisionWorld.raycast(this._currentProbe, DOWN, 2000, this._stepHit);
    return this._stepHit.hit || this.worldManager.waterSurfaceAt(this.feetPos.x, this.feetPos.z, this.feetPos.y) > -Infinity; // open sea has no bed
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
    this.takeOff = 0;
    this.pendingFallImpactSpeed = 0;
    this.coyoteTimer = 0;
    this.facingYaw = Math.atan2(nx, nz); // facing the rungs

    if (this.input.wasKeyPressed('Space')) {
      this.letGoOfLadder(nx, nz);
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

  /**
   * The original's ladder (0x100779c0, 0x100787a0): she steps rung by rung (0.305 m), left and right in turn, at 2.5
   * times the clips' speed, and rests with the matching hand up; getting on and off has clips of its own.
   */
  private stepRungs(dt: number, wantForward: number): void {
    const c = this.climb as LadderContact;
    const { bottom, normal, height } = c.ladder;
    const RUNG = 0.3047, FOOT = 0.23;
    const nx = normal[0] * c.side, nz = normal[2] * c.side;
    const wallYaw = Math.atan2(nx, nz);
    const moves = this.balance.moves ?? {};
    const r = this.rung;
    this.grounded = false;
    this.airTime = 0;
    this.jumped = false;
    this.takeOff = 0;
    this.pendingFallImpactSpeed = 0;
    this.coyoteTimer = 0;
    this.topOfFall = this.feetPos.y;
    if (this.climbDownLatch && wantForward <= 0) this.climbDownLatch = false;
    const rate = this.climbDownLatch ? -wantForward : wantForward;
    const hangX = bottom[0] + nx * LADDER_HANG_DISTANCE, hangZ = bottom[2] + nz * LADDER_HANG_DISTANCE;
    const settle = (): void => {
      c.up = Math.max(FOOT, FOOT + Math.round((c.up - FOOT) / RUNG) * RUNG);
      this.feetPos.set(hangX, bottom[1] + c.up, hangZ);
      this.facingYaw = wallYaw;
    };
    /** Getting on or off: the clip's own way, led to the exact place. */
    const go = (clip: string, x: number, y: number, z: number, endYaw: number, done: () => void): void => {
      const move = moves[clip];
      const yaw = endYaw - (clip === 'ladder_on_t' ? move.turn : 0);
      wayAt(move, move.seconds, this._way1);
      const wx = this._way1.x * Math.cos(yaw) + this._way1.z * Math.sin(yaw), wz = -this._way1.x * Math.sin(yaw) + this._way1.z * Math.cos(yaw);
      this.facingYaw = yaw;
      this.startCarry(clip, move, { yaw, camera: clip === 'ladder_on_t', done,
        fix: new THREE.Vector3(x - this.feetPos.x - wx, y - this.feetPos.y - this._way1.y, z - this.feetPos.z - wz) });
      this.animationSystem.playMove('player', clip, move.seconds);
      r.clip = clip;
    };

    if (this.travel && r.clip && this.travel.clip === r.clip) {
      const way = this.travel;
      const done = way.done;
      way.done = null; // called here, after the last bit of the way
      this.stepCarry(dt);
      way.done = done;
      this.feetPos.addScaledVector(this.velocity, dt);
      this.velocity.set(0, 0, 0);
      if (!this.travel) done?.();
      return;
    }
    this.velocity.set(0, 0, 0);
    if (r.clip === '' && r.from < 0) {
      // Just took hold: from the ledge above, from the ground, or in the middle of a jump.
      r.from = 0;
      r.rest = 'ladder_rest_ul';
      this.travel = null;
      if (this.climbDownLatch && moves.ladder_on_t) {
        const up = FOOT + Math.max(0, Math.round((c.up - 0.709 - FOOT) / RUNG)) * RUNG;
        go('ladder_on_t', hangX, bottom[1] + up, hangZ, wallYaw, () => { c.up = up; r.clip = ''; settle(); });
        return;
      }
      if (c.up < 0.3 && moves.ladder_on_b) {
        go('ladder_on_b', hangX, bottom[1] + FOOT, hangZ, wallYaw, () => { c.up = FOOT; r.clip = ''; settle(); });
        return;
      }
      settle();
    }
    if (this.input.wasKeyPressed('Space')) {
      this.letGoOfLadder(nx, nz);
      this.animationSystem.endMove('player');
      this.leaveLadder();
      return;
    }
    if (r.clip) {
      const seconds = moves[r.clip].seconds / 2.5;
      r.t = Math.min(seconds, r.t + dt);
      const up = r.clip === 'climb' || r.clip === 'ladder_up_2' ? 1 : -1;
      c.up = r.from + (up * RUNG * r.t) / seconds;
      this.feetPos.set(hangX, bottom[1] + c.up, hangZ);
      if (r.t < seconds) return;
      r.rest = r.clip === 'climb' ? 'ladder_rest_ur' : r.clip === 'ladder_down_1' ? 'ladder_rest_dr' : 'ladder_rest_ul';
      r.clip = '';
      settle();
    }
    if (rate > 0.3) {
      const feetY = bottom[1] + c.up;
      this._ladderProbe.set(bottom[0] - nx * 0.6, feetY + 1.5, bottom[2] - nz * 0.6);
      this.collisionWorld.raycast(this._ladderProbe, DOWN, 1.8, this._ladderHit);
      const floorY = this._ladderProbe.y - this._ladderHit.distance;
      // Her middle (1.04 m above her feet here) is less than 700 wu under the strip's top edge (0x10078fc0).
      if (c.up > height - 2.4 && this._ladderHit.hit && this._ladderHit.normal.y > 0.7 && moves.ladder_off_t) {
        go('ladder_off_t', this._ladderProbe.x, floorY + 0.03, this._ladderProbe.z, wallYaw, () => this.leaveLadder());
        return;
      }
      if (c.up >= height) {
        this.feetPos.set(this._ladderProbe.x, feetY, this._ladderProbe.z);
        this.leaveLadder();
        return;
      }
    } else if (rate < -0.3 && c.up < FOOT + RUNG * 0.5) {
      go('ladder_off_b', hangX, bottom[1] + 0.02, hangZ, wallYaw, () => this.leaveLadder());
      return;
    }
    if (Math.abs(rate) <= 0.3) return;
    const right = r.rest !== 'ladder_rest_ul'; // her right hand is up
    r.clip = rate > 0 ? (right ? 'ladder_up_2' : 'climb') : right ? 'ladder_down_2' : 'ladder_down_1';
    r.t = 0;
    r.from = c.up;
    this.animationSystem.playMove('player', r.clip, moves[r.clip].seconds / 2.5);
  }

  /** Jump on a ladder (0x10078a14): she lets go, 100 wu off the rungs, and drops with 307 wu/s away from it; no push upwards. */
  private letGoOfLadder(nx: number, nz: number): void {
    this.feetPos.x += nx * (100 / 512);
    this.feetPos.z += nz * (100 / 512);
    this.velocity.set(nx * (307.2 / 512), 0, nz * (307.2 / 512));
    this.offLadder = true;
  }
  /** She has let go: no ladder catches her again before she stands somewhere. */
  private offLadder = false;

  private leaveLadder(): void {
    this.climb = null;
    this.climbDownLatch = false;
    this.rung.clip = '';
    this.rung.from = -1;
    this.travel = null;
  }

  /**
   * Falling towards deep water, she dives (0x1005b310): once she has dropped 4 m or falls as fast as falls begin to
   * hurt, and the water is still more than 4 m below her with nothing in between. Only the look: she falls as before.
   */
  private tryDive(): void {
    // Only out of a jump (owner, 25 Dec 2026): walking or sliding off an edge she just falls in.
    if (!this.jumped || this.dead || this.travel || this.velocity.y > -1.95 || !this.moveData('to_dive')) return;
    const fast = -this.velocity.y > (this.balance.fallDamageSpeed?.value ?? 12.4);
    if (!fast && this.topOfFall - this.feetPos.y < 4) return;
    const surface = this.worldManager.waterSurfaceAt(this.feetPos.x, this.feetPos.z, this.feetPos.y);
    if (surface === -Infinity || this.feetPos.y - surface < 4) return;
    this._ladderProbe.set(this.feetPos.x, this.feetPos.y + 0.5, this.feetPos.z);
    this.collisionWorld.raycast(this._ladderProbe, DOWN, this.feetPos.y + 0.5 - surface, this._ladderHit);
    if (this._ladderHit.hit) return;
    this.diving = true;
    this.fatalFall = false;
    this.animationSystem.playMove('player', 'to_dive');
  }

  /** Swimming, treading water, resting under water, and on her back when she swims backwards at the surface. */
  private poseSwimming(swimNorm: number): void {
    const has = (clip: string): boolean => this.animationSystem.getClipDuration('player', clip) !== null;
    const moving = this.wantForward !== 0 || this.wantRight !== 0 || this.velocity.y > 1 || this.velocity.y < -1;
    let pose: typeof this.swimPose = 'swim';
    if (this.backstroking() && has('backstroke')) pose = 'backstroke';
    else if (!moving && this.submerged && has('uw_rest')) pose = 'uw_rest';
    else if (!moving && has('tread')) pose = 'tread';
    const was = this.swimPose;
    if (pose !== was) {
      this.swimPose = pose;
      if (pose === 'backstroke' && was !== 'uw_rest') this.animationSystem.playMove('player', 'to_backstroke');
      else if (was === 'backstroke' && pose === 'swim') this.animationSystem.playMove('player', 'from_backstroke');
      else if (was === 'uw_rest' && pose === 'tread') this.animationSystem.playMove('player', 'uw_to_top');
    }
    this.animationSystem.setLocomotion('player', pose, swimNorm);
  }

  /** Ground she could step onto within reach ahead: at most half a metre over the water. */
  private bankAhead(surfaceY: number): boolean {
    this._ladderProbe.set(this.feetPos.x - Math.sin(this.facingYaw) * 0.8, surfaceY + 1.2, this.feetPos.z - Math.cos(this.facingYaw) * 0.8);
    this.collisionWorld.raycast(this._ladderProbe, DOWN, 2, this._ladderHit);
    return this._ladderHit.hit && this._ladderHit.point.y > surfaceY - 0.8 && this._ladderHit.point.y < surfaceY + 0.55;
  }

  private backstroking(): boolean {
    return this.originalControls() && !this.submerged && this.wantForward < 0 && this.wantRight === 0 && this.moveData('backstroke') !== null;
  }

  private readonly _swimAim = new THREE.Vector3();
  /**
   * The water she is in. Its outline often ends a hand's width before the bank or under an overhang: a swimmer there fell through the air beside the
   * water and was back in it a moment later, again and again (found 26 Dec 2026). While she swims, the water she was in last still counts close by.
   */
  private lookForWater(headY: number): void {
    const p = this.feetPos;
    this.worldManager.queryWater(p.x, p.y, headY, p.z, this._waterResult);
    if (this._waterResult.inWater) {
      this._lastWater.set(p.x, p.z);
      this._lastSurface = this._waterResult.surfaceY;
      return;
    }
    if (!this.swimming || this.sameWaterAbove(headY)) return;
    // Where the outline of the water ends a little before the bank; under a bank that hangs over her, further.
    const off = Math.hypot(p.x - this._lastWater.x, p.z - this._lastWater.y);
    if (off < WATER_REACH || (off < WATER_UNDER_BANK && this.rockOver(headY, 3))) {
      this.worldManager.queryWater(this._lastWater.x, p.y, headY, this._lastWater.y, this._waterResult);
    }
  }
  private readonly _lastWater = new THREE.Vector2();
  private _lastSurface = -Infinity;
  private readonly _overHead: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  /**
   * A lake is many columns, each with its own bottom. Down a steep wall she came below a shallow one's bottom, was "out of the water" and
   * fell through the lake at 9 m/s (swimedges.js, 26 Dec 2026). The same surface over her and nothing solid between: still in it.
   */
  private sameWaterAbove(headY: number): boolean {
    const p = this.feetPos, s = this.worldManager.waterSurfaceAt(p.x, p.z, this._lastSurface - 6 + SAME_SURFACE);
    if (Math.abs(s - this._lastSurface) > SAME_SURFACE || p.y >= s) return false;
    if (headY < s && this.rockOver(headY, s - headY)) return false; // a cave under the lake
    const w = this._waterResult;
    w.inWater = true;
    w.surfaceY = this._lastSurface = s;
    w.submerged = headY < s;
    return true;
  }

  private rockOver(headY: number, far: number): boolean {
    this._ladderProbe.set(this.feetPos.x, headY, this.feetPos.z);
    this.collisionWorld.raycast(this._ladderProbe, UP, far, this._overHead);
    return this._overHead.hit;
  }
  private readonly _swimFrom = new THREE.Vector3();
  private swimPitch = 0;
  private swimLean = 0;

  /** How far the stroke is (0..1). */
  private stroke = 0;

  private stepSwimming(dt: number, hasMoveInput: boolean): void {
    this.dodgeTimer = 0;
    this.travel = null;
    this.crouched = false;
    this.diving = false;
    this.topOfFall = this.feetPos.y;
    this.pendingFallImpactSpeed = 0;
    // 0x1007a5e0: every stroke pulls her on and lets her glide, by how far its clip is.
    const onBack = this.backstroking();
    this.stroke = this.animationSystem.clipShare('player', onBack ? 'backstroke' : 'swim') ?? (this.stroke + dt / 1.8) % 1;
    const swimSpeed = (onBack ? this.balance.swimBackSpeed?.value ?? this.balance.swimSpeed.value / 2 : this.balance.swimSpeed.value) * strokeShare(this.stroke, onBack);
    const ascend = !this.dead && this.input.isKeyDown('Space');
    const dive =
      !this.dead &&
      (this.input.isKeyDown('KeyC') ||
        this.input.isKeyDown('ShiftLeft') ||
        this.input.isKeyDown('ShiftRight'));

    // Swimming she goes where she points: our keys up and down tilt her way by 45 degrees (the original's by her look).
    // Resting she only drifts up or down.
    const upDown = ascend === dive ? 0 : ascend ? 1 : -1;
    // Owner's design (25 Dec 2026, "more like Arokh flight vibes"): she swims exactly where the camera looks, up and down
    // included, in wide smooth turns. At the surface she stays there until the mouse looks below where the camera rests.
    const aim = this._swimAim.set(0, 0, 0);
    if (hasMoveInput) {
      const look = Math.max(-SWIM_STEEPEST, Math.min(SWIM_STEEPEST, -this.cameraPitch));
      const steep = this.submerged || look < SWIM_DIVE_LOOK ? look : 0;
      const flat = Math.cos(steep);
      aim.addScaledVector(this._camForward, this.wantForward * flat).addScaledVector(this._camRight, this.wantRight);
      aim.y = this.wantForward * Math.sin(steep) + upDown;
      if (onBack) aim.y = upDown;
      if (aim.lengthSq() > 1e-6) aim.normalize();
    }
    const targetVx = aim.x * swimSpeed;
    const targetVz = aim.z * swimSpeed;

    let targetVy = 0;
    if (hasMoveInput) {
      targetVy = aim.y * swimSpeed;
    } else if (upDown) {
      targetVy = upDown * SWIM_DRIFT;
    } else if (!this.submerged && this.feetPos.y < this._waterResult.surfaceY - FLOAT_DEPTH - 0.02) {
      targetVy = 0.5;
    }

    const blend = Math.min(1, (hasMoveInput ? SWIM_TURN : 8.5) * dt);
    this.velocity.x += (targetVx - this.velocity.x) * blend;
    this.velocity.y += (targetVy - this.velocity.y) * blend;
    this.velocity.z += (targetVz - this.velocity.z) * blend;

    if (hasMoveInput) {
      const targetYaw = onBack || Math.hypot(aim.x, aim.z) < 0.05 ? this.cameraYaw : Math.atan2(-aim.x, -aim.z);
      const turn = shortestAngleDiff(this.facingYaw, targetYaw) * Math.min(1, SWIM_TURN * dt);
      this.facingYaw += turn;
      // Her body points along her way and leans into the turn.
      const lean = Math.max(-SWIM_LEAN_MOST, Math.min(SWIM_LEAN_MOST, (turn / dt) * SWIM_LEAN_PER_TURN));
      const rise = onBack ? 0 : Math.atan2(this.velocity.y, Math.max(0.3, Math.hypot(this.velocity.x, this.velocity.z)));
      this.swimPitch += (rise - this.swimPitch) * Math.min(1, SWIM_PITCH_EASE * dt);
      this.swimLean += (lean - this.swimLean) * Math.min(1, SWIM_LEAN_EASE * dt);
    } else {
      this.swimPitch -= this.swimPitch * Math.min(1, SWIM_PITCH_EASE * dt);
      this.swimLean -= this.swimLean * Math.min(1, SWIM_LEAN_EASE * dt);
    }

    this._swimFrom.copy(this.feetPos);
    this.feetPos.addScaledVector(this.velocity, dt);
    // A river current carries her along with the water (its box, direction and Speed), on top of her own swimming. The
    // pull changes evenly over 0.8 s (0x10085450), and "Usage" 0 means only while she swims (0x100741a0).
    if (this.currentSampler) {
      this._currentProbe.copy(this.feetPos);
      this._currentProbe.y += CAPSULE_HEIGHT * 0.5;
      this.currentSampler(this._currentProbe, this._wanted);
    } else this._wanted.set(0, 0, 0);
    if (!this._wanted.equals(this.currentTarget)) {
      this.currentTarget.copy(this._wanted);
      this.currentRate.copy(this._wanted).sub(this._current).multiplyScalar(1 / CURRENT_EASE_S);
      this.currentEase = CURRENT_EASE_S;
    }
    if (this.currentEase > 0) {
      this.currentEase -= dt;
      if (this.currentEase <= 0) this._current.copy(this.currentTarget);
      else this._current.addScaledVector(this.currentRate, dt);
    }
    this.feetPos.addScaledVector(this._current, dt);

    if (!this.grounded && (this.velocity.y > 0 || this._current.y > 0)) {
      // Only her head and shoulders come up, unless there is a bank right ahead to climb onto (she glided over the water).
      const capY = ascend && this.bankAhead(this._waterResult.surfaceY) ? this._waterResult.surfaceY - 0.55 : this._waterResult.surfaceY - FLOAT_DEPTH;
      if (this.feetPos.y > capY) {
        // Lifted higher by a bank she sinks back at 122.88 wu/s, as in the original; put down at once she trembled against the slope.
        this.feetPos.y = Math.max(capY, Math.min(this.feetPos.y, this._swimFrom.y - SWIM_SETTLE * dt));
        this.velocity.y = 0;
      }
    }

    this.collisionWorld.swims = true; // a bank guides a swimmer upwards
    this.collisionWorld.resolveCapsule(
      this.feetPos,
      this.velocity,
      CAPSULE_RADIUS,
      CAPSULE_HEIGHT,
      0,
      false,
      this._capsuleResult,
    );
    this.collisionWorld.swims = false;
    this.grounded = this._capsuleResult.grounded;
    if (this.grounded && this.feetPos.y > this._swimFrom.y && this.feetPos.y + SWIM_EXIT_HEIGHT >= this._waterResult.surfaceY) {
      const bank = this.collisionWorld.footing(this.feetPos.x, this.feetPos.y, this.feetPos.z, 0.3, 0.6);
      if (bank?.steep) {
        this.feetPos.copy(this._swimFrom); // no higher up a steep bank than she can swim
        this.velocity.set(0, 0, 0);
      }
    }
    this.locomotionState = this.submerged ? 'swim_underwater' : 'swim_surface';
  }

  private inHead = false;
  private readonly _camSide = new THREE.Vector3();
  private readonly _camUp = new THREE.Vector3();
  private readonly _camFrom = new THREE.Vector3();
  private readonly _camOut = new THREE.Vector3();

  /**
   * How far back the camera can go along _rayDir: its middle and the four corners of the picture's front edge must stay on her side of every wall. One
   * thin line let the edge of the picture through (owner: "you can move your camera so that youll see through walls").
   */
  private freeWayBack(ideal: number): number {
    this._camSide.set(this._rayDir.z, 0, -this._rayDir.x);
    if (this._camSide.lengthSq() < 1e-6) this._camSide.set(1, 0, 0);
    this._camSide.normalize();
    this._camUp.crossVectors(this._rayDir, this._camSide).normalize();
    let free = ideal;
    for (let i = 0; i < 5; i += 1) {
      this._camFrom.copy(this._pivotPos);
      if (i > 0) {
        this._camOut.copy(this._camSide).multiplyScalar(i < 3 ? 0.8 : -0.8).addScaledVector(this._camUp, i % 2 === 0 ? 0.6 : -0.6);
        this.collisionWorld.raycast(this._pivotPos, this._camOut, CAM_ROOM + 0.05, this._rayHit);
        const room = this._rayHit.hit ? Math.max(0, this._rayHit.distance - 0.05) : CAM_ROOM;
        this._camFrom.addScaledVector(this._camOut, room);
      }
      this.collisionWorld.raycast(this._camFrom, this._rayDir, ideal, this._rayHit);
      if (this._rayHit.hit) free = Math.min(free, this._rayHit.distance - Math.min(CAM_WALL_PADDING, this._rayHit.distance * 0.5));
    }
    // An edge that cuts in at a slant lies between those lines: from her shoulder to each corner of the picture too.
    for (let i = 1; i < 5; i += 1) {
      this._camOut.copy(this._camSide).multiplyScalar(i < 3 ? 0.8 : -0.8).addScaledVector(this._camUp, i % 2 === 0 ? 0.6 : -0.6).multiplyScalar(CAM_ROOM);
      for (let again = 0; again < 3 && free > CAM_MIN_DIST; again += 1) {
        this._camFrom.copy(this._rayDir).multiplyScalar(free).add(this._camOut);
        const far = this._camFrom.length();
        this.collisionWorld.raycast(this._pivotPos, this._camFrom.divideScalar(far), far, this._rayHit);
        if (!this._rayHit.hit) break;
        free = Math.min(free * 0.98, (this._rayHit.distance / far) * free - 0.02);
      }
    }
    return Math.max(CAM_MIN_DIST, free);
  }

  /** The view along her bow: the picture's height in degrees, or null for the usual one. */
  lookAlong(fov: number | null): void {
    this.eyeFov = fov;
    if (fov !== null) this.eyeSeen = fov;
  }

  isLookingAlong(): boolean {
    return this.eyeFov !== null;
  }

  private eyeFov: number | null = null;
  private eyeSeen = 40;
  private readonly _noWay = new THREE.Vector3();
  /** 0 behind her, 1 through her eyes. */
  private eyeView = 0;
  private eyeCamera: THREE.PerspectiveCamera | null = null;
  private usualFov = 0;

  private stepEyeView(camera: THREE.PerspectiveCamera, frameDt: number): number {
    if (this.eyeFov === null && this.eyeView === 0) return 0;
    if (this.eyeView === 0) {
      this.eyeCamera = camera;
      this.usualFov = camera.fov;
    }
    this.eyeView = THREE.MathUtils.clamp(this.eyeView + ((this.eyeFov === null ? -1 : 1) * frameDt) / EYE_VIEW_S, 0, 1);
    const k = this.eyeView * this.eyeView * (3 - 2 * this.eyeView);
    camera.fov = this.usualFov + (this.eyeSeen - this.usualFov) * k;
    camera.updateProjectionMatrix();
    return k;
  }

  /**
   * Where the picture is taken along the bow (dragon.rfl 0x1002e850): at the hand that holds the string, 30 wu ahead along the arrow and 40 wu up. Nothing
   * of her is hidden there: bow, arrow and arms are seen before her. While she takes the next arrow the place stays (ours: what the original does then is
   * not known).
   */
  private atTheString(eye: number, frameDt: number): THREE.Vector3 {
    const { handNode: string, leftHandNode: bow } = this;
    this._eyeAt.set(this._interpFeet.x, this._interpFeet.y, this._interpFeet.z);
    if (string && bow) {
      this.avatarGroup.updateWorldMatrix(true, true);
      this.animationSystem.aimAlong('player', string, bow, this._sight.copy(this._rayDir).negate(), eye);
      const yaw = this.avatarGroup.rotation.y;
      if (this.animationSystem.holdsDrawn('player')) {
        this._eyeGoal.setFromMatrixPosition(string.matrixWorld).sub(this._interpFeet).applyAxisAngle(this._worldUp, -yaw);
        // (from the old place to the new one in a moment: loaded again, crouched)
        if (this.eyeView < 1) this._eyeOff.copy(this._eyeGoal);
        else this._eyeOff.lerp(this._eyeGoal, 1 - Math.exp(-25 * frameDt));
      }
      this._eyeAt.add(this._sight.copy(this._eyeOff).applyAxisAngle(this._worldUp, yaw));
    }
    this._eyeAt.addScaledVector(this._rayDir, -AT_STRING_AHEAD);
    this._eyeAt.y += AT_STRING_UP;
    return this._eyeAt;
  }

  private readonly _eyeAt = new THREE.Vector3();
  private readonly _eyeOff = new THREE.Vector3(0, 1.3, 0);
  private readonly _eyeGoal = new THREE.Vector3();
  private readonly _sight = new THREE.Vector3();

  /** A scene, a mount, another level: the usual picture at once. */
  endEyeView(): void {
    this.eyeFov = null;
    if (this.eyeView === 0 || !this.eyeCamera) return;
    this.eyeView = 0;
    this.eyeCamera.fov = this.usualFov;
    this.eyeCamera.updateProjectionMatrix();
  }

  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void {
    this.input.consumeMouseDelta(this._mouseDelta);
    const eye = this.stepEyeView(camera, frameDt);
    if (eye > 0) {
      this._mouseDelta.x *= camera.fov / this.usualFov; // as far on the screen as before
      this._mouseDelta.y *= camera.fov / this.usualFov;
    }
    this.cameraYaw -= this._mouseDelta.x * MOUSE_SENSITIVITY;
    // Back on land the camera glides to its usual lowest angle instead of jumping there.
    const lowest = this.swimming ? -SWIM_STEEPEST : Math.min(-0.55, this.cameraPitch + 1.5 * frameDt);
    this.cameraPitch = Math.max(lowest, Math.min(1.18, this.cameraPitch + this._mouseDelta.y * MOUSE_SENSITIVITY));

    // The wheel changes weapons on foot (Engine); the camera zooms with Page Up / Page Down or numpad + / -.
    const zoomIn = this.input.isKeyDown('PageUp') || this.input.isKeyDown('NumpadAdd');
    const zoomOut = this.input.isKeyDown('PageDown') || this.input.isKeyDown('NumpadSubtract');
    if (zoomIn !== zoomOut) {
      this.targetCamDist = Math.max(this.zoomMin, Math.min(ZOOM_MAX, this.targetCamDist + (zoomOut ? 1 : -1) * 6 * frameDt));
    }

    this._interpFeet.lerpVectors(this.prevFeetPos, this.feetPos, alpha);
    // Following the mouse she turns with every picture, as the camera does. Between the fixed steps she had turned unevenly, now not at all, now twice
    // (owner: "looking to the side: the animation is stuttery").
    const interpYaw = this.follows
      ? this.cameraYaw + this.yawLagBefore + (this.yawLag - this.yawLagBefore) * alpha
      : this.prevFacingYaw + shortestAngleDiff(this.prevFacingYaw, this.facingYaw) * alpha;

    this.avatarGroup.position.copy(this._interpFeet);
    this.avatarGroup.rotation.set(0, interpYaw, 0, 'YXZ');
    if (!this.swimming && (this.swimPitch !== 0 || this.swimLean !== 0)) {
      // Out of the water she straightens up at once enough not to be seen lying on land.
      const left = Math.exp(-12 * frameDt);
      this.swimPitch = Math.abs(this.swimPitch) < 0.01 ? 0 : this.swimPitch * left;
      this.swimLean = Math.abs(this.swimLean) < 0.01 ? 0 : this.swimLean * left;
    }
    if (this.swimPitch !== 0 || this.swimLean !== 0) {
      // Tilted round the middle of her body, not round her feet.
      this.avatarGroup.rotation.set(this.swimPitch, interpYaw, this.swimLean, 'YXZ');
      this._swimAim.set(0, SWIM_MIDDLE, 0).applyQuaternion(this.avatarGroup.quaternion);
      this.avatarGroup.position.x -= this._swimAim.x;
      this.avatarGroup.position.y += SWIM_MIDDLE - this._swimAim.y;
      this.avatarGroup.position.z -= this._swimAim.z;
    }

    // Compute orbital camera position around shoulder pivot with BVH wall-clip raycast.
    this._pivotPos.set(this._interpFeet.x, this._interpFeet.y + PIVOT_HEIGHT - this.lookDown * LOOK_DOWN_BY , this._interpFeet.z);
    const cosPitch = Math.cos(this.cameraPitch);
    this._idealCamOffset.set(
      Math.sin(this.cameraYaw) * cosPitch * this.targetCamDist,
      Math.sin(this.cameraPitch) * this.targetCamDist,
      Math.cos(this.cameraYaw) * cosPitch * this.targetCamDist,
    );

    const idealLen = this._idealCamOffset.length();
    this._rayDir.copy(this._idealCamOffset).divideScalar(Math.max(0.001, idealLen));
    const desiredDist = this.freeWayBack(idealLen);

    if (desiredDist < this.currentCamDist) {
      this.currentCamDist = desiredDist;
    } else {
      this.currentCamDist += (desiredDist - this.currentCamDist) * Math.min(1, frameDt * 8.0);
    }

    const inHead = this.currentCamDist < CAM_HIDES_HER && eye === 0;
    if (inHead !== this.inHead) {
      this.inHead = inHead;
      this.avatarGroup.traverse((o) => o.layers.set(inHead ? 1 : 0));
    }
    this._finalCamPos.copy(this._pivotPos).addScaledVector(this._rayDir, this.currentCamDist);
    if (eye > 0) this._finalCamPos.lerp(this.atTheString(eye, frameDt), eye);
    // Along the way back, not to the shoulder: along the bow it is another place.
    this._camLookMat.lookAt(this._rayDir, this._noWay, this._worldUp);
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
      true,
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
    if (hidden) this.endEyeView();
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
