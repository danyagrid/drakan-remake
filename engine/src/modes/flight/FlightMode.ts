import { atRest } from '../../render/AnimationSystem';
import * as THREE from 'three';
import { applySkin } from '../../render/Skins';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../../assets/IAssetProvider';
import type { AudioManager } from '../../audio/AudioManager';
import type { InputManager, MouseDelta } from '../../core/InputManager';
import type { FlightBalance, ModeDebugInfo, ModeTransferState, RaycastHit, VerifiedNumber } from '../../core/types';
import type { RendererManager } from '../../render/RendererManager';
import type { CapsuleResolution, CollisionWorld } from '../../world/CollisionWorld';
import type { SpawnedEntity } from '../../world/WorldManager';
import type { IControlMode } from '../ControlModeManager';
import { createFlightHud, type FlightHudHandle } from '../../ui/FlightHud';
import '../../ui/dragon.css';
import { ClipPlayer } from './ClipPlayer';

const M_PER_LU = 4;
/** Shares per second (0x10081380 and its defaults 0x10081300). */
const SLOPE_EASE = 0.5;
const SIDE_EASE = 4;
const CLIP_STEADY = 0.13;
const FLIGHT_CLIPS = new Set(['fly', 'soar', 'hover', 'hover_back', 'air_strafe_l', 'air_strafe_r', 'air_strafe_up']);
/** With less than this over him (landscape or roof) he does not take off (class "No-Fly Headroom", 6000 wu, 0x10049e30). */
const NO_FLY_HEADROOM = 6000 / 512;
/** The outer bones of his wings (0x10049e30 takes parts 12 and 17 of a table, 0x1016c8bc; which spots those are is not settled, these are its own bones). */
/** The two of his body's balls (12 and 17 of 0x1016c8bc) over which 0x10049e30 looks for a roof: head and root of the tail. */
const ROOF_SPOTS = /^j_\d+_(head|tail)$/;
const HER_CALL = 'Dragon Call Sound';
/** 0x1004ca40, 0x1004b650, 0x1004cbf0: her call and 0.2 s more, at least 1.2 s; then he answers. One second earlier he sets off. */
const ANSWER_AFTER = 0.2, ANSWER_LEAST = 1.2, SETS_OFF_BEFORE = 1;
const APART_FROM = 31.25, TOGETHER_UNDER = 7.8125, APART_SECONDS = 180;

// Arokh on his own (0x1004b650): he looks for the nearest creature he can see within GUARD_SIGHT (4 lu on the ground), once a second, turns to it and
// breathes at it while it is before him (cosine GUARD_AIM), GUARD_BURST seconds at most until it leaves his aim. Further from Rynn than
// "Follow Human Distance" (0x1004b9c0) he takes off after her.
const GUARD_SIGHT = 16, GUARD_LOOK = 1, GUARD_AIM = 0.8, GUARD_BURST = 5;
const LANDING_HEIGHT = 4; // m over the ground at which the landing clip begins (2048 wu)
const LANDING_TIME = 2.2; // s
const LANDING_SPEED = 6; // m/s: faster he does not begin to land (ours)
const FOLLOW_TRY = 3; // s between two looks for a place to land by her (inferred)
// On the ground, with Rynn in the saddle, his main fire is a bite while a creature is this near his head (0x100494e0: 1122 wu); its clip runs 1.3 times as fast.
const BITE_REACH = 2.19, BITE_LOOK = 0.2, BITE_SPEED = 1.3, BITE_FROM = 0.3, BITE_TO = 0.5, BITE_HURTS = 2.7; // the part of the clip that hurts, and how near, are inferred

/** Seconds until he stands square to a slope: the original's 0.3 s, eased. */
const FOOTING_S = 0.1;
const LEVEL = new THREE.Vector3(0, 1, 0);
type State = 'waiting' | 'called' | 'mounting' | 'ground' | 'air' | 'landing' | 'dismounting' | 'falling' | 'led';

export interface FlightHooks {
  toast(text: string): void;
  rider(): { body: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null;
  shoot(from: THREE.Vector3, direction: THREE.Vector3, speed: number, life: number, damage: number, carried: THREE.Vector3): void;
  /** The enemy closest to the line of sight, as the point a shot must aim at to meet it. */
  aimHelp(origin: THREE.Vector3, sight: THREE.Vector3, from: THREE.Vector3, speed: number): THREE.Vector3 | null;
  dismounted(): void;
  crashed(): void;
  /** The water surface under (x, z), or -Infinity: Arokh stays above it. */
  waterSurfaceAt(x: number, z: number, belowY: number): number;
  /** One step of the flame breath from his jaw along `direction` (unit): draws the stream and burns what it reaches. */
  /** One shot of another power (a weapon class of the game) from his jaw. */
  breath(cls: string, from: THREE.Vector3, direction: THREE.Vector3, carried: THREE.Vector3): void;
  flame(from: THREE.Vector3, direction: THREE.Vector3, dt: number, breath: FlameBreath): void;
  /** Every living creature he may fight, by its middle (the vector stays the same one as long as the creature lives). */
  foes(visit: (at: THREE.Vector3, key: object) => void): void;
  /** His teeth close on the creature. */
  bite(key: object, damage: number, direction: THREE.Vector3): void;
}

/**
 * The original's "Flame Breath Stream" (classes.json flame_breath_stream and its link): a stream that flies at
 * topSpeed and reaches `length`, a link every `linkEvery` seconds that does `linkDamage`. Defaults are the retail values
 * in metres (1 lu = 4 m); energyPerSecond reads the stream's "Energy Cost" per second (0x100d6f90 takes it times the step).
 */
export interface FlameBreath {
  speed: number;
  length: number;
  linkEvery: number;
  linkDamage: number;
  energyPerSecond: number;
  startSound: string | null;
  loopSound: string | null;
}

const RETAIL_FLAME: FlameBreath = {
  speed: 7 * 4,
  length: 5 * 4,
  linkEvery: 0.05,
  linkDamage: 1,
  energyPerSecond: 25,
  startSound: 'audio/original/flameon_1.wav',
  loopSound: 'audio/original/magflameloop_1.wav',
};

/** Arokh in a saved game: where he is, whether the story has shown him, and whether Rynn rides him. */
export interface ArokhSave {
  position: [number, number, number];
  yaw: number;
  known: boolean;
  hp: number;
  energy: number;
  riding: 'ground' | 'air' | null;
  /** Power-ups he has taken, in order, and the one chosen (older saves have neither). */
  powers?: string[];
  power?: number;
  /** In a no-fly zone. */
  noFly?: boolean;
  /** The cave entrance he waits at (older saves: none). */
  cave?: number | null;
  /** A scene left him with his mind off (the Volcano's chains). */
  bound?: boolean;
}

/** 2048 world units, one length unit (0x10055fc0). */
const NO_FLY_LANDS_BELOW = 4;
/** So near the entrance of a cave he stays where he is (estimate). */
const CAVE_NEAR_M = 8;
/** One cell of a layer (m). */
const CELL = 4;
const RADIUS = 1.4;
const HEIGHT = 3.0;
/** Arokh's body as the original touches it (record 0x0208 of model 3471, the balls without a child): joint, radius, middle from the joint (m). */
const BODY_BALLS: readonly [string, number, number, number, number][] = [
  ['j_01_upperbody', 0.64, -0.02, -0.04, 0.29], ['j_03_rwing', 0.64, 0.4, -0.12, 0.12], ['j_09_lwing', 0.64, -0.42, -0.11, 0.18],
  ['j_08_rin_strut', 0.76, -1.14, 0.02, 1.37], ['j_14_lin_strut', 0.76, 1.24, -0.03, 1.4], ['j_07_rout_strut', 0.72, 0.05, -0.12, 0.57],
  ['j_13_lout_strut', 0.72, 0.01, -0.17, 0.63], ['j_06_rwing4', 0.52, 1.28, -0.08, 0.31], ['j_06_rwing4', 0.6, 0.19, 0.02, 0.44],
  ['j_06_rwing4', 0.68, -0.88, 0.02, 0.94], ['j_12_lwing4', 0.52, -1.26, -0.05, 0.43], ['j_12_lwing4', 0.6, -0.19, 0, 0.5],
  ['j_12_lwing4', 0.68, 0.9, 0.03, 1.01], ['j_17_neck1', 0.35, -0.01, 0.07, 0.01], ['j_18_neck2', 0.4, 0.01, 0.47, 0.13],
  ['j_21_head', 0.44, 0.02, -0.09, -0.09], ['j_26_larm', 0.44, 0.05, -0.69, 0.1], ['j_29_rarm', 0.44, -0.09, -0.71, 0.1],
  ['j_33_spine', 0.54, -0.01, -0.05, 0.11], ['j_34_pelvis', 0.48, 0, -0.05, 0.3], ['j_35_tail', 0.44, 0, -0.08, 0.33],
  ['j_37_tail3', 0.34, 0.01, 0.05, 0.33], ['j_37_tail3', 0.4, -0.01, 0.07, -0.36], ['j_41_lleg', 0.64, 0.27, -0.69, -0.47],
];
const BODY_PUSH_M = 200 / 512; // at most, for one contact (0x100657f0)
const BODY_Y = 1.13; // Arokh's own origin above his feet
const MOUSE = 0.0022;
const VIEW_LEADS = 2.6;
const MAX_PITCH = 1.15;
const MOUNT_RANGE = 7;
const MOUNT_SPEED = 1.6; // the original clips are played a little faster
const WATER_CLEARANCE = 1.2; // his feet stay this far above water; he cannot fly into it or under it
/** Fireballs leave his jaws inside this cone around where his head points, never sideways or backwards. */
const FIRE_CONE = THREE.MathUtils.degToRad(32);
/**
 * Sideways a breath leaves him where his head points, within what the aim help corrects. The original sends every breath along his head joint
 * and nowhere else (0x10048c40), and he turns as fast as the mouse. Our view runs ahead of him: W+D, looking left, the flame shot out of the
 * side of his mouth (owner, 26 Dec 2026).
 */
const FIRE_SIDE = THREE.MathUtils.degToRad(9);
/** The aiming mark ("DrawCrosshair", on unless switched off): the camera class's "Cross-hair Distance" 8 LU ahead of his head, and it follows at 3 a second (0x10032340, 0x10132930). */
const MARK_FAR = 32, MARK_FOLLOWS = 3;
/**
 * Calling Arokh (T). Owner's retest (22 Dec 2026): "arokh teleporting to you every time": he always started 70 m
 * ahead and 30 m up, wherever he stood. Now, if he is in the world within CALL_FROM_MAX of the landing place, he takes
 * off from where he is and flies there at his cruise speed (the class's "Max Fly Speed" 4.5 lu/s = 18 m/s, verified);
 * from further away, or the first time, he comes in from the sky (CALL_SKY_* ahead or from his own direction).
 * The original class also has "Follow Human Distance" 10 lu (40 m): how near he keeps to her while he follows by himself (0x1004b9c0).
 */
const CALL_FROM_MAX = 150; // m (inferred)
const CALL_SKY_DIST = 70; // m out and
const CALL_SKY_UP = 30; // m up when he comes from the sky (as before)
const CALL_MIN_TIME = 2; // s: a short hop still takes off and lands (inferred)
// Where Rynn's mount clip starts, relative to Arokh: at his left shoulder, facing his tail. The clip ends in the saddle.
const MOUNT_START = new THREE.Vector3(-0.54, BODY_Y - 0.07, -1.1);

const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
const angle = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** What he can do from the start (field "Default Weapon"); the flame breath belongs to the fire crystals. */
const FIRE = { taken: '', name: 'Fire', main: 'fire_ball', alt: 'flame_breath_stream' };
const FIREBALL_CLASS = 0x30;

/** The scenes' names of his clips, and ours. */
const LED_CLIPS: Record<string, string> = { fly2hover: 'fly_to_hover', ready: 'idle' };

/** Arokh: waiting, coming when called, mounting, walking, flying, breathing fire, landing. */
export class FlightMode implements IControlMode {
  public readonly id = 'flight' as const;

