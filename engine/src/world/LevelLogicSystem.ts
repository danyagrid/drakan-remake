import type { FadeSpec } from '../cutscene/ScreenFader';
import * as THREE from 'three';
import type { CollisionWorld } from './CollisionWorld';
import { hasNoFooting, type SpawnedEntity } from './WorldManager';
import type { RaycastHit } from '../core/types';
import { TouchShape } from './TouchShape';
import { blastThrow } from './PieceBody';

/**
 * The level's own scripting, from levels/<id>/logic.json: the original's placed objects and the messages they send
 * each other along their links (detector -> timer -> mover ...). Every behaviour and default comes from the original
 * classes (classes.json); a placed object's own `fields` override its class. Messages are the original's numbers
 * (0 off, 1 on, 4, 5 ...).
 */

interface MotionDef {
  axis: string;
  seconds: number;
  accelerate: number;
  decelerate: number;
  distance?: number;
  turns?: number;
}

interface MoverDef {
  type: string;
  loop: boolean;
  pauseForward: number;
  pauseBackward: number;
  damage: number;
  startsOn: string;
  slide?: MotionDef;
  rotate?: MotionDef;
}

interface LogicNode {
  id: number;
  kind: string;
  class: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  links?: number[];
  entity?: string;
  hidden?: boolean;
  fields?: Record<string, unknown>;
  mover?: MoverDef;
  /** A damaging zone (the death triggers): its model's box, local to the node, scaled, in metres. */
  box?: { min: [number, number, number]; max: [number, number, number] };
}

/** A "fire" with damage and a box: the original's death triggers under pits and drops. */
/**
 * An object group (class 0x4E, dragon.rfl 0x1003a7b0, 0x1003b4f0): the first linked object leads; every other one keeps its
 * place and its turn relative to it ("Maintain..." 2: both). One that is taken drops out (0x1003ab10).
 */
interface Group {
  lead: THREE.Object3D;
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  members: Array<{ node: LogicNode; ent: SpawnedEntity | null; off: THREE.Vector3; turn: THREE.Quaternion; rest: [number, number, number] }>;
}

interface Hazard {
  node: LogicNode;
  damage: number;
  inverse: THREE.Quaternion;
  min: THREE.Vector3;
  max: THREE.Vector3;
  cooldown: number;
}

type Fields = Record<string, unknown>;

interface Mover {
  node: LogicNode;
  def: MoverDef;
  ent: SpawnedEntity;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  slideDir: THREE.Vector3;
  rotAxis: THREE.Vector3;
  progress: number; // in whole moves from its placed spot: 0..1 for a loop, any number (also below 0) for the others
  /** The end of the move it is making, and the moves still to come (On +1, Off -1); not used by loops. */
  target: number;
  queued: number;
  dir: 0 | 1 | -1; // running forward, back, or stopped
  pause: number;
  running: boolean; // a looping mover keeps going
  /** The way it is heard going (0: silent), seconds until its running sound, and what ends that. */
  heard?: 0 | 1 | -1;
  loopIn?: number;
  stopLoop?: (() => void) | null;
  collidable: boolean;
  hurtCooldown: number;
  /** Its real shape, for traps that hurt; built when somebody first comes near. */
  touch?: TouchShape;
  /** Where it was a step ago, and how long it still counts as moving. */
  lastAt?: { at: THREE.Vector3; turn: THREE.Quaternion };
  movedFor?: number;
}

/** Something that hangs on a rope, with its place at the rope's starting length, at rest. */
interface RopePart {
  ent: SpawnedEntity;
  mover: Mover | null;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
}

/** A rope (class 0x49, dragon.rfl 0x1003c5b0 / 0x1003cbd0): it swings, changes its length and drops, with all it holds. */
interface Rope {
  node: LogicNode;
  ent: SpawnedEntity | null;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  parts: RopePart[];
  axis: THREE.Vector3;
  /** Its own y axis in the world: it hangs along it, and what it holds moves along it as it gets longer. */
  along: THREE.Vector3;
  period: number;
  swing: number;
  /** 0 at rest, 1 swinging, 2 dropping. */
  state: 0 | 1 | 2;
  /** Seconds into its swing. */
  t: number;
  /** m longer than at the start, and the change that ends it ("Final Length"). */
  offset: number;
  finalOffset: number;
  changing: boolean;
  done: boolean;
  dropTimer: number;
  dropSpeed: number;
  fallen: number;
  /** Off its place by this much from trembling before it drops, and the time to the next tremor. */
  shake: THREE.Vector3;
  shakeIn: number;
  stopLoop: (() => void) | null;
  /** The points of its model that lengthen with it. */
  points: { attr: THREE.BufferAttribute; index: number[]; y: number[] }[];
}

interface Timer {
  node: LogicNode;
  left: number;
  running: boolean;
  disabled: boolean;
  done: boolean;
  toggle: boolean; // "Toggle (Message / Off)": every second firing sends Off
  flip: boolean;
}

/** A building with "Push Over Mode" (Ruined Village's push tree): Rynn walks into it and it falls away from her. */
interface PushTree {
  ent: SpawnedEntity;
  node: LogicNode | undefined;
  whenPushed: number | null;
  afterPushed: number | null;
  sound: string | null;
  /** -1 standing; else seconds since it started to fall. */
  t: number;
  dirX: number;
  dirZ: number;
  base: THREE.Quaternion;
  basePos: THREE.Vector3;
  mode: number;
  /** Turned so far and turning speed (rad), times it struck the ground, and whether it lies. */
  angle: number;
  speed: number;
  bounces: number;
  down: boolean;
  /** Model height (m), and in the world at rest: the corner it turns about and the end that reaches the ground first. */
  height: number;
  foot: THREE.Vector3;
  tip: THREE.Vector3;
  /** Trunk centre (x, z) and half width near the ground, from the model's lowest 1.5 m. */
  trunk: [number, number, number];
}
/**
 * Things that can be pushed over (dragon.rfl 0x1002a530 message 0x10, 0x100917c0, 0x10092330): the first touch is enough. They fall about the
 * lowest corner on the far side; their turning speed grows by gravity / the model's height (the tree of the Ruined Village: 1.66 s, and its
 * level's timer for the Wartok under it says 1.65); on the ground they spring back with 0.35 of their speed, until that is under 0.1 rad/s or for
 * the sixth time. "Push Over Mode": 1 along its Z axis either way, 2 along the axis nearest to the push, 4 to 7 only towards one side of it.
 */
const TOPPLE_GRAVITY = 6000 / 512;
const TOPPLE_BOUNCE = 0.35;
const TOPPLE_REST = 0.1;
const PUSH_GRUNT_S = 0.2;
const TOPPLE_BOUNCES = 5;
const TOPPLE_PUSH_COS = 0.707;
const TOPPLE_STEP = 1 / 60;

/** A push block (original class "Push Block", Push Mode 0): Rynn pushes it along one axis by walking into it. */
interface Pushable {
  ent: SpawnedEntity;
  node: LogicNode | undefined;
  friction: number;
  soundLeft: number;
}

/**
 * A boulder (original class "Boulder", Push Mode 1): it rolls downhill once Rynn pushes it or, with "Wait For
 * Trigger?", once a message frees it (a Wartok pounding it loose). Original fields: Friction, Elasticity, Damage (per
 * lu/s), Health, Explosion Generator. The bounce and what it costs the rock are the original's (dragon.rfl 0x10021640,
 * 0x10045210, 0x10046080); the rolling is the engine's own.
 */
/** Where no body is: she sits in the saddle. */
const NOBODY = new THREE.Vector3(0, -1e6, 0);

interface Boulder {
  ent: SpawnedEntity;
  node: LogicNode | undefined;
  radius: number;
  /** Centre of the rock in the root's local space (the model's pivot need not be its middle). */
  localCenter: THREE.Vector3;
  center: THREE.Vector3;
  vel: THREE.Vector3;
  waiting: boolean;
  resting: boolean;
  /** In a giant's hand or in the air after his throw. */
  held?: boolean;
  friction: number;
  /** "Elasticity": a surface turns the speed into it round by this factor (1 = stops, 1.5 = half the speed back). */
  elasticity: number;
  damagePerMps: number;
  /** Health left; Infinity: cannot break. 0: broken to pieces. */
  health: number;
  /** Enemies it hit a moment ago -> seconds until it can hit them again. */
  struck?: Set<string>;
  soundLeft: number;
  still: number;
}

/**
 * A pressure plate, as the original class runs it (confirmed in binary: the plate's event handler in dragon.rfl):
 * state 0 up, 3 sinking, 1 down, 2 rising. `enabled`: it reacts to being stood on ("When Triggered" 1 starts it
 * disabled until any message). `sentBottom`: it reached the bottom (a plate with "Initial State" 1 starts down with
 * this set, without sending anything). `pressFrames`: frames left before a plate counts as released.
 */
interface Plate {
  node: LogicNode;
  x: number;
  y: number;
  z: number;
  radius: number;
  down: boolean;
  state: 0 | 1 | 2 | 3;
  enabled: boolean;
  sentBottom: boolean;
  pressFrames: number;
  depth: number; // metres sunk so far (logic only: plate meshes are baked into the level)
}

interface Floor {
  id: string;
  ent: SpawnedEntity;
  root: THREE.Object3D;
  delay: number;
  onMessageOnly: boolean;
  timer: number; // > 0: breaking
  fall: number; // seconds falling
  speed: number;
  broken: boolean;
  /** What it shakes and tips about: its middle (in its own space) and a level axis. */
  middle: THREE.Vector3;
  axis: THREE.Vector3;
  /** A floor of several bricks: they break one by one. A brick: its floor. */
  pieces: Floor[];
  whole: Floor | null;
  solid: boolean;
  silent: boolean;
  /** It has come to rest; sideways speed on a slope. */
  lies: boolean;
  vx: number;
  vz: number;
}

/** A force field (class 0x4A): solid and glowing while up; Off lets it fade out. */
interface ForceField {
  ent: SpawnedEntity;
  node: LogicNode | undefined;
  fadeOut: number;
  sound: string | null;
  color: THREE.Color;
  hitColor: THREE.Color;
  materials: THREE.MeshBasicMaterial[];
  /** -1 up; else seconds since it started to fade. */
  fading: number;
  solid: boolean;
  /** Seconds the collision colour still shows, and until the collision sound may play again. */
  flash: number;
  soundLeft: number;
}

/** A dragon power-up (classes 0x39 / 0x8A) that Arokh flies into. */
interface PowerUp {
  ent: SpawnedEntity;
  node: LogicNode | undefined;
  classKey: string;
  health: number;
  spin: number;
  sound: string | null;
  center: THREE.Vector3;
  radius: number;
}

/** How a detector notices visitors (original class fields), asked by InteractableSystem. */
export interface DetectorRule {
  /** "Detect Which?" 0 Rynn on foot, 1 the dragon, 2 both, 3 the dragon or other creatures. */
  which: number;
  /** Fires as the visitor leaves instead of as they come in ("Detect Method" 1, and the tasks for saving, no-fly
   *  zones and caves). */
  onLeave: boolean;
  /** "One Way?": only visitors who come in from behind it (against its forward axis) set it off. */
  oneWay: boolean;
}

export interface LogicHooks {
  /** A message reached an effect: generator, fountain, weather, moving terrain, shape-changing object (EffectSystem). */
  /** A new quest is on the map: its sound, and the original says so for 5.5 seconds. */
  mapUpdated?(sound: string | null): void;
  /** "Gui Changer": 0 opens the main menu, 1 the map, 2 rolls the credits (the end of the game). */
  launchScreen?(which: number): void;
  effectMessage?(nodeId: number, msg: number): void;
  /** A visibility toggler shows (null: switches over) an effect that has no entity of its own. */
  showEffect?(nodeId: number, visible: boolean | null): void;
  /** A group carries an effect or a breakable prop along. */
  moveEffect?(nodeId: number, at: THREE.Vector3, turn: THREE.Quaternion): void;
  propMoved?(entityId: string): void;
  playScene(id: string): void;
  setDoorOpen(entityId: string, open: boolean): void;
  /** Lock (2) and Unlock (3) messages: the door stays as it is, only its lock changes. */
  setDoorLocked?(entityId: string, locked: boolean): void;
  /** A script breaks a building (message 5). */
  breakObject?(entityId: string): void;
  /** Off sent to a switch turns it back; On makes it usable. */
  resetSwitch?(entityId: string): void;
  enableSwitch?(entityId: string): void;
  /** On reached a level transition: Rynn leaves through it. */
  leaveLevel?(entityId: string): void;
  /** Rynn carries an item of this class ("Trigger Only If Carrying Item..."). */
  carries?(classKey: string): boolean;
  /** A visibility toggler shows or hides a creature. */
  showEnemy?(entityId: string, visible: boolean): void;
  /** Arokh took a power-up: its class and the health it gives. */
  dragonPowerUp?(classKey: string, health: number): void;
  /** "Teleport Dragon" (detector task 9) and cave exits: Arokh waits at this place when nobody rides him. */
  /** Arokh left a no-fly zone's detector: behind it he may not fly, in front of it he may again. */
  setNoFly?(on: boolean): void;
  moveDragon?(position: readonly [number, number, number], yaw: number, takesOff: boolean): void;
  /** She went into a cave or came out of one: where Arokh waits, or where he comes to. */
  arokhCave?(cave: CaveWay): void;
  /** A switch hanging on a rope moves with it. */
  placeSwitch?(entityId: string, position: THREE.Vector3, quaternion: THREE.Quaternion): void;
  loopSound?(file: string, at: THREE.Vector3): () => void;
  /** The detector's own message (task 8). */
  showMessage?(text: string): void;
  hurtPlayer(amount: number, source: string): void;
  /** Arokh with Rynn on him: his feet and size. Traps and boulders hurt dragons too (0x100390f0: kinds 2 Rynn, 6 dragons, 5 creatures if set). */
  arokh?(): { feet: THREE.Vector3; radius: number; height: number } | null;
  hurtArokh?(amount: number, source: string): void;
  /** Enemies on their feet, for traps that also strike them ("Do Damage to NPCs?"). */
  enemies?(): readonly { id: string; position: THREE.Vector3; state: string }[];
  hurtEnemy?(id: string, amount: number): void;
  /** Bring an effect class (a boulder's "Explosion Generator") into the world. */
  burst?(cls: string, at: THREE.Vector3, turn: THREE.Quaternion): void;
  carryPlayer(delta: THREE.Vector3): void;
  hasKeyForLock(lockCode: number): string | null;
  toast(message: string): void;
  playSound(file: string, at?: THREE.Vector3): void;
  /** A Triggered Sound object (Sound Effect class) got a message: play one of its files. `distance` is from Rynn to
   *  the object (Location 0, at the effect site), or null for Location 1/2 (at the player / camera). */
  playSoundObject?(file: string, at: THREE.Vector3 | null): void;
  /** Creatures can hear something heavy there (0x10021440: boulders). */
  heard?(at: THREE.Vector3): void;
  /** A torch entity was shown or hidden: its light follows its flame. */
  setTorchLit?(entityId: string, lit: boolean): void;
  /** A torch or a scripted light is carried along by its object group. */
  moveTorch?(entityId: string, to: THREE.Vector3): void;
  /** A message reached an enemy (from a pickup, timer, waypoint...): it wakes, and "Move to WayPoint" moves it. */
  enemyMessage?(entityId: string, msg: number): void;
  /** A Fader (class 0x88) starts its cycle (seconds; hold -1 = until triggered again), or a held one is released. */
  fade?(spec: { color: string; fadeIn: number; hold: number; fadeOut: number } | 'release'): void;
}

/** Saved with the game and kept while Rynn visits another level (the book) and comes back. */
export interface LogicState {
  enabled: number[];
  disabled: number[];
  done: number[];
  counters: Record<string, number>;
  /** Optional, newer saves: counters that had not looked at their count yet. */
  countersDue?: number[];
  movers: Record<string, [number, number, number, number?]>; // progress, dir, running, queued moves
  shown: string[];
  hidden: string[];
  platesDown: number[];
  /** Optional, newer saves: per plate [state, enabled, sentBottom]. */
  plateStates?: Record<string, [number, boolean, boolean]>;
  floorsBroken: string[];
  /** Optional, newer saves: where scenes without a camera left things (place, rotation). */
  ledTo?: Record<string, [number, number, number, number, number, number, number]>;
  pushed?: Record<string, [number, number, number]>;
  /** Optional, newer saves: boulder centre and whether it still waits for its trigger. */
  /** Place, still waiting for its message, and the velocity of one that was rolling. */
  boulders?: Record<string, [number, number, number, boolean, [number, number, number]?]>;
  /** Optional, newer saves: health left of boulders that were hit; 0: broken. */
  boulderHealth?: Record<string, number>;
  /** Optional, newer saves: pushed-over trees and the way each fell (x, z). */
  treesDown?: Record<string, [number, number]>;
  /** Optional, newer saves: per timer [seconds left, running, disabled]; per fader its place in its cycle. */
  timers?: Record<string, [number, boolean, boolean]>;
  faders?: Record<string, number>;
  /** Optional, newer saves: per rope [state, swing time, metres longer, changing, done, fallen]. */
  ropes?: Record<string, [number, number, number, boolean, boolean, number]>;
}