  private root: THREE.Group | null = null;
  private readonly rotor = new THREE.Group(); // turns around the body instead of the feet
  private anim: ClipPlayer | null = null;
  private saddle: THREE.Object3D | null = null;
  private jaw: THREE.Object3D | null = null;
  private riderOffsetY = 0;
  private readonly riderGroup = new THREE.Group();
  private riderAnim: ClipPlayer | null = null;

  private state: State = 'waiting';
  private timer = 0;
  private known = false; // false while the story still hides him
  private initialMode = 1; // Dragon field Initial Mode (1: waits on the ground, 2: starts with Rynn riding, 0: riding, in the air)
  private resume: 'ground' | 'air' | null = null; // a loaded game puts Rynn straight into the saddle
  private active = false;
  private readonly prev = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly callTarget = new THREE.Vector3();
  private readonly callFrom = new THREE.Vector3();
  private callTime = 5;
  private callArc = 0;
  private landYaw = 0;
  private yaw = 0;
  private prevYaw = 0;
  private pitch = 0;
  private roll = 0;
  /** Pitch, lean, roll and forward speed one step earlier: the pictures in between show what lies between (165 Hz, owner 26 Dec 2026). */
  private readonly held = { pitch: 0, lean: 0, roll: 0, throttle: 0 };
  private yawRate = 0;
  private throttle = 0;
  private wishClip = '';
  private wishFor = 0;
  /** What climbing and diving make of his speed (1: level). */
  private slopeGain = 1;
  private strafe = 0;
  private climb = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private hp = 200;
  private energy = 100;
  private fireTimer = 0;
  private flaming = false;
  /** Ends the flame's looped sound; null while there is none. */
  private flameLoop: (() => void) | null = null;
  /** The flame was asked about in this step (he may be landing or carried off meanwhile: then it ends). */
  private flameAsked = false;
  private flameCfg: FlameBreath = { ...RETAIL_FLAME };
  private flapTimer = 0;
  private camDist = 8.4;
  private zoom = 1;
  private camBlend = 0;
  private readonly bounds = new THREE.Box3();
  private sounds: Record<string, string[]> = {};
  private readonly hud: FlightHudHandle;

  private readonly _mouse: MouseDelta = { x: 0, y: 0 };
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _a = new THREE.Vector3();
  private readonly _b = new THREE.Vector3();
  private readonly _carried = new THREE.Vector3();
  private readonly _m = new THREE.Matrix4();
  private readonly _q = new THREE.Quaternion();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _solve: CapsuleResolution = {
    grounded: false,
    hitWall: false,
    hitCeiling: false,
    groundNormal: new THREE.Vector3(0, 1, 0),
  };

  constructor(
    private balance: FlightBalance,
    private readonly input: InputManager,
    private readonly collision: CollisionWorld,
    private readonly renderer: RendererManager,
    private readonly audio: AudioManager,
    private readonly hooks: FlightHooks,
    hudRoot: HTMLElement,
  ) {
    this.hud = createFlightHud(hudRoot);
    this.rotor.rotation.order = 'YXZ';
  }

  setBalance(balance: FlightBalance): void {
    this.balance = balance;
  }

  private stat(name: string, fallback: number): number {
    return (this.balance as unknown as Record<string, VerifiedNumber | undefined>)[name]?.value ?? fallback;
  }

  private healthScale = 1;

  private maxHp(): number {
    return Math.max(1, Math.trunc(this.stat('maxHp', 200) / this.healthScale));
  }

  /** Difficulty: his health, like Rynn's, is divided by the scale (0x100826f0). */
  setHealthScale(scale: number): void {
    const share = this.hp / this.maxHp();
    this.healthScale = scale;
    if (this.hp > 0) this.hp = Math.max(1, Math.round(this.maxHp() * share));
  }

  // -- level ----------------------------------------------------------------

  /** Arokh's look (render/Skins.ts). */
  setSkin(skin: string): void {
    this.skin = skin;
    if (this.root) {
      applySkin(this.root, 'arokh', skin);
    }
  }

  private skin = 'original';

  async attachLevel(entities: readonly SpawnedEntity[], box: THREE.Box3, assets: IAssetProvider): Promise<void> {
    this.detach();
    this.bounds.copy(box);
    const found = entities.find((e) => e.def.type === 'mount_arokh');
    if (!found || found.clips.length === 0) {
      return;
    }
    const { def, root, bodyPivot, clips } = found;
    this.root = root;
    applySkin(root, 'arokh', this.skin);
    this.pos.copy(root.position);
    this.prev.copy(this.pos);
    this._fwd.set(0, 0, -1).applyEuler(root.rotation);
    this.yaw = this.prevYaw = Math.atan2(-this._fwd.x, -this._fwd.z);
    root.rotation.set(0, this.yaw, 0);
    this.rotor.clear();
    this.rotor.position.set(0, BODY_Y, 0);
    this.rotor.rotation.set(0, 0, 0);
    bodyPivot.position.set(0, -BODY_Y, 0);
    this.rotor.add(bodyPivot);
    root.add(this.rotor);
    root.traverse((o) => {
      o.frustumCulled = false;
    });
    this.anim = new ClipPlayer(bodyPivot, clips);
    this.anim.play('idle', 0);
    this.ballJoints = null;
    this.saddle = bodyPivot.getObjectByName(String(def.params.saddleNode)) ?? null;
    this.jaw = bodyPivot.getObjectByName(String(def.params.jawNode)) ?? null;
    this.riderOffsetY = Number(def.params.riderOffsetY) || 0;
    this.initialMode = typeof def.params.initialMode === 'number' ? def.params.initialMode : 1;
    this.known = def.params.hidden !== true;
    this.captive = !this.known;
    this.bound = false;
    this.noFly = false;
    this.caveId = null;
    root.visible = this.known;
    this.hp = this.maxHp();
    this.energy = this.stat('energyMax', 100);
    this.apart = 0;
    this.state = 'waiting';
    if (Object.keys(this.sounds).length === 0) {
      await this.loadSounds(assets);
    }
  }

  private async loadSounds(assets: IAssetProvider): Promise<void> {
    const doc = await assets.loadJson<{ classes: Record<string, { fields: Record<string, unknown> }> }>('classes.json');
    this.flameCfg = readFlameBreath(doc?.classes);
    this.classes = doc?.classes ?? this.classes;
    for (const [key, value] of [...Object.entries(doc?.classes.dragon?.fields ?? {}), [HER_CALL, doc?.classes.rynn?.fields[HER_CALL]] as const]) {
      const list = (Array.isArray(value) ? value : [value]) as Array<{ sound?: string } | null>;
      const files = list.map((v) => v?.sound).filter((v): v is string => typeof v === 'string');
      if (files.length > 0) {
        this.sounds[key] = files;
      }
    }
  }

  detach(): void {
    this.riderGroup.removeFromParent();
    this.anim?.dispose();
    this.anim = null;
    this.root = null;
    this.active = false;
    this.hud.setVisible(false);
  }

  /** The level's Arokh starts with Rynn in the saddle (original: Dragon field Initial Mode 2, e.g. Wartok Canyons,
   *  confirmed by the original playthrough): the next enter() seats her at once, on the ground. With 0 (Islands, Rift World:
   *  he is placed 10 m up in the air) they come flying (0x100573c0). */
  startsInSaddle(): boolean {
    return this.initialMode === 2 || (this.initialMode === 0 && this.known);
  }

  startInSaddle(): void {
    this.resume = this.initialMode === 0 ? 'air' : 'ground';
  }

  /** The level placed him hidden: Ruined Village before his awakening, and the Succubus Lair, where he is a prisoner all the time. */
  captive = false;
  /**
   * A scene left him with his mind off, until a later one gives it back (Volcano: chained from 9_1 to 9_6a). The scene's own figure of him
   * stays there in the scene's pose; he himself is out of the game: not to be ridden, called or met.
   */
  bound = false;

  /** Where the level is: its layers' outlines, and the height nobody flies over (Level Properties "Flight Ceiling (wu)"). */
  private space: { x: number; z: number; w: number; h: number; cells: Uint8Array } | null = null;
  private ceiling = Infinity;

  setSpace(layers: readonly unknown[], ceiling: number | null): void {
    this.ceiling = ceiling ?? Infinity;
    this.space = null;
    const at = (layers as { bounds?: [number[], number[]] }[]).filter((l) => l.bounds)
      .map((l) => [l.bounds![0][0], l.bounds![0][2], l.bounds![1][0], l.bounds![1][2]].map((v) => Math.round(v / CELL)));
    if (!at.length) return;
    const x = Math.min(...at.map((r) => r[0])), z = Math.min(...at.map((r) => r[1]));
    const w = Math.max(...at.map((r) => r[2])) - x, h = Math.max(...at.map((r) => r[3])) - z;
    const cells = new Uint8Array(w * h);
    for (const r of at) for (let j = r[1]; j < r[3]; j += 1) cells.fill(1, (j - z) * w + r[0] - x, (j - z) * w + r[2] - x);
    this.space = { x, z, w, h, cells };
  }

  /** Over, under or inside some layer of the level? */
  private inLevel(p: THREE.Vector3): boolean {
    const s = this.space;
    if (!s) return true;
    const i = Math.floor(p.x / CELL) - s.x, j = Math.floor(p.z / CELL) - s.z;
    return i >= 0 && j >= 0 && i < s.w && j < s.h && s.cells[j * s.w + i] === 1;
  }

  hasArokh(): boolean {
    return this.root !== null;
  }

  /** True once the story has shown him (or the level starts with him), so Rynn can call him. */
  /** The story has shown him (game-wide: after Ruined Village's awakening he is with Rynn in every level). */
  reveal(): void {
    this.known = true;
    if (this.root) this.root.visible = !this.bound;
  }

  isKnown(): boolean {
    return this.root !== null && this.known;
  }

  getSaveState(): ArokhSave | null {
    if (!this.root) {
      return null;
    }
    const riding = this.active ? (this.state === 'ground' || this.state === 'mounting' ? 'ground' : 'air') : null;
    return { position: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw, known: this.known, hp: this.hp, energy: this.energy, riding,
      powers: this.powers.slice(1).map((p) => p.taken), power: this.power, noFly: this.noFly, cave: this.caveId, bound: this.bound };
  }

  /** After attachLevel: put him where the save had him. With `riding`, the next enter() seats Rynn at once. */
  applySaveState(save: ArokhSave): void {
    if (!this.root || !save.position.every(Number.isFinite)) {
      return;
    }
    this.pos.set(save.position[0], save.position[1], save.position[2]);
    this.prev.copy(this.pos);
    this.yaw = this.prevYaw = Number.isFinite(save.yaw) ? save.yaw : this.yaw;
    this.known = save.known === true || this.known;
    this.bound = save.bound === true;
    this.root.visible = this.known && !this.bound;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    this.footing.set(0, 1, 0);
    this.stepFooting(1);
    this.fallen = false;
    this.hp = Number.isFinite(save.hp) && save.hp > 0 ? Math.min(this.maxHp(), save.hp) : this.hp;
    this.energy = Number.isFinite(save.energy) ? save.energy : this.energy;
    this.noFly = save.noFly === true;
    this.caveId = typeof save.cave === 'number' ? save.cave : null;
    if (Array.isArray(save.powers)) {
      this.forgetPowers();
      for (const p of save.powers) this.learn(p);
      this.power = Math.max(0, Math.min(this.powers.length - 1, save.power ?? 0));
    }
    this.state = 'waiting';
    this.resume = save.riding === 'ground' || save.riding === 'air' ? save.riding : null;
  }

  isActive(): boolean {
    return this.active;
  }

  getPosition(out: THREE.Vector3): void {
    out.copy(this.pos);
    out.y += BODY_Y;
  }

  private say(field: string, chance = 1): void {
    const list = this.sounds[field];
    if (list && Math.random() < chance) {
      this.audio.playFile(list[Math.floor(Math.random() * list.length)], this.pos);
    }
  }

  /** Says one of the lines if a roll of 1 to 100 stays within the class's own chance. */
  private maySay(field: string, chanceField: string, otherwise: number): void {
    const pct = this.classes.dragon?.fields[chanceField];
    this.say(field, (typeof pct === 'number' ? pct : otherwise) / 100);
  }

  /** Rynn calls or whistles (her field "Dragon Call Sound"); he answers once she has finished. */
  private herCall(): void {
    const list = this.sounds[HER_CALL];
    this.callSaid = ANSWER_LEAST;
    if (!list) return;
    const file = list[Math.floor(Math.random() * list.length)];
    this.audio.playFile(file);
    const known = this.callLengths.get(file);
    if (known !== undefined) this.callSaid = Math.max(ANSWER_LEAST, known + ANSWER_AFTER);
    else
      void this.audio.lengthOf(file).then((s) => {
        if (s === null) return;
        this.callLengths.set(file, s);
        const more = Math.max(ANSWER_LEAST, s + ANSWER_AFTER) - ANSWER_LEAST;
        if (this.pendingAnswer) this.pendingAnswer.wait += more;
        if (this.state === 'called' && this.setsOff > 0) this.setsOff += more;
      });
  }

  private readonly callLengths = new Map<string, number>();
  /** Seconds from her call until he answers, and until he sets off. */
  private callSaid = ANSWER_LEAST;
  private setsOff = 0;

  /** What Rynn says when they meet again, and how likely each of the two speaks (%, "Separated Sound Chance"). */
  greetings: { rynn: string[]; rynnPct: number; arokhPct: number } = { rynn: [], rynnPct: 0, arokhPct: 0 };
  private apart = 0;

  /**
   * After a long time apart one of them greets the other (0x1006be70): the time further than 31.25 m from each other counts, and when she comes closer
   * than 7.8 m after three minutes of it, both roll; if both would speak, a coin decides.
   */
  meetAgain(dt: number, her: THREE.Vector3): void {
    if (!this.root || !this.known || !this.root.visible || this.active) return;
    const away = her.distanceTo(this.pos);
    if (away > APART_FROM) this.apart += dt;
    if (away >= TOGETHER_UNDER || this.apart === 0) return;
    const long = this.apart >= APART_SECONDS;
    this.apart = 0;
    if (!long) return;
    const roll = 1 + Math.floor(Math.random() * 100), him = roll <= this.greetings.arokhPct, she = roll <= this.greetings.rynnPct;
    if (she && (!him || Math.random() < 0.5)) {
      const list = this.greetings.rynn;
      if (list.length) this.audio.playFile(list[Math.floor(Math.random() * list.length)]);
    } else if (him) this.say('Separated Sounds');
  }

  /** What he still has to answer; counted in game time, so nothing sounds during a pause. */
  private pendingAnswer: { field: string; wait: number; at: THREE.Object3D } | null = null;

  private answer(field: string): void {
    if (this.sounds[HER_CALL] && this.root) this.pendingAnswer = { field, wait: this.callSaid, at: this.root };
    else this.say(field);
  }

  private stepAnswer(dt: number): void {
    const p = this.pendingAnswer;
    if (!p || (p.wait -= dt) > 0) return;
    this.pendingAnswer = null;
    if (p.at === this.root) this.say(p.field); // not after a level change
  }

  /** Where he stands on the ground, for those who walk past him; null in the air. */
  standingAt(): THREE.Vector3 | null {
    return this.root?.visible && this.known && (this.active ? this.state === 'ground' : this.state === 'waiting') ? this.pos : null;
  }

  private ballJoints: (THREE.Object3D | null)[] | null = null;
  private readonly _ball = new THREE.Vector3();

  /**
   * He is solid (owner: "arokh has no collision"): every ball of his body pushes an upright body out sideways, as the original does (0x100657f0),
   * but not while she mounts, rides or gets off. Walls come after it and win.
   */
  pushOut(feet: THREE.Vector3, radius: number, height: number): void {
    if (!this.root || !this.root.visible || !this.known || this.active || this.state === 'mounting') return;
    if (Math.hypot(feet.x - this.pos.x, feet.z - this.pos.z) > 12 || Math.abs(feet.y - this.pos.y) > 8) return;
    const root = this.root;
    this.ballJoints ??= BODY_BALLS.map(([name]) => root.getObjectByName(name) ?? null);
    for (let i = 0; i < BODY_BALLS.length; i += 1) {
      const joint = this.ballJoints[i];
      if (!joint) continue;
      const [, r, x, y, z] = BODY_BALLS[i];
      const at = this._ball.set(x, y, z).applyMatrix4(joint.matrixWorld);
      const level = Math.min(Math.max(at.y, feet.y + radius), feet.y + Math.max(radius, height - radius)) - at.y;
      const reach = (r + radius) ** 2 - level * level;
      if (reach <= 0) continue;
      const dx = feet.x - at.x, dz = feet.z - at.z, far = Math.hypot(dx, dz), near = Math.sqrt(reach);
      if (far >= near) continue;
      const push = Math.min(BODY_PUSH_M, near - far);
      if (far < 1e-3) feet.x += push;
      else {
        feet.x += (dx / far) * push;
        feet.z += (dz / far) * push;
      }
    }
  }

  // -- while Rynn walks: prompt, mount, call --------------------------------

  canMount(playerPos: THREE.Vector3): boolean {
    return this.root !== null && this.known && !this.bound && this.state === 'waiting' && playerPos.distanceTo(this.pos) < MOUNT_RANGE;
  }

  /** Let Arokh fly in and land near Rynn. Needs open sky above her. */
  call(playerPos: THREE.Vector3, playerYaw: number): void {
    if (!this.root || this.active || this.state === 'called') {
      return;
    }
    this.herCall();
    if (this.known && playerPos.distanceTo(this.pos) < MOUNT_RANGE + 3) {
      this.answer("I'm Close Enough Sounds");
      return;
    }
    const place = this.landingPlace(playerPos, playerYaw);
    if (!place) {
      this.answer("Can't Land Sounds");
      this.hooks.toast('Arokh cannot land here. Look for open sky.');
      return;
    }
    this.flyTo(place, playerYaw);
    this.setsOff = this.callSaid - SETS_OFF_BEFORE;
    this.answer('Call Response Sounds');
    this.hooks.toast('Arokh is coming');
  }

  private flyTo(place: THREE.Vector3, playerYaw: number): void {
    if (!this.root) return;
    this.endGuard();
    this.callTarget.copy(place);
    const there = this.known && this.root.visible && this.pos.distanceTo(place) <= CALL_FROM_MAX;
    if (there) {
      // He is in the world: he takes off from where he stands.
      this.callFrom.copy(this.pos);
      this.callArc = Math.min(15, 0.25 * this.pos.distanceTo(place));
    } else {
      // From the sky: from his own direction if he has been here, else ahead of Rynn (where the camera looks).
      this._fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      if (this.known) this._fwd.set(this.pos.x - place.x, 0, this.pos.z - place.z);
      if (this._fwd.lengthSq() < 1e-6) this._fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      this._fwd.normalize();
      this.callFrom.copy(place).addScaledVector(this._fwd, CALL_SKY_DIST);
      this.callFrom.y += CALL_SKY_UP;
      this.callArc = 0;
    }
    this.callTime = Math.max(CALL_MIN_TIME, this.callFrom.distanceTo(place) / this.stat('cruiseSpeed', 18));
    this.landYaw = playerYaw + Math.PI; // he lands facing her
    this.known = true;
    this.root.visible = true;
    this.state = 'called';
    this.setsOff = 0;
    this.settle = -1;
    this.timer = 0;
    this.yaw = this.prevYaw = Math.atan2(-(place.x - this.callFrom.x), -(place.z - this.callFrom.z));
  }

  // -- on his own -------------------------------------------------------------

  private foe: object | null = null;
  private readonly foeAt = new THREE.Vector3();
  private lookIn = 0;
  private burst = GUARD_BURST;
  private followIn = 0;
  private mocked = 0;
  /** He came after her through a cave: he greets her when he has landed (0x1004ff00, 0x1004acc0). */
  private greets = false;

  private endGuard(): void {
    this.foe = null;
    this.lookIn = 0;
    this.burst = GUARD_BURST;
  }

  /** "Follow Human Distance" of the Arokh placed in this level, if it is his own (Alwarren: he stays where she left him). */
  ownFollow: number | null = null;