/**
 * A4, confirmed in binary (dragon.rfl, the player's push contact at 0x10079380, factor 0.2 at 0x1016c5b4): while Rynn
 * pushes, her velocity is scaled by 0.2, so a block moves at a fifth of the speed she walks or runs. The block's
 * "Friction" only enters the engine's physics as a drag coefficient (x 0.001 at 0x1004386c: the statue's 4 -> 0.004),
 * too small to change that speed, so it no longer divides it.
 */
const PUSH_VELOCITY_SCALE = 0.2;
/** A free rock takes her own speed when she walks into it, as long as it lies less than this cosine to the side of her way (0x100796a0, 0x100459d0). */
const PUSH_ROCK_AHEAD = 0.1;
/** How a rock rolls (0x10020120): the level's gravity pulls it along the slope, and its "Friction" takes FRICTION_RATE x Friction of its speed a second. */
const BOULDER_GRAVITY = 6000 / 512;
const BOULDER_HOP = (600 / 2048) * 4; // 600 wu/s upwards
const BOULDER_LANDS = 500 / 512; // m/s up or down: slower than this after a bounce it lies on the ground (0x10020120)
const BOULDER_SELF_SHARE = 0.125; // what hitting somebody costs the rock itself (0x10044e96, constant 0x1016c74c)
const FRICTION_RATE = 0.001 * 6000;
const FRICTION_RATE_MOST = 3.8; // per second
const FRICTION_PULL_SHARE = 0.8; // on a slope that pulls harder than FRICTION_PULL_FROM the drag is never more than this share of the pull
const FRICTION_PULL_FROM = 400 / 512; // m/s^2
const RYNN_RADIUS = 0.35;
const BODY_HEIGHT = 1.8;
/**
 * The original has no pause between a trap's hits: every picture in which a body's own step meets a trap sends the contact (dragon.rfl
 * 0x10064530, 0x10054370, 0x10117c40 -> 0x100390f0). Its pictures are taken as 30 a second.
 */
const TRAP_EVERY_S = 1 / 30;
/** How far a body is moved ahead to see whether it presses against a trap (m). */
const TRAP_PRESS_M = 0.07;
/**
 * 0x10045260, 0x10021940: a rock that meets a body leaves it with this share of its speed; one faster than 1000 wu/s that hardly heads into it
 * (cosine up to 0.1) rolls on as it was.
 */
const BOULDER_BOUNCE = 0.65;
const BOULDER_FAST = 1000 / 512;
const BOULDER_GRAZES = 0.1;
/** Nobody further away than this from a trap's origin is tested against its shape. */
const TRAP_REACH_M = 24;

const MSG_OFF = 0;
const MSG_ON = 1;
/**
 * The original's message list, as its class fields number it (confirmed in dragon.rfl 0x10147920): 0 Off, 1 On, 2 Lock,
 * 3 Unlock, 4 and 5 (5 destroys creatures and buildings), 6 Triggered, 7 Move to WayPoint, 8 I'm Dead, 9 Gib. Pickups
 * send an internal one, 0x1004 "taken", which is neither On nor Off.
 */
const MSG_LOCK = 2;
const MSG_UNLOCK = 3;
const MSG_DESTROY = 5;
const MSG_TRIGGERED = 6;
const MSG_IM_DEAD = 8;
const MSG_TAKEN = 0x1004;
const WAKING: ReadonlySet<number> = new Set([MSG_ON, MSG_TRIGGERED, MSG_IM_DEAD, MSG_TAKEN]);
/** Rynn at a cave entrance: gone in or come out, the place meant for Arokh, whether he comes there and flies on to her. */
export interface CaveWay {
  id: number;
  inside: boolean;
  at: readonly [number, number, number];
  comes: boolean;
  takesOff: boolean;
}
/** Detector tasks (field "Task"). */
const TASK_SAVING = 1;
const TASK_NO_FLY = 3;
const TASK_SCENE = 4;
const TASK_CAVE = 7;
/** Arokh waits this far in front of a cave without a place of its own: 3 length units. */
const CAVE_FRONT_M = 12;
const TASK_MESSAGE = 8;
const TASK_TELEPORT_DRAGON = 9;
/** Force field, confirmed in dragon.rfl: passable after half of its fade-out; collision colour 2 s, sound at most every 0.65 s. */
const FIELD_FLASH_S = 2;
const GRAVITY = 9.8;
/** A broken floor falls at most 8192 wu/s (0x100287e0) until its middle meets the ground, and stays lying there; on a slope over 45 degrees it slides on (0x10029290). */
const FLOOR_FALL_MAX = 16;
const FLOOR_GRAVITY = 6000 / 512;
const FLOOR_LIES_COS = 0.70710677;
/** Where there is no ground at all it is taken away after this long (ours). */
const FLOOR_FALLS_S = 6;
/** A dropped rope and its load are gone after falling this far, m. */
const ROPE_GONE_M = 150;
const FIELD_SOUND_S = 0.65;
/** 0x1002 is the number Off has inside the engine; scenes and older saves of this engine use it. */
const MSG_OFF_INTERNAL = 0x1002;
/** Original world units per level unit (sink distances are in wu, speeds in lu/s); 1 lu = 4 m. */
const WU_PER_LU = 2048;
const M_PER_LU = 4;
/** Frames a plate still counts as pressed after the last frame something stood on it. */
const PLATE_RELEASE_FRAMES = 2;
const MAX_DEPTH = 24; // plates and timers can link in circles
const AXES: Record<string, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

export class LevelLogicSystem {
  private nodes = new Map<number, LogicNode>();
  private byEntity = new Map<string, LogicNode>();
  private entities = new Map<string, SpawnedEntity>();
  private classes: Record<string, { fields?: Fields }> = {};
  private movers = new Map<number, Mover>();
  private ropes: Rope[] = [];
  private timers = new Map<number, Timer>();
  private counters = new Map<number, number>();
  /** Counters that got a message and look at their count soon: updates left (original: two steps after the last message). */
  private countersDue = new Map<number, number>();
  private plates: Plate[] = [];
  private pushables: Pushable[] = [];
  /** Rynn leans on a block and it moves (this step). */
  pushing = false;
  /** She has leaned on a block for PUSH_GRUNT_S (0x100796a0): one of her "Push Object Sounds". */
  onPush: (() => void) | null = null;
  private leaning = 0;
  private leans = false;
  private trees: PushTree[] = [];
  private boulders: Boulder[] = [];
  private hazards: Hazard[] = [];
  private floors = new Map<string, Floor>();
  private enabled = new Map<number, boolean>(); // detectors, locks
  private done = new Set<number>(); // detectors that fire once, used locks, collected keys
  private shown = new Set<string>();
  private hiddenIds = new Set<string>();
  private readonly lastPlayer = new THREE.Vector3();
  private time = 0;
  private fields: ForceField[] = [];
  private powerUps: PowerUp[] = [];
  /** Faders: 0 waiting for a message, 1 running or held, 2 gone. */
  private faderState = new Map<number, number>();
  private readonly _box = new THREE.Box3();
  private readonly _v = new THREE.Vector3();
  private readonly _prev = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _dir = new THREE.Vector3();
  private readonly _press = new THREE.Vector3();
  private readonly _heading = new THREE.Vector3();
  /** Which way Rynn wants to walk in this step (unit vector on the ground), or null. */
  private heading: THREE.Vector3 | null = null;
  private stepNo = 0;
  private readonly ways = new Map<string, { at: THREE.Vector3; way: THREE.Vector3; step: number; moves: boolean }>();
  private toppleSilent = false;

  constructor(
    private readonly collisionWorld: CollisionWorld,
    private readonly hooks: LogicHooks,
  ) {}

  setClasses(classes: Record<string, { fields?: Fields }>): void {
    this.classes = classes;
  }

  /** The level's logic.json (null: a level without one) and its spawned entities. */
  load(doc: { nodes?: LogicNode[] } | null, spawned: readonly SpawnedEntity[]): void {
    this.clear();
    for (const ent of spawned) {
      this.entities.set(ent.def.id, ent);
    }
    for (const node of doc?.nodes ?? []) {
      this.nodes.set(node.id, node);
      if (node.entity) {
        this.byEntity.set(node.entity, node);
      }
    }
    for (const node of this.nodes.values()) {
      switch (node.kind) {
        case 'detector':
          this.enabled.set(node.id, this.num(node, 'Initial State', 0) === 0);
          break;
        case 'combination_lock':
          this.counters.set(node.id, 11); // A (1-3) * 10 + B (1-2)
          break;
        case 'lock':
          this.enabled.set(node.id, true);
          break;
        case 'counter':
          this.counters.set(node.id, this.num(node, 'Initial Counter Value', 1));
          break;
        case 'timer': {
          const t: Timer = {
            node, left: this.num(node, 'Time Until Trigger', 5), running: false, disabled: false, done: false,
            toggle: this.num(node, 'Toggle (Message / Off)', 0) === 1, flip: false,
          };
          t.running = this.num(node, 'Start Mode', 1) === 0; // 0: runs from the start of the level
          this.timers.set(node.id, t);
          break;
        }
        case 'pressure_plate': {
          const ent = node.entity ? this.entities.get(node.entity) : undefined;
          const at = ent?.def.position ?? node.position;
          const r = typeof ent?.def.params.radius === 'number' ? ent.def.params.radius : 0.8;
          const startsDown = this.num(node, 'Initial State', 0) === 1;
          this.plates.push({
            node, x: at[0], y: at[1], z: at[2], radius: r, down: startsDown, state: startsDown ? 1 : 0,
            enabled: this.num(node, 'When Triggered', 0) !== 1, sentBottom: startsDown, pressFrames: 0,
            depth: startsDown ? this.plateSink(node) : 0,
          });
          break;
        }
        case 'mover':
          this.addMover(node);
          break;
        case 'fire': {
          const damage = this.num(node, 'Damage (hp/s)', 0);
          if (node.box && damage > 0) {
            const r = node.rotation ?? [0, 0, 0];
            this.hazards.push({
              node, damage, cooldown: 0,
              inverse: new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ')).invert(),
              min: new THREE.Vector3(...node.box.min), max: new THREE.Vector3(...node.box.max),
            });
            // On unless its Initial State says off (dragon.rfl 0x100a2b10). One placed invisible works all the same: "visible"
            // and "active" are two separate flags in the original (drakan.exe 0x00429640), so its death zones cannot be seen.
            this.enabled.set(node.id, this.num(node, 'Initial State', 1) !== 0);
          }
          break;
        }
        default:
          break;
      }
    }
    for (const node of this.nodes.values()) {
      if (node.kind === 'rope') {
        this.addRope(node);
      }
    }
    for (const ent of spawned) {
      const brk = ent.def.params.breakFloor as { onMessageOnly?: boolean; delay?: number } | undefined;
      if (ent.def.type === 'prop_static' && brk) {
        this.floors.set(ent.def.id, this.makeFloor(ent.def.id, ent, ent.root, Math.max(0.01, brk.delay ?? 0.5), !!brk.onMessageOnly));
      }
    }
    for (const ent of spawned) {
      const over = ent.def.params.pushOver as { mode?: number; whenPushed?: number | null; afterPushed?: number | null; hitGroundSound?: string | null } | undefined;
      if (ent.def.type === 'prop_static' && over) {
        this.trees.push({
          ent, node: this.byEntity.get(ent.def.id), whenPushed: over.whenPushed ?? null, afterPushed: over.afterPushed ?? null,
          sound: over.hitGroundSound ?? null, t: -1, dirX: 0, dirZ: 0, base: ent.root.quaternion.clone(), basePos: ent.root.position.clone(),
          mode: over.mode ?? 3, angle: 0, speed: 0, bounces: 0, down: false, height: 1, foot: new THREE.Vector3(), tip: new THREE.Vector3(),
          trunk: this.trunkOf(ent.root),
        });
      }
      const push = ent.def.params.push as { friction?: number } | undefined;
      if (push && typeof push === 'object') {
        this.pushables.push({ ent, node: this.byEntity.get(ent.def.id), friction: Math.max(0.5, push.friction ?? 1), soundLeft: 0 });
      }
    }
    for (const ent of spawned) {
      const roll = ent.def.params.roll as { friction?: number; elasticity?: number; waitForTrigger?: boolean; damagePerMps?: number } | undefined;
      if (!roll || typeof roll !== 'object') continue;
      ent.root.updateMatrixWorld(true);
      this._box.setFromObject(ent.root);
      const center = this._box.getCenter(new THREE.Vector3());
      const size = this._box.getSize(new THREE.Vector3());
      this.boulders.push({
        ent, node: this.byEntity.get(ent.def.id), radius: Math.max(0.2, (size.x + size.y + size.z) / 6),
        localCenter: ent.root.worldToLocal(center.clone()), center, vel: new THREE.Vector3(),
        waiting: roll.waitForTrigger === true, resting: true, friction: Math.max(0, roll.friction ?? 0.2),
        elasticity: Math.max(1, roll.elasticity ?? 1), damagePerMps: Math.max(0, roll.damagePerMps ?? 0), health: Infinity,
        soundLeft: 0, still: 0,
      });
      const made = this.boulders[this.boulders.length - 1];
      const health = made.node ? this.num(made.node, 'Health (-1 = immortal)', -1) : -1;
      if (health > 0) made.health = health;
    }
    for (const ent of spawned) {
      if (ent.def.params.hidden === true && ent.def.type !== 'mount_arokh') {
        this.setVisible(ent.def.id, false); // placed hidden: a visibility toggler or a message shows it
      }
      if (ent.def.type.startsWith('enemy_') && ent.def.params.dormant === true) this.hiddenIds.add(ent.def.id);
      this.addField(ent);
      this.addPowerUp(ent);
    }
    this.makeGroups();
    for (const m of this.movers.values()) {
      if (m.def.startsOn === 'start') {
        this.startMover(m, MSG_ON);
      }
    }
  }

  private readonly groups: Group[] = [];