  /**
   * On the ground he stands square to it: his body's upright is the ground's slope right under him (0x10056270, set by 0x1004a7b0 on landing and by
   * 0x1004acc0 when placed; 0.3 s to get into it, 0x10051370). Upright on a slope his claws went through the thin roof of a cave (Wartok canyons).
   */
  private stepFooting(dt: number): void {
    const stands = !this.fallen && (this.state === 'waiting' || this.state === 'ground' || this.state === 'mounting' || this.state === 'dismounting');
    if (stands && !this.footAt.equals(this.pos)) {
      this.footAt.copy(this.pos);
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 1), this._b.set(0, -1, 0), 2.5, this._hit);
      this.slope.set(0, 1, 0);
      if (this._hit.hit && this._hit.normal.y > 0.3) this.slope.copy(this._hit.normal);
    }
    this.footing.lerp(stands ? this.slope : LEVEL, Math.min(1, dt / FOOTING_S)).normalize();
  }

  /** Turned to `yaw`, square to `footing`. */
  private turnRoot(yaw: number): void {
    const up = this.footing, side = this._a.set(Math.sin(yaw), 0, Math.cos(yaw)).cross(up).negate().normalize();
    this.root!.quaternion.setFromRotationMatrix(this.turned.makeBasis(side, up, this._b.crossVectors(side, up)));
  }

  private readonly footing = new THREE.Vector3(0, 1, 0);
  private readonly slope = new THREE.Vector3(0, 1, 0);
  private readonly footAt = new THREE.Vector3(NaN, 0, 0);
  private readonly turned = new THREE.Matrix4();

  /** She rides him and he is off the ground. */
  get aloft(): boolean {
    return this.active && (this.state === 'air' || this.state === 'landing' || this.state === 'falling');
  }

  /** Rynn is on foot: he fights what comes near him and follows her. */
  standGuard(dt: number, her: THREE.Vector3, herYaw: number): void {
    if (!this.root || !this.known || !this.root.visible || this.active || this.state !== 'waiting' || this.fallen || this.hp <= 0) return;
    this.energy = Math.min(this.stat('energyMax', 100), this.energy + this.stat('energyRecharge', 10) * dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.mocked = Math.max(0, this.mocked - dt);
    const far = this.ownFollow ?? this.classes.dragon?.fields['Follow Human Distance (lu)'];
    this.followIn -= dt;
    if (this.followIn <= 0 && !this.noFly && Math.hypot(her.x - this.pos.x, her.z - this.pos.z) > (typeof far === 'number' ? far : 10) * 4) {
      this.followIn = FOLLOW_TRY;
      const place = this.pos.distanceTo(her) < CALL_FROM_MAX ? this.landingPlace(her, herYaw) : null;
      if (place) {
        this.flyTo(place, herYaw);
        return;
      }
    }
    let alive = false;
    if (this.foe) {
      this.hooks.foes((at, key) => {
        if (key !== this.foe) return;
        alive = true;
        this.foeAt.copy(at);
      });
      if (!alive) {
        this.say('Killed Enemy Sounds');
        this.endGuard();
      }
    }
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = GUARD_LOOK;
      this.foe = this.nearestFoe();
    }
    const before = this.yaw;
    if (this.foe) this.turnTo(Math.atan2(-(this.foeAt.x - this.pos.x), -(this.foeAt.z - this.pos.z)), dt, 1);
    else this.yawRate = 0;
    const rate = angle(before, this.yaw) / Math.max(1e-3, dt);
    this.anim?.play(Math.abs(rate) > 0.2 && this.anim.duration('ground_turn_l') ? (rate > 0 ? 'ground_turn_l' : 'ground_turn_r') : 'idle', 0.25);
    this.prevYaw = this.yaw;
    if (!this.foe) return;
    this.headAt(this._a);
    this._b.copy(this.foeAt).sub(this._a);
    const reach = this._b.length();
    this._b.divideScalar(Math.max(1e-3, reach));
    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    if (this._b.dot(this._fwd) <= GUARD_AIM) {
      this.burst = GUARD_BURST;
      return;
    }
    this.burst -= dt;
    if (this.burst < 0) return;
    // Rynn between him and the creature: he tells her to move (0x1004d940), and holds his breath meanwhile (ours: he never burns her).
    const toHer = this._right.copy(her).setY(her.y + 0.9).sub(this._a), away = toHer.length();
    if (away < reach && toHer.dot(this._b) / Math.max(1e-3, away) > 0.9) {
      if (this.mocked === 0) {
        this.say('Get Out of My way! Sounds');
        this.mocked = 7;
      }
      return;
    }
    if (this.fireTimer === 0) this.breatheOut();
  }

  /** The nearest creature he can see from where he stands, kept in `foeAt`. */
  private nearestFoe(): object | null {
    let best = GUARD_SIGHT, found: object | null = null;
    this.headAt(this._a);
    this.hooks.foes((at, key) => {
      const d = at.distanceTo(this.pos);
      if (d >= best) return;
      this._b.copy(at).sub(this._a);
      const reach = this._b.length();
      this.collision.raycast(this._a, this._b.divideScalar(Math.max(1e-3, reach)), reach, this._hit);
      if (this._hit.hit && this._hit.distance < reach - 1) return;
      best = d;
      found = key;
      this.foeAt.copy(at);
    });
    return found;
  }

  private headAt(out: THREE.Vector3): void {
    if (this.jaw) this.jaw.getWorldPosition(out);
    else out.copy(this.pos).setY(this.pos.y + BODY_Y);
  }

  /** How fast a shot of his gets (the law of 0x100cc8a0), for the aim ahead of what moves. */
  private reached(top: number, accel: number, seconds: number): number {
    return top - (top - Math.min(top, this.ownSpeed().length())) * Math.exp((-accel * seconds) / Math.max(1, top));
  }

  /** His own speed, which his shots take along (0x10048640). On the ground he stands or walks: none worth it. */
  private ownSpeed(): THREE.Vector3 {
    return this._carried.copy(this.velocity).multiplyScalar(this.state === 'air' ? 1 : 0);
  }

  /** One breath of the power he has chosen, from `_a` along `_b`. */
  private breatheOut(): void {
    const p = this.powers[this.power];
    if (p.main === FIRE.main) {
      const cost = this.stat('energyCost', 5);
      if (this.energy < cost) return;
      this.energy -= cost;
      this.fireTimer = this.stat('breathCooldown', 0.3);
      this.hooks.shoot(this._a, this._b, this.stat('fireballSpeed', 60), this.stat('fireballLifetime', 6), this.stat('breathDamage', 15), this.ownSpeed());
      return;
    }
    const f = this.classes[p.main]?.fields ?? {};
    const num = (key: string, fallback: number): number => (typeof f[key] === 'number' ? (f[key] as number) : fallback);
    if (this.energy < num('Energy Cost (0-100)', 5)) return;
    this.energy -= num('Energy Cost (0-100)', 5);
    this.fireTimer = num('Reloading Time (sec)', 0.5);
    this.hooks.breath(p.main, this._a, this._b, this.ownSpeed());
  }

  /** Rynn's blade reached him: he complains (0x10058400). It costs him nothing (ours: her slip must not kill them both). */
  struckByRynn(at: THREE.Vector3, forward: THREE.Vector3, range: number, cosArc: number): boolean {
    if (!this.root || !this.root.visible || !this.known || this.active || this.state !== 'waiting' || this.fallen) return false;
    const dx = this.pos.x - at.x, dz = this.pos.z - at.z, d = Math.hypot(dx, dz);
    if (d > range + RADIUS || Math.abs(this.pos.y - at.y) > HEIGHT || (d > 0.35 && (dx * forward.x + dz * forward.z) / d < cosArc)) return false;
    this.say('Got Hit By Rynn Sounds');
    return true;
  }

  // -- his teeth ----------------------------------------------------------------

  private biteLook = 0;
  private canBite = false;
  private readonly bitten = new Set<object>();

  /** True while his main fire is a bite: a creature is close to his head, or he is biting. */
  private stepBite(dt: number): boolean {
    const at = this.anim?.overAt() ?? -1;
    if (at >= 0) {
      if (at > BITE_FROM && at < BITE_TO) {
        this.headAt(this._a);
        this.hooks.foes((p, key) => {
          if (this.bitten.has(key) || p.distanceTo(this._a) > BITE_HURTS) return;
          this.bitten.add(key);
        });
        for (const key of this.bitten) {
          if (this.wounded.has(key)) continue;
          this.wounded.add(key);
          const damage = this.classes.dragon?.fields['Bite Damage'];
          this.hooks.bite(key, typeof damage === 'number' ? damage : 20, this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)));
        }
      }
      return true;
    }
    this.biteLook -= dt;
    if (this.biteLook <= 0) {
      this.biteLook = BITE_LOOK;
      this.canBite = false;
      this.headAt(this._a);
      this.hooks.foes((p) => {
        if (p.distanceTo(this._a) < BITE_REACH) this.canBite = true;
      });
    }
    if (!this.canBite) return false;
    const neck = this.root?.getObjectByName('j_15_neck');
    if (this.input.isMouseDown(0) && neck && this.anim?.playOver('bite', neck, BITE_SPEED)) {
      this.bitten.clear();
      this.wounded.clear();
      this.endFlame();
    }
    return this.input.isMouseDown(0);
  }
  private readonly wounded = new Set<object>();

  private landingPlace(p: THREE.Vector3, yaw: number): THREE.Vector3 | null {
    for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4, Math.PI]) {
      const x = p.x - Math.sin(yaw + turn) * 6;
      const z = p.z - Math.cos(yaw + turn) * 6;
      this.collision.raycast(this._a.set(x, p.y + 2.5, z), this._b.set(0, -1, 0), 7, this._hit);
      if (!this._hit.hit || this._hit.normal.y < 0.8) {
        continue;
      }
      const ground = this._hit.point.clone();
      this.collision.raycast(this._a.set(x, ground.y + 1.5, z), this._b.set(0, 1, 0), 28, this._hit);
      if (!this._hit.hit) {
        return ground;
      }
    }
    return null;
  }

  /**
   * A scene without a camera leads him (Grotto 58: he flies through the opened gate and lands beside Rynn). `position` is the scene's
   * key (his object's middle, `above` over his feet); null: he stands where he is. False: Rynn rides him, he is hers.
   */
  lead(position: THREE.Vector3 | null, yaw: number, clip: string, above: number): boolean {
    if (!this.root || this.active || this.state === 'mounting') return false;
    if (!position) {
      this.moveTo([this.pos.x, this.pos.y, this.pos.z], yaw);
      this.state = 'waiting';
      return true;
    }
    this.known = true;
    this.bound = false;
    this.root.visible = true;
    this.state = 'led';
    this.pos.copy(position);
    this.pos.y -= above;
    this.yaw = this.prevYaw = yaw;
    const own = LED_CLIPS[clip] ?? clip;
    this.anim?.play(own, 0.4, own === 'landing' || own === 'fly_to_hover');
    return true;
  }

  /** Runs in every mode: Arokh's animation and his arrival. */
  updateAlways(dt: number): void {
    this.stepAnswer(dt);
    if (!this.root || !this.anim) {
      return;
    }
    if (!this.active) {
      if (this.state === 'called' && (this.setsOff -= dt) <= 0) {
        this.timer += dt;
        const u = Math.min(1, this.timer / this.callTime);
        const k = u * u * (3 - 2 * u); // eases out of the start and into the landing
        // Straight from where he started to the landing place, over an arc when he takes off from the ground.
        this.pos.lerpVectors(this.callFrom, this.callTarget, k);
        this.pos.y += this.callArc * 4 * k * (1 - k) + LANDING_HEIGHT * k; // he comes to 4 m over the place and lands from there
        // He faces where he flies, and turns to face Rynn over the last fifth.
        if (u > 0.8) this.yaw += angle(this.yaw, this.landYaw) * Math.min(1, dt * 4);
        this.pos.y = Math.max(this.pos.y, this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y) + WATER_CLEARANCE);
        if (u < 1) this.anim.play(u < 0.6 ? 'soar' : 'hover', 0.4);
        else if (this.settle < 0) {
          this.startLanding(LANDING_HEIGHT);
          this.landY = this.callTarget.y + LANDING_HEIGHT;
        }
        if (u >= 1) {
          this.landY += this.sinkOn(dt) * dt;
          this.pos.y = Math.max(this.callTarget.y, this.landY);
        } else this.flap(dt);
        if (u >= 1 && this.landY <= this.callTarget.y) {
          this.settle = -1;
          this.state = 'waiting';
          this.anim.play('idle', 0.5);
          if (this.greets) this.say('Meet At Cave Entrance Sounds');
          this.greets = false;
        }
      }
      this.root.position.copy(this.pos);
      this.stepFooting(dt);
      this.turnRoot(this.yaw);
      this.rotor.rotation.set(0, 0, 0);
    }
    if (this.root.visible) {
      this.anim.update(dt);
      this.riderAnim?.update(dt);
    }
  }

  private flap(dt: number): void {
    this.flapTimer -= dt;
    if (this.flapTimer <= 0) {
      this.flapTimer = this.anim?.current === 'hover' ? 0.75 : 1;
      this.say('Wing Flap Sounds');
    }
  }

  // -- riding ---------------------------------------------------------------

  enter(): void {
    if (!this.root || !this.anim) {
      return;
    }
    this.active = true;
    this.caveId = null;
    this.state = 'mounting';
    this.timer = 0;
    this.throttle = this.strafe = this.climb = this.yawRate = this.pitch = this.roll = 0;
    this.slopeGain = 1;
    this.velocity.set(0, 0, 0);
    this.aimYaw = this.yaw;
    this.aimPitch = 0.05;
    this.camBlend = this.resume ? 1 : 0; // seated by a new level or a loaded game: no camera flight from where it last was
    this.hud.setVisible(true);

    const rider = this.hooks.rider();
    this.riderGroup.clear();
    this.riderAnim = null;
    if (rider) {
      const body = SkeletonUtils.clone(rider.body);
      atRest(body);
      body.position.set(0, this.riderOffsetY, 0);
      body.traverse((o) => {
        o.frustumCulled = false;
      });
      this.riderGroup.add(body);
      this.riderAnim = new ClipPlayer(body, rider.clips);
    }
    this.riderGroup.position.copy(MOUNT_START);
    this.riderGroup.rotation.set(0, Math.PI, 0);
    this.root.add(this.riderGroup);
    if (this.resume) {
      // A loaded game: in the saddle at once, on the ground or in the air as saved.
      this.state = this.resume;
      this.resume = null;
      this.sit();
      this.anim.play(this.state === 'air' ? 'hover' : 'idle', 0);
      return;
    }
    this.riderAnim?.play('mount', 0, true, MOUNT_SPEED);
    this.anim.play('mount', 0.2, true, MOUNT_SPEED);
  }

  private sit(): void {
    this.riderGroup.position.set(0, 0, 0);
    this.riderGroup.rotation.set(0, 0, 0);
    (this.saddle ?? this.root)?.add(this.riderGroup);
    this.riderAnim?.play('ride', 0);
  }

  exit(out?: ModeTransferState): void {
    this.endFlame();
    if (out && this.root) {
      // Beside his left shoulder, or the right one when a wall is there.
      this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 1.4), this._b.copy(this._right).negate(), 3.2, this._hit);
      out.position.copy(this.pos).addScaledVector(this._right, this._hit.hit ? 2.6 : -2.6);
      this.collision.raycast(this._a.copy(out.position).setY(this.pos.y + 2), this._b.set(0, -1, 0), 6, this._hit);
      if (this._hit.hit) {
        out.position.y = this._hit.point.y + 0.05;
      } else {
        out.position.copy(this.pos);
      }
      out.yaw = this.yaw;
    }
    this.riderGroup.removeFromParent();
    this.riderAnim = null;
    this.active = false;
    this.state = 'waiting';
    if (!this.fallen) this.anim?.play('idle', 0.3); // shot down he stays lying as he fell
    this.hud.setVisible(false);
  }

  /** What a trap or a boulder can touch: his feet and size while Rynn rides him, else null. */
  body(): { feet: THREE.Vector3; radius: number; height: number } | null {
    if (!this.active || this.state === 'falling') return null;
    this._body.feet.copy(this.pos);
    return this._body;
  }
  /** His speed over the last step (m/s). */
  velocityNow(out: THREE.Vector3): THREE.Vector3 {
    return out.subVectors(this.pos, this.prev).multiplyScalar(60);
  }

  private readonly _body = { feet: new THREE.Vector3(), radius: RADIUS, height: HEIGHT };

  damage(amount: number): void {
    if (!this.active || this.state === 'falling') {
      return;
    }
    const before = this.hp / this.maxHp();
    this.hp = Math.max(0, this.hp - amount);
    // Falling below a quarter he says so instead of crying out (0x10058400).
    this.say(before > 0.25 && this.hp > 0 && this.hp / this.maxHp() < 0.25 ? 'Health Low Sounds' : 'Got Hit Sounds');
    if (this.hp <= 0) {
      this.state = 'falling';
      this.timer = 0;
      if (!this.anim?.play('fall_start', 0.2, true)) this.anim?.play('fall_loop', 0.3);
    }
  }

  /** He stands there without her: creatures he strikes fight him (0x101148e0: he is of the same kind of object as Rynn, 2). */
  standsAlone(): { root: THREE.Object3D; dead: boolean; radius: number } | null {
    if (!this.root || !this.root.visible || !this.known || this.captive || this.active || this.fallen || this.state !== 'waiting') return null;
    const alone = (): boolean => !this.active && !this.fallen && this.hp > 0 && this.state === 'waiting';
    return { root: this.root, get dead() { return !alone(); }, radius: RADIUS };
  }

  /** A creature's blow while she is not with him (0x10058400 asks for no rider); his death is hers too. */
  hurtAlone(amount: number): void {
    if (!this.standsAlone() || this.hp <= 0) return;
    const before = this.hp / this.maxHp();
    this.hp = Math.max(0, this.hp - amount);
    this.say(before > 0.25 && this.hp > 0 && this.hp / this.maxHp() < 0.25 ? 'Health Low Sounds' : 'Got Hit Sounds');
    if (this.hp > 0) return;
    this.fallen = true;
    this.anim?.play('fall_impact', 0.2, true);
    this.hooks.crashed();
  }

  /** When "Fly-->Hover" began (this.timer). */
  private hoverFrom = 0;
  /** Drawn only: his body turned towards where he runs. */
  private lean = 0;
  /** Seconds since he last touched the ground flying (counting down), and the slope of it along his way. */
  private skim = 0;
  private floorPitch = 0;

  /**
   * What he can breathe: pairs of a main weapon (left mouse) and an alternative one (right mouse), as dragon.rfl keeps them
   * (0x10056550, message 0x1005): a new pair is added at the end and chosen at once; all share his one store of energy.
   */
  private powers: Array<{ taken: string; name: string; main: string; alt: string }> = [{ ...FIRE }];
  private power = 0;
  private classes: Record<string, { rfl?: number; fields: Record<string, unknown> }> = {};
  private altTimer = 0;
  private altHeld = false;

  private learn(classKey: string): void {
    const f = this.classes[classKey]?.fields ?? {};
    const ref = (v: unknown): string => (v as { class?: string } | undefined)?.class ?? '';
    const main = ref(f.Weapon);
    if (!main) return;
    // Both fire crystals teach what he can do from the start.
    let at = this.powers.findIndex((p) => p.main === main || (p.main === FIRE.main && this.classes[main]?.rfl === FIREBALL_CLASS));
    if (at < 0) {
      const named = Object.values(this.classes).find((c) => ref(c.fields?.Weapon) === main && typeof c.fields.DisplayName === 'string');
      const name = String(f.DisplayName ?? named?.fields.DisplayName ?? (main.includes('magma') ? 'Magma' : 'Fire'));
      at = this.powers.push({ taken: classKey, name, main, alt: ref(f['Alt. Weapon']) }) - 1;
    }
    this.power = at;
  }

  /** In a no-fly zone (detector task 3, flag +0x560 of Arokh): he cannot take off, and lands when he comes near the ground. */
  noFly = false;

  /** The next (or the one before) of his powers. */
  breathCount(): number {
    return this.powers.length;
  }

  private nextPower(step: number): void {
    if (this.powers.length < 2) return;
    this.power = (this.power + step + this.powers.length) % this.powers.length;
    this.fireTimer = Math.max(this.fireTimer, 0.1);
  }

  /** A new game: he knows fire only. */
  forgetPowers(): void {
    this.powers = [{ ...FIRE }];
    this.power = 0;
  }

  /** He flew into a power-up: it may heal him, and he keeps what it teaches him. */
  powerUp(classKey: string, health: number): void {
    if (health > 0) this.hp = Math.min(this.maxHp(), this.hp + health);
    this.learn(classKey);
  }

  /** The level's scripts put him somewhere else to wait (cave exits); never while Rynn rides him. */
  moveTo(position: readonly [number, number, number], yaw: number, takesOff?: THREE.Vector3): void {
    if (!this.root || !this.known || this.active) return;
    this.endGuard();
    this.pos.set(position[0], position[1], position[2]);
    this.prev.copy(this.pos);
    this.yaw = this.prevYaw = yaw;
    this.root.position.copy(this.pos);
    this.state = 'waiting';
    this.stepFooting(1);
    this.turnRoot(yaw);
    this.anim?.play('idle', 0.3);
    // "Dragon Takes Off Upon Teleport?": from there he flies to her (0x1004ff00).
    const place = takesOff && this.pos.distanceTo(takesOff) > MOUNT_RANGE + 3 ? this.landingPlace(takesOff, yaw + Math.PI) : null;
    this.greets = takesOff !== undefined;
    if (place) this.flyTo(place, yaw + Math.PI);
    else if (this.greets) {
      this.greets = false;
      this.say('Meet At Cave Entrance Sounds');
    }
  }

  /** The cave entrance Rynn went in by, while she is inside. */
  private caveId: number | null = null;

  /**
   * She goes into a cave: he flies to its entrance and waits there. She comes out by another: he is there and flies to her; by the same
   * one: he stays as he is (original 0x1004fcb0, 0x1004fea0). With her on his back nothing happens.
   */
  cave(way: { id: number; inside: boolean; at: readonly [number, number, number]; comes: boolean; takesOff: boolean }, rynn: THREE.Vector3): void {
    if (!this.root || !this.known || this.captive || this.bound || this.active || this.fallen || this.state === 'mounting' || this.state === 'led') return;
    const at = new THREE.Vector3(way.at[0], way.at[1], way.at[2]);
    this.collision.raycast(this._a.copy(at).setY(at.y + 1), this._b.set(0, -1, 0), 60, this._hit);
    const grounded = this._hit.hit;
    if (grounded) at.copy(this._hit.point);
    if (way.inside) {
      if (this.caveId !== null) return;
      this.caveId = way.id;
      if (!grounded) {
        const near = this.landingPlace(at, Math.atan2(rynn.x - at.x, rynn.z - at.z));
        if (!near) return;
        at.copy(near);
      }
      if (this.pos.distanceTo(at) < CAVE_NEAR_M) return;
      this.greets = false;
      this.flyTo(at, Math.atan2(rynn.x - at.x, rynn.z - at.z));
    } else if (this.caveId !== null) {
      const same = this.caveId === way.id;
      this.caveId = null;
      if (way.comes && !same) this.moveTo([at.x, at.y, at.z], this.yaw, way.takesOff ? rynn : undefined);
    }
  }

  /** Shot down: he lies where he fell until the game goes on from an earlier point. */
  private fallen = false;

  isFallen(): boolean {
    return this.fallen;
  }

  heal(): void {
    this.hp = this.maxHp();
    if (this.fallen) {
      this.fallen = false;
      this.roll = this.pitch = 0;
      this.anim?.play('idle', 0.3);
    }
  }

  fixedUpdate(dt: number): void {
    if (!this.root || !this.anim) {
      return;
    }
    this.stepFooting(dt);
    this.prev.copy(this.pos);
    this.prevYaw = this.yaw;
    Object.assign(this.held, { pitch: this.pitch, lean: this.lean, roll: this.roll, throttle: this.throttle });
    this.timer += dt;
    if (!this.flameAsked) this.endFlame();
    this.flameAsked = false;
    this.energy = Math.min(this.stat('energyMax', 100), this.energy + this.stat('energyRecharge', 10) * dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);

    if (this.state === 'mounting') {
      if (this.timer >= this.anim.duration('mount') / MOUNT_SPEED) {
        this.sit();
        this.state = 'ground';
        this.anim.play('idle', 0.3);
        this.maySay('Done Mounting Sounds', 'Percent Chance of Done Mounting Sound (0-100)', 15);
        this.hooks.toast(this.input.isTouchMode() ? 'Up: take off · Use: dismount' : 'Space: take off · E: dismount');
      }
    } else if (this.state === 'dismounting') {
      if (this.timer >= 0.9) {
        this.maySay('Done Dismounting Sounds', 'Done Dismount Snd Chance (1-100)', 20);
        this.hooks.dismounted();
        return;
      }
    } else if (this.state === 'falling') {
      if (this.anim.current === 'fall_impact') {
        // On the ground: his impact clip, then the ride is over.
        this.velocity.set(0, 0, 0);
        if (this.timer >= this.anim.duration('fall_impact')) {
          this.fallen = true;
          this.hooks.crashed();
          return;
        }
      } else {
        this.velocity.y -= 12 * dt;
        this.roll += dt;
        this.move(dt, false);
        if (this.anim.current === 'fall_start' && this.timer >= this.anim.duration('fall_start')) this.anim.play('fall_loop', 0.1);
        if (this._solve.grounded || this.timer > 6) {
          if (!this._solve.grounded || !this.anim.play('fall_impact', 0.1, true)) {
            this.fallen = true;
            this.hooks.crashed();
            return;
          }
          this.timer = 0;
          this.roll = this.pitch = 0;
        }
      }
    } else if (this.state === 'ground') {
      this.stepGround(dt);
    } else {
      this.stepAir(dt);
    }

    this.hud.setValues(
      (100 * this.hp) / this.maxHp(),
      (100 * this.energy) / this.stat('energyMax', 100),
    );
    this.hud.setPower(this.powers[this.power].name);
  }

  private axis(plus: string, plus2: string, minus: string, minus2: string, touch: number): number {
    const on = (a: string, b: string): number => (this.input.isKeyDown(a) || this.input.isKeyDown(b) ? 1 : 0);
    return THREE.MathUtils.clamp(on(plus, plus2) - on(minus, minus2) + touch, -1, 1);
  }

  private stepGround(dt: number): void {
    const ahead = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', this.input.getTouchMoveY());
    const side = this.axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft', this.input.getTouchMoveX());
    const run = this.input.isKeyDown('ShiftLeft') || this.input.isTouchRunning();
    const walk = this.stat('walkSpeed', 6);
    const top = ahead > 0 && run ? this.stat('runSpeed', 10) : walk;
    this.throttle = approach(this.throttle, ahead * top, this.stat('throttleAccel', 10) * 1.6 * dt);
    this.strafe = approach(this.strafe, side * walk * 0.8, 24 * dt);
    const yawBefore = this.yaw;
    // Standing too he turns after the mouse and steps round (original 0x10052bc0: his turning clips from 0.2 rad/s). Until 25 Dec 2026 he stood like a statue.
    this.turnTo(this.aimYaw, dt, ahead !== 0 || side !== 0 ? 1.6 : 1);
    // Running askew his body points where he goes, else his feet slide sideways (ours; the original shows its sideways clip).
    const askew = this.throttle > 1 ? -Math.atan2(this.strafe, this.throttle) : 0;
    this.lean += (askew - this.lean) * (1 - Math.exp(-8 * dt));
    const turnRate = angle(yawBefore, this.yaw) / Math.max(1e-3, dt);
    const turning = Math.abs(turnRate) > 0.2 ? Math.sign(turnRate) : 0;
    this.pitch *= Math.exp(-6 * dt);
    this.roll *= Math.exp(-8 * dt);
    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fall = this.velocity.y - 20 * dt;
    this.velocity.copy(this._fwd).multiplyScalar(this.throttle).addScaledVector(this._right, this.strafe);
    this.velocity.y = fall;
    this.move(dt, true);

    const clip =
      this.throttle > 7.5 ? 'run'
      : this.throttle > 0.5 ? 'walk'
      : this.throttle < -0.5 ? 'walk_back'
      : this.strafe > 0.5 ? 'strafe_r'
      : this.strafe < -0.5 ? 'strafe_l'
      : turning !== 0 && this.anim?.duration('ground_turn_l') ? (turning > 0 ? 'ground_turn_l' : 'ground_turn_r')
      : 'idle';
    this.anim?.play(clip, 0.25);
    if (!this.stepBite(dt)) this.breathe(dt);

    if (this.input.wasKeyPressed('Space')) {
      const room = this.roomAbove();
      if (this.noFly) {
        this.say("Can't Fly Sounds");
      } else if (!room) {
        this.say("Can't Fly Sounds");
        this.hooks.toast('Not enough room to take off');
      } else {
        this.state = 'air';
        this.climb = 9;
        this.timer = 0;
        this.maySay('Take Off Sounds', 'Take Off Sound Chance (0-100)', 4);
        this.anim?.play('fly', 0.2);
      }
    } else if (this.input.wasKeyPressed('KeyE')) {
      this.state = 'dismounting';
      this.timer = 0;
      this.throttle = this.strafe = 0;
      this.riderAnim?.play('dismount', 0.1, true, 1.5);
      this.anim?.play('dismount', 0.2, true, 1.5);
    } else if (!this._solve.grounded && this.velocity.y < -9) {
      this.state = 'air'; // walked over an edge: spread the wings
      this.climb = 0;
      this.timer = 0;
    }
  }

  private stepAir(dt: number): void {
    const input = this.input;
    const ahead = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', input.getTouchMoveY());
    const side = this.axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft', input.getTouchMoveX());
    const down = input.isKeyDown('KeyC') || input.isKeyDown('ControlLeft');
    const lift = (input.isKeyDown('Space') ? 1 : 0) - (down ? 1 : 0);
    const boost = input.isKeyDown('ShiftLeft') || input.isTouchRunning();

    // 0x10081380: straight up "Climb Factor" (0.5) of his speed is left, straight down it is "Dive Factor" (3) times as much; that comes
    // and goes by half each second. Every speed closes a share of what is missing per second (its "Accel" in lu/s^2 is that share).
    const rise = Math.sin(this.pitch) * (ahead < 0 ? -1 : 1);
    const slope = rise > 0 ? this.stat('climbFactor', 0.5) : this.stat('diveFactor', 3);
    this.slopeGain += (1 + (slope - 1) * Math.abs(rise) - this.slopeGain) * Math.min(1, dt * SLOPE_EASE);
    const plain = this.stat('cruiseSpeed', 18) * this.slopeGain;
    // Shift is ours: a third gear on the level, which adds nothing to a steep dive.
    const top = boost ? Math.max(plain, this.stat('boostSpeed', 27) * Math.min(1, this.slopeGain)) : plain;
    const want = ahead >= 0 ? ahead * top : ahead * this.stat('reverseSpeed', 13) * this.slopeGain;
    const gain = Math.abs(want) > Math.abs(this.throttle) ? this.stat('throttleAccel', 10) : this.stat('throttleDecel', 10);
    this.throttle += (want - this.throttle) * Math.min(1, (gain / M_PER_LU) * dt);
    this.strafe += (side * this.stat('strafeSpeed', 18) - this.strafe) * Math.min(1, SIDE_EASE * dt);
    this.climb += (lift * this.stat('hoverClimbSpeed', 16) - this.climb) * Math.min(1, (this.stat('climbAccel', 40) / M_PER_LU) * dt);
    if (this.settle >= 0) {
      if (this.state === 'landing' && lift <= 0 && ahead === 0 && side === 0) this.climb = this.sinkOn(dt);
      else {
        this.settle = -1; // she wants to fly on
        this.climb = Math.max(0, this.climb);
        if (this.state === 'landing') this.state = 'air';
      }
    } else if (lift <= 0 && ahead === 0 && side === 0 && this.timer > 0.5 && Math.abs(this.throttle) < LANDING_SPEED && (this.state === 'landing' || down)
      && this.canLandWithin(LANDING_HEIGHT + 0.5)) {
      this.state = 'landing';
      this.landingFrom = this.pos.y;
      this.landingFor = 0;
      this.startLanding(Math.max(0.1, this.pos.y - this._hit.point.y));
      this.climb = this.sink;
    }

    const moving = Math.min(1, Math.abs(this.throttle) / 6);
    // Hovering he turns up to "Roll Speed" (2 turns a second, by pi: 360 degrees), and the less so the faster he flies (0x10051370).
    const free = Math.max(0, 1 - Math.abs(this.throttle) / this.stat('cruiseSpeed', 18));
    this.turnTo(this.aimYaw, dt, 1 + free * (this.stat('rollSpeedTurns', 2) * 180 / (this.stat('turnRateDeg', 75) * 1.25) - 1));
    let wantPitch = this.throttle < 0 ? 0 : -this.aimPitch * moving;
    this.lean *= Math.exp(-6 * dt);
    this.skim = Math.max(0, this.skim - dt);
    const alongFloor = this.skim > 0 && wantPitch < this.floorPitch;
    if (alongFloor) wantPitch = this.floorPitch; // his nose follows the ground instead of boring into it
    this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-this.stat('pitchDamping', 6) * (alongFloor ? 2 : 0.6) * dt));
    const bank = THREE.MathUtils.clamp(this.yawRate * 0.55 * moving - (this.strafe / 18) * (this.throttle > 6 ? 0.225 : 0.35), -0.95, 0.95);
    this.roll += (bank - this.roll) * (1 - Math.exp(-this.stat('rollDamping', 8) * 0.5 * dt));

    const cp = Math.cos(this.pitch);
    this._fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.velocity.copy(this._fwd).multiplyScalar(this.throttle).addScaledVector(this._right, this.strafe);
    this.velocity.y += this.climb;
    if (this.velocity.y < 0) {
      // Over water the original takes his way down from him, from 32 m on and wholly at 2 m (0x10051370; only over water: 0x10054bd0).
      const above = this.pos.y + BODY_Y - this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y);
      if (above < 32) this.velocity.y *= THREE.MathUtils.clamp((above - 2) / 30, 0, 1);
    }
    if (this.state === 'landing' && this.landAt) {
      this._a.subVectors(this.landAt, this.pos).setY(0);
      const off = this._a.length();
      if (off > 0.3) this.velocity.addScaledVector(this._a, Math.min(4, off * 2) / off);
    }
    const before = this.velocity.length();
    this.move(dt, false);
    const after = this.velocity.length();
    // What pressed him down is spent at the ground: kept, it had to be undone first and he answered 0.8 s late.
    if (this._solve.grounded) {
      const n = this._solve.groundNormal;
      this.climb = Math.max(0, this.climb);
      this.floorPitch = Math.atan2(n.x * Math.sin(this.yaw) + n.z * Math.cos(this.yaw), Math.max(0.2, n.y));
      this.skim = 0.2;
    }
    if (this._solve.hitCeiling) this.climb = Math.min(0, this.climb);

    // Scraping along a rock is fine; losing most of the speed against one is a crash.
    if (this._solve.hitWall && before > 11 && after < before * 0.6 && this.timer > 0) {
      this.throttle *= 0.25;
      this.say('Crash Sounds');
      this.anim?.play('crash', 0.1, true);
      this.timer = -0.6; // let the crash clip play
    }

    const wantsDown = down || this.state === 'landing' || Math.abs(this.throttle) < 4;
    if (this._solve.grounded && this._solve.groundNormal.y > 0.75 && wantsDown && lift <= 0) {
      this.state = 'ground';
      this.settle = -1;
      this.landAt = null;
      this.climb = 0;
      this.velocity.y = 0;
      this.throttle = Math.min(this.throttle, this.stat('runSpeed', 10));
      this.anim?.play('idle', 0.5);
      return;
    }
    if (input.wasKeyPressed('KeyE')) {
      if (this.canLandWithin(22)) {
        this.state = 'landing';
        this.landingFrom = this.pos.y;
        this.landingFor = 0;
      } else {
        this.cannotLand();
      }
    }
    // 0x10054bd0: in a no-fly zone, and wherever there is less than "No-Fly Headroom" between the ground and rock over it, he lands by himself
    // as soon as he is so near the ground.
    const low = this.underLowRoof();
    if ((this.noFly || low) && this.state === 'air' && (low || lift <= 0) && this.timer > 0.5) {
      if (this.canLandWithin(NO_FLY_LANDS_BELOW + 0.5)) {
        this.state = 'landing';
        this.landingFrom = this.pos.y;
        this.landingFor = 0;
      }
    }
    if (this.state === 'landing') {
      if (!this.noFly && !low && (ahead !== 0 || lift > 0)) {
        this.state = 'air';
        this.landAt = null;
      } else {
        if (this.settle < 0) this.climb = approach(this.climb, -7, 40 * dt);
        // Hanging on a ledge or a rock he comes no lower: he flies on and says so, instead of landing for ever.
        this.landingFor += dt;
        if (this.landingFor > 0.8) {
          const aside = this.landAt ? Math.hypot(this.landAt.x - this.pos.x, this.landAt.z - this.pos.z) : Infinity;
          if (this.landingFrom - this.pos.y < 0.3 && aside < this.landAside - 0.5) this.landAside = aside; // on his way there
          else if (this.landingFrom - this.pos.y < 0.3 && !this.landAt && this.findLanding()) this.landAside = Infinity;
          else if (this.landingFrom - this.pos.y < 0.3) {
            this.landAt = null;
            this.settle = -1;
            this.state = 'air';
            this.climb = 0;
            if (!this.noFly && !low) this.cannotLand();
          }
          this.landingFrom = this.pos.y;
          this.landingFor = 0;
        }
      }
    }

    if (this.timer >= 0 && this.settle < 0) {
      // The original's choice (0x10051370): slowing down, "Fly-->Hover" plays to its end, then he hovers; sideways and
      // up have clips of their own; he soars only diving, nose under the soar angle; between the two speeds he goes on
      // with what he does.
      const now = this.anim?.current ?? '';
      const soars = Math.sin(this.pitch) < -(now === 'soar' ? 0.1 : this.stat('soarAngle', 0.3));
      const slowing = this.anim ? this.anim.duration('fly_to_hover') : 0;
      let clip: string;
      if (now === 'fly_to_hover' && this.timer >= this.hoverFrom && this.timer - this.hoverFrom < slowing) clip = now;
      else if (now === 'fly_to_hover') clip = 'hover';
      else if (side < 0) clip = 'air_strafe_l';
      else if (side > 0) clip = 'air_strafe_r';
      else if (lift > 0 && this.anim?.duration('air_strafe_up')) clip = 'air_strafe_up';
      else if (this.throttle > this.stat('flyAnimSpeed', 6)) clip = soars && ahead > 0 ? 'soar' : 'fly';
      else if (this.throttle < -0.1) clip = 'hover_back';
      else if (this.throttle < this.stat('hoverAnimSpeed', 2)) clip = now === 'hover' || slowing <= 0 ? 'hover' : 'fly_to_hover';
      else clip = now === 'fly' || now === 'soar' || now === 'hover' ? now : 'fly';
      // Hammering the keys must not hammer his wings: another flight clip begins when it has been wanted for a moment (ours).
      if (clip === now || clip !== this.wishClip) this.wishFor = 0;
      this.wishClip = clip;
      this.wishFor += dt;
      if (clip !== now && this.wishFor < CLIP_STEADY && FLIGHT_CLIPS.has(now) && FLIGHT_CLIPS.has(clip)) clip = now;
      if (clip === 'fly_to_hover' && now !== clip) this.hoverFrom = this.timer;
      this.anim?.play(clip, clip === 'fly_to_hover' || now === 'fly_to_hover' ? 0.15 : 0.35, clip === 'fly_to_hover', clip === 'fly' && (boost || this.pitch > 0.3) ? 1.35 : 1);
      if (clip !== 'soar') {
        this.flap(dt);
      }
    }
    this.breathe(dt);
  }

  /** Time left of the landing clip while he comes down (-1: he is not landing), and how fast he sinks. */
  private settle = -1;
  private sink = 0;
  private landY = 0;

  /** The original (0x1004a630): from 4 m over the ground on the clip "Landing" plays, wings folding, from further on the lower he already is. */
  private startLanding(height: number): void {
    const share = THREE.MathUtils.clamp(height / LANDING_HEIGHT, 0.05, 1);
    this.settle = LANDING_TIME * share;
    this.sink = (-1.8 * height) / this.settle;
    this.anim?.play('landing', 0.25, true, 1, LANDING_TIME - this.settle);
  }

  /** One step of sinking (0x10051370). */
  private sinkOn(dt: number): number {
    this.settle = Math.max(0, this.settle - dt);
    this.sink -= this.sink * 0.3 * dt;
    return Math.min(this.sink, -1);
  }

  private readonly _was = new THREE.Vector3();
  private readonly _leap = new THREE.Vector3();
  private readonly _shore: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private landingFrom = 0;
  private landingFor = 0;

  /** Where he settles when a ledge or a wall under his wings keeps him from coming down where he is, and how far it still was. */
  private landAt: THREE.Vector3 | null = null;
  private landAside = Infinity;

  /** The nearest place beside him with flat ground and room for his body, which he can get to in a straight line. */
  private findLanding(): boolean {
    const hit = this._hit, from = this._a, way = this._b;
    for (let r = 2; r <= 14; r += 2) {
      for (let k = 0; k < 12; k += 1) {
        const a = this.yaw + (k * Math.PI) / 6, x = this.pos.x - Math.sin(a) * r, z = this.pos.z - Math.cos(a) * r;
        this.collision.raycast(from.set(this.pos.x, this.pos.y + BODY_Y, this.pos.z), way.set(x - this.pos.x, 0, z - this.pos.z).normalize(), r + RADIUS, hit);
        if (hit.hit) continue;
        let flat = true, floor = NaN;
        for (let c = 0; c < 5 && flat; c += 1) { // his middle and four sides
          const ox = c === 1 ? RADIUS : c === 2 ? -RADIUS : 0, oz = c === 3 ? RADIUS : c === 4 ? -RADIUS : 0;
          this.collision.raycast(from.set(x + ox, this.pos.y + BODY_Y, z + oz), way.set(0, -1, 0), 30, hit);
          flat = hit.hit && hit.normal.y > 0.75;
          if (c === 0) floor = hit.point.y;
          else if (Math.abs(hit.point.y - floor) > 1.5) flat = false;
        }
        if (!flat || this.hooks.waterSurfaceAt(x, z, this.pos.y) > floor + 0.05) continue;
        this.landAt = new THREE.Vector3(x, floor, z);
        return true;
      }
    }
    return false;
  }

  /** Flat ground within `depth` metres under him, and no water over it: on water he would hover and never touch the ground (Grotto, 25 Dec 2026). */
  private canLandWithin(depth: number): boolean {
    this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 0.5), this._b.set(0, -1, 0), depth, this._hit);
    return this._hit.hit && this._hit.normal.y > 0.75
      && this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y) <= this._hit.point.y + 0.05;
  }

  /** Less than "No-Fly Headroom" from the ground under him to the rock over him (landscape only: a tree or a bridge is no roof). */
  private underLowRoof(): boolean {
    this._hit.hit = false;
    this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 0.5), this._b.set(0, -1, 0), NO_FLY_LANDS_BELOW + 1, this._hit);
    if (!this._hit.hit) return false;
    const ground = this._hit.point.y;
    this._hit.hit = false;
    this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 0.5), this._up, NO_FLY_HEADROOM - (this.pos.y + 0.5 - ground), this._hit);
    return this._hit.hit && this.collision.lastHitLand();
  }

  private cannotLand(): void {
    this.say("Can't Land Sounds");
    this.hooks.toast('Fly lower over flat ground to land');
  }

  private turnTo(target: number, dt: number, rate: number): void {
    const limit = THREE.MathUtils.degToRad(this.stat('turnRateDeg', 75)) * 1.25 * rate;
    const want = THREE.MathUtils.clamp(angle(this.yaw, target) * 3.5, -limit, limit);
    this.yawRate += (want - this.yawRate) * (1 - Math.exp(-this.stat('turnDamping', 8) * dt));
    this.yaw += this.yawRate * dt;
  }

  private move(dt: number, walking: boolean): void {
    const was = this._was.copy(this.pos);
    this.pos.addScaledVector(this.velocity, dt);
    const { min, max } = this.bounds;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, min.x + 3, max.x - 3);
    // The original (0x10055ab0): not over the level's "Flight Ceiling", of which 2 m are kept free, and he starts to give way 4 m before that.
    const top = Math.max(min.y + 8, Math.min(max.y + 45, this.ceiling - 2 - BODY_Y));
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, min.y, Math.max(top, Math.min(was.y, top + 200)));
    if (this.pos.y > top - 4 && this.velocity.y > 0) {
      const free = THREE.MathUtils.clamp((top - this.pos.y) / 4, 0, 1);
      this.pos.y = was.y + (this.pos.y - was.y) * free;
      this.velocity.y *= free;
      this.climb = Math.min(this.climb, this.climb * free);
    } else if (this.pos.y > top + 0.5) this.pos.y = Math.max(top, was.y - 6 * dt); // came in too high: he sinks under it
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, min.z + 3, max.z - 3);
    this.collision.resolveCapsule(this.pos, this.velocity, RADIUS, HEIGHT, walking ? 0.9 : 0, walking, this._solve);
    // Pushed out of a narrow place on its other side: he leapt through the wall (2 of 4,300 flights at full speed into the Grotto's rocks).
    const leap = this._leap.subVectors(this.pos, was), far = leap.length();
    if (far > 0.25) {
      // Fast past the edge of a thin ledge no single step is long enough to be a leap, yet his body was on its other side (Grotto, 446 146 325):
      // looked for at two heights of his body, whatever the length of the step.
      const leapt = far > Math.max(1, this.velocity.length() * dt * 1.5 + 0.6);
      this._b.copy(leap).divideScalar(far);
      for (const up of [1, HEIGHT / 2]) {
        this._hit.hit = false;
        this.collision.raycast(this._a.copy(was).setY(was.y + up), this._b, far, this._hit);
        if (!this._hit.hit) continue;
        this.pos.copy(was);
        if (leapt) {
          this.velocity.set(0, 0, 0);
          this.throttle = this.strafe = this.climb = 0;
        } else {
          const into = this.velocity.dot(this._hit.normal);
          if (into < 0) this.velocity.addScaledVector(this._hit.normal, -into);
          this._solve.hitWall = true;
        }
        break;
      }
    }
    // Outside every layer of the level he is put back where he last was inside (0x10053ea0).
    if (!this.inLevel(this.pos) && this.inLevel(was)) {
      this.pos.copy(was);
      this.velocity.set(0, Math.min(0, this.velocity.y), 0);
      this.throttle = this.strafe = 0;
    }
    const surface = this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y);
    let water = surface + WATER_CLEARANCE;
    if (this.pos.y < water && surface > this.pos.y + BODY_Y) {
      // A pool on the rock over him is not his water (Grotto: it lifted him 6 m, through the ceiling).
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + BODY_Y), this._b.set(0, 1, 0), surface - this.pos.y - BODY_Y, this._shore);
      if (this._shore.hit) water = -Infinity;
    }
    if (this.pos.y < water) {
      // Dry ground and shores a little over the water are his to walk and land on: he keeps clear only as far as the water is deep (to 1.2 m).
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 1.5), this._b.set(0, -1, 0), WATER_CLEARANCE * 2 + 1.5, this._shore);
      if (this._shore.hit) water = surface + THREE.MathUtils.clamp(surface - this._shore.point.y, 0, WATER_CLEARANCE);
    }
    if (this.pos.y < water) {
      this.pos.y = water;
      this.velocity.y = Math.max(0, this.velocity.y);
      this.climb = Math.max(0, this.climb);
    }
  }

  private breathe(dt: number): void {
    if (this.input.wasKeyPressed('KeyV') || this.input.wasKeyPressed('BracketRight')) this.nextPower(1);
    else if (this.input.wasKeyPressed('BracketLeft')) this.nextPower(-1);
    const p = this.powers[this.power];
    if (p.main !== FIRE.main) {
      this.breathePower(p, dt);
      return;
    }
    this.flameBreath(dt);
    const cost = this.stat('energyCost', 5);
    if (!this.input.isMouseDown(0) || this.flaming || this.fireTimer > 0 || this.energy < cost) {
      return;
    }
    this.fireTimer = this.stat('breathCooldown', 0.3);
    this.energy -= cost;
    const speed = this.stat('fireballSpeed', 60);
    const ball = this.classes.fire_ball?.fields ?? {};
    this.aimFromJaw(this.reached(speed, Number(ball['Acceleration'] ?? 240) * 4, Number(ball['Acceleration Period(s)'] ?? 0.1)));
    this.hooks.shoot(this._a, this._b, speed, this.stat('fireballLifetime', 6), this.stat('breathDamage', 15), this.ownSpeed());
  }

  /** Ice, lightning, magma, gas: each weapon class brings its own cost and reloading time; "Auto Fire" 0 asks for a new press. */
  private breathePower(p: { main: string; alt: string }, dt: number): void {
    this.endFlame();
    this.altTimer = Math.max(0, this.altTimer - dt);
    const alt = this.input.isMouseDown(2);
    const pressed = alt && !this.altHeld;
    this.altHeld = alt;
    const cls = this.input.isMouseDown(0) ? p.main : alt ? p.alt : '';
    if (!cls || this.fireTimer > 0) return;
    const f = this.classes[cls]?.fields ?? {};
    const num = (key: string, fallback: number): number => (typeof f[key] === 'number' ? (f[key] as number) : fallback);
    if (cls === p.alt && num('Auto Fire', 1) === 0 && !pressed) return;
    const cost = num('Energy Cost (0-100)', 5);
    if (this.energy < cost) return;
    this.energy -= cost;
    this.fireTimer = num('Reloading Time (sec)', 0.5);
    this.aimFromJaw(this.reached(num('Top Speed (lu/s)', 200) * 4, num('Acceleration', 240) * 4, num('Acceleration Period(s)', 0.1)));
    this.hooks.breath(cls, this._a, this._b, this.ownSpeed());
  }

  /** From his jaw (_a) towards what the middle of the screen shows (_b), with the same help as for fireballs. */
  private aimFromJaw(speed: number): void {
    const from = this._a;
    if (this.jaw) this.jaw.getWorldPosition(from);
    else from.copy(this.pos);
    const cam = this.renderer.camera;
    cam.getWorldDirection(this._b);
    this.collision.raycast(cam.position, this._b, 220, this._hit);
    const help = this.hooks.aimHelp(cam.position, this._b, from, speed);
    const reach = this._hit.hit ? Math.max(this._hit.distance, this.camDist + 10) : 220;
    if (help) this._b.copy(help).sub(from).normalize();
    else this._b.multiplyScalar(reach).add(cam.position).sub(from).normalize();
    this.limitToHead(this._b);
  }

  /** Right mouse: the flame breath, a short stream from his jaw while held, as long as his fire energy lasts. */
  private flameBreath(dt: number): void {
    const cfg = this.flameCfg;
    this.flameAsked = true;
    // The original: a stream only begins with twice the energy it costs a second (0x100d6af0) and goes on down to once that (0x100d6f90); the
    // energy comes back all the while (0x10051130). Ours began with once: held down, it went out and on again in every other step, each time with
    // its sound (owner, 25 Dec 2026: "it will spam the sound").
    if (!this.input.isMouseDown(2) || this.energy < cfg.energyPerSecond * (this.flaming ? 1 : 2)) {
      this.endFlame();
      return;
    }
    if (!this.flaming) {
      if (cfg.startSound) {
        this.audio.playFile(cfg.startSound, this.pos);
      }
    }
    this.flaming = true;
    this.energy = Math.max(0, this.energy - cfg.energyPerSecond * dt);
    if (cfg.loopSound) this.flameLoop ??= this.audio.playLoop(cfg.loopSound, this.pos);
    const from = this._a;
    if (this.jaw) {
      this.jaw.getWorldPosition(from);
    } else {
      from.copy(this.pos);
    }
    // Where the middle of the screen points, within the cone in front of his head, like the fireballs.
    const cam = this.renderer.camera;
    cam.getWorldDirection(this._b);
    this.collision.raycast(cam.position, this._b, 120, this._hit);
    const reach = this._hit.hit ? Math.max(this._hit.distance, this.camDist + 4) : 120;
    this._b.multiplyScalar(reach).add(cam.position).sub(from).normalize();
    this.limitToHead(this._b);
    this.hooks.flame(from, this._b, dt, cfg);
  }

  private endFlame(): void {
    this.flaming = false;
    this.flameLoop?.();
    this.flameLoop = null;
  }

  private readonly mark = { x: 0.5, y: 0.5, on: false };
  private readonly _sight = new THREE.Vector3();
  private readonly _muzzle = new THREE.Vector3();

  /** Shows where a breath would go now. */
  private showMark(camera: THREE.PerspectiveCamera, dt: number): void {
    const mark = this.mark;
    if (!this.active || this.fallen || (this.state !== 'air' && this.state !== 'ground' && this.state !== 'landing')) {
      mark.on = false;
      this.hud.setMark(null);
      return;
    }
    const from = this._muzzle, dir = this._sight;
    if (this.jaw) this.jaw.getWorldPosition(from);
    else from.copy(this.pos);
    camera.updateMatrixWorld();
    camera.getWorldDirection(dir);
    dir.multiplyScalar(120).add(camera.position).sub(from).normalize();
    this.limitToHead(dir);
    dir.multiplyScalar(MARK_FAR).add(from).project(camera);
    if (dir.z > 1) {
      mark.on = false;
      this.hud.setMark(null);
      return;
    }
    const x = (dir.x + 1) / 2, y = (1 - dir.y) / 2, k = mark.on ? 1 - Math.exp(-MARK_FOLLOWS * dt) : 1;
    mark.on = true;
    mark.x += (x - mark.x) * k;
    mark.y += (y - mark.y) * k;
    this.hud.setMark(mark);
  }

  /** Turns a shot direction back into the cone in front of his head (his yaw and the body's pitch). */
  private limitToHead(dir: THREE.Vector3): void {
    const flat = Math.hypot(dir.x, dir.z);
    if (flat > 1e-4) {
      const yaw = this.yaw + THREE.MathUtils.clamp(angle(this.yaw, Math.atan2(-dir.x, -dir.z)), -FIRE_SIDE, FIRE_SIDE);
      dir.set(-Math.sin(yaw) * flat, dir.y, -Math.cos(yaw) * flat);
    }
    const cp = Math.cos(this.pitch);
    const head = this._fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
    const cos = dir.dot(head);
    if (cos >= Math.cos(FIRE_CONE)) {
      return;
    }
    const side = dir.addScaledVector(head, -cos); // the part of the direction across his head
    if (side.lengthSq() < 1e-6) {
      dir.copy(head); // straight backwards: shoot ahead
      return;
    }
    side.normalize().multiplyScalar(Math.sin(FIRE_CONE));
    dir.addScaledVector(head, Math.cos(FIRE_CONE)).normalize();
  }

  // -- camera ---------------------------------------------------------------

  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void {
    if (!this.root) {
      return;
    }
    this.input.consumeMouseDelta(this._mouse);
    // He turns no faster than he can; the view runs ahead of him, but never so far that the shorter way round is the other one (he
    // turned back in the middle of a turn, Shift+W+D looking left, 25 Dec 2026). The original has no such lead: the mouse is his turning speed.
    const yaw = this.prevYaw + angle(this.prevYaw, this.yaw) * alpha; // as he is drawn: led by the steps, the view went in jerks
    this.aimYaw = yaw + THREE.MathUtils.clamp(angle(yaw, this.aimYaw) - this._mouse.x * MOUSE, -VIEW_LEADS, VIEW_LEADS);
    this.aimPitch = THREE.MathUtils.clamp(this.aimPitch + this._mouse.y * MOUSE, -MAX_PITCH, MAX_PITCH);
    this.zoom = THREE.MathUtils.clamp(this.zoom + this.input.consumeWheelDelta() * 0.0006, 0.7, 2.2);

    this.root.position.lerpVectors(this.prev, this.pos, alpha);
    this.turnRoot(yaw);
    const { lerp } = THREE.MathUtils, held = this.held;
    this.rotor.rotation.set(lerp(held.pitch, this.pitch, alpha), lerp(held.lean, this.lean, alpha), lerp(held.roll, this.roll, alpha));

    const dist = this.stat('cameraDistance', 8.44) * this.zoom * (1 + Math.max(0, lerp(held.throttle, this.throttle, alpha)) / 90);
    const pivot = this._a.copy(this.root.position);
    pivot.y += BODY_Y + this.stat('cameraHeight', 2.37) * 0.6;
    const cp = Math.cos(this.aimPitch);
    this._b.set(Math.sin(this.aimYaw) * cp, Math.sin(this.aimPitch) + 0.12, Math.cos(this.aimYaw) * cp).normalize();
    this.collision.raycast(pivot, this._b, dist, this._hit);
    const free = this._hit.hit ? Math.max(2, this._hit.distance - 0.4) : dist;
    this.camDist = free < this.camDist ? free : this.camDist + (free - this.camDist) * Math.min(1, frameDt * 5);
    this._b.multiplyScalar(this.camDist).add(pivot);
    this._m.lookAt(this._b, pivot, this._up);
    this._q.setFromRotationMatrix(this._m);
    this.camBlend = Math.min(1, this.camBlend + frameDt * 1.4);
    if (this.camBlend < 1) {
      camera.position.lerp(this._b, this.camBlend * this.camBlend);
      camera.quaternion.slerp(this._q, this.camBlend * this.camBlend);
    } else {
      camera.position.copy(this._b);
      camera.quaternion.copy(this._q);
    }
    this.renderer.setUnderwaterEffect(false);
    this.renderer.updateShadowFocus(this.root.position);
    this.showMark(camera, frameDt);
  }

  getDebugInfo(out: ModeDebugInfo): void {
    out.modeId = this.id;
    out.locomotionState = this.state === 'ground' ? 'ground' : 'air';
    out.grounded = this.state === 'ground';
    out.inWater = false;
    out.submerged = false;
    out.x = this.pos.x;
    out.y = this.pos.y;
    out.z = this.pos.z;
    out.oxygen = 1;
    out.maxOxygen = 1;
    out.speed = this.velocity.length();
  }

  /** Arokh as he is drawn, and Rynn in his saddle (the quickening takes him apart). */
  /** 0x10049e30: no roof of rock too low over his head or over the root of his tail. */
  private roomAbove(): boolean {
    const over: THREE.Vector3[] = [];
    const look = (o: THREE.Object3D): void => {
      if (o === this.riderGroup) return; // Rynn on his back has a head too, and it does not count
      if (ROOF_SPOTS.test(o.name)) over.push(o.getWorldPosition(new THREE.Vector3()).setY(this.pos.y));
      o.children.forEach(look);
    };
    if (this.root) look(this.root);
    return over.every((p) => {
      this._hit.hit = false;
      this.collision.raycast(p.setY(p.y + 2), this._up, NO_FLY_HEADROOM - 2, this._hit);
      return !this._hit.hit || !this.collision.lastHitLand();
    });
  }

  getFigures(): { body: THREE.Object3D | null; rider: THREE.Object3D } {
    return { body: this.root, rider: this.riderGroup };
  }

  /** Hide the model while a scene shows its own actor in its place. */
  setHidden(hidden: boolean): void {
    if (this.root) {
      this.root.visible = !hidden && this.known && !this.bound; // (a scene's end showed the lair's prisoner too)
    }
  }

  dispose(): void {
    this.endFlame();
    this.detach();
    this.hud.dispose();
  }
}

/** The flame breath values of classes.json (flame_breath_stream and its link), or the retail defaults. */
function readFlameBreath(classes: Record<string, { fields: Record<string, unknown> }> | undefined): FlameBreath {
  const stream = classes?.flame_breath_stream?.fields ?? {};
  const link = classes?.flame_breath_stream_link?.fields ?? {};
  const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);
  const sound = (v: unknown, fallback: string | null): string | null =>
    v && typeof v === 'object' && typeof (v as { sound?: unknown }).sound === 'string' ? (v as { sound: string }).sound : fallback;
  return {
    speed: num(stream['Top Speed (lu/s)'], 7) * 4,
    length: num(stream['Stream Length (0=forever)'], 5) * 4,
    linkEvery: num(link['Reloading Time (sec)'], RETAIL_FLAME.linkEvery),
    linkDamage: num(link.Damage, RETAIL_FLAME.linkDamage),
    energyPerSecond: num(stream['Energy Cost (0-100)'], RETAIL_FLAME.energyPerSecond),
    startSound: sound(link['Launch Sound'], RETAIL_FLAME.startSound),
    loopSound: sound(stream['Looped Sound'], RETAIL_FLAME.loopSound),
  };
}