  private makeGroups(): void {
    for (const node of this.nodes.values()) {
      if (node.kind !== 'object_group' || (node.links?.length ?? 0) < 2) continue;
      const first = this.nodes.get(node.links![0]);
      const lead = first && (this.movers.get(first.id)?.ent ?? (first.entity ? this.entities.get(first.entity) : undefined));
      if (!lead) continue;
      const group: Group = { lead: lead.root, at: lead.root.position.clone(), turn: lead.root.quaternion.clone(), members: [] };
      const back = group.turn.clone().invert();
      for (const id of node.links!.slice(1)) {
        const n = this.nodes.get(id);
        if (!n) continue;
        const ent = (n.entity && this.entities.get(n.entity)) || null;
        const at = ent ? ent.root.position.clone() : new THREE.Vector3(...n.position);
        const turn = ent ? ent.root.quaternion.clone() : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(n.rotation ?? [0, 0, 0]), 'XYZ'));
        group.members.push({ node: n, ent, off: at.sub(group.at).applyQuaternion(back), turn: back.clone().multiply(turn), rest: [...n.position] });
      }
      this.groups.push(group);
    }
  }

  private stepGroups(): void {
    for (const g of this.groups) {
      if (g.at.equals(g.lead.position) && g.turn.equals(g.lead.quaternion)) continue;
      g.at.copy(g.lead.position);
      g.turn.copy(g.lead.quaternion);
      for (const m of g.members) {
        if (m.ent && !m.ent.root.parent) continue; // taken or broken
        this._v.copy(m.off).applyQuaternion(g.turn).add(g.at);
        this._q.copy(g.turn).multiply(m.turn);
        this._v.toArray(m.node.position);
        for (const h of this.hazards) if (h.node === m.node) h.inverse.copy(this._q).invert();
        if (!m.ent) {
          this.hooks.moveEffect?.(m.node.id, this._v, this._q);
          continue;
        }
        const { root, def } = m.ent;
        root.position.copy(this._v);
        root.quaternion.copy(this._q);
        root.updateMatrixWorld(true);
        if (def.type === 'light_torch') this.hooks.moveTorch?.(def.id, this._v);
        else if (def.type === 'prop_destructible') this.hooks.propMoved?.(def.id);
        else if (def.params.collidable === true && !this.hiddenIds.has(def.id)) this.collisionWorld.addChunk(`prop_${def.id}`, root, hasNoFooting(def));
      }
    }
  }

  clear(): void {
    for (const m of this.movers.values()) this.hushMover(m);
    // The level's own record keeps the places it came with.
    for (const g of this.groups) for (const m of g.members) m.node.position = m.rest;
    this.groups.length = 0;
    this.led.clear();
    this.ledTo.clear();
    this.nodes.clear();
    this.byEntity.clear();
    this.entities.clear();
    this.movers.clear();
    for (const r of this.ropes) r.stopLoop?.();
    this.ropes.length = 0;
    this.timers.clear();
    this.counters.clear();
    this.countersDue.clear();
    this.plates.length = 0;
    this.pushables.length = 0;
    this.trees.length = 0;
    this.ways.clear();
    this.boulders.length = 0;
    this.hazards.length = 0;
    this.floors.clear();
    this.fields.length = 0;
    this.powerUps.length = 0;
    this.faderState.clear();
    this.enabled.clear();
    this.done.clear();
    this.shown.clear();
    this.hiddenIds.clear();
    this.rooms = null;
  }

  /** InteractableSystem asks before a trigger fires: a detector the scripts have switched off does not. */
  isTriggerEnabled(entityId: string): boolean {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'detector') {
      return node?.kind !== 'pressure_plate'; // plates are pressed here, not by the plain trigger
    }
    const needs = (this.field(node, 'Trigger Only If Carrying Item...') as { class?: string } | undefined)?.class;
    if (needs && this.hooks.carries && !this.hooks.carries(needs)) return false;
    return this.enabled.get(node.id) === true && !this.done.has(node.id);
  }

  /** True when the level's scripts know this object: what it does is then up to its links alone. */
  knows(entityId: string): boolean {
    return this.byEntity.has(entityId);
  }

  /** True when this level has scripts (an old bundle may have none). */
  hasScripts(): boolean {
    return this.nodes.size > 0;
  }

  detectorRule(entityId: string): DetectorRule | null {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'detector') return null;
    const task = this.num(node, 'Task', 6);
    return {
      which: this.num(node, 'Detect Which?', 2),
      onLeave: this.num(node, 'Detect Method', 0) === 1 || task === TASK_SAVING || task === TASK_NO_FLY || task === TASK_CAVE,
      oneWay: this.num(node, 'One Way?', 0) === 1,
    };
  }

  /** The detector's own task, then its message to every link (original order, dragon.rfl 0x10034310). */
  onTriggerEntered(entityId: string, side = 0): void {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'detector' || !this.isTriggerEnabled(entityId)) {
      return;
    }
    if (this.num(node, 'Detect Only Once?', 1) === 1) {
      this.done.add(node.id);
    }
    const task = this.num(node, 'Task', 6);
    if (task === TASK_SCENE) {
      const scene = (this.field(node, 'Sequence To Play') as { sequence?: string } | undefined)?.sequence;
      if (scene) this.hooks.playScene(scene);
    } else if (task === TASK_MESSAGE) {
      const text = this.field(node, 'Message String');
      if (typeof text === 'string' && text.trim().length > 1) this.hooks.showMessage?.(text.replace(/\\n/g, '\n'));
    } else if (task === TASK_NO_FLY) {
      this.hooks.setNoFly?.(side < 0);
    } else if (task === TASK_CAVE) {
      // Its front is outdoors: left on the back she went in, on the front she came out (0x10034310, case 7).
      const links = (node.links ?? []).map((id) => this.nodes.get(id)).filter((n): n is LogicNode => !!n);
      const inside = side < 0;
      const marker = inside ? links.find((n) => n.links?.includes(node.id)) : links.find((n) => !n.links?.length);
      const r = node.rotation ?? [0, 0, 0];
      const front = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ')).multiplyScalar(CAVE_FRONT_M);
      const at = marker?.position ?? [node.position[0] + front.x, node.position[1] + front.y, node.position[2] + front.z];
      this.hooks.arokhCave?.({ id: node.id, inside, at: [at[0], at[1], at[2]],
        comes: this.num(node, 'Does Cave Entrance Teleport?', 1) === 1, takesOff: this.num(node, 'Dragon Takes Off Upon Teleport?', 1) === 1 });
    } else if (task === TASK_TELEPORT_DRAGON) {
      const marker = (node.links ?? []).map((id) => this.nodes.get(id)).find((n) => n && n.kind !== 'detector');
      if (marker) {
        const r = marker.rotation ?? [0, 0, 0];
        const yaw = new THREE.Euler().setFromQuaternion(this._q.setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ')), 'YXZ').y;
        this.hooks.moveDragon?.(marker.position, yaw, this.num(node, 'Dragon Takes Off Upon Teleport?', 0) === 1);
      }
    }
    this.sendLinks(node, this.num(node, 'Trigger Message', MSG_ON), 0);
  }

  /** A creature died: it tells its links ("Message To Send", class default 8 "I'm Dead"; Navaros's heads: On, 0x1011ff50). */
  onEnemyKilled(entityId: string): void {
    const node = this.byEntity.get(entityId);
    if (!node || this.done.has(node.id)) return;
    this.done.add(node.id);
    this.sendLinks(node, this.num(node, 'Message To Send', node.kind === 'boss' ? MSG_ON : MSG_IM_DEAD), 0);
  }

  /** A building broke, by Rynn, by fire or by a script: its "Message To Send" goes to its links. */
  onBroken(entityId: string): void {
    const node = this.byEntity.get(entityId);
    if (!node || this.done.has(node.id)) return;
    this.done.add(node.id);
    const msg = this.entities.get(entityId)?.def.params.message;
    if (typeof msg === 'number') this.sendLinks(node, msg, 0);
  }

  /** The level object a script node stands for (trails follow it). */
  objectOf(nodeId: number): THREE.Object3D | null {
    const id = this.nodes.get(nodeId)?.entity;
    return (id && this.entities.get(id)?.root) || null;
  }

  /** Rynn used a lever. The original Switch class sends every link "Message to send when on" (default 1) when turned
   *  on and "... when off" (default 0) when turned back: the gate and its turning wheel. False if no script knows it. */
  onSwitch(entityId: string, on: boolean): boolean {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'switch' || !node.links?.length) return false;
    const msg = on ? this.num(node, 'Message to send when on', MSG_ON) : this.num(node, 'Message to send when off', MSG_OFF);
    this.sendLinks(node, msg, 0);
    return true;
  }

  /** A key, crystal or other item Rynn picked up: the original sends its links "taken" (dragon.rfl 0x100c1e80). */
  onPickup(entityId: string): void {
    const node = this.byEntity.get(entityId);
    if (node && !this.done.has(node.id)) {
      this.done.add(node.id);
      this.sendLinks(node, MSG_TAKEN, 0);
    }
  }

  /** moveDir: Rynn's wanted walking direction (unit or zero), for pushing blocks. */
  fixedUpdate(dt: number, player: THREE.Vector3 | null, grounded: boolean, moveDir: THREE.Vector3 | null = null, wantedSpeed = 0): void {
    this.stepSeconds = dt;
    this.time += dt;
    if (player) this.lastPlayer.copy(player);
    for (const [id, left] of [...this.countersDue]) {
      if (left > 1) { this.countersDue.set(id, left - 1); continue; }
      this.countersDue.delete(id);
      const node = this.nodes.get(id);
      if (node && this.counters.get(id) === 0) this.sendLinks(node, this.num(node, 'Message To Send', MSG_ON), 0);
    }
    for (const t of this.timers.values()) {
      if (!t.running || t.disabled || t.done) {
        continue;
      }
      t.left -= dt;
      if (t.left > 0) {
        continue;
      }
      let msg = this.num(t.node, 'Trigger Message', MSG_ON);
      if (t.toggle) {
        msg = t.flip ? MSG_OFF : msg;
        t.flip = !t.flip;
      }
      if (this.num(t.node, 'Repeat', 0) === 1) {
        t.left += Math.max(0.05, this.num(t.node, 'Time Until Trigger', 5));
      } else {
        t.running = false;
        t.left = this.num(t.node, 'Time Until Trigger', 5);
        t.done = this.num(t.node, 'Destroy After Timeout?', 1) === 1;
      }
      this.sendLinks(t.node, msg, 0);
    }
    if (player) {
      this.showRooms(player);
      this.updateLocks(player);
      this.pushing = false;
      this.leans = false;
      if (moveDir && grounded) this.updatePushables(dt, player, moveDir, wantedSpeed);
      if (!this.leans) this.leaning = 0;
    }
    // These go on while she rides: a rock that rolls, a tree that falls, a plate under a crate.
    this.stepNo += 1;
    this.heading = moveDir && moveDir.lengthSq() > 0.01 ? this._heading.copy(moveDir).setY(0).normalize() : null;
    this.updateTrees(dt, player ?? NOBODY, player && grounded ? moveDir ?? null : null);
    this.updateBoulders(dt, player, moveDir ?? null, wantedSpeed);
    this.updatePlates(dt, player ?? NOBODY, !!player && grounded);
    this.updateHazards(dt, player);
    if (this.led.size) this.stepLed(player, grounded);
    for (const m of this.movers.values()) {
      // Led by a scene, a slide waits; one that only turns goes on turning.
      if (m.def.slide && this.led.has(m.ent.def.id)) continue;
      this.stepMover(m, dt, player, grounded);
    }
    this.stepGroups();
    for (const r of this.ropes) {
      this.stepRope(r, dt, player, grounded);
    }
    this.updateFloors(dt, player, grounded);
    this.updateFields(dt, player);
    for (const p of this.powerUps) {
      if (p.ent.root.visible) p.ent.root.rotateY(p.spin * Math.PI * 2 * dt);
    }
  }

  getState(): LogicState {
    const movers: LogicState['movers'] = {};
    for (const [id, m] of this.movers) {
      movers[id] = m.queued ? [m.progress, m.dir, m.running ? 1 : 0, m.queued] : [m.progress, m.dir, m.running ? 1 : 0];
    }
    const counters: Record<string, number> = {};
    for (const [id, v] of this.counters) {
      counters[id] = v;
    }
    return {
      enabled: [...this.enabled].filter(([, on]) => on).map(([id]) => id),
      disabled: [...this.enabled].filter(([, on]) => !on).map(([id]) => id),
      done: [...this.done],
      counters,
      countersDue: [...this.countersDue.keys()],
      movers,
      ledTo: Object.fromEntries(this.ledTo),
      shown: [...this.shown],
      hidden: [...new Set([...this.hiddenIds, ...this.fields.filter((f) => f.fading >= 0).map((f) => f.ent.def.id)])],
      timers: Object.fromEntries([...this.timers].map(([id, t]) => [String(id), [t.left, t.running, t.disabled] as [number, boolean, boolean]])),
      faders: Object.fromEntries(this.faderState),
      ropes: Object.fromEntries(this.ropes.map((r) => [String(r.node.id), [r.state, r.t, r.offset, r.changing, r.done, r.fallen]])),
      platesDown: this.plates.filter((p) => p.down).map((p) => p.node.id),
      plateStates: Object.fromEntries(this.plates.map((p) => [String(p.node.id), [p.state, p.enabled, p.sentBottom]])),
      floorsBroken: [...this.floors.values()].filter((f) => f.broken || f.timer > 0).map((f) => f.id),
      pushed: Object.fromEntries(this.pushables.map((b) => [b.ent.def.id, b.ent.root.position.toArray() as [number, number, number]])),
      boulders: Object.fromEntries(this.boulders.map((b) => [b.ent.def.id, [b.center.x, b.center.y, b.center.z, b.waiting, ...(b.resting ? [] : [b.vel.toArray()])] as [number, number, number, boolean, [number, number, number]?]])),
      boulderHealth: Object.fromEntries(this.boulders.filter((b) => Number.isFinite(b.health)).map((b) => [b.ent.def.id, b.health])),
      treesDown: Object.fromEntries(this.trees.filter((t) => t.t >= 0).map((t) => [t.ent.def.id, [t.dirX, t.dirZ] as [number, number]])),
    };
  }

  applyState(state: Partial<LogicState> | undefined): void {
    if (!state) {
      return;
    }
    for (const tr of this.trees) {
      const down = state.treesDown?.[tr.ent.def.id];
      if (down) this.fellTree(tr, down[0], down[1], false);
    }
    for (const id of state.enabled ?? []) this.enabled.set(id, true);
    for (const id of state.disabled ?? []) this.enabled.set(id, false);
    for (const id of state.done ?? []) {
      this.done.add(id);
      const t = this.timers.get(id);
      if (t) t.done = true;
    }
    for (const [id, v] of Object.entries(state.counters ?? {})) this.counters.set(Number(id), v);
    for (const id of state.countersDue ?? []) this.countersDue.set(id, 2);
    for (const [id, v] of Object.entries(state.ledTo ?? {})) this.ledTo.set(id, v);
    for (const [id, [progress, dir, running, queued]] of Object.entries(state.movers ?? {})) {
      const m = this.movers.get(Number(id));
      if (!m) continue;
      m.progress = progress;
      m.dir = (dir === 1 || dir === -1 ? dir : 0) as 0 | 1 | -1;
      m.running = running === 1;
      m.queued = Number.isFinite(queued) ? Math.trunc(queued as number) : 0;
      m.target = m.dir > 0 ? Math.floor(progress) + 1 : m.dir < 0 ? Math.ceil(progress) - 1 : progress;
      this.poseMover(m);
      this.refreshCollision(m);
    }
    for (const [id, v] of this.ledTo) {
      const ent = this.entities.get(id);
      if (ent) this.placeLed(ent, new THREE.Vector3(v[0], v[1], v[2]), new THREE.Quaternion(v[3], v[4], v[5], v[6]));
    }
    for (const id of state.hidden ?? []) this.setVisible(id, false);
    for (const id of state.shown ?? []) this.setVisible(id, true);
    for (const [id, [left, running, disabled]] of Object.entries(state.timers ?? {})) {
      const t = this.timers.get(Number(id));
      if (t) Object.assign(t, { left, running, disabled });
    }
    for (const [id, v] of Object.entries(state.faders ?? {})) this.faderState.set(Number(id), v);
    for (const r of this.ropes) {
      const at = state.ropes?.[String(r.node.id)];
      if (!at) continue;
      r.state = (at[0] === 2 ? 2 : at[0] === 1 ? 1 : 0) as 0 | 1 | 2;
      [r.t, r.offset, r.changing, r.done] = [at[1], at[2], at[3], at[4]];
      r.fallen = at[5];
      this.poseRope(r);
      for (const p of r.parts) if (p.ent.def.params.collidable === true && !this.hiddenIds.has(p.ent.def.id)) this.collisionWorld.addChunk(`prop_${p.ent.def.id}`, p.ent.root);
    }
    for (const f of this.fields) f.solid = !this.hiddenIds.has(f.ent.def.id);
    // Creatures the save does not list as hidden have already come out.
    if (state.timers) {
      const still = new Set(state.hidden ?? []);
      for (const id of [...this.hiddenIds]) if (this.entities.get(id)?.def.type.startsWith('enemy_') && !still.has(id)) this.hiddenIds.delete(id);
    }
    for (const p of this.plates) {
      const saved = state.plateStates?.[String(p.node.id)];
      if (saved) {
        p.state = (saved[0] === 1 || saved[0] === 3 ? 1 : 0) as 0 | 1;
        p.enabled = saved[1];
        p.sentBottom = saved[2];
      } else if (state.platesDown) {
        p.state = state.platesDown.includes(p.node.id) ? 1 : 0;
        p.sentBottom = p.state === 1;
      }
      p.down = p.state === 1;
      p.depth = p.down ? this.plateSink(p.node) : 0;
      p.pressFrames = 0;
    }
    for (const b of this.pushables) {
      const at = state.pushed?.[b.ent.def.id];
      if (!at) continue;
      b.ent.root.position.set(at[0], at[1], at[2]);
      b.ent.root.updateMatrixWorld(true);
      this.collisionWorld.addChunk(`prop_${b.ent.def.id}`, b.ent.root);
    }
    for (const b of this.boulders) {
      const at = state.boulders?.[b.ent.def.id];
      if (!at) continue;
      b.waiting = at[3];
      b.vel.set(0, 0, 0);
      b.resting = true;
      this.collisionWorld.removeChunk(`prop_${b.ent.def.id}`);
      b.center.set(at[0], at[1], at[2]);
      this.placeBoulder(b);
      this.collisionWorld.addChunk(`prop_${b.ent.def.id}`, b.ent.root);
      if (at[4]) {
        this.wakeBoulder(b);
        b.vel.set(...at[4]);
      }
    }
    for (const b of this.boulders) {
      const left = state.boulderHealth?.[b.ent.def.id];
      if (left === undefined || !Number.isFinite(b.health)) continue;
      b.health = left;
      if (left <= 0) this.removeBoulder(b);
    }
    for (const id of state.floorsBroken ?? []) {
      const f = this.floors.get(id);
      if (f) this.breakNow(f, false);
    }
  }

  // -- messages ---------------------------------------------------------------------------------------------------------

  private sendLinks(from: LogicNode, msg: number, depth: number): void {
    for (const id of from.links ?? []) {
      this.receive(id, msg, depth + 1, from);
    }
  }

  private receive(id: number, msg: number, depth: number, from: LogicNode | null = null): void {
    const node = this.nodes.get(id);
    if (!node || depth > MAX_DEPTH) {
      return;
    }
    if (msg === MSG_OFF_INTERNAL) msg = MSG_OFF;
    if (node.kind.startsWith('enemy_') || node.kind === 'boss') {
      if (!node.entity) return;
      // On, Triggered, I'm Dead and "taken" make a hidden creature appear (dragon.rfl 0x100f5a90); the rest leave it hidden.
      if (WAKING.has(msg)) this.hiddenIds.delete(node.entity);
      this.hooks.enemyMessage?.(node.entity, msg);
      return;
    }
    switch (node.kind) {
      case 'potion': case 'magic_potion': case 'arrows': case 'weapon': case 'bow': case 'armor': case 'key': case 'crystal': case 'elemental_crystal':
        // One handler for every kind of item (dragon.rfl 0x100c2e70): On makes a hidden one visible. So the Huge of the Succubus Lair brings
        // his three gifts out (timer 987).
        if (msg === MSG_ON && node.entity) {
          const item = this.entities.get(node.entity)?.root;
          if (item?.parent && !item.visible) this.setVisible(node.entity, true); // one that is taken stays away
        }
        break;
      case 'fire':
        if (this.enabled.has(id)) this.enabled.set(id, msg !== MSG_OFF); // a death zone switched off or on
        this.hooks.effectMessage?.(id, msg);
        break;
      case 'detector':
        // Confirmed in dragon.rfl 0x100339e0: any message switches a detector over, on or off. One that fires only once
        // is deleted as it fires, so later messages find nothing.
        if (!this.done.has(id)) this.enabled.set(id, !this.enabled.get(id));
        break;
      case 'timer': {
        const t = this.timers.get(id);
        if (!t || t.done) break;
        // Confirmed in dragon.rfl 0x100928d0: the disable message switches it over (re-enabled, it starts afresh); any
        // other message only starts it and does not turn a running timer back.
        if (msg === this.num(node, 'Disable/Re-Enable Message', 0)) {
          t.disabled = !t.disabled;
          if (!t.disabled) {
            t.running = true;
            t.left = this.num(node, 'Time Until Trigger', 5);
          }
        } else if (!t.disabled) {
          t.running = true;
        }
        break;
      }
      case 'counter': {
        // The original's Count Down To Zero (confirmed in binary): "When Triggered?" 0 counts any message down;
        // otherwise its increment / decrement / reset messages change the count (no floor at zero). It looks at the count
        // only two steps after the last message (0x10092b60): of a burst just the final count matters, so the Rift Crystal's
        // six counters answer to one combination each. Exactly zero then sends "Message To Send" to its links.
        const before = this.counters.get(id) ?? 0;
        let after = before;
        if (this.num(node, 'When Triggered?', 1) === 0) after = before - 1;
        else if (msg === this.num(node, 'Increment (+1) Message', MSG_OFF)) after = before + 1;
        else if (msg === this.num(node, 'Decrement (-1) Message', MSG_ON)) after = before - 1;
        else if (msg === this.num(node, 'Reset Message', 5)) after = this.num(node, 'Initial Counter Value', 1);
        this.counters.set(id, after);
        this.countersDue.set(id, 2);
        break;
      }
      case 'mover': {
        const m = this.movers.get(id);
        if (m && (msg === MSG_ON || msg === MSG_OFF)) this.startMover(m, msg); // the class knows On and Off only
        break;
      }
      case 'door':
        // Confirmed in dragon.rfl 0x100460d0: On opens, Off closes, Lock and Unlock only change the lock.
        if (!node.entity) break;
        if (msg === MSG_ON || msg === MSG_OFF) this.hooks.setDoorOpen(node.entity, msg === MSG_ON);
        else if (msg === MSG_LOCK || msg === MSG_UNLOCK) this.hooks.setDoorLocked?.(node.entity, msg === MSG_LOCK);
        break;
      case 'rope': {
        const r = this.ropes.find((x) => x.node === node);
        if (r) this.ropeMessage(r, msg, from, depth);
        break;
      }
      case 'level_exit':
        if (msg === MSG_ON && node.entity) this.hooks.leaveLevel?.(node.entity);
        break;
      case 'switch':
        if (!node.entity) break;
        if (msg === MSG_ON) this.hooks.enableSwitch?.(node.entity);
        else if (msg === MSG_OFF) this.hooks.resetSwitch?.(node.entity);
        break;
      case 'force_field': {
        const f = this.fields.find((x) => x.node === node);
        if (!f) break;
        if (msg === MSG_ON || msg === MSG_TRIGGERED) this.raiseField(f);
        else if (msg === MSG_OFF && f.fading < 0) f.fading = 0;
        break;
      }
      case 'combination_lock': {
        // Rift Crystal: one switch counts A 1-2-3, the other B 1-2; the fire message sends On as often as the
        // combination says (A1 B1 once ... A3 B2 six times), which counters behind it turn into a door each.
        const state = this.counters.get(id) ?? 11;
        let a = Math.floor(state / 10), bb = state % 10;
        if (msg === this.num(node, "Toggle 'A' Message", 1)) a = (a % 3) + 1;
        else if (msg === this.num(node, "Toggle 'B' Message", 0)) bb = (bb % 2) + 1;
        else if (msg === this.num(node, 'Fire Message', 2)) {
          for (let k = 0; k < (a - 1) * 2 + bb; k += 1) this.sendLinks(node, MSG_ON, depth);
        }
        this.counters.set(id, a * 10 + bb);
        break;
      }
      case 'class_messenger': {
        const cls = (this.field(node, 'Receiver Class') as { class?: string } | undefined)?.class;
        const out = this.num(node, 'Message to send', MSG_OFF);
        for (const n of this.nodes.values()) if (cls && n.class === cls) this.receive(n.id, out, depth + 1);
        break;
      }
      case 'building':
        // Confirmed in dragon.rfl 0x1002b0a0: message 5 destroys it, Triggered shows a hidden one.
        if (!node.entity) break;
        if (msg === MSG_DESTROY) this.hooks.breakObject?.(node.entity);
        else if (msg === MSG_TRIGGERED && this.hiddenIds.has(node.entity)) this.setVisible(node.entity, true);
        break;
      case 'visibility_toggler': {
        // Original class fields: Trigger Mode 0 toggles on every message; 1 shows on the Show Message, hides on the
        // Hide Message and ignores the rest (defaults: mode 0, both messages 0 = Off).
        const byMessage = this.num(node, 'Trigger Mode', 0) === 1;
        const show = this.num(node, 'Show Message', 0);
        const hide = this.num(node, 'Hide Message', 0);
        for (const target of node.links ?? []) {
          const ent = this.nodes.get(target)?.entity;
          if (!ent) {
            const wanted = !byMessage ? null : msg === show ? true : msg === hide ? false : undefined;
            if (wanted !== undefined) this.hooks.showEffect?.(target, wanted);
            continue;
          }
          const visible = !byMessage ? this.hiddenIds.has(ent) : msg === show ? true : msg === hide ? false : null;
          if (visible !== null) this.setVisible(ent, visible);
        }
        break;
      }
      case 'cutscene_player': {
        const list = this.field(node, 'Sequence List');
        // "Message To Play Next" (4) starts its next scene: in order once (List Play Order 0), round and round (1) or
        // any of them (2).
        if (msg !== this.num(node, 'Message To Play Next', 4) || !Array.isArray(list) || !list.length) break;
        const order = this.num(node, 'List Play Order', 0);
        const at = this.counters.get(id) ?? 0;
        const pick = order === 2 ? Math.floor(Math.random() * list.length) : order === 1 ? at % list.length : at;
        const scene = (list[pick] as { sequence?: string } | undefined)?.sequence;
        this.counters.set(id, at + 1);
        if (scene) this.hooks.playScene(scene);
        break;
      }
      case 'pressure_plate': {
        // Confirmed in binary: "When Triggered" 1 or 2: any message enables the plate; 1 does nothing more. 0 or 2:
        // On (0x1001, dragon.rfl 0x10048050; until 24 Dec 2026 we took Off) lifts a plate that is down (or sinking) and not
        // stood on; "Send Off Message When Triggered?" then sends Off to its links if it had reached the bottom. So the
        // Islands' plates each free the next one, and those of the temple free their neighbour.
        const plate = this.plates.find((p) => p.node === node);
        if (!plate) break;
        const mode = this.num(node, 'When Triggered', 0);
        if (mode !== 0) plate.enabled = true;
        if (mode === 1 || plate.pressFrames > 0 || msg !== MSG_ON) break;
        if (plate.state !== 1 && plate.state !== 3) break;
        this.startPlateRise(plate, this.num(node, 'Send Off Message When Triggered?', 0) > 0, depth);
        break;
      }
      case 'pushable': {
        // The original's rule (dragon.rfl 0x10045a90): 1, 4 and 7 free a boulder with a small hop, Off stops it dead.
        const b = this.boulders.find((x) => x.node === node);
        if (b && (msg === 1 || msg === 4 || msg === 7)) {
          b.waiting = false;
          this.wakeBoulder(b);
          b.vel.set(0, BOULDER_HOP, 0);
        } else if (b && msg === MSG_OFF && !b.resting) {
          this.restBoulder(b);
        }
        break;
      }
      case 'breakable_floor': {
        const f = node.entity ? this.floors.get(node.entity) : undefined;
        // Confirmed in dragon.rfl 0x10028680: On shows a hidden one, or lets it wobble for its "Pause" and fall;
        // Triggered lets it fall at once.
        if (!f || f.broken) break;
        if (msg === MSG_TRIGGERED) this.breakNow(f);
        else if (msg === MSG_ON && this.hiddenIds.has(f.ent.def.id)) this.setVisible(f.ent.def.id, true);
        else if (msg === MSG_ON) for (const p of f.pieces.length ? f.pieces : [f]) this.shakeFloor(p, null);
        break;
      }
      case 'map_marker': {
        // Map Trigger, 0x10038ce0: the first message puts its quest on the map, the second shows it as done.
        const seen = this.counters.get(id) ?? 0;
        if (seen >= 2) break;
        this.counters.set(id, seen + 1);
        const sound = (this.field(node, 'New Quest Sound') as { sound?: string } | undefined)?.sound;
        if (seen === 0) this.hooks.mapUpdated?.(sound ?? null);
        break;
      }
      case 'fader':
        this.startFader(node);
        break;
      case 'menu_launcher':
        if (msg !== MSG_OFF) this.hooks.launchScreen?.(this.num(node, 'Launch What?', 0));
        break;
      case 'dynamic_light':
        // Original Dynamic Light: On lights it, Off puts it out, other messages leave it (OpenDrakan DynamicLight).
        if (node.entity && (msg === MSG_ON || msg === MSG_OFF)) this.setVisible(node.entity, msg === MSG_ON);
        break;
      case 'sound': {
        // Original Sound Effect class (OpenDrakan SoundEffect, documentation): Play Mode 3 "Triggered" and 4 "Looping
        // and Triggered" play one random sound of the object on any message; Location 0 at the object, 1 at the
        // player, 2 at the camera. A missing field is the class default (these Triggered Sound objects: 3, 0).
        const mode = this.num(node, 'Play Mode', 3);
        if (mode !== 3 && mode !== 4) break;
        const list = this.field(node, 'Sounds');
        const files = Array.isArray(list)
          ? list.map((x) => (x as { sound?: string } | null)?.sound).filter((f): f is string => typeof f === 'string' && f.length > 0)
          : [];
        if (!files.length) break;
        const file = files[Math.floor(Math.random() * files.length)];
        const at = this.num(node, 'Location', 0) === 0;
        const p = node.position;
        this.hooks.playSoundObject?.(file, at ? new THREE.Vector3(p[0], p[1], p[2]) : null);
        break;
      }
      default:
        this.hooks.effectMessage?.(id, msg);
        break;
    }
  }

  // -- locks and plates -------------------------------------------------------------------------------------------------

  /** An item lock (the altar: the flamebook) opens when Rynn comes to it carrying the key with its Lock Code. */
  /**
   * A running scene without a camera moves this object (LiveScenes). The original's mechanisms move on from wherever they are
   * (they add their speed to the place, dragon.rfl 0x10039f00), so the scene's keys win while they last and the mechanism goes on from
   * the last one. `null` position: the scene lets go.
   */
  leadObject(entityId: string, position: THREE.Vector3 | null, rotation: THREE.Quaternion | null): void {
    const ent = this.entities.get(entityId);
    if (!ent) return;
    if (!position) {
      const led = this.led.get(entityId);
      if (led) led.free = true;
      return;
    }
    const led = this.led.get(entityId);
    if (led) {
      led.position.copy(position);
      led.rotation = rotation ? (led.rotation ?? new THREE.Quaternion()).copy(rotation) : null;
      led.free = false;
    } else this.led.set(entityId, { position: position.clone(), rotation: rotation?.clone() ?? null, free: false });
  }

  private readonly led = new Map<string, { position: THREE.Vector3; rotation: THREE.Quaternion | null; free: boolean }>();
  /** Where scenes left things (saved). */
  private readonly ledTo = new Map<string, [number, number, number, number, number, number, number]>();

  private stepLed(player: THREE.Vector3 | null, grounded: boolean): void {
    for (const [id, led] of this.led) {
      const ent = this.entities.get(id);
      if (!ent) continue;
      const solid = ent.def.params.collidable === true && !this.hiddenIds.has(id);
      const riding = player !== null && grounded && solid && this.standsOnRoot(ent.root, player);
      if (riding) this._prev.copy(ent.root.position);
      this.placeLed(ent, led.position, led.rotation);
      if (riding) this.hooks.carryPlayer(this._v.copy(ent.root.position).sub(this._prev));
      if (!led.free) continue;
      this.led.delete(id);
      const node = this.byEntity.get(id);
      const m = node && this.movers.get(node.id);
      const [x, y, z] = ent.def.position;
      if (m?.def.slide && Math.hypot(ent.root.position.x - x, ent.root.position.y - y, ent.root.position.z - z) < 0.1) {
        // Put back where the level placed it (Volcano 381, the elevator): its way begins anew. Caught half-way and going on from there
        // it would swing half its way above and below its stops. Inferred.
        m.basePos.copy(ent.root.position);
        m.progress = 0;
        m.pause = 0;
        m.dir = m.running ? 1 : 0;
        m.target = m.dir;
      }
      const p = ent.root.position, q = ent.root.quaternion;
      this.ledTo.set(id, [p.x, p.y, p.z, q.x, q.y, q.z, q.w]);
    }
  }

  /** The object stands here now; a mechanism counts its own way from here on. */
  private placeLed(ent: SpawnedEntity, position: THREE.Vector3, rotation: THREE.Quaternion | null): void {
    ent.root.position.copy(position);
    if (rotation) ent.root.quaternion.copy(rotation);
    const node = this.byEntity.get(ent.def.id);
    const m = node && this.movers.get(node.id);
    if (m) {
      if (rotation && !m.def.rotate) m.baseQuat.copy(rotation);
      m.basePos.set(0, 0, 0);
      const turn = ent.root.quaternion.clone();
      this.poseMover(m); // how far its own motion has it from its base
      m.basePos.copy(position).sub(ent.root.position);
      ent.root.position.copy(position);
      ent.root.quaternion.copy(turn);
    }
    ent.root.updateMatrixWorld(true);
    if (ent.def.params.collidable === true && !this.hiddenIds.has(ent.def.id)) this.collisionWorld.addChunk(`prop_${ent.def.id}`, ent.root, hasNoFooting(ent.def));
  }

  private updateLocks(player: THREE.Vector3): void {
    for (const node of this.nodes.values()) {
      if (node.kind !== 'lock' || this.done.has(node.id)) continue;
      const r = 4 * this.num(node, 'Activation Radius (lu)', 0.6);
      const dx = player.x - node.position[0];
      const dz = player.z - node.position[2];
      if (dx * dx + dz * dz > r * r || Math.abs(player.y - node.position[1]) > 2.5) continue;
      const key = this.hooks.hasKeyForLock(this.num(node, 'Lock Code', -1));
      if (!key) continue;
      this.done.add(node.id);
      this.hooks.toast(`Used ${key}`);
      this.sendLinks(node, this.num(node, 'Trigger To Send', MSG_ON), 0);
    }
  }

  /** One frame of every plate, in the original's order: pressed -> sinking -> down -> (released) rising -> up. */
  private updatePlates(dt: number, player: THREE.Vector3, grounded: boolean): void {
    for (const p of this.plates) {
      if (p.enabled && this.platePressed(p, player, grounded)) {
        p.pressFrames = PLATE_RELEASE_FRAMES;
        if (p.state === 0) {
          p.state = 3;
          this.playClassSound(p.node, 'Sink Sound');
        }
      }
      if ((p.state === 1 || p.state === 3) && p.pressFrames > 0) p.pressFrames -= 1;
      // "Stay Down When Pressed?" 0: two frames after nothing presses it, it rises (the release always goes on).
      if (p.state === 1 && p.pressFrames === 0 && this.num(p.node, 'Stay Down When Pressed?', 1) === 0) {
        this.startPlateRise(p, true, 0);
      }
      const when = this.num(p.node, 'Send Message When', 2); // 0 at the top, 1 at the bottom, 2 both
      if (p.state === 3) {
        p.depth += dt * this.num(p.node, 'Sink Speed (lu/s)', 0.05) * M_PER_LU;
        if (p.depth >= this.plateSink(p.node)) {
          p.depth = this.plateSink(p.node);
          p.state = 1;
          p.sentBottom = true;
          if (when === 1 || when === 2) this.sendLinks(p.node, this.num(p.node, 'Message To Send At Bottom', MSG_ON), 0);
        }
      } else if (p.state === 2) {
        p.depth -= dt * this.num(p.node, 'Rise Speed (lu/s)', 0.1) * M_PER_LU;
        if (p.depth <= 0) {
          p.depth = 0;
          p.state = 0;
          if (when === 0 || when === 2) this.sendLinks(p.node, this.num(p.node, 'Message To Send At Top', MSG_OFF), 0);
        }
      }
      p.down = p.state === 1 || p.state === 3;
    }
  }

  /** The plate starts rising; with `passOn` and a bottom reached earlier it sends the release on to its links. */
  private startPlateRise(p: Plate, passOn: boolean, depth: number): void {
    p.state = 2;
    p.down = false;
    this.playClassSound(p.node, 'Rise Sound');
    if (p.sentBottom && passOn) {
      p.sentBottom = false;
      this.sendLinks(p.node, MSG_OFF, depth);
    }
  }

  /** Rynn standing on it, or (with "Triggered by Rynn Only?" 0) a push block resting on it. */
  private platePressed(p: Plate, player: THREE.Vector3, grounded: boolean): boolean {
    if (grounded && this.near(p, player.x, player.y, player.z)) return true;
    if (this.num(p.node, 'Triggered by Rynn Only?', 1) !== 0) return false;
    return this.pushables.some((b) => {
      this._box.setFromObject(b.ent.root);
      // The original presses a plate when a block rests on it (engine contact). Contact here: the block's footprint
      // overlaps the square plate and its bottom is at the plate. Exact contact rule in the binary: unverified (open).
      const hx = (this._box.max.x - this._box.min.x) / 2, hz = (this._box.max.z - this._box.min.z) / 2;
      const cx = (this._box.min.x + this._box.max.x) / 2 - p.x;
      const cz = (this._box.min.z + this._box.max.z) / 2 - p.z;
      return b.ent.root.visible && Math.abs(cx) < p.radius + hx && Math.abs(cz) < p.radius + hz && Math.abs(this._box.min.y - p.y) <= 0.8;
    });
  }

  /** "Sink Distance (wu)" in metres. */
  private plateSink(node: LogicNode): number {
    return (this.num(node, 'Sink Distance (wu)', 75) / WU_PER_LU) * M_PER_LU;
  }

  // -- movers -----------------------------------------------------------------------------------------------------------

  private addMover(node: LogicNode): void {
    let ent = node.entity ? this.entities.get(node.entity) : undefined;
    const def = node.mover ?? (ent?.def.params.mover as MoverDef | undefined);
    if (!ent && def && this.leads(node.id)) ent = this.standIn(node);
    if (!ent || !def) return;
    const root = ent.root;
    const baseQuat = root.quaternion.clone();
    const m: Mover = {
      node, def, ent,
      basePos: root.position.clone(),
      baseQuat,
      slideDir: (AXES[def.slide?.axis ?? 'y'] ?? AXES.y).clone().applyQuaternion(baseQuat),
      rotAxis: (AXES[def.rotate?.axis ?? 'y'] ?? AXES.y).clone(),
      progress: 0, target: 0, queued: 0, dir: 0, pause: 0, running: false,
      collidable: ent.def.params.collidable === true,
      hurtCooldown: 0,
    };
    this.movers.set(node.id, m);
  }

  private leads(id: number): boolean {
    for (const n of this.nodes.values()) if (n.kind === 'object_group' && n.links?.[0] === id) return true;
    return false;
  }

  /** A mover nobody sees that leads a group (the rising floors under potions, the turning axes of lightning). */
  private standIn(node: LogicNode): SpawnedEntity {
    const root = new THREE.Group();
    root.position.set(...node.position);
    if (node.rotation) root.rotation.set(node.rotation[0], node.rotation[1], node.rotation[2], 'XYZ');
    const def = { id: `mover_${node.id}`, type: 'prop_static', className: '', position: node.position, rotation: node.rotation ?? [0, 0, 0], scale: [1, 1, 1], model: null, params: {} };
    return { def, root, bodyPivot: root } as unknown as SpawnedEntity;
  }

  private startMover(m: Mover, msg: number): void {
    if (m.def.loop) {
      const was = m.running;
      m.running = msg !== MSG_OFF;
      if (m.running && !was && m.dir === 0) {
        // From rest it waits its end's pause first (the temple lift: 4 s to step on).
        m.dir = m.progress >= 1 ? -1 : 1;
        m.pause = m.progress >= 1 ? m.def.pauseForward : m.def.pauseBackward;
      }
      return;
    }
    // Confirmed in dragon.rfl 0x10038ef0 / 0x10039b60: On asks for one whole move forward, Off for one back, from wherever it
    // stands; there is no end stop, an opposite one still waiting is taken off, and the move it is making is finished first.
    m.queued += msg === MSG_OFF ? -1 : 1;
    this.nextMove(m);
  }

  private nextMove(m: Mover): void {
    if (m.dir !== 0 || m.queued === 0) return;
    m.dir = m.queued > 0 ? 1 : -1;
    m.queued -= m.dir;
    m.target = Math.round(m.progress) + m.dir;
  }

  private duration(m: Mover): number {
    return Math.max(m.def.slide?.seconds ?? 0, m.def.rotate?.seconds ?? 0, 0.05);
  }

  private stepMover(m: Mover, dt: number, player: THREE.Vector3 | null, grounded: boolean): void {
    m.hurtCooldown = Math.max(0, m.hurtCooldown - dt);
    if (m.def.damage > 0) this.hurtIfTouching(m, player, dt);
    if (m.dir === 0) {
      if (m.running && m.def.loop) m.dir = 1;
      else {
        if (m.heard) this.hushMover(m); // moved or stopped by something else
        return;
      }
    }
    if (m.pause > 0) {
      m.pause -= dt;
      return;
    }
    this.soundMover(m, dt);
    const way = m.dir;
    let arrived = false;
    const riding = player && grounded && m.collidable && this.standsOn(m, player);
    if (riding) this._prev.copy(m.ent.root.position);
    m.progress += (m.dir * dt) / this.duration(m);
    if (m.def.loop ? m.progress >= 1 || m.progress <= 0 : (m.progress - m.target) * m.dir >= 0) {
      const end = m.progress >= 1;
      m.progress = m.def.loop ? (end ? 1 : 0) : m.target;
      // At the end of a move, either way, a mechanism sends On to its links ("Generate Events" 1 sends it earlier, as it
      // starts to slow down, and 2 both; confirmed in dragon.rfl 0x10039b60. No placed mechanism with links uses 1 or 2).
      arrived = this.num(m.node, 'Generate Events', 0) !== 1;
      this.hushMover(m);
      this.moverSound(m, way > 0 ? 'Stop Sound' : 'Reverse motion Stop Sound');
      if (m.def.loop && m.running) {
        m.dir = end ? -1 : 1;
        m.pause = end ? m.def.pauseForward : m.def.pauseBackward;
      } else {
        m.dir = 0;
        if (!m.def.loop) this.nextMove(m);
      }
    }
    this.poseMover(m);
    this.refreshCollision(m);
    if (riding) this.hooks.carryPlayer(this._v.copy(m.ent.root.position).sub(this._prev));
    if (arrived) this.sendLinks(m.node, MSG_ON, 0);
  }

  private moverSound(m: Mover, field: string): void {
    const file = (this.field(m.node, field) as { sound?: string } | null | undefined)?.sound;
    if (file) this.hooks.playSoundObject?.(file, m.ent.root.position.clone());
  }

  private hushMover(m: Mover): void {
    m.heard = 0;
    m.stopLoop?.();
    m.stopLoop = null;
  }

  /** What a mechanism sounds like (0x10039e70, 0x1003a1c0): a sound as it sets off, its running sound after "Loop Sound Delay", and one at the end (0x10039b60). */
  private soundMover(m: Mover, dt: number): void {
    const way = m.dir > 0 ? 1 : -1;
    if (m.heard !== way) {
      this.hushMover(m);
      m.heard = way;
      m.loopIn = Math.max(0, this.num(m.node, 'Loop Sound Delay (s)', 0));
      if (m.def.rotate) this.moverSound(m, way > 0 ? 'Forward Rotate Sound' : 'Reverse Rotate Sound');
      if (m.def.slide) this.moverSound(m, way > 0 ? 'Forward Slide Sound' : 'Reverse Slide Sound');
      return;
    }
    if (m.stopLoop || m.loopIn === undefined || m.loopIn < 0) return;
    m.loopIn -= dt;
    if (m.loopIn > 0) return;
    m.loopIn = -1;
    const file = (this.field(m.node, way > 0 ? 'Forward Looped Sound' : 'Reverse Looped Sound') as { sound?: string } | null | undefined)?.sound;
    if (file) m.stopLoop = this.hooks.loopSound?.(file, m.ent.root.position) ?? null;
  }

  private poseMover(m: Mover): void {
    const smooth = (all: number, d?: MotionDef) => {
      if (!d || !(d.accelerate > 0 || d.decelerate > 0)) return all;
      const whole = Math.floor(all), t = all - whole;
      return whole + t * t * (3 - 2 * t);
    };
    const root = m.ent.root;
    root.position.copy(m.basePos);
    root.quaternion.copy(m.baseQuat);
    if (m.def.slide) {
      root.position.addScaledVector(m.slideDir, (m.def.slide.distance ?? 0) * smooth(m.progress, m.def.slide));
    }
    if (m.def.rotate) {
      const angle = (m.def.rotate.turns ?? 0) * Math.PI * 2 * smooth(m.progress, m.def.rotate);
      root.quaternion.multiply(this._q.setFromAxisAngle(m.rotAxis, angle));
    }
    root.updateMatrixWorld(true);
  }

  private refreshCollision(m: Mover): void {
    if (m.collidable && !this.hiddenIds.has(m.ent.def.id)) {
      this.collisionWorld.addChunk(`prop_${m.ent.def.id}`, m.ent.root);
    }
  }

  private standsOn(m: Mover, player: THREE.Vector3): boolean {
    return this.standsOnRoot(m.ent.root, player);
  }

  /** Rynn's body (feet to chest) inside an active death zone's box: it hurts at its rate (10000 hp/s kills). */
  private near(p: Plate, x: number, y: number, z: number): boolean {
    const dx = x - p.x;
    const dz = z - p.z;
    return dx * dx + dz * dz <= p.radius * p.radius && Math.abs(y - p.y) <= 0.8;
  }

  /**
   * Rynn walking into a push block's side moves it away from her along that side's axis, at a fifth of her own speed
   * (PUSH_VELOCITY_SCALE, confirmed in binary). It stops at walls, other objects and edges (it never drops off a ledge: inferred, the
   * original's behaviour at an edge is not known). Its collision moves with it.
   */
  private updateTrees(dt: number, player: THREE.Vector3, moveDir: THREE.Vector3 | null): void {
    for (const tr of this.trees) {
      if (tr.down) continue;
      if (tr.t < 0) {
        const at = tr.ent.root.position;
        const dx = tr.trunk[0] - player.x, dz = tr.trunk[1] - player.z, d = Math.hypot(dx, dz);
        // She walks against it: that is all it takes, from a side it can be pushed from.
        if (!moveDir || moveDir.lengthSq() < 0.25 || d > tr.trunk[2] + RYNN_RADIUS + 0.12 || d < 1e-3 || Math.abs(player.y - at.y) > 1.5
          || (moveDir.x * dx + moveDir.z * dz) / d < 0.3) continue;
        const way = this.toppleWay(tr, dx / d, dz / d);
        if (way) this.fellTree(tr, way[0], way[1], true);
        continue;
      }
      tr.t += dt;
      if (this.topple(tr, dt)) this.lieDown(tr, true);
    }
  }

  /** The way it falls when pushed towards (x, z), or null when it cannot be pushed from there. */
  private toppleWay(tr: PushTree, x: number, z: number): [number, number] | null {
    const axis = (ax: number, az: number): [number, number] => {
      const v = this._v.set(ax, 0, az).applyQuaternion(tr.base);
      const l = Math.hypot(v.x, v.z) || 1;
      return [v.x / l, v.z / l];
    };
    const along = (a: [number, number]): number => a[0] * x + a[1] * z;
    const only = (a: [number, number]): [number, number] | null => (along(a) > TOPPLE_PUSH_COS ? a : null);
    switch (tr.mode) {
      case 1: return only(axis(0, 1)) ?? only(axis(0, -1));
      case 2: return [axis(0, 1), axis(0, -1), axis(1, 0), axis(-1, 0)].reduce((p, q) => (along(q) > along(p) ? q : p));
      case 4: return only(axis(0, 1));
      case 5: return only(axis(0, -1));
      case 6: return only(axis(1, 0));
      case 7: return only(axis(-1, 0));
      default: return [x, z];
    }
  }

  /** One step of its fall; true when it has come to rest. */
  private topple(tr: PushTree, dt: number): boolean {
    tr.speed += (TOPPLE_GRAVITY / tr.height) * dt;
    const was = tr.angle;
    tr.angle += tr.speed * dt;
    this.poseTree(tr);
    if (tr.speed <= 0) return false;
    const tip = this._press.subVectors(tr.tip, tr.foot).applyAxisAngle(this._dir, tr.angle).add(tr.foot);
    // Only the ground itself stops it (0x10092330 asks for the layer's height), not what stands on it.
    const ground = this.collisionWorld.layerHeight(tip.x, tip.y, tip.z, 2, 0);
    if (ground === null && tr.angle < Math.PI * 0.75) return false;
    tr.angle = was;
    this.poseTree(tr);
    if (tr.sound && tr.bounces === 0 && !this.toppleSilent) this.hooks.playSound(tr.sound, tip);
    tr.bounces += 1;
    tr.speed *= -TOPPLE_BOUNCE;
    return Math.abs(tr.speed) < TOPPLE_REST || tr.bounces > TOPPLE_BOUNCES;
  }

  private lieDown(tr: PushTree, live: boolean): void {
    tr.down = true;
    tr.ent.root.updateMatrixWorld(true);
    if (tr.ent.def.params.collidable === true) this.collisionWorld.addChunk(`prop_${tr.ent.def.id}`, tr.ent.root);
    if (live && tr.node && tr.afterPushed !== null) this.sendLinks(tr.node, tr.afterPushed, 0);
  }

  private trunkOf(root: THREE.Object3D): [number, number, number] {
    root.updateMatrixWorld(true);
    const baseY = root.position.y;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const pos = mesh.isMesh ? (mesh.geometry.attributes.position as THREE.BufferAttribute | undefined) : undefined;
      if (!pos) return;
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (v.y > baseY + 1.5) continue;
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
      }
    });
    if (!Number.isFinite(minX)) return [root.position.x, root.position.z, 0.4];
    return [(minX + maxX) / 2, (minZ + maxZ) / 2, Math.max(maxX - minX, maxZ - minZ) / 2];
  }

  private fellTree(tr: PushTree, dirX: number, dirZ: number, live: boolean): void {
    if (tr.down) return;
    tr.dirX = dirX;
    tr.dirZ = dirZ;
    if (tr.t < 0) this.toppleShape(tr);
    tr.t = 0;
    this.collisionWorld.removeChunk(`prop_${tr.ent.def.id}`);
    if (!live) { // it fell before the game was saved
      this.toppleSilent = true;
      for (let i = 0; i < 1200 && !this.topple(tr, TOPPLE_STEP); i += 1);
      this.toppleSilent = false;
      this.lieDown(tr, false);
      return;
    }
    if (tr.node && tr.whenPushed !== null) this.sendLinks(tr.node, tr.whenPushed, 0);
  }

  /** The corner it turns about (near its foot, on the far side) and the end that comes down there. */
  private toppleShape(tr: PushTree): void {
    const { root } = tr.ent;
    root.updateMatrixWorld(true);
    const points: THREE.Vector3[] = [];
    let low = Infinity, high = -Infinity, wide = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const pos = mesh.isMesh ? (mesh.geometry.attributes.position as THREE.BufferAttribute | undefined) : undefined;
      for (let i = 0; pos && i < pos.count; i += 1) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        points.push(v);
        low = Math.min(low, v.y);
        high = Math.max(high, v.y);
        wide = Math.max(wide, Math.hypot(v.x - tr.trunk[0], v.z - tr.trunk[1]));
      }
    });
    if (!points.length) return;
    tr.height = Math.max(0.3, (high - low) / (Math.abs(root.scale.y) || 1)); // the model's own height, whatever it is stretched to
    const nearest = (y: number, most: number): THREE.Vector3 => {
      this._v.set(tr.trunk[0] + tr.dirX * wide, y, tr.trunk[1] + tr.dirZ * wide);
      return points.reduce((p, q) => (q.y <= most && q.distanceToSquared(this._v) < p.distanceToSquared(this._v) ? q : p), points.find((q) => q.y <= most) ?? points[0]);
    };
    tr.foot.copy(nearest(low, low + 800 / 512));
    tr.tip.copy(nearest(high, Infinity));
  }

  /** Turns it about its foot, away from where it was pushed. */
  private poseTree(tr: PushTree): void {
    this._dir.set(tr.dirZ, 0, -tr.dirX); // up x fall direction
    const { root } = tr.ent;
    root.quaternion.setFromAxisAngle(this._dir, tr.angle).multiply(tr.base);
    root.position.subVectors(tr.basePos, tr.foot).applyAxisAngle(this._dir, tr.angle).add(tr.foot);
  }

  private updatePushables(dt: number, player: THREE.Vector3, moveDir: THREE.Vector3, wantedSpeed: number): void {
    if (moveDir.lengthSq() < 0.25) return;
    for (const b of this.pushables) {
      b.soundLeft = Math.max(0, b.soundLeft - dt);
      const root = b.ent.root;
      if (!root.visible) continue;
      this._box.setFromObject(root);
      const min = this._box.min, max = this._box.max;
      if (player.y < min.y - 0.6 || player.y > min.y + 0.8) continue;
      const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2;
      const hx = (max.x - min.x) / 2, hz = (max.z - min.z) / 2;
      const dx = player.x - cx, dz = player.z - cz;
      // The side she stands at: x when she is further out along x than along z (relative to the block's size).
      const alongX = Math.abs(dx) - hx > Math.abs(dz) - hz;
      const gap = alongX ? Math.abs(dx) - hx : Math.abs(dz) - hz;
      const across = alongX ? Math.abs(dz) - hz : Math.abs(dx) - hx;
      if (gap > RYNN_RADIUS + 0.25 || gap < -0.05 || across > -0.05) continue;
      this._dir.set(alongX ? -Math.sign(dx) : 0, 0, alongX ? 0 : -Math.sign(dz));
      if (moveDir.dot(this._dir) < 0.7) continue;
      if (!this.leans) {
        this.leans = true;
        this.leaning += dt;
        if (this.leaning >= PUSH_GRUNT_S && this.leaning - dt < PUSH_GRUNT_S) this.onPush?.();
      }
      const step = PUSH_VELOCITY_SCALE * wantedSpeed * dt;
      if (step <= 0) continue;
      const id = `prop_${b.ent.def.id}`;
      this.collisionWorld.removeChunk(id);
      let free = true;
      const reach = (alongX ? hx : hz) + step + 0.03;
      for (const h of [0.25, 0.5, 0.85]) {
        this._v.set(cx, min.y + (max.y - min.y) * h, cz);
        this.collisionWorld.raycast(this._v, this._dir, reach, this._hit);
        if (this._hit.hit) { free = false; break; }
      }
      let groundY = min.y;
      if (free) {
        this._v.set(cx + this._dir.x * step, max.y + 0.2, cz + this._dir.z * step);
        this._prev.set(0, -1, 0);
        this.collisionWorld.raycast(this._v, this._prev, max.y - min.y + 1.2, this._hit);
        free = this._hit.hit && Math.abs(this._hit.point.y - min.y) < 0.3;
        if (free) groundY = this._hit.point.y;
      }
      if (free) {
        this.pushing = true;
        root.position.addScaledVector(this._dir, step);
        root.position.y += groundY - min.y;
        root.updateMatrixWorld(true);
        if (b.node && b.soundLeft <= 0) {
          this.playClassSound(b.node, 'Looped Roll Sound');
          b.soundLeft = 1.5;
        }
      }
      this.collisionWorld.addChunk(id, root);
    }
  }

  /** Public for waypoint events: an enemy reaching a scripted waypoint sends its message to these logic nodes. */
  /** The quests on this level's map so far: open or done picture (resource id), its cut-out and place on the map. */
  mapPictures(): Array<{ bitmap: number; source: [number, number]; size: [number, number]; at: [number, number] }> {
    const out = [];
    for (const node of this.nodes.values()) {
      const seen = node.kind === 'map_marker' ? this.counters.get(node.id) ?? 0 : 0;
      if (!seen) continue;
      const n = (key: string): number => this.num(node, key, 0);
      const bitmap = n(seen > 1 ? 'Mission Done Bitmap ID' : 'Mission Bitmap ID');
      if (bitmap) out.push({ bitmap, source: [n('Source X Coordinate'), n('Source Y Coordinate')] as [number, number],
        size: [n('Width'), n('Height')] as [number, number], at: [n('Map X Coordinate'), n('Map Y Coordinate')] as [number, number] });
    }
    return out;
  }

  /** An effect sends a message to what its node links to (a terrain morph at its end). */
  sendFrom(id: number, msg: number): void {
    const node = this.nodes.get(id);
    if (node) this.sendLinks(node, msg, 0);
  }

  deliver(targets: readonly number[], msg: number): void {
    for (const id of targets) this.receive(id, msg, 0);
  }

  private wakeBoulder(b: Boulder): void {
    if (!b.resting) return;
    b.resting = false;
    b.still = 0;
    this.collisionWorld.removeChunk(`prop_${b.ent.def.id}`);
  }

  /** Root placed so the rock's centre is at b.center (its pivot may sit off the middle). */
  private placeBoulder(b: Boulder): void {
    const root = b.ent.root;
    this._v.copy(b.localCenter).multiply(root.scale).applyQuaternion(root.quaternion);
    root.position.copy(b.center).sub(this._v);
    root.updateMatrixWorld(true);
  }

  /**
   * Boulders: Rynn walking into a free one sets it rolling; a rolling one follows the slope, bounces off walls and
   * hurts Rynn by its speed ("Damage (per lu/s)"). It turns solid again once it has stopped.
   */
  private updateBoulders(dt: number, player: THREE.Vector3 | null, moveDir: THREE.Vector3 | null, wantedSpeed = 0): void {
    for (const b of this.boulders) {
      if (b.health <= 0 || !b.ent.root.visible || b.held) continue;
      b.soundLeft = Math.max(0, b.soundLeft - dt);
      if (b.waiting) continue;
      if (player && moveDir && wantedSpeed > 0.1 && moveDir.lengthSq() > 0.25) {
        const dx = b.center.x - player.x, dz = b.center.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d < b.radius + RYNN_RADIUS + 0.2 && player.y > b.center.y - b.radius - 0.6 && player.y < b.center.y + 0.3 &&
            (moveDir.x * dx + moveDir.z * dz) / Math.max(1e-4, d) > PUSH_ROCK_AHEAD && b.vel.x * dx + b.vel.z * dz >= 0) {
          this.wakeBoulder(b);
          b.vel.x = moveDir.x * wantedSpeed;
          b.vel.z = moveDir.z * wantedSpeed;
        }
      }
      if (b.resting) continue;
      // Ground under the centre: roll along it; in the air: fall.
      this._v.set(b.center.x, b.center.y + 0.3, b.center.z);
      this._prev.set(0, -1, 0);
      this.collisionWorld.raycast(this._v, this._prev, b.radius + 1.2, this._hit);
      let onGround = this._hit.hit && this._hit.distance <= b.radius + 0.45 && b.vel.y < BOULDER_LANDS;
      if (onGround && b.vel.y < -BOULDER_LANDS) {
        // Coming down: the ground throws it back, and the harder it lands the more it breaks.
        b.center.y = this._hit.point.y + b.radius;
        if (this.boulderStrikes(b, this._hit.normal)) continue;
        onGround = b.vel.y < BOULDER_LANDS;
      }
      if (onGround) {
        const n = this._hit.normal;
        // Downhill pull: gravity's share along the slope, and a drag that grows with its speed (0x10020120).
        const pull = BOULDER_GRAVITY * n.y;
        b.vel.x += n.x * pull * dt;
        b.vel.z += n.z * pull * dt;
        const speed = Math.hypot(b.vel.x, b.vel.z);
        if (speed > 1e-4) {
          const along = pull * Math.hypot(n.x, n.z);
          let slow = Math.min(FRICTION_RATE_MOST, FRICTION_RATE * b.friction * n.y * n.y) * speed;
          if (along > FRICTION_PULL_FROM) slow = Math.min(slow, FRICTION_PULL_SHARE * along);
          const k = Math.max(0, speed - slow * dt) / speed;
          b.vel.x *= k;
          b.vel.z *= k;
        }
        b.vel.y = 0;
        b.center.y = this._hit.point.y + b.radius;
      } else {
        b.vel.y -= BOULDER_GRAVITY * dt;
      }
      // Walls: bounce back (Elasticity), quieter each time.
      const hs = Math.hypot(b.vel.x, b.vel.z);
      if (hs > 1e-3) {
        this._dir.set(b.vel.x / hs, 0, b.vel.z / hs);
        this._v.copy(b.center);
        this.collisionWorld.raycast(this._v, this._dir, b.radius + hs * dt + 0.05, this._hit);
        if (this._hit.hit && Math.abs(this._hit.normal.y) < 0.6) {
          const vn = b.vel.x * this._hit.normal.x + b.vel.z * this._hit.normal.z;
          if (vn < 0) {
            // Level part of the normal only: the ground under it, not the wall, carries it.
            if (this.boulderStrikes(b, this._level.set(this._hit.normal.x, 0, this._hit.normal.z).normalize())) continue;
            if (b.node && hs > 1 && b.soundLeft <= 0) {
              this.playClassSound(b.node, 'Bounce Sound');
              this.hooks.heard?.(b.center);
              b.soundLeft = 0.4;
            }
          }
        }
      }
      const moved = Math.hypot(b.vel.x, b.vel.z) * dt;
      b.center.addScaledVector(b.vel, dt);
      if (moved > 1e-5) {
        // Roll the rock: turn about the horizontal axis across its way by distance / radius.
        this._dir.set(b.vel.z, 0, -b.vel.x).normalize();
        b.ent.root.rotateOnWorldAxis(this._dir, moved / b.radius);
      }
      this.placeBoulder(b);
      const speed = b.vel.length();
      // The original's rule (dragon.rfl 0x10044b40): speed (lu/s) x "Damage (per lu/s)", without a limit, to whoever it
      // rolls towards; Rynn only with "Damage Player". One she pushes rolls away from her and does not hurt her.
      const struck = (b.struck ??= new Set());
      if (player && b.damagePerMps > 0 && this.meetsAnew(b, struck, '', player)) {
        const amount = Math.floor(b.damagePerMps * speed);
        this.bounceOff(b, player);
        if (amount > 0) {
          this.hooks.hurtPlayer(amount, b.ent.def.id);
          if (this.hurtBoulder(b.ent.def.id, Math.trunc(amount * BOULDER_SELF_SHARE))) continue;
        }
      }
      const dragon = this.hooks.arokh?.();
      if (dragon && b.damagePerMps > 0 && this.meetsAnew(b, struck, 'arokh', dragon.feet, dragon.radius, dragon.height)) {
        const amount = Math.floor(b.damagePerMps * speed);
        this.bounceOff(b, dragon.feet);
        if (amount > 0) this.hooks.hurtArokh?.(amount, b.ent.def.id);
      }
      const crush = Math.floor((b.node ? this.num(b.node, 'Damage (per lu/s)', 0) / 4 : b.damagePerMps) * speed);
      if (crush > 0 && this.hooks.enemies) {
        for (const enemy of this.hooks.enemies()) {
          if (enemy.state === 'dead' || this.hiddenIds.has(enemy.id) || !this.meetsAnew(b, struck, enemy.id, enemy.position)) continue;
          this.bounceOff(b, enemy.position);
          this.hooks.hurtEnemy?.(enemy.id, crush);
          if (this.hurtBoulder(b.ent.def.id, Math.trunc(crush * BOULDER_SELF_SHARE))) break;
        }
        if (b.health <= 0) continue;
      }
      if (onGround && speed < 0.2) b.still += dt;
      else b.still = 0;
      if (b.still > 0.6 || b.center.y < -500) {
        this.restBoulder(b);
      }
    }
  }

  /** A surface with this normal stops the rock and throws it back; true: that broke it. */
  private readonly _level = new THREE.Vector3();
  private boulderStrikes(b: Boulder, normal: THREE.Vector3): boolean {
    const change = -b.elasticity * b.vel.dot(normal); // m/s, away from the surface
    if (change <= 0) return false;
    b.vel.addScaledVector(normal, change);
    const amount = b.node ? Math.trunc((change / 4) * this.num(b.node, 'Damage (per lu/s)', 0)) : 0;
    return amount > 0 && this.hurtBoulder(b.ent.def.id, amount);
  }

  /** Boulders that can break, for blades, shots and fire: centre and radius. */
  forEachBreakable(visit: (id: string, center: THREE.Vector3, radius: number) => void): void {
    for (const b of this.boulders) {
      if (Number.isFinite(b.health) && b.health > 0 && b.ent.root.visible) visit(b.ent.def.id, b.center, b.radius);
    }
  }

  /** Damage to a boulder (messages 0x10D0 and 0x10D4). At 0 it lets loose its "Explosion Generator" and is gone. */
  hurtBoulder(id: string, amount: number): boolean {
    const b = this.boulders.find((x) => x.ent.def.id === id);
    if (!b || b.health <= 0 || amount <= 0) return false;
    b.health -= amount;
    if (b.health > 0) return false;
    b.health = 0;
    const cls = b.node ? (this.field(b.node, 'Explosion Generator') as { class?: string } | null | undefined)?.class : undefined;
    if (cls) this.hooks.burst?.(cls, b.center.clone(), b.ent.root.quaternion.clone());
    this.removeBoulder(b);
    return true;
  }

  /** A blast among the loose rocks and blocks: damage and a throw, as for every loose thing (EffectSystem.throwPieces). */
  blow(at: THREE.Vector3, radius: number, damage: number): void {
    for (const b of [...this.boulders]) {
      if (b.waiting || b.held || b.health <= 0 || !b.ent.root.visible) continue;
      const away = this._dir.copy(b.center).sub(at), far = away.length();
      const share = 1 - Math.max(0, far - b.radius) / radius;
      if (share <= 0) continue;
      const speed = blastThrow(share, b.radius, b.vel.length());
      if (speed > 0) {
        b.vel.copy(away).multiplyScalar(speed / Math.max(1e-4, far));
        b.resting = false;
        b.still = 0;
      }
      if (Number.isFinite(b.health)) this.hurtBoulder(b.ent.def.id, Math.trunc(damage * share));
    }
  }

  private removeBoulder(b: Boulder): void {
    b.resting = true;
    b.vel.set(0, 0, 0);
    b.ent.root.visible = false;
    this.collisionWorld.removeChunk(`prop_${b.ent.def.id}`);
  }

  /** Loose rocks and snowballs that a giant may lift. */
  forEachLoose(visit: (id: string, center: THREE.Vector3, radius: number) => void): void {
    for (const b of this.boulders) if (b.health > 0 && !b.waiting && !b.held && b.ent.root.visible) visit(b.ent.def.id, b.center, b.radius);
  }

  /** A giant has it: it goes where his hand is, or flies. False: it is gone. */
  holdBoulder(id: string, center: THREE.Vector3, turn: THREE.Vector3 | null): boolean {
    const b = this.boulders.find((x) => x.ent.def.id === id);
    if (!b || b.health <= 0) return false;
    if (!b.held) this.collisionWorld.removeChunk(`prop_${id}`);
    b.held = true;
    b.resting = false;
    b.center.copy(center);
    if (turn && turn.lengthSq() > 0) b.ent.root.rotateOnWorldAxis(this._dir.copy(turn).normalize(), turn.length());
    this.placeBoulder(b);
    return true;
  }

  /** It has struck, or he let it fall: from here it rolls, hurts and breaks by the rules of every rock. */
  landBoulder(id: string, velocity: THREE.Vector3 | null): void {
    const b = this.boulders.find((x) => x.ent.def.id === id);
    if (!b) return;
    b.held = false;
    b.resting = false;
    b.still = 0;
    if (velocity) b.vel.copy(velocity);
    else b.vel.set(0, 0, 0);
  }

  private restBoulder(b: Boulder): void {
    b.resting = true;
    b.vel.set(0, 0, 0);
    this.collisionWorld.addChunk(`prop_${b.ent.def.id}`, b.ent.root);
  }

  /** Does this boulder touch a body standing at `feet`, and roll towards it? */
  private meetsAnew(b: Boulder, met: Set<string>, id: string, feet: THREE.Vector3, radius?: number, height?: number): boolean {
    if (!this.rollsInto(b, feet, radius, height)) {
      met.delete(id);
      return false;
    }
    if (met.has(id)) return false; // still the same meeting
    met.add(id);
    return true;
  }

  /** What it has rolled into throws it back. */
  private bounceOff(b: Boulder, feet: THREE.Vector3): void {
    const dx = b.center.x - feet.x, dz = b.center.z - feet.z, l = Math.hypot(dx, dz) || 1, speed = Math.hypot(b.vel.x, b.vel.z);
    if (speed > BOULDER_FAST && (b.vel.x * dx + b.vel.z * dz) / (l * speed) > -BOULDER_GRAZES) return;
    b.vel.x = (dx / l) * speed * BOULDER_BOUNCE;
    b.vel.z = (dz / l) * speed * BOULDER_BOUNCE;
  }

  private rollsInto(b: Boulder, feet: THREE.Vector3, radius = RYNN_RADIUS, height = BODY_HEIGHT): boolean {
    const dx = feet.x - b.center.x, dz = feet.z - b.center.z;
    return Math.hypot(dx, dz) < b.radius + radius && b.vel.x * dx + b.vel.z * dz > 0
      && feet.y < b.center.y + b.radius && feet.y + height > b.center.y - b.radius;
  }

  private updateHazards(dt: number, player: THREE.Vector3 | null): void {
    const dragon = player ? null : this.hooks.arokh?.() ?? null;
    const body = player ?? dragon?.feet;
    if (!body) return;
    for (const h of this.hazards) {
      h.cooldown = Math.max(0, h.cooldown - dt);
      if (h.cooldown > 0 || !this.enabled.get(h.node.id)) continue;
      const p = h.node.position;
      let inside = false;
      for (const up of [0.1, 0.9, 1.5]) {
        this._v.set(body.x - p[0], body.y + up - p[1], body.z - p[2]).applyQuaternion(h.inverse);
        if (this._v.x >= h.min.x && this._v.x <= h.max.x && this._v.y >= h.min.y && this._v.y <= h.max.y &&
            this._v.z >= h.min.z && this._v.z <= h.max.z) {
          inside = true;
          break;
        }
      }
      if (inside) {
        h.cooldown = 0.5;
        const amount = Math.max(1, Math.round(h.damage * 0.5));
        if (dragon) this.hooks.hurtArokh?.(amount, h.node.class);
        else this.hooks.hurtPlayer(amount, h.node.class);
      }
    }
  }

  /**
   * The original's contact rule (dragon.rfl 0x100390f0). A plain trap gives its whole "Damage" to whoever touches it,
   * moving or resting. A "Velocity-based" one hurts only while it moves in its harmful direction ("Which direction
   * inflicts damage?": 0 forward, 1 back, 2 both) and towards the body: Damage x speed / "Velocity for Max Damage",
   * at most the whole damage. There is no pause: the whole damage comes with every picture in which the body moves against it or rests on
   * it, or in which it comes at the body; who only stands beside it is not hurt. (In the original traps are solid; ours let a body in.)
   */
  private hurtIfTouching(m: Mover, player: THREE.Vector3 | null, dt: number): void {
    if (this.hiddenIds.has(m.ent.def.id)) return;
    const root = m.ent.root;
    // Ropes and groups move traps too, so what counts is whether it is somewhere else than before.
    const last = (m.lastAt ??= { at: root.position.clone(), turn: root.quaternion.clone() });
    if (last.at.distanceToSquared(root.position) > 1e-8 || Math.abs(last.turn.dot(root.quaternion)) < 1 - 1e-9) m.movedFor = 0.05;
    else m.movedFor = Math.max(0, (m.movedFor ?? 0) - dt);
    last.at.copy(root.position);
    last.turn.copy(root.quaternion);
    const comes = m.movedFor > 0;

    if (m.hurtCooldown > 0) return;
    m.hurtCooldown = TRAP_EVERY_S - 1e-4;
    if (player) {
      const amount = this.touchDamage(m, player, comes, this.heading);
      if (amount > 0) this.hooks.hurtPlayer(amount, m.ent.def.id);
    }
    const dragon = this.hooks.arokh?.();
    if (dragon) {
      const amount = this.touchDamage(m, dragon.feet, comes, this.wayOf('arokh', dragon.feet), dragon.radius, dragon.height);
      if (amount > 0) this.hooks.hurtArokh?.(amount, m.ent.def.id);
    }
    if (!this.hooks.enemies || this.num(m.node, 'Do Damage to NPCs?', 0) === 0) return;
    for (const enemy of this.hooks.enemies()) {
      if (enemy.state === 'dead' || this.hiddenIds.has(enemy.id)) continue;
      if (enemy.position.distanceToSquared(root.position) > TRAP_REACH_M * TRAP_REACH_M) continue;
      const amount = this.touchDamage(m, enemy.position, comes, this.wayOf(enemy.id, enemy.position));
      if (amount > 0) this.hooks.hurtEnemy?.(enemy.id, amount);
    }
  }

  /** Which way a body has gone since the step before (unit vector on the ground), or null when it stands. */
  private wayOf(id: string, at: THREE.Vector3): THREE.Vector3 | null {
    let w = this.ways.get(id);
    if (!w) this.ways.set(id, w = { at: at.clone(), way: new THREE.Vector3(), step: this.stepNo, moves: false });
    if (w.step !== this.stepNo) {
      w.way.subVectors(at, w.at).setY(0);
      const far = w.way.length();
      w.moves = far > 0.002 && w.step === this.stepNo - 1;
      if (far > 0) w.way.divideScalar(far);
      w.at.copy(at);
      w.step = this.stepNo;
    }
    return w.moves ? w.way : null;
  }

  /** What this trap does to a body standing at `feet` now; 0 when it does not touch it or is harmless at the moment. */
  private touchDamage(m: Mover, feet: THREE.Vector3, comes: boolean, way: THREE.Vector3 | null, radius = RYNN_RADIUS, height = BODY_HEIGHT): number {
    if (feet.distanceToSquared(m.ent.root.position) > TRAP_REACH_M * TRAP_REACH_M) return 0;
    let amount = m.def.damage;
    if (this.num(m.node, 'Velocity-based damage?', 0) !== 0) {
      const slide = m.def.slide;
      if (m.dir === 0 || m.pause > 0 || !slide) return 0;
      const harmful = this.num(m.node, 'Which direction inflicts damage?', 0);
      if ((harmful === 0 && m.dir < 0) || (harmful === 1 && m.dir > 0)) return 0;
      const distance = slide.distance ?? 0;
      const towards = this._v.set(feet.x, feet.y + height / 2, feet.z).sub(m.ent.root.position).dot(m.slideDir);
      if (towards * distance * m.dir < 0) return 0;
      const part = m.def.loop ? m.progress : m.progress - Math.floor(m.progress);
      const eased = slide.accelerate > 0 || slide.decelerate > 0 ? 6 * part * (1 - part) : 1;
      const speed = (Math.abs(distance) / M_PER_LU / Math.max(0.05, slide.seconds)) * eased;
      const full = this.num(m.node, 'Velocity for Max Damage (lu/s)', 3);
      amount = Math.floor(amount * (full > 0 ? Math.min(1, speed / full) : 1) + 0.5);
      if (amount <= 0) return 0;
    }
    const shape = (m.touch ??= new TouchShape(m.ent.root));
    // It comes at the body: a solid one keeps it a hair away from its surface, so touching counts from a little further out.
    if (comes && shape.touches(feet, radius + (m.collidable ? 0.06 : 0), height)) return amount;
    // The body rests on it, or walks against it.
    if (shape.touches(this._press.copy(feet).setY(feet.y - TRAP_PRESS_M), radius, height)) return amount;
    return way && shape.touches(this._press.copy(feet).addScaledVector(way, TRAP_PRESS_M), radius, height) ? amount : 0;
  }

  private addRope(node: LogicNode): void {
    const parts: RopePart[] = [];
    for (const id of node.links ?? []) {
      const n = this.nodes.get(id);
      const ent = n?.entity ? this.entities.get(n.entity) : undefined;
      if (!ent || n?.kind === 'pushable') continue; // Islands' cage falls by its own script
      const mover = this.movers.get(id) ?? null;
      parts.push({ ent, mover, basePos: (mover?.basePos ?? ent.root.position).clone(), baseQuat: (mover?.baseQuat ?? ent.root.quaternion).clone() });
      if (mover) mover.dir = 0; // moved here, not slid
    }
    const r = node.rotation ?? [0, 0, 0];
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ'));
    const ent = (node.entity && this.entities.get(node.entity)) || null;
    const start = this.num(node, 'Starting Length (lu)', 1) * M_PER_LU;
    const rope: Rope = {
      node, ent, parts,
      basePos: new THREE.Vector3(...node.position), baseQuat: ent ? ent.root.quaternion.clone() : turn.clone(),
      axis: new THREE.Vector3(1, 0, 0).applyQuaternion(turn), along: new THREE.Vector3(0, 1, 0).applyQuaternion(turn),
      period: Math.max(0.2, this.num(node, 'Swing Period (s)', 1)), swing: this.num(node, 'Maximum Swing (0-1)', 0),
      state: this.num(node, 'Activate on Trigger?', 0) === 0 ? 1 : 0, t: 0,
      offset: 0, finalOffset: this.num(node, 'Final Length (lu)', 1) * M_PER_LU - start,
      changing: false, done: false, dropTimer: 0, dropSpeed: 0, fallen: 0, shake: new THREE.Vector3(), shakeIn: 0, stopLoop: null, points: [],
    };
    // Its model is made for one length: every point below its top moves by the difference to "Starting Length".
    if (ent) {
      ent.root.updateMatrixWorld(true);
      const toRope = new THREE.Matrix4().copy(ent.root.matrixWorld).invert();
      let far = 0;
      const local = new THREE.Vector3();
      const m = new THREE.Matrix4();
      const found: Rope['points'] = [];
      ent.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry = mesh.geometry.clone(); // its own copy: other ropes of its kind keep their length
        mesh.frustumCulled = false;
        const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
        m.multiplyMatrices(toRope, mesh.matrixWorld);
        const set = { attr, index: [] as number[], y: [] as number[] };
        for (let i = 0; i < attr.count; i += 1) {
          local.fromBufferAttribute(attr, i).applyMatrix4(m);
          far = Math.max(far, local.y);
          if (local.y > 1e-3) {
            set.index.push(i);
            set.y.push(attr.getY(i));
          }
        }
        found.push(set);
      });
      const scale = ent.root.scale.y || 1;
      for (const set of found) for (let k = 0; k < set.y.length; k += 1) set.y[k] += start / scale - far;
      rope.points = found;
    }
    this.ropes.push(rope);
    this.poseRope(rope);
  }

  /** How far it has swung, in radians. The original turns it with a steady pull that changes sign every "Swing Period": it is
   *  back in the middle after one period, and swings out to twice "Maximum Swing" (0x1003c140, 0x1003c5b0). */
  private ropeAngle(r: Rope): number {
    const half = Math.floor(r.t / r.period) % 2 === 0 ? 1 : -1;
    const u = (r.t % r.period) / r.period;
    return half * 8 * r.swing * u * (1 - u);
  }

  private poseRope(r: Rope): void {
    this._q.setFromAxisAngle(r.axis, this.ropeAngle(r));
    const shift = r.offset;
    const drop = r.fallen * (r.along.y > 0 ? -1 : 1);
    for (const p of r.parts) {
      this._v.copy(p.basePos).sub(r.basePos).addScaledVector(r.along, shift + drop).applyQuaternion(this._q).add(r.basePos).add(r.shake);
      p.ent.root.position.copy(this._v);
      p.ent.root.quaternion.copy(this._q).multiply(p.baseQuat);
      p.ent.root.updateMatrixWorld(true);
      if (p.ent.def.type === 'lever') this.hooks.placeSwitch?.(p.ent.def.id, p.ent.root.position, p.ent.root.quaternion);
    }
    if (r.ent) {
      r.ent.root.quaternion.copy(this._q).multiply(r.baseQuat);
      r.ent.root.position.copy(r.basePos).addScaledVector(r.along, drop).add(r.shake);
      const scale = r.ent.root.scale.y || 1;
      for (const set of r.points) {
        for (let k = 0; k < set.index.length; k += 1) set.attr.setY(set.index[k], set.y[k] + shift / scale);
        set.attr.needsUpdate = true;
      }
      r.ent.root.updateMatrixWorld(true);
    }
  }

  private stepRope(r: Rope, dt: number, player: THREE.Vector3 | null, grounded: boolean): void {
    if (r.state === 0 || r.fallen > ROPE_GONE_M) return;
    const before = Math.floor(r.t / r.period - 0.5);
    let ride: RopePart | null = null;
    if (player && grounded) ride = r.parts.find((p) => p.ent.def.params.collidable === true && this.standsOnRoot(p.ent.root, player)) ?? null;
    if (ride) this._prev.copy(ride.ent.root.position);
    if (r.state === 2) {
      r.dropTimer -= dt;
      if (r.dropTimer > 0) {
        // In the pause before the fall the rope and its load tremble: up to 0.01 lu every step, each way (0x1003c5b0).
        r.shakeIn -= dt;
        if (r.shakeIn <= 0) {
          r.shakeIn = 1 / 30;
          const j = () => (Math.random() * 2 - 1) * 0.01 * M_PER_LU;
          r.shake.x += j();
          r.shake.y += j();
          r.shake.z += j();
          this.poseRope(r);
        }
        return;
      }
      r.dropSpeed += GRAVITY * dt;
      r.fallen += r.dropSpeed * dt;
    } else {
      r.t += dt;
      if (r.changing) this.changeRope(r, dt);
      // Its creak or whoosh, once each way.
      if (r.swing > 0 && Math.floor(r.t / r.period - 0.5) !== before) {
        const list = this.field(r.node, 'Swing Sounds');
        if (Array.isArray(list) && list.length) {
          const file = (list[Math.floor(Math.random() * list.length)] as { sound?: string } | null)?.sound;
          const at = r.parts[0]?.ent.root.position ?? r.basePos;
          if (file) this.hooks.playSoundObject?.(file, at);
        }
      }
    }
    this.poseRope(r);
    const near = this.lastPlayer.distanceToSquared(r.parts[0]?.ent.root.position ?? r.basePos) < 60 * 60 || r.changing || r.state === 2;
    for (const p of r.parts) {
      const id = p.ent.def.id;
      if (p.mover) {
        // A blade on a rope strikes in stepMover, like every other trap.
        if (near && p.mover.def.damage <= 0) this.refreshCollision(p.mover);
      } else if (near && p.ent.def.params.collidable === true && !this.hiddenIds.has(id)) {
        this.collisionWorld.addChunk(`prop_${id}`, p.ent.root);
      }
    }
    if (ride) this.hooks.carryPlayer(this._v.copy(ride.ent.root.position).sub(this._prev));
    if (r.fallen > ROPE_GONE_M) {
      if (r.ent) this.setVisible(r.ent.def.id, false);
      for (const p of r.parts) this.setVisible(p.ent.def.id, false);
    }
  }

  /** One step longer or shorter, up to its "Final Length". */
  private changeRope(r: Rope, dt: number): void {
    const step = (this.num(r.node, 'On Message On....', 0) !== 0 ? 1 : -1) * this.num(r.node, 'Rate of Change (lu/s)', 0) * M_PER_LU * dt;
    r.offset += step;
    if (step < 0 ? r.offset > r.finalOffset : r.offset < r.finalOffset) return;
    r.offset = r.finalOffset;
    r.done = true;
    if (r.changing) {
      r.changing = false;
      r.stopLoop?.();
      r.stopLoop = null;
      this.ropeSound(r, 'Stop Change Length Sound');
    }
  }

  private ropeSound(r: Rope, field: string): string | null {
    const file = (this.field(r.node, field) as { sound?: string } | null | undefined)?.sound ?? null;
    if (file && field !== 'Looped Change Length Sound') this.hooks.playSoundObject?.(file, r.basePos);
    return file;
  }

  private ropeMessage(r: Rope, msg: number, from: LogicNode | null, depth: number): void {
    if (msg === MSG_ON) {
      if (r.state === 0) {
        r.state = 1; // the first On only sets it going
        return;
      }
      if (r.state !== 1) return;
      if (r.done) {
        if (from) this.receive(from.id, MSG_OFF, depth + 1); // at its end: it turns the switch back
        return;
      }
      if (this.num(r.node, 'Use with...', 0) === 1) {
        if (r.changing) return;
        r.changing = true;
        this.ropeSound(r, 'Start Change Length Sound');
        const loop = this.ropeSound(r, 'Looped Change Length Sound');
        if (loop) r.stopLoop = this.hooks.loopSound?.(loop, r.basePos) ?? null;
      } else {
        this.changeRope(r, this.stepSeconds); // a crank: a little further with each of its messages
      }
    } else if (msg === MSG_OFF) {
      if (r.state === 1) r.state = 0;
    } else if (msg === MSG_TRIGGERED && r.state !== 2 && this.num(r.node, 'On Trigger Drop?', 0) !== 0) {
      r.state = 2;
      r.dropTimer = this.num(r.node, 'Pause before dropping (s)', 0);
      r.stopLoop?.();
      r.stopLoop = null;
    }
  }

  private stepSeconds = 1 / 60;

  private standsOnRoot(root: THREE.Object3D, player: THREE.Vector3): boolean {
    this._box.setFromObject(root);
    return (
      player.x > this._box.min.x - 0.3 && player.x < this._box.max.x + 0.3 &&
      player.z > this._box.min.z - 0.3 && player.z < this._box.max.z + 0.3 &&
      player.y > this._box.max.y - 0.7 && player.y < this._box.max.y + 0.45
    );
  }

  // -- floors and visibility --------------------------------------------------------------------------------------------

  private makeFloor(id: string, ent: SpawnedEntity, root: THREE.Object3D, delay: number, onMessageOnly: boolean): Floor {
    root.updateMatrixWorld(true);
    const middle = root.worldToLocal(this._box.setFromObject(root).getCenter(new THREE.Vector3()));
    return { id, ent, root, delay, onMessageOnly, timer: 0, fall: 0, speed: 0, broken: false, middle, axis: new THREE.Vector3(1, 0, 0),
      pieces: [], whole: null, solid: true, silent: false, lies: false, vx: 0, vz: 0 };
  }

  /** Floors made of several bricks: each becomes an object of its own beside the floor, which keeps none (0x100287e0). */
  async splitFloors(load: (path: string) => Promise<THREE.Object3D | null>): Promise<void> {
    for (const f of [...this.floors.values()]) {
      const files = (f.ent.def.params.breakFloor as { pieces?: string[] }).pieces ?? [];
      const parent = f.root.parent;
      if (files.length < 2 || !parent) continue;
      const models = await Promise.all(files.map(load));
      if (this.floors.get(f.id) !== f || models.some((m) => !m)) continue;
      f.root.clear();
      this.collisionWorld.removeChunk(`prop_${f.id}`);
      models.forEach((model, i) => {
        const root = new THREE.Group();
        root.name = `${f.id}#${i}`;
        root.position.copy(f.root.position);
        root.quaternion.copy(f.root.quaternion);
        root.scale.copy(f.root.scale);
        root.add(model!);
        root.traverse((o) => { o.receiveShadow = true; });
        parent.add(root);
        const piece = this.makeFloor(root.name, f.ent, root, f.delay, f.onMessageOnly);
        piece.whole = f;
        piece.solid = false;
        f.pieces.push(piece);
        this.floors.set(piece.id, piece);
      });
    }
  }

  /** It starts to shake: touched at a spot it tips that way, by a message any way (0x10029c10, 0x1002a150). */
  private shakeFloor(f: Floor, at: THREE.Vector3 | null): void {
    if (f.broken || f.timer > 0) return;
    f.timer = f.delay;
    const c = this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld);
    if (at && Math.hypot(at.x - c.x, at.z - c.z) > 0.01) f.axis.set(at.z - c.z, 0, c.x - at.x).normalize();
    else {
      const a = Math.random() * Math.PI * 2;
      f.axis.set(Math.cos(a), 0, Math.sin(a));
    }
  }

  private tipFloor(f: Floor, angle: number): void {
    f.root.updateMatrixWorld(true);
    const c = this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld);
    this._q.setFromAxisAngle(f.axis, angle);
    f.root.quaternion.premultiply(this._q);
    f.root.position.sub(c).applyQuaternion(this._q).add(c);
  }

  private updateFloors(dt: number, player: THREE.Vector3 | null, grounded: boolean): void {
    for (const f of this.floors.values()) {
      if (f.pieces.length) continue;
      const there = f.ent.root.visible;
      if (f.whole) {
        // The floor is what scenes and messages show and hide; its bricks go along.
        const solid = there && !f.broken;
        if (solid !== f.solid) {
          f.solid = solid;
          if (solid) this.collisionWorld.addChunk(`prop_${f.id}`, f.root);
          else this.collisionWorld.removeChunk(`prop_${f.id}`);
        }
        f.root.visible = there && f.fall < FLOOR_FALLS_S;
      }
      if (f.broken) {
        if (!f.lies && f.fall < FLOOR_FALLS_S) this.dropFloor(f, dt);
        continue;
      }
      if (f.timer > 0) {
        f.timer -= dt;
        if (f.timer <= 0) this.breakNow(f);
        else this.tipFloor(f, (1 - 2 * Math.random()) * dt);
        continue;
      }
      if (!f.onMessageOnly && there && player && grounded && player.distanceToSquared(this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld)) < 64) {
        this._box.setFromObject(f.root);
        if (
          player.x > this._box.min.x && player.x < this._box.max.x &&
          player.z > this._box.min.z && player.z < this._box.max.z &&
          Math.abs(player.y - this._box.max.y) < 0.6
        ) {
          this.shakeFloor(f, player);
        }
      }
    }
  }

  private dropFloor(f: Floor, dt: number): void {
    f.fall += dt;
    f.speed += FLOOR_GRAVITY * (1 - f.speed / FLOOR_FALL_MAX) * dt;
    f.root.updateMatrixWorld(true);
    const c = this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld), down = f.speed * dt;
    this._floorHit.hit = false;
    this.collisionWorld.raycast(c, this._down, down + 0.02, this._floorHit);
    if (!this._floorHit.hit) {
      f.root.position.x += f.vx * dt;
      f.root.position.z += f.vz * dt;
      f.root.position.y -= down;
      this.tipFloor(f, (1 + 2 * Math.random()) * dt); // 0x10028f00
      if (f.fall >= FLOOR_FALLS_S) f.root.visible = false;
      return;
    }
    const n = this._floorHit.normal;
    f.root.position.y -= Math.max(0, this._floorHit.distance - 0.02);
    if (n.y > FLOOR_LIES_COS) {
      f.lies = true;
      f.speed = 0;
      return;
    }
    // Down the slope: what is left of its speed and of the pull without the part into the ground.
    const into = f.vx * n.x - f.speed * n.y + f.vz * n.z;
    f.vx -= into * n.x;
    f.vz -= into * n.z;
    f.speed = Math.max(0, f.speed + into * n.y);
    f.root.position.x += (f.vx + n.x * 0.1) * dt;
    f.root.position.z += (f.vz + n.z * 0.1) * dt;
  }

  private readonly _down = new THREE.Vector3(0, -1, 0);
  private readonly _floorHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  private breakNow(f: Floor, live = true): void {
    if (f.pieces.length) {
      for (const p of f.pieces) if (!p.broken) this.breakNow(p, live);
      return;
    }
    f.broken = true;
    f.timer = 0;
    f.speed = 0;
    this.collisionWorld.removeChunk(`prop_${f.id}`);
    if (!live) {
      // From a saved game: it lies where it fell to.
      f.root.updateMatrixWorld(true);
      this._floorHit.hit = false;
      this.collisionWorld.raycast(this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld), this._down, 80, this._floorHit);
      if (this._floorHit.hit) f.root.position.y -= this._floorHit.distance;
      else f.root.visible = false;
      f.lies = this._floorHit.hit;
      f.fall = f.lies ? 0 : FLOOR_FALLS_S;
    }
    // As it falls it sends Triggered to its links (Rift Crystal's floor falls piece after piece this way). Not when a
    // saved game puts it back.
    const node = this.byEntity.get(f.ent.def.id);
    if (!live || !node) return;
    const at = this._v.copy(f.middle).applyMatrix4(f.root.matrixWorld).clone();
    const single = (this.field(node, 'Single Break Sounds') as { sound?: string }[] | undefined) ?? [];
    const file = single[Math.floor(Math.random() * single.length)]?.sound;
    if (file && !f.silent) this.hooks.playSound(file, at);
    if (!f.whole) {
      this.sendLinks(node, MSG_TRIGGERED, 0);
      return;
    }
    // Fewer than a third left: the rest goes at once, with one crash (0x1002a270).
    const left = f.whole.pieces.filter((p) => !p.broken);
    if (f.silent || left.length >= f.whole.pieces.length * 0.333) return;
    const all = (this.field(node, 'Collective Break Sound') as { sound?: string } | undefined)?.sound;
    if (all) this.hooks.playSound(all, at);
    for (const p of left) {
      p.silent = true;
      this.shakeFloor(p, null);
    }
  }

  private addField(ent: SpawnedEntity): void {
    const def = ent.def.params.forceField as { color?: string; hitColor?: string; fadeOut?: number; sound?: string | null } | undefined;
    if (!def) return;
    const color = new THREE.Color(def.color ?? '#1d8000');
    const materials: THREE.MeshBasicMaterial[] = [];
    ent.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      // The field glows in its class's "Active Color": light added to what is behind it.
      const mat = new THREE.MeshBasicMaterial({
        map: old.map ?? null, color: color.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      mesh.material = mat;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      materials.push(mat);
    });
    this.fields.push({
      ent, node: this.byEntity.get(ent.def.id), fadeOut: Math.max(0.01, def.fadeOut ?? 2), sound: def.sound ?? null,
      color, hitColor: new THREE.Color(def.hitColor ?? '#ff0000'), materials, fading: -1, solid: !this.hiddenIds.has(ent.def.id),
      flash: 0, soundLeft: 0,
    });
  }

  private raiseField(f: ForceField): void {
    f.fading = -1;
    f.solid = true;
    for (const m of f.materials) m.opacity = 1;
    this.setVisible(f.ent.def.id, true);
  }

  private updateFields(dt: number, player: THREE.Vector3 | null): void {
    for (const f of this.fields) {
      f.soundLeft = Math.max(0, f.soundLeft - dt);
      if (f.fading >= 0 && f.ent.root.visible) {
        f.fading += dt;
        for (const m of f.materials) m.opacity = Math.max(0, 1 - f.fading / f.fadeOut);
        if (f.solid && f.fading >= f.fadeOut / 2) {
          f.solid = false;
          this.collisionWorld.removeChunk(`prop_${f.ent.def.id}`);
        }
        if (f.fading >= f.fadeOut) this.setVisible(f.ent.def.id, false);
      }
      if (f.solid && player && f.ent.root.visible) {
        this._box.setFromObject(f.ent.root).expandByScalar(RYNN_RADIUS + 0.06);
        if (this._box.containsPoint(this._v.set(player.x, player.y + 0.9, player.z))) {
          f.flash = FIELD_FLASH_S;
          if (f.soundLeft <= 0) {
            f.soundLeft = FIELD_SOUND_S;
            if (f.sound) this.hooks.playSound(f.sound, f.ent.root.position);
            // 0x10099630: sparks where the body touches it, with every such sound.
            const sparks = f.node ? (this.field(f.node, 'Spark Generator') as { class?: string } | undefined)?.class : undefined;
            if (sparks) {
              const touch = this._box.expandByScalar(-(RYNN_RADIUS + 0.06)).clampPoint(this._v, new THREE.Vector3());
              this.hooks.burst?.(sparks, touch, f.ent.root.quaternion.clone());
            }
          }
        }
      }
      if (f.flash > 0) {
        f.flash = Math.max(0, f.flash - dt);
        for (const m of f.materials) m.color.copy(f.color).lerp(f.hitColor, f.flash / FIELD_FLASH_S);
      }
    }
  }

  private addPowerUp(ent: SpawnedEntity): void {
    const def = ent.def.params.dragonPowerUp as { class?: string; health?: number; spin?: number; sound?: string | null } | undefined;
    if (!def || typeof def.class !== 'string') return;
    ent.root.updateMatrixWorld(true);
    this._box.setFromObject(ent.root);
    this.powerUps.push({
      ent, node: this.byEntity.get(ent.def.id), classKey: def.class, health: def.health ?? 0, spin: def.spin ?? 0, sound: def.sound ?? null,
      center: this._box.getCenter(new THREE.Vector3()), radius: this._box.getSize(this._v).length() / 2,
    });
  }

  /** Arokh's body (a ball of `radius` around `at`): he takes the power-ups he touches. */
  dragonAt(at: THREE.Vector3, radius: number): void {
    for (const p of this.powerUps) {
      if (!p.ent.root.visible || (p.node && this.done.has(p.node.id))) continue;
      if (at.distanceTo(p.center) > radius + p.radius) continue;
      if (p.node) this.done.add(p.node.id);
      this.setVisible(p.ent.def.id, false);
      if (p.sound) this.hooks.playSound(p.sound, p.center);
      this.hooks.dragonPowerUp?.(p.classKey, p.health);
      if (p.node) this.sendLinks(p.node, MSG_TAKEN, 0);
    }
  }

  /** Houses the level draws only while she is near (a visibility toggler that one detector switches on and another off), with their solid parts. */
  private rooms: Array<{ node: LogicNode; show: number; parts: Array<{ id: string; box: THREE.Box3 }> }> | null = null;

  private findRooms(): NonNullable<LevelLogicSystem['rooms']> {
    const out: NonNullable<LevelLogicSystem['rooms']> = [];
    for (const node of this.nodes.values()) {
      if (node.kind !== 'visibility_toggler' || this.num(node, 'Trigger Mode', 0) !== 1) continue;
      const show = this.num(node, 'Show Message', 0), hide = this.num(node, 'Hide Message', 0);
      const sent = [...this.nodes.values()].filter((n) => n.kind === 'detector' && n.links?.includes(node.id)).map((n) => this.num(n, 'Trigger Message', MSG_ON));
      if (!sent.includes(show) || !sent.includes(hide)) continue;
      const parts = (node.links ?? []).map((i) => this.nodes.get(i)?.entity).filter((id): id is string => !!id && this.entities.get(id)?.def.params.collidable === true).map((id) => {
        const root = this.entities.get(id)!.root;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root).expandByScalar(0.5);
        box.max.y += 1.5;
        return { id, box };
      });
      if (parts.length) out.push({ node, show, parts });
    }
    return out;
  }

  /**
   * She is never in a house that is switched off: it takes its floor with it, and she fell from the village house into its cellar
   * (owner: "falling through the floor in the cellar"). The original counts on her coming in past its detectors.
   */
  private showRooms(player: THREE.Vector3): void {
    this.rooms ??= this.findRooms();
    for (const room of this.rooms) {
      if (room.parts.some((p) => this.hiddenIds.has(p.id) && p.box.containsPoint(player))) this.receive(room.node.id, room.show, 0);
    }
  }

  private setVisible(entityId: string, visible: boolean): void {
    const ent = this.entities.get(entityId);
    if (!ent) return;
    if (ent.def.type.startsWith('enemy_')) {
      this.hooks.showEnemy?.(entityId, visible);
      if (visible) this.hiddenIds.delete(entityId);
      else this.hiddenIds.add(entityId);
      return;
    }
    ent.root.visible = visible;
    if (ent.def.type === 'light_torch') this.hooks.setTorchLit?.(entityId, visible);
    if (visible) {
      this.hiddenIds.delete(entityId);
      this.shown.add(entityId);
      if (ent.def.params.collidable === true) this.collisionWorld.addChunk(`prop_${entityId}`, ent.root, hasNoFooting(ent.def) && !this.trees.some((t) => t.ent === ent && t.t >= 0));
      if (ent.def.type === 'prop_destructible') this.collisionWorld.addChunk(`destructible_${entityId}`, ent.root);
    } else {
      this.hiddenIds.add(entityId);
      this.shown.delete(entityId);
      this.collisionWorld.removeChunk(`prop_${entityId}`);
      if (ent.def.type === 'prop_destructible') this.collisionWorld.removeChunk(`destructible_${entityId}`);
    }
  }

  /** What a scene showed or took away stays so afterwards (original: the actor is the level's own object). */
  sceneVisibility(entityId: string, visible: boolean): void {
    const ent = this.entities.get(entityId);
    if (ent && ent.root.visible !== visible) this.setVisible(entityId, visible);
  }

  /** A scene showed a hidden creature that stays in the level: from now on it counts as visible. */
  markShown(entityId: string): void {
    this.hiddenIds.delete(entityId);
  }

  // -- fields -----------------------------------------------------------------------------------------------------------

  /** A placed object's field, else its class default (classes.json). */
  private field(node: LogicNode, name: string): unknown {
    if (node.fields && name in node.fields) return node.fields[name];
    return this.classes[node.class]?.fields?.[name];
  }

  /**
   * Fader (confirmed in dragon.rfl 0x10093180): the first message starts its cycle, the next lets one held "until
   * triggered" clear (the backstory's second fader: on, then off 1.3 s later); after that it is gone. Fields and defaults from the class (fade in 2 s, held -1, fade out 2 s).
   */
  private startFader(node: LogicNode, model = false): FadeSpec | 'release' | undefined {
    const state = this.faderState.get(node.id) ?? 0;
    if (state > 0) {
      const held = state === 1 && this.num(node, 'Faded Time (-1.0s = trigger)', -1) === -1;
      if (held && !model) this.hooks.fade?.('release');
      this.faderState.set(node.id, 2);
      return held ? 'release' : undefined;
    }
    this.faderState.set(node.id, 1);
    const c = this.field(node, 'Color');
    const color = typeof c === 'string' ? c : typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : '#000000';
    const spec: FadeSpec = {
      color,
      fadeIn: Math.max(0, this.num(node, 'Fade In Time (s)', 2)),
      hold: this.num(node, 'Faded Time (-1.0s = trigger)', -1),
      fadeOut: Math.max(0, this.num(node, 'Fade Out Time (s)', 2)),
    };
    if (!model) this.hooks.fade?.(spec);
    return spec;
  }

  /**
   * A scene sent message `msg` to level object `id`. Scenes use the engine's codes 4097 (on) and 4098 (off); a logic
   * object gets them as its On / Off, like a link message (Ruined Village: "Book 1A" ends by hiding the temple floor
   * through toggler 1834; "Entrance Stomp" starts timer 1835, whose fader brings the picture back from black).
   */
  sceneMessage(id: number, msg: number, model = false): FadeSpec | 'release' | undefined {
    const node = this.nodes.get(id);
    if (!node) return undefined;
    // A fader with a model fades that model, one without covers the screen (dragon.rfl 0x10093200): the scene fades its own copy.
    if (node.kind === 'fader') return this.startFader(node, model);
    this.receive(id, msg === 4097 ? MSG_ON : msg === 4098 ? MSG_OFF : msg, 0);
    return undefined;
  }

  /** Faders with Start Mode 0 run as the level starts (the opening fade from black). */
  startLevelFaders(): void {
    for (const node of this.nodes.values()) {
      if (node.kind === 'fader' && this.num(node, 'Start Mode', 1) === 0 && !this.faderState.has(node.id)) this.startFader(node); // a loaded game keeps its place
    }
  }

  private num(node: LogicNode, name: string, fallback: number): number {
    const v = this.field(node, name);
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }

  private playClassSound(node: LogicNode, name: string): void {
    const v = this.field(node, name) as { sound?: string } | undefined;
    if (v?.sound) this.hooks.playSound(v.sound, new THREE.Vector3(...(node.position as [number, number, number])));
  }
}
