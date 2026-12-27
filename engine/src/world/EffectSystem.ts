import { OpenSky } from './OpenSky';
import * as THREE from 'three';
import { Ribbon, reachOf } from './Ribbon';
import { breakApart } from './Pieces';
import { blastThrow, PieceBody } from './PieceBody';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { RaycastHit } from '../core/types';
import { SpriteBatch, type SpriteMode } from '../render/SpriteBatch';
import type { CollisionWorld } from './CollisionWorld';

/** One picture strip or model of fx/effects.json (pipeline/exporter/effects.py). */
interface Look {
  sheet?: string;
  frames?: number;
  fps?: number;
  width?: number;
  height?: number;
  flat?: boolean;
  additive?: boolean;
  model?: string;
  pictures?: Array<{ sheet: string; frames: number; fps: number }>;
  /** Rising ribbons: how far their own model reaches along its axes (m). */
  reach?: [number, number, number];
}

type Fields = Record<string, unknown>;

export interface EffectNode {
  id: number;
  kind: string;
  class: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  links?: number[];
  entity?: string;
  hidden?: boolean;
  fields?: Fields;
  terrain?: Array<{ model: string; water: boolean }>;
  shape?: string;
  /** File of a hidden object's model, or of the ball a quickening effect turns Rynn into. */
  model?: string;
  /** Tree tops a flock of birds can settle in. */
  perches?: Array<[number, number, number]>;
}

export interface EffectHooks {
  hurtPlayer(amount: number, source: string): void;
  playAt(file: string, at: THREE.Vector3, rate?: number): void;
  loopSound(file: string, at: THREE.Vector3 | null): () => void;
  /** Creatures can hear this (0x100e2580: explosions). */
  alarm?(file: string | null, at: THREE.Vector3): void;
  /** The picture turns this colour for a moment (class Flash). */
  flash(color: string, alpha: number, seconds: number): void;
  /** Largest camera offset in metres while something shakes the ground; 0 stops it. */
  shake(metres: number): void;
  /** A message to an object's links, in the original's numbers. */
  send(nodeId: number, message: number): void;
  /** What a shot or power of Rynn's meets at a point: an enemy, a turret, something breakable; null: nothing. */
  targetAt?(point: THREE.Vector3): string | null;
  /** A breakable that a shot of the level (a trap's arrow) meets at a point. */
  thingAt?(point: THREE.Vector3, radius: number): string | null;
  targetPlace?(id: string, out: THREE.Vector3): boolean;
  /** The creature a creature's or turret's shot meets at a point; never the one that fired it (0x100cd2a0: a missile hurts whatever it meets). */
  meets?(point: THREE.Vector3, by: string): string | null;
  hurtTarget?(id: string, amount: number, cls: string, dir: THREE.Vector3, by?: string): void;
  /** Rynn's blast or ring: hurts every enemy that is between the two distances from the point. */
  hurtBetween?(point: THREE.Vector3, from: number, to: number, height: number, amount: number, cls: string, already: Set<string>, by?: string): void;
  /** An explosion: hurts everybody but Rynn and Arokh within `radius`, less and less towards its edge. `spares`: not the one that fired it. */
  blast?(point: THREE.Vector3, radius: number, amount: number, cls: string, by: string, spares: boolean): void;
  /** A small flame on a loose piece that burns. */
  flame?(at: THREE.Vector3, size: number): void;
  /** Lightning of Rynn's or Arokh's: what it strikes within its reach, already hurt; empty: nothing. */
  strike?(from: THREE.Vector3, dir: THREE.Vector3, cls: string): THREE.Vector3[];
  /** Arokh with Rynn in the saddle: how far a point is from him (Infinity when she is on foot), and a hit on him. */
  riderDistance?(point: THREE.Vector3): number;
  hurtRider?(amount: number): void;
  /** The object a script node stands for, as it is now (a trail follows it); null when it has none. */
  objectOf?(nodeId: number): THREE.Object3D | null;
}

const LU = 4;
const WU = LU / 2048;
const MSG_OFF = 0;
const MSG_ON = 1;
const MSG_TRIGGERED = 6;
const MSG_IM_DEAD = 8;
/** Original classes by their number in dragon.rfl. */
const SMOKE = 1;
const EXPLOSION = 3;
const PUSHABLE = 16;
/** A piece with a "LifeTime" fades over its last 2 s and is gone; it does not explode (dragon.rfl 0x10043ed0). */
const PIECE_FADE_S = 2;
const POOL = 31;
const FOUNTAIN = 43;
const SPLATTER = 50;
const LIGHTNING = 58;
const GENERATOR = 63;
const GRAVITY = 71;
const TRAIL = 83;
const GAS = 69;
const FIRE_RING = 90;
const ARROW = 95;
const MAGMA = 108;
const TORNADO = 124;
const FLASH = 125;
const STREAM = 107;
const FLARE = 135;
const SPARKS = 134;
const MISSILE = 8;
/** A throwing axe: a weapon that flies (class 0x71, only giants have one). */
const THROWN_AXE = 0x71;
const BURNING = 5;
/** Arokh's breath weapons that fly: ice (0x2A), lightning ball (0x55), bouncing gas (0x46), and what flies beside a shot (0x7A). */
const ICE_SHOT = 42;
const LIGHTNING_BALL = 85;
const BOUNCER = 70;
const FOLLOWER = 122;
/** Blur behind a blade or shot, fire along one, a ribbon that winds upwards. */
const TRACER = 60;
const ALONG = 67;
const HELIX = 81;
/** Emitters farther than this from the camera rest: nothing of them would be seen through the fog (estimate, for speed). */
const ACTIVE_M = 90;
const MAX_SPRITES = 6000;
const MAX_SOLIDS = 160;
const BATCH_CAPACITY = 2048;
const RYNN_RADIUS = 0.35;
const RYNN_HEIGHT = 1.8;

/** What a blade or a shot wears. */
interface Worn {
  thing: THREE.Object3D;
  axis: 0 | 1 | 2;
  reach: THREE.Vector3 | null;
  /** It is still there, and (for the blur) it is being swung. */
  there: () => boolean;
  swung: () => boolean;
  ribbon: Ribbon | null;
  share: number;
  fire: { cls: string; rate: number; length: number; from: number; fade: number; both: boolean; due: number } | null;
  stopSound: (() => void) | null;
}

interface Helix {
  at: THREE.Vector3;
  ribbon: Ribbon;
  half: number;
  t: number;
  seconds: number;
  height: number;
  first: number;
  last: number;
  angle: number;
  spin: number;
  scale: [number, number];
}

interface Sheet {
  batch: SpriteBatch;
  frames: number;
  fps: number;
}

interface Sprite {
  sheet: Sheet;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  gravity: number;
  width: number;
  height: number;
  age: number;
  life: number;
  /** Life over which it fades at its end, s. */
  fade: number;
  alpha: number;
  frame: number; // < 0: runs once through its pictures; else fixed start, looping
  loop: boolean;
  turn: number;
  spin: number;
  spinUp: number;
  spinDelay: number;
  // Rising Smoke (class 1): scale grows to a limit, then "When Max Reached?" decides
  scale: number;
  grow: number;
  limit: number;
  state: number; // 4 growing, 0 stays, 1 shrinks, 2 fades
  after: number;
  shrink: number;
  mode: SpriteMode;
  // sparks: the head runs ahead of the tail until the spark lets go
  ax: number; ay: number; az: number;
  head: number; tail: number; headSpeed: number; tailSpeed: number; reach: number;
  r: number; g: number; b: number;
  r2: number; g2: number; b2: number;
  /** Gravity particles: when they start to fly to their goal, and how fast. */
  goal: THREE.Vector3 | null; pull: number; pullSpeed: number;
  /** Trails: the height at which it comes to rest, and how long it lies there before it melts. */
  floor?: number; melt?: number;
  /** Where it was one game step ago: drawn in between at high frame rates. */
  px?: number; py?: number; pz?: number;
}

/** So many shot arrows stay in the world (ours, for the frame rate). */
const MAX_STUCK = 40;

interface Solid {
  /** Its own materials while it fades out. */
  fading?: THREE.Material[];
  /** Fired by Rynn; what it seeks and how hard it turns. */
  mine: boolean;
  /** The creature or turret that fired it. */
  by: string | null;
  target: string | null;
  seek: number;
  root: THREE.Object3D;
  cls: string;
  velocity: THREE.Vector3;
  dir: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  accel: number;
  accelLeft: number;
  /** What it has of its shooter's speed across its way: gone after "Damping Time" (0x100cba10). */
  drift: { speed: THREE.Vector3; seconds: number } | null;
  top: number;
  gravity: number;
  age: number;
  life: number;
  ignore: number;
  damage: number;
  /** Boulders: hp per metre per second of their speed; they roll on instead of ending at the first wall. */
  damagePerSpeed: number;
  bounce: number;
  radius: number;
  /** Ribbons it draws behind it (Smoke Stream classes), and the way gone since each one's last link. */
  trails: Array<{ link: string; every: number; gone: number }>;
  smoke: string | null;
  smokeEvery: number;
  smokeLeft: number;
  smokeRadius: number;
  impact: string[];
  hits: boolean;
  touched: boolean;
  owner: number;
  /** Times it may still bounce off a wall ("Max Bounces"). */
  bounces: number;
  /** Generators, sparks and flares it carries along ("Special Effect"). */
  carried: Emitter[];
  glow: Sprite | null;
  /** A follower flies beside its leader, at this angle round it. */
  leader: Solid | null;
  angle: number;
  /** Broken pieces tumble as boxes; boulders and shots do not. */
  body: PieceBody | null;
  /** The ball round the whole model. */
  ball: number;
  /** "Health" of a loose piece; Infinity: cannot break. */
  health: number;
  /** On fire: seconds left of so many, to the next damage and the next flame. */
  fire: { left: number; total: number; dps: number; tick: number; flame: number } | null;
  /** Glances off walls and flies on ("Ricochet Or Roll" of thrown axes). */
  glances: boolean;
  /** How dark the fire has made it: 1 as it was, 0.3 the most. */
  scorch: number;
}

/** A stain on the ground. */
interface Pool {
  mesh: THREE.Mesh;
  cls: string;
  width: number;
  height: number;
  scale: number;
  goal: number;
  age: number;
  life: number;
  shrink: number;
  vanish: number;
  /** Half its size at scale 1 (m), growth of the radius (m/s), and whether it has met another one. */
  radius: number;
  grow: number;
  touches: boolean;
}

interface Emitter {
  node: EffectNode;
  cls: string;
  rfl: number;
  fields: Fields;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  on: boolean;
  gone: boolean;
  /** Seconds until the next release, seconds it may still live (-1: for ever), particles owed. */
  next: number;
  life: number;
  owed: number;
  index: number;
  turn: number;
  stopSound: (() => void) | null;
  spawned: boolean; // made by another generator, not placed
}

interface Weather {
  node: EffectNode;
  fields: Fields;
  on: boolean;
  amount: number; // 0..1, fades out over "Fade-Out Time"
  drops: Float32Array;
  sheet: Sheet | null;
  stopSound: (() => void) | null;
}

interface Bolt {
  sheet: Sheet;
  points: THREE.Vector3[];
  width: number;
  age: number;
  life: number;
  frameEvery: number;
  color: THREE.Color;
}

interface Tornado {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fields: Fields;
  age: number;
  sheet: Sheet | null;
  seeds: Float32Array;
  hurtLeft: number;
  stopSound: () => void;
}

interface Ring {
  position: THREE.Vector3;
  sheet: Sheet | null;
  speed: number;
  age: number;
  life: number;
  size: number;
  damage: number;
  hit: boolean;
  cls: string;
  /** Rynn's own (fire crystal): it hurts enemies, each once. */
  mine: boolean;
  struck: Set<string>;
}

/** Geometry with several states: terrain (0x35) and Morphing Objects (0x63). */
interface Shape {
  node: EffectNode;
  fields: Fields;
  group: THREE.Group;
  /** Per picture set: meshes with the corner positions of the states they move between. */
  parts: Array<{ mesh: THREE.Mesh; from: Float32Array; to: Float32Array; segment: number; second: boolean }>;
  times: number[]; // seconds of each move
  time: number;
  dir: number;
  running: boolean;
  gone: boolean;
  visible: boolean;
  loop: number; // terrain: 0 to and fro, 1 again from the start, 2 once; objects: 1 again, 0 once
  smooth: boolean;
  shake: number;
  terrain: boolean;
  destruct: boolean;
  solid: boolean;
  colliderLeft: number;
  stopSound: (() => void) | null;
  value: number;
}

/** Owner number of what Rynn herself lets loose: it hurts her enemies, not her. */
export const RYNNS_OWN = -7;
/** Her model's origin over her feet, and about how far it reaches from there (m). */
const RYNN_MIDDLE = 0.973;

export interface EffectState {
  emitters: Record<string, [boolean, boolean, number]>; // on, gone, life left
  weather: Record<string, boolean>;
  shapes: Record<string, [number, number, boolean, boolean, boolean]>; // time, direction, running, gone, visible
}


/**
 * The original's effects, run by its own rules (dragon.rfl; see pipeline/ORIGINAL_ENGINE_NOTES.md "Effects"): object
 * generators and what they release, particle fountains, rain and snow, flashes and blasts, terrain that moves and
 * objects that change shape. All numbers are the class fields of the game data.
 */
export class EffectSystem {
  private readonly group = new THREE.Group();
  private classes: Record<string, { rfl?: number; fields?: Fields }> = {};
  private looks: Record<string, Look> = {};
  private assets: IAssetProvider | null = null;
  private readonly sheets = new Map<string, Promise<Sheet | null>>();
  private readonly ready = new Map<string, Sheet>();
  private readonly models = new Map<string, THREE.Object3D | 'loading' | null>();
  private readonly emitters = new Map<number, Emitter>();
  private spawnedEmitters: Emitter[] = [];
  /** Where every node of the level is: gravity particles fly to the ones their spawner links to. */
  private readonly places = new Map<number, THREE.Vector3>();
  private readonly weather = new Map<number, Weather>();
  private readonly shapes = new Map<number, Shape>();
  private sprites: Sprite[] = [];
  private solids: Solid[] = [];
  private bolts: Bolt[] = [];
  private tornados: Tornado[] = [];
  private rings: Ring[] = [];
  /** Who fired the shot whose blasts go off now. */
  private cause: string | null = null;
  private blastShake = 0;
  private blastShakeLeft = 0;
  private blastShakeSeconds = 1;
  private lastShake = 0;
  private gravity = 9.8;
  private serial = 0;
  private density = 1;
  private readonly player = new THREE.Vector3();
  private hasPlayer = false;
  /** Where the level lies open to the sky: rain and snow are seen there only. */
  readonly openSky = new OpenSky();
  private readonly eye = new THREE.Vector3();
  private readonly _v = new THREE.Vector3();
  private readonly _d = new THREE.Vector3();
  private readonly _w = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _c = new THREE.Color();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(scene: THREE.Object3D, private readonly collision: CollisionWorld, private readonly hooks: EffectHooks) {
    this.group.name = 'original-effects';
    scene.add(this.group);
  }

  async init(assets: IAssetProvider): Promise<void> {
    this.assets = assets;
    const doc = await assets.loadJson<{ classes?: Record<string, Look> }>('fx/effects.json');
    this.looks = doc?.classes ?? {};
  }

  setClasses(classes: Record<string, { rfl?: number; fields?: Fields }>): void {
    this.classes = classes;
  }

  setGravity(value: number | null): void {
    this.gravity = value && value > 0 ? value : 9.8;
  }

  /** Share of the particles that is drawn (graphics quality); damage and scripts do not change with it. */
  setDensity(share: number): void {
    this.density = Math.max(0.1, Math.min(1, share));
  }

  clear(): void {
    this.serial += 1;
    for (const e of [...this.emitters.values(), ...this.spawnedEmitters]) e.stopSound?.();
    for (const w of this.weather.values()) w.stopSound?.();
    for (const s of this.shapes.values()) {
      s.stopSound?.();
      this.collision.removeChunk(`shape_${s.node.id}`);
      s.group.removeFromParent();
      s.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    for (const s of this.solids) s.root.removeFromParent();
    for (const s of this.stuck) s.root.removeFromParent();
    this.stuck = [];
    for (const p of this.pools) p.mesh.removeFromParent();
    this.pools = [];
    for (const h of this.helices) h.ribbon.dispose();
    this.helices = [];
    // What Rynn holds goes with her into the next level; its ribbon starts anew there.
    this.worn = this.worn.filter((w) => {
      if (w.there() && w.thing.parent) return true;
      w.ribbon?.dispose();
      w.stopSound?.();
      return false;
    });
    this.emitters.clear();
    this.spawnedEmitters = [];
    this.weather.clear();
    this.shapes.clear();
    this.sprites = [];
    this.solids = [];
    this.bolts = [];
    for (const t of this.tornados) t.stopSound();
    this.tornados = [];
    this.rings = [];
    this.blastShakeLeft = 0;
    this.lastShake = 0;
    this.hooks.shake(0);
    for (const s of this.ready.values()) {
      s.batch.begin();
      s.batch.end();
    }
  }

  /** The level's nodes. Resolves when the moving terrain stands (Rynn may start on it). */
  async load(nodes: readonly EffectNode[]): Promise<void> {
    this.clear();
    const serial = this.serial;
    const waits: Array<Promise<void>> = [];
    this.places.clear();
    for (const node of nodes) this.places.set(node.id, new THREE.Vector3(...node.position));
    for (const node of nodes) {
      const rfl = this.classes[node.class]?.rfl ?? 0;
      if (rfl === GENERATOR || rfl === FOUNTAIN || rfl === SPARKS || rfl === GRAVITY || rfl === TRAIL) this.place(node, rfl);
      else if (node.kind === 'quickening_effect') {
        this.preload(node.class);
        for (const c of this.classRefs(this.classes[node.class]?.fields?.['Lightning Object'])) this.preload(c);
      }
      else if (node.kind === 'weather') this.addWeather(node);
      else if (node.terrain?.length || node.shape || node.kind === 'morph') waits.push(this.addShape(node, serial));
    }
    await Promise.all(waits);
  }

  knows(id: number): boolean {
    return this.emitters.has(id) || this.weather.has(id) || this.shapes.has(id);
  }

  /** A group carries this effect along (class 0x4E). */
  move(id: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
    this.places.get(id)?.copy(at);
    const e = this.emitters.get(id);
    if (e) {
      e.position.copy(at);
      e.quaternion.copy(turn);
    }
    const s = this.shapes.get(id);
    if (s && !s.terrain) {
      s.group.position.copy(at);
      s.group.quaternion.copy(turn);
    }
  }

  /** A message in the original's numbers reached one of the level's effects. */
  receive(id: number, msg: number): void {
    const e = this.emitters.get(id);
    if (e) this.emitterMessage(e, msg);
    const w = this.weather.get(id);
    if (w) {
      // 0x10093810: On and Triggered start it, Off lets it fade out.
      if (msg === MSG_ON || msg === MSG_TRIGGERED) this.startWeather(w);
      else if (msg === MSG_OFF) w.on = false;
    }
    const s = this.shapes.get(id);
    if (s) this.shapeMessage(s, msg);
  }

  /**
   * A visibility toggler shows or hides an effect object. It leaves the emitters alone: "visible" only draws the object's
   * own model, and an invisible flame or generator runs like any other (drakan.exe 0x0043fe40, dragon.rfl 0x10092d80).
   */
  show(id: number, visible: boolean | null): void {
    const s = this.shapes.get(id);
    if (s && !s.terrain) {
      s.visible = visible ?? !s.visible;
      s.group.visible = s.visible && !s.gone;
      this.updateCollider(s);
    }
  }

  getState(): EffectState {
    const out: EffectState = { emitters: {}, weather: {}, shapes: {} };
    for (const [id, e] of this.emitters) out.emitters[id] = [e.on, e.gone, e.life];
    for (const [id, w] of this.weather) out.weather[id] = w.on;
    for (const [id, s] of this.shapes) out.shapes[id] = [s.time, s.dir, s.running, s.gone, s.visible];
    return out;
  }

  applyState(state: EffectState | undefined): void {
    if (!state) return;
    for (const [id, [on, gone, life]] of Object.entries(state.emitters ?? {})) {
      const e = this.emitters.get(Number(id));
      if (e) Object.assign(e, { on, gone, life });
    }
    for (const [id, on] of Object.entries(state.weather ?? {})) {
      const w = this.weather.get(Number(id));
      if (w && on) this.startWeather(w);
      else if (w) w.on = false;
    }
    for (const [id, [time, dir, running, gone, visible]] of Object.entries(state.shapes ?? {})) {
      const s = this.shapes.get(Number(id));
      if (!s) continue;
      Object.assign(s, { time, dir, running, gone, visible });
      s.group.visible = visible && !gone;
      this.poseShape(s);
      this.updateCollider(s);
    }
  }

  // --- generators -----------------------------------------------------------------------------------------------------

  private num(f: Fields, key: string, fallback = 0): number {
    return typeof f[key] === 'number' ? (f[key] as number) : fallback;
  }

  private classRef(v: unknown): string | null {
    return v && typeof v === 'object' && typeof (v as { class?: unknown }).class === 'string' ? (v as { class: string }).class : null;
  }

  private classRefs(v: unknown): string[] {
    return (Array.isArray(v) ? v : [v]).map((x) => this.classRef(x)).filter((x): x is string => x !== null);
  }

  private sounds(v: unknown): string[] {
    return (Array.isArray(v) ? v : [v]).map((x) => (x as { sound?: string } | null)?.sound).filter((x): x is string => typeof x === 'string');
  }

  private place(node: EffectNode, rfl: number): void {
    const fields = { ...(this.classes[node.class]?.fields ?? {}), ...(node.fields ?? {}) };
    const e = this.makeEmitter(node, node.class, rfl, fields, new THREE.Vector3(...node.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(node.rotation ?? [0, 0, 0]), 'XYZ')));
    // A generator with "Run Mode" 1 waits for its message; a fountain starts by its "Initial State".
    if (rfl === GENERATOR) e.on = this.num(fields, 'Run Mode') === 0;
    else if (rfl === FOUNTAIN || rfl === GRAVITY) e.on = this.num(fields, 'Initial State', 1) !== 0;
    this.emitters.set(node.id, e);
    this.preload(node.class);
  }

  private makeEmitter(node: EffectNode, cls: string, rfl: number, fields: Fields, position: THREE.Vector3, quaternion: THREE.Quaternion): Emitter {
    const life = rfl === GENERATOR ? this.num(fields, 'LifeTime (0=Forever)')
      : rfl === FOUNTAIN ? this.num(fields, 'Fountain Life Time (s)')
        : rfl === GAS ? this.num(fields, 'Effect Life Time') : this.num(fields, 'Generator Lifetime (s) (-1 = forever)', -1);
    return { node, cls, rfl, fields, position, quaternion, on: true, gone: false, next: 0, life: life > 0 ? life : -1, owed: 0, index: 0, turn: 0,
      stopSound: null, spawned: false };
  }

  /** Loads what a prop breaks into, so that the first one already flies apart into its pieces. */
  prepareBurst(cls: string): void {
    this.preload(cls);
  }

  /** Fetch the pictures and models of a class and of everything it can release, before they are needed. */
  private preload(cls: string, depth = 0, seen: Set<string> = new Set()): void {
    if (depth > 6 || seen.has(cls)) return;
    seen.add(cls);
    const look = this.looks[cls];
    if (look?.sheet) void this.sheet(look.sheet, look.frames ?? 1, look.fps ?? 10, look.additive === true || this.additiveClass(cls));
    for (const p of look?.pictures ?? []) void this.sheet(p.sheet, p.frames, p.fps, look?.additive === true || this.additiveClass(cls));
    if (look?.model) this.model(look.model);
    const f = this.classes[cls]?.fields ?? {};
    for (const key of ['Spawn Object', 'Smoke Object', 'Lightning Object', 'Spawned Explosions', 'Special Effect', 'Special Effect (TRACER!)', 'Strike Explosion', 'Stream Link', 'Pool Object', 'Splash Generator', 'Spark Generator', 'Explosion Generator']) {
      for (const next of this.classRefs(f[key])) this.preload(next, depth + 1, seen);
    }
  }

  private additiveClass(cls: string): boolean {
    const f = this.classes[cls]?.fields ?? {};
    return this.classes[cls]?.rfl === FLARE || this.num(f, 'Additive Blending') !== 0 || this.num(f, 'Blending Mode') === 1;
  }

  /** 0x1009a2b0, message branch: "On Trigger" 0 starts, 1 removes, 2 switches between on and off, 4 obeys On and Off. */
  private emitterMessage(e: Emitter, msg: number): void {
    if (e.gone) return;
    if (e.rfl === GENERATOR) {
      const rule = this.num(e.fields, 'On Trigger');
      if (rule === 0) e.on = true;
      else if (rule === 1) this.endEmitter(e);
      else if (rule === 2) e.on = !e.on;
      else if (rule === 4) {
        if (msg === MSG_ON) e.on = true;
        else if (msg === MSG_OFF) {
          e.on = false;
          e.next = 0;
        }
      }
      return;
    }
    if (e.rfl === GRAVITY) {
      if (msg === MSG_ON || msg === MSG_TRIGGERED) e.on = true; // 0x1009cd60
      else if (msg === MSG_OFF) e.on = false;
      return;
    }
    if (e.rfl !== FOUNTAIN) return;
    if (msg === MSG_ON && !e.on) {
      e.on = true;
      this.playFrom(this.sounds(e.fields['Start Sound'])[0], e.position);
    } else if (msg === MSG_OFF) {
      e.on = false;
      e.stopSound?.();
      e.stopSound = null;
    }
  }

  private endEmitter(e: Emitter): void {
    e.gone = true;
    e.on = false;
    e.stopSound?.();
    e.stopSound = null;
  }

  private playFrom(file: string | undefined, at: THREE.Vector3, notes = 0): void {
    if (file) this.hooks.playAt(file, at, notes ? 2 ** (((Math.random() * 2 - 1) * notes) / 12) : 1);
  }

  /** "Launch Sound", higher or lower by up to "Launch Snd Freq Shift Range" notes (0x100c43c0, 0x100cba10). */
  private launchSound(f: Fields, at: THREE.Vector3): void {
    this.playFrom(this.sounds(f['Launch Sound'])[0], at, this.num(f, 'Launch Snd Freq Shift Range (0.0 - 24.0 notes)'));
  }

  private stepEmitter(e: Emitter, dt: number): void {
    if (e.gone || !e.on) return;
    if (e.life > 0) {
      e.life -= dt;
      if (e.life <= 0) {
        this.endEmitter(e);
        return;
      }
    }
    const far = e.position.distanceToSquared(this.eye) > ACTIVE_M * ACTIVE_M;
    if (e.rfl === GENERATOR) this.stepGenerator(e, dt, far);
    else if (e.rfl === FOUNTAIN) this.stepFountain(e, dt, far);
    else if (e.rfl === SPARKS) this.stepSparks(e, dt, far);
    else if (e.rfl === GAS) this.stepGas(e, dt);
    else if (e.rfl === GRAVITY) this.stepGravity(e, dt, far);
    else if (e.rfl === TRAIL) this.stepTrail(e, dt, far);
  }

  private stepGenerator(e: Emitter, dt: number, far: boolean): void {
    const f = e.fields;
    const list = this.classRefs(f['Spawn Object']);
    if (!list.length) {
      this.endEmitter(e);
      return;
    }
    const times = Math.max(0, this.num(f, 'Multiples', 1));
    const pick = this.num(f, 'Object Selection');
    if (pick === 2) {
      // Everything at once, then the generator is gone.
      for (let k = 0; k < times; k += 1) for (const cls of list) this.release(e, cls);
      this.generatorSound(e);
      this.endEmitter(e);
      return;
    }
    e.next -= dt;
    // Several periods can fall into one step (flames every 7 ms); the original frame released one, at its frame rate.
    for (let guard = 0; e.next < 0 && guard < 4; guard += 1) {
      const at = pick === 1 ? e.index % list.length : Math.floor(Math.random() * list.length);
      e.index = (e.index + 1) % list.length;
      const limit = this.num(f, 'Limit # Objects To (0 = no limit)');
      const small = !this.solidClass(list[at]);
      if (!(far && small) && !(limit > 0 && this.countOf(e.node.id) >= limit)) {
        for (let k = 0; k < times; k += 1) this.release(e, list[at]);
      }
      if (guard === 0) this.generatorSound(e);
      const dev = this.num(f, 'Period Deviation (s)');
      e.next += Math.max(0.005, this.num(f, 'Release Period (s)', 1) + (Math.random() * 2 - 1) * dev);
    }
    if (e.next < 0) e.next = 0;
  }

  private generatorSound(e: Emitter): void {
    const s = this.sounds(e.fields['Sounds (chosen randomly)']);
    if (s.length) this.playFrom(s[Math.floor(Math.random() * s.length)], e.position);
  }

  private solidClass(cls: string): boolean {
    const r = this.classes[cls]?.rfl ?? 0;
    return r === MISSILE || r === ARROW || r === MAGMA || r === PUSHABLE || r === LIGHTNING || r === TORNADO || r === FIRE_RING || r === GAS;
  }

  private countOf(owner: number): number {
    let n = 0;
    for (const s of this.solids) if (s.owner === owner) n += 1;
    return n;
  }

  /**
   * 0x1009add0: an object leaves along the generator's -z axis. Without a cone it gets random sideways and upward speed
   * on top; with one its direction is turned away from the axis by an angle within the cone.
   */
  private release(e: Emitter, cls: string): void {
    const f = e.fields;
    const speed = this.num(f, 'Initial Velocity (lu/s)') * LU;
    const cone = this.num(f, 'Maximum Cone Angle (deg)');
    const v = new THREE.Vector3(0, 0, -1);
    if (cone !== 0) {
      const min = this.num(f, 'Minimum Cone Angle (deg)');
      v.applyAxisAngle(this._w.set(0, 1, 0), THREE.MathUtils.degToRad(min + Math.random() * (cone - min)));
      v.applyAxisAngle(this._w.set(0, 0, 1), Math.random() * Math.PI * 2);
      v.applyQuaternion(e.quaternion).multiplyScalar(speed);
    } else {
      v.applyQuaternion(e.quaternion).multiplyScalar(speed);
      const turn = this.num(f, 'Velocity Y Rotation (deg)');
      if (turn) v.applyAxisAngle(this._w.set(0, 1, 0), THREE.MathUtils.degToRad(turn));
      const h = this.num(f, 'Random H Velocity') * LU;
      const up = this.num(f, 'Random V Velocity') * LU;
      v.x += (Math.random() * 2 - 1) * h;
      v.y += (Math.random() * 2 - 1) * up;
      v.z += (Math.random() * 2 - 1) * h;
    }
    this.spawn(cls, e.position, v, e.quaternion, e.node.id);
  }

  has(cls: string): boolean {
    return this.classes[cls] !== undefined;
  }

  /** Bring one object of an effect class into the world. */
  spawn(cls: string, at: THREE.Vector3, velocity: THREE.Vector3, turn: THREE.Quaternion, owner = -1, depth = 0): void {
    const c = this.classes[cls];
    if (!c || depth > 5) return;
    const f = c.fields ?? {};
    switch (c.rfl) {
      case SMOKE:
        this.smoke(cls, f, at, velocity, turn);
        break;
      case EXPLOSION:
        this.blast(cls, f, at, owner);
        break;
      case FLASH: {
        // Full colour within one distance, nothing past the other.
        const d = this.eye.distanceTo(at) / LU;
        const near = this.num(f, 'Max dist for full flash (lu)');
        const end = Math.max(near + 0.01, this.num(f, 'Max drop-off range (lu)'));
        const share = d <= near ? 1 : Math.max(0, 1 - (d - near) / (end - near));
        if (share > 0) this.hooks.flash(String(f.Color ?? '#ffffff'), share * this.num(f, 'Alpha (0-1)', 0.5), this.num(f, 'Duration', 0.5));
        break;
      }
      case GENERATOR:
      case FOUNTAIN:
      case SPARKS:
      case GAS: {
        if (this.spawnedEmitters.length > 200) return;
        const e = this.makeEmitter({ id: owner, kind: 'effect', class: cls, position: [at.x, at.y, at.z] }, cls, c.rfl, f, at.clone(), turn.clone());
        e.spawned = true;
        this.spawnedEmitters.push(e);
        break;
      }
      case MISSILE:
      case ARROW:
      case MAGMA:
      case ICE_SHOT:
      case LIGHTNING_BALL:
      case BOUNCER:
      case PUSHABLE:
      case SPLATTER:
        this.solid(cls, c.rfl, f, at, velocity, turn, owner);
        break;
      case LIGHTNING:
        this.lightning(cls, f, at, velocity, turn, owner);
        break;
      case TORNADO: {
        const look = this.looks[cls]?.pictures?.[0];
        const seeds = new Float32Array(Math.ceil(this.num(f, 'Number of Particles') * this.density));
        for (let i = 0; i < seeds.length; i += 1) seeds[i] = Math.random();
        const place = at.clone(), winds = this.sounds(f['Loop Sounds']), wind = winds[Math.floor(Math.random() * winds.length)];
        this.tornados.push({ position: place, stopSound: wind ? this.hooks.loopSound(wind, place) : () => undefined, velocity: velocity.clone().setY(0), fields: f, age: 0, seeds, hurtLeft: 0,
          sheet: look ? this.ready.get(look.sheet + (this.additiveClass(cls) ? '+' : '')) ?? null : null });
        break;
      }
      case FIRE_RING:
        this.rings.push({ position: at.clone(), sheet: null, speed: this.num(f, 'Initial Velocity (wu/s)') * WU, age: 0,
          life: this.num(f, 'Life length (s)', 1), size: this.num(f, 'Tile size (wu)') * WU, damage: this.num(f, 'Damage'), hit: false, cls, mine: owner === RYNNS_OWN, struck: new Set() });
        this.playFrom(this.sounds(f['Start Sound'])[0], at);
        break;
      case FLARE:
        this.flare(cls, f, at);
        break;
      case HELIX:
        this.helix(cls, f, at);
        break;
      case POOL:
        this.pool(cls, f, at, new THREE.Vector3(0, 1, 0));
        break;
      default:
        break;
    }
  }

  /**
   * A stain on the ground or a wall (class Pool, 0x100a49f0, 0x100a4e30, 0x100a4db0, 0x100a5080). It lies there in full size.
   * A drop on it lets it grow by "Growth Distance" at "Growth Speed", unless it grows or dries already or has met another
   * one; a new one that would overlap another is not made. "Lifetime" after it was made it dries at "Shrink Speed", until
   * "Vanishing Scale". Both speeds are those of its radius.
   */
  private pool(cls: string, f: Fields, at: THREE.Vector3, normal: THREE.Vector3): void {
    const near = this.num(f, 'Growth Distance') * WU;
    const size = Math.max(this.looks[cls]?.width ?? 0.3, this.looks[cls]?.height ?? 0.3) / 2;
    for (const p of this.pools) {
      const apart = p.mesh.position.distanceTo(at);
      if (apart < p.radius * p.scale) {
        if (p.cls === cls && p.age <= p.life && !p.touches && p.scale >= p.goal) p.goal = p.scale * (1 + near / (p.radius * p.scale));
        return;
      }
      if (apart < p.radius * p.scale + size) return;
    }
    const look = this.looks[cls];
    const sheet = this.sheetOf(cls);
    if (!sheet || !look) return;
    const key = `${cls} ${sheet.batch.texture.uuid}`; // one of its pictures ("Alternate Models")
    let material = this.poolMaterials.get(key);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ map: sheet.batch.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      this.poolMaterials.set(key, material);
    }
    const mesh = new THREE.Mesh(this.poolShape, material);
    mesh.position.copy(at).addScaledVector(normal, 0.012);
    mesh.quaternion.setFromUnitVectors(this._d.set(0, 0, 1), normal).multiply(this._q.setFromAxisAngle(this._d, Math.random() * Math.PI * 2));
    mesh.renderOrder = 1;
    this.group.add(mesh);
    const pool: Pool = { mesh, cls, width: look.width ?? 0.3, height: look.height ?? 0.3, scale: 1, goal: 1, age: 0, radius: size,
      grow: this.num(f, 'Growth Speed') * LU, touches: false,
      life: this.num(f, 'Lifetime (0=forever)') || Infinity, shrink: this.num(f, 'Shrink Speed') * LU, vanish: this.num(f, 'Vanishing Scale') };
    mesh.scale.set(pool.width * pool.scale, pool.height * pool.scale, 1);
    this.pools.push(pool);
    const most = this.density < 0.5 ? 30 : 140;
    while (this.pools.length > most) (this.pools.shift() as Pool).mesh.removeFromParent();
  }

  private stepPools(dt: number): void {
    for (let i = this.pools.length - 1; i >= 0; i -= 1) {
      const p = this.pools[i];
      p.age += dt;
      if (p.scale < p.goal) {
        p.scale = Math.min(p.goal, p.scale + (p.grow / p.radius) * dt);
        if (this.pools.some((o) => o !== p && o.mesh.position.distanceTo(p.mesh.position) < o.radius * o.scale + p.radius * p.scale)) {
          p.touches = true;
          p.goal = p.scale;
        }
      } else if (p.age > p.life) {
        p.scale -= (p.shrink / p.radius) * dt;
        if (p.scale < p.vanish) {
          p.mesh.removeFromParent();
          this.pools.splice(i, 1);
          continue;
        }
      }
      p.mesh.scale.set(p.width * p.scale, p.height * p.scale, 1);
    }
  }

  private pools: Pool[] = [];
  private readonly poolMaterials = new Map<string, THREE.MeshLambertMaterial>();
  private readonly poolShape = new THREE.PlaneGeometry(1, 1);

  // --- worn by blades and shots, and rising ribbons -------------------------------------------------------------------

  private worn: Worn[] = [];
  private helices: Helix[] = [];

  /** The "Special Effect" of a weapon or shot: its blur (while `swung`) and its flames, as long as it is `there`. */
  wear(owner: string, thing: THREE.Object3D, there: () => boolean, swung: () => boolean): void {
    for (const cls of this.classRefs(this.classes[owner]?.fields?.['Special Effect'])) {
      const c = this.classes[cls];
      const f = c?.fields ?? {};
      if (c?.rfl !== TRACER && c?.rfl !== ALONG) continue;
      this.preload(cls);
      const axis = Math.min(2, Math.max(0, this.num(f, c.rfl === TRACER ? 'Effect along which axis?' : 'Axis'))) as 0 | 1 | 2;
      const w: Worn = { thing, axis, reach: null, there, swung, ribbon: null, share: 0, fire: null, stopSound: null };
      if (c.rfl === TRACER) {
        w.share = this.num(f, 'Length Along Object(%)', 100) / 100;
        w.ribbon = this.ribbonOf(cls, f);
      } else {
        w.fire = { cls, rate: this.num(f, 'Max Particles per sec'), length: this.num(f, 'Length (lu)') * LU, from: this.num(f, 'Offset % (0.0 - 1.0)'),
          fade: this.num(f, 'Fade Out Time (s)', 0.1), both: this.num(f, 'Double Ended?') !== 0, due: 0 };
        const loop = this.sounds(f['Looped Sound'])[0];
        if (loop) w.stopSound = this.hooks.loopSound(loop, null);
      }
      this.worn.push(w);
    }
  }

  private ribbonOf(cls: string, f: Fields): Ribbon {
    const sheet = this.sheetOf(cls);
    const look = this.looks[cls];
    const r = new Ribbon(sheet?.batch.texture ?? null, look?.additive === true || this.additiveClass(cls), this.num(f, 'Maximum Polygons', 30), this.num(f, 'Fade Out Time (s)'));
    // The picture may still be on its way.
    const picture = look?.pictures?.[0];
    if (!sheet && picture) {
      void this.sheet(picture.sheet, picture.frames, picture.fps, look?.additive === true || this.additiveClass(cls)).then(() => {
        const m = r.mesh.material as THREE.MeshBasicMaterial;
        m.map = this.sheetOf(cls)?.batch.texture ?? null;
        m.needsUpdate = true;
      });
    }
    this.group.add(r.mesh);
    return r;
  }

  private readonly _tip = new THREE.Vector3();
  private readonly _inner = new THREE.Vector3();

  private stepWorn(dt: number): void {
    this.worn = this.worn.filter((w) => {
      const there = w.there();
      if (there) {
        w.reach ??= reachOf(w.thing);
        w.thing.updateWorldMatrix(true, false);
      }
      if (w.fire && there) this.burn(w, w.fire, dt);
      let shows = false;
      if (w.ribbon) {
        const on = there && w.reach && w.swung();
        if (on && w.reach) {
          const tip = w.reach.getComponent(w.axis);
          this._tip.set(0, 0, 0).setComponent(w.axis, tip).applyMatrix4(w.thing.matrixWorld);
          this._inner.set(0, 0, 0).setComponent(w.axis, tip * (1 - w.share)).applyMatrix4(w.thing.matrixWorld);
        }
        shows = w.ribbon.step(dt, on ? this._tip : null, on ? this._inner : null);
      }
      if (there || shows) return true;
      w.ribbon?.dispose();
      w.stopSound?.();
      return false;
    });
  }

  /** Flame Effect, 0x100b7900: short-lived flames along the thing, rising 100 to 400 wu/s; two in a hundred last longer. */
  private burn(w: Worn, fire: NonNullable<Worn['fire']>, dt: number): void {
    fire.due += fire.rate * this.density * dt;
    for (; fire.due >= 1; fire.due -= 1) {
      const sheet = this.sheetOf(fire.cls);
      if (!sheet) continue;
      const share = (fire.from + Math.random() * (1 - fire.from)) * (fire.both && Math.random() < 0.5 ? -1 : 1);
      this._tip.set(0, 0, 0).setComponent(w.axis, share * fire.length).applyMatrix4(w.thing.matrixWorld);
      const s = this.blank(sheet, this._tip);
      if (!s) return;
      let life = (1 + Math.random()) * 0.5 * fire.fade;
      if (Math.random() > 0.98) life += (1 + Math.random()) * 5 * fire.fade;
      s.life = s.fade = Math.min(1, life);
      s.vy = (life <= fire.fade ? 100 + Math.random() * 300 : 50 + Math.random() * 50) * WU;
      s.width = s.height = 2 * (30 + Math.random() * 25) * WU;
      s.b = s.b2 = 0; // white pictures, drawn in yellow (0xffffff00)
    }
  }

  /**
   * Trail Master Effect, 0x100aa450: a thing circles upwards, wider and wider, and draws a ribbon behind it. "Total Cycles" is
   * -1 (for ever) in all four classes, but their generators live one second: one round is played (how it ends is inferred).
   */
  private helix(cls: string, f: Fields, at: THREE.Vector3): void {
    const tracer = this.classRef(f['Special Effect (TRACER!)']);
    if (!tracer) return;
    const height = this.num(f, 'Max Ceiling') * WU;
    this.helices.push({
      at: at.clone().setY(at.y + this.num(f, 'Initial Y Offset') * WU),
      ribbon: this.ribbonOf(tracer, this.classes[tracer]?.fields ?? {}),
      half: this.looks[cls]?.reach?.[1] ?? 0.2,
      t: 0, seconds: Math.max(0.1, height / Math.max(0.01, this.num(f, 'Upward Velocity (wu/s)') * WU)), height,
      first: this.num(f, 'Initial Radius (wu)') * WU, last: this.num(f, 'Final Radius (wu)') * WU,
      angle: this.num(f, 'Initial Angle Offset'), spin: ((Math.PI * 2) / Math.max(0.01, this.num(f, 'Forward Velocity (s/rotation)', 1))) * (this.num(f, 'Direction (1 or -1)', 1) || 1),
      scale: [this.num(f, 'Ellipse Scale (X)', 1) || 1, this.num(f, 'Ellipse Scale (Y)', 1) || 1],
    });
  }

  private stepHelices(dt: number): void {
    this.helices = this.helices.filter((h) => {
      // Small steps, or a turn of 0.15 s would be a square.
      const parts = Math.max(1, Math.ceil(dt / 0.012));
      let shows = false;
      for (let i = 0; i < parts; i += 1) {
        h.t += dt / parts;
        h.angle += (h.spin * dt) / parts;
        const share = h.t / h.seconds;
        if (share <= 1) {
          const r = h.first + (h.last - h.first) * share;
          this._tip.set(h.at.x + (Math.sin(h.angle) * r) / h.scale[0], h.at.y + h.height * share * share, h.at.z + (Math.cos(h.angle) * r) / h.scale[1]);
          this._inner.copy(this._tip);
          this._tip.y += h.half;
          this._inner.y -= h.half;
        }
        shows = h.ribbon.step(dt / parts, share <= 1 ? this._tip : null, share <= 1 ? this._inner : null);
      }
      if (h.t < h.seconds || shows) return true;
      h.ribbon.dispose();
      return false;
    });
  }

  // --- what comes out -------------------------------------------------------------------------------------------------

  private sheetOf(cls: string): Sheet | null {
    const look = this.looks[cls];
    const glow = look?.additive === true || this.additiveClass(cls) ? '+' : '';
    const p = look?.pictures?.length ? look.pictures[Math.floor(Math.random() * look.pictures.length)].sheet : look?.sheet;
    return p ? this.ready.get(p + glow) ?? null : null;
  }

  private blank(sheet: Sheet, at: THREE.Vector3): Sprite | null {
    if (this.sprites.length >= MAX_SPRITES) return null;
    const s: Sprite = {
      sheet, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, gravity: 0, width: 1, height: 1, age: 0, life: 1, fade: 0, alpha: 1, frame: 0,
      loop: true, turn: 0, spin: 0, spinUp: 0, spinDelay: 0, scale: 1, grow: 0, limit: 1, state: 0, after: 0, shrink: 0, mode: 0,
      ax: 0, ay: 0, az: 0, head: 0, tail: 0, headSpeed: 0, tailSpeed: 0, reach: 0, r: 1, g: 1, b: 1, r2: 1, g2: 1, b2: 1,
      goal: null, pull: 0, pullSpeed: 0,
    };
    this.sprites.push(s);
    return s;
  }

  /** Rising Smoke, 0x1008f780 / 0x1008fa00 / 0x1008fca0. */
  private smoke(cls: string, f: Fields, at: THREE.Vector3, velocity: THREE.Vector3, turn: THREE.Quaternion): void {
    const look = this.looks[cls];
    if (look?.model) {
      this.solid(cls, SMOKE, f, at, velocity, turn, -1);
      return;
    }
    const sheet = this.sheetOf(cls);
    const s = sheet && this.blank(sheet, at);
    if (!s || !look) return;
    const wind = THREE.MathUtils.degToRad(this.num(f, 'Wind Direction (degrees)'));
    const blow = this.num(f, 'Wind Speed (lu/s)') * LU;
    s.vx = velocity.x + Math.cos(wind) * blow;
    s.vy = velocity.y + this.num(f, 'Up Speed (lu/s)') * LU * (0.9 + Math.random() * 0.2);
    s.vz = velocity.z + Math.sin(wind) * blow;
    s.width = look.width ?? 1;
    s.height = look.height ?? 1;
    s.mode = look.flat ? 2 : 0;
    s.scale = this.num(f, 'Initial Scale', 1);
    s.grow = this.num(f, 'Growth Rate (per sec)');
    s.limit = this.num(f, 'Maximum Scale', 1);
    s.after = this.num(f, 'When Max Reached?');
    s.shrink = this.num(f, 'Shrink/Fade Rate (per sec)');
    s.state = 4;
    const once = this.num(f, 'Destroy at Anim End?') !== 0;
    s.loop = !once;
    s.life = once && sheet.frames > 1 ? sheet.frames / sheet.fps : 60;
    s.spin = THREE.MathUtils.degToRad(this.num(f, 'Rotation Speed (+/- degrees/s)')) * (Math.random() * 2 - 1);
    s.spinUp = this.num(f, 'Rotation Acceleration Time (s)');
    s.spinDelay = this.num(f, 'Rotation Delay (s)');
  }

  /** Explosion, 0x1008e820: damage within its radius, a sound, and the camera shakes the harder the closer it is. */
  private blast(cls: string, f: Fields, at: THREE.Vector3, owner = -1): void {
    const look = this.looks[cls];
    const sheet = this.sheetOf(cls);
    const s = sheet && this.blank(sheet, at);
    if (s && sheet) {
      s.width = look?.width ?? 1;
      s.height = look?.height ?? 1;
      s.mode = look?.flat ? 2 : 0;
      s.loop = false;
      s.life = sheet.frames / sheet.fps;
    }
    for (const key of ['Explosion Sound', 'Sound']) this.playFrom(this.sounds(f[key])[0], at);
    const heard = this.sounds(f['Explosion Sound'])[0] ?? this.sounds(f['Sound'])[0];
    if (heard) this.hooks.alarm?.(heard, at);
    const radius = this.num(f, 'Damage radius (lu)') * LU;
    if (radius > 0) {
      // 0x1008ee80: everybody within it, the less the farther its surface is from the middle. Who fired it gets nothing, or with "Damage Owner"
      // a quarter.
      const damage = this.num(f, 'Damage'), spares = this.num(f, 'Damage Owner') === 0, own = owner === RYNNS_OWN;
      this.hooks.blast?.(at, radius, damage, cls, own ? 'player' : this.cause ?? 'blast', spares);
      this.throwPieces(at, radius, damage, this.classRef(f['Damage Effect']));
      const amount = own ? (spares ? 0 : damage * 0.25) : damage;
      const off = this.hasPlayer
        ? Math.max(0, Math.hypot(at.x - this.player.x, at.y - this.player.y - RYNN_MIDDLE, at.z - this.player.z) - RYNN_MIDDLE)
        : this.hooks.riderDistance?.(at) ?? Infinity;
      const felt = Math.trunc(amount * (1 - off / radius));
      if (felt > 0) {
        if (this.hasPlayer) this.hooks.hurtPlayer(felt, cls);
        else this.hooks.hurtRider?.(felt);
      }
    }
    const seconds = this.num(f, 'Camera Shake Time (s)');
    if (seconds > 0) {
      const near = Math.max(0, 1 - this.eye.distanceTo(at) / (18 * LU)); // 36864 wu: past 18 lu nothing shakes
      this.blastShake = near * near * this.num(f, 'Shake Magnitude (0-1)') * 600 * WU;
      this.blastShakeLeft = this.blastShakeSeconds = seconds;
    }
  }

  /** A loose thing's class: pieces, limbs, and boulders a generator made. */
  private loose(s: Solid): boolean {
    return this.classes[s.cls]?.rfl === PUSHABLE;
  }

  /** A blast among loose things (0x1008ee80, 0x10044b40): it hurts them, sets fire to what burns, and throws them away from it. */
  private throwPieces(at: THREE.Vector3, radius: number, damage: number, effect: string | null): void {
    const fire = effect && this.classes[effect]?.rfl === BURNING ? this.classes[effect]?.fields ?? {} : null;
    for (const s of this.solids.slice()) {
      if (!this.loose(s)) continue;
      const away = this._d.copy(s.root.position).sub(at), far = away.length();
      const share = 1 - Math.max(0, far - s.ball) / radius;
      if (share <= 0) continue;
      const speed = blastThrow(share, s.ball, s.velocity.length());
      if (speed > 0) {
        away.divideScalar(Math.max(1e-4, far)).multiplyScalar(speed);
        if (s.body) s.body.fling(away);
        else s.velocity.copy(away);
      }
      if (fire) this.setAlight(s, fire);
      this.hurtPiece(s, Math.trunc(damage * share));
    }
  }

  /** Fire among loose things: Arokh's breath and fireballs. */
  igniteNear(at: THREE.Vector3, reach: number, seconds: number, dps: number): void {
    for (const s of this.solids) {
      if (this.loose(s) && s.root.position.distanceTo(at) <= reach + s.radius) this.setAlight(s, { 'Maximum Burning Time': seconds, 'Damage / sec': dps });
    }
  }

  /** The fire asks and only what is "Burnable?" answers (message 0x1087, 0x10045a90). */
  private setAlight(s: Solid, fire: Fields): void {
    if (s.fire || this.num(this.classes[s.cls]?.fields ?? {}, 'Burnable?') !== 1) return;
    const total = this.num(fire, 'Maximum Burning Time', 3);
    s.fire = { left: total, total, dps: this.num(fire, 'Damage / sec', 5), tick: 1, flame: 0 };
    this.playFrom(this.sounds(fire['Burning Sound'])[0], s.root.position);
  }

  /** Its health used up it lets loose its "Explosion Generator" and is gone (0x10046080). */
  private hurtPiece(s: Solid, amount: number): void {
    if (amount <= 0 || s.health <= 0 || !Number.isFinite(s.health)) return;
    s.health -= amount;
    if (s.health > 0) return;
    s.life = Math.min(s.life, s.age);
    const burst = this.classRef(this.classes[s.cls]?.fields?.['Explosion Generator']);
    if (burst) this.spawn(burst, s.root.position, this._w.set(0, 0, 0), s.root.quaternion, s.owner, 1);
  }

  /** Loose things that can break, for blades. */
  cutPieces(touches: (at: THREE.Vector3, radius: number) => boolean, damage: number, already: Set<string>): void {
    for (const s of this.solids.slice()) {
      if (!this.loose(s) || !Number.isFinite(s.health) || s.health <= 0 || already.has(s.root.uuid) || !touches(s.root.position, s.radius)) continue;
      already.add(s.root.uuid);
      this.hurtPiece(s, damage);
    }
  }

  /** 0x100b3680: damage every second, flames, and what burns turns darker, down to 0.3; afterwards the colour comes back. */
  private stepFire(s: Solid, dt: number): void {
    const f = s.fire;
    let dark = 1;
    if (f) {
      f.left -= dt;
      f.tick -= dt;
      f.flame -= dt;
      if (f.tick <= 0) {
        f.tick += 1;
        this.hurtPiece(s, f.dps);
      }
      if (f.flame <= 0) {
        f.flame = 0.12;
        this._v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(s.radius * 1.4).add(s.root.position);
        this.hooks.flame?.(this._v, THREE.MathUtils.clamp(s.ball * 2, 0.3, 1.1));
      }
      dark = Math.max(0.3, f.left / f.total);
      if (f.left <= 0) s.fire = null;
    } else dark = Math.min(1, s.scorch + dt / 6);
    if (dark === s.scorch) return;
    s.scorch = dark;
    for (const m of this.ownMaterials(s)) {
      const c = (m as THREE.MeshStandardMaterial).color as THREE.Color | undefined;
      if (c) c.copy((m.userData.plain as THREE.Color | undefined) ?? (m.userData.plain = c.clone())).multiplyScalar(dark);
    }
  }

  /** A hit on Rynn, or on Arokh when she rides him, if either is this near. */
  private hurtRynn(at: THREE.Vector3, reach: number, amount: number, cls: string): boolean {
    if (this.playerDistance(at) <= reach) {
      this.hooks.hurtPlayer(amount, cls);
      return true;
    }
    if (!this.hasPlayer && (this.hooks.riderDistance?.(at) ?? Infinity) <= reach) {
      this.hooks.hurtRider?.(amount);
      return true;
    }
    return false;
  }

  /** Fires one missile, arrow or bolt of lightning. `own`: by Rynn; `target`: what a seeking one flies to; `carried`: the speed of who shoots. */
  shoot(cls: string, at: THREE.Vector3, dir: THREE.Vector3, own: boolean, target: string | null = null, by: string | null = null, carried: THREE.Vector3 | null = null): void {
    const c = this.classes[cls];
    if (!c) return;
    const turn = new THREE.Quaternion().setFromUnitVectors(this._w.set(0, 0, -1), dir);
    if (c.rfl === LIGHTNING) {
      this.lightning(cls, c.fields ?? {}, at, dir, turn, own ? RYNNS_OWN : -1);
      return;
    }
    const s = this.solid(cls, c.rfl ?? MISSILE, c.fields ?? {}, at, new THREE.Vector3(), turn, own ? RYNNS_OWN : -1);
    if (!s) return;
    s.dir.copy(dir);
    if (carried) {
      // 0x100cb3f0: what of it lies along its way stays, the rest is lost over "Damping Time" (at once under 0.05 s).
      const along = carried.dot(dir), seconds = this.num(c.fields ?? {}, 'Damping Time (0 - 100 secs)');
      s.velocity.copy(dir).multiplyScalar(along);
      if (seconds > 0.05) {
        s.drift = { speed: carried.clone().addScaledVector(dir, -along), seconds };
        s.velocity.copy(carried);
      }
    }
    s.target = target;
    s.by = by;
    this.preload(cls);
  }

  /** Every arrow of Rynn's that is in the air. */
  forEachOwn(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void {
    for (const s of this.solids) if (s.mine) visit(s.root.position, s.velocity);
  }

  /** The model file of a class, if it has one. */
  modelOf(cls: string): string | null {
    return this.looks[cls]?.model ?? null;
  }

  /** A water droplet (0x100aab70): 10 to 18 wu, white, falling. */
  drop(at: THREE.Vector3): void {
    const s = this.blank(this.plain(), at);
    if (!s) return;
    s.width = s.height = (10 + Math.random() * 8) * WU;
    s.gravity = 9.81;
    this._hit.hit = false;
    this.collision.raycast(at, this._w.set(0, -1, 0), 40, this._hit);
    s.life = Math.sqrt((2 * (this._hit.hit ? this._hit.distance : 40)) / 9.81);
  }

  /** Loads the pictures and models of a class ahead of its first use. */
  prepare(cls: string): void {
    this.preload(cls);
  }

  /** Rynn's lightning crystal: a bolt between two points, without a hit of its own. */
  bolt(cls: string, from: THREE.Vector3, to: THREE.Vector3): void {
    const f = this.classes[cls]?.fields ?? {};
    const sheet = this.sheetOf(cls);
    if (!sheet) return;
    const width = this.num(f, 'Width (wu)') * WU;
    const length = from.distanceTo(to);
    const n = Math.max(1, Math.min(40, Math.round(length / Math.max(0.2, this.num(f, 'Segment Length (lu)', 0.5) * LU))));
    const swing = Math.min(length * 0.06, width * this.num(f, 'Jaggedness'));
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i += 1) {
      const p = from.clone().lerp(to, i / n);
      if (i > 0 && i < n) p.add(this._w.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(swing));
      points.push(p);
    }
    const every = this.num(f, 'Seconds Per Frame', 0.1);
    this.bolts.push({ sheet, points, width, age: 0, life: Math.max(1, this.num(f, 'Animation Frames', 1)) * every, frameEvery: every, color: new THREE.Color(String(f.Color ?? '#ffffff')) });
  }

  /** One small plain spark (the ice shield's particles). */
  spark(x: number, y: number, z: number, size: number, life: number, color: THREE.Color): void {
    const s = this.blank(this.plain(), this._v.set(x, y, z));
    if (!s) return;
    s.width = s.height = size;
    s.life = s.fade = life;
    s.r = s.r2 = color.r;
    s.g = s.g2 = color.g;
    s.b = s.b2 = color.b;
  }

  /** One stroke of a lightning class from a point (it stops at the first wall or at its greatest length). */
  shootBolt(cls: string, at: THREE.Vector3, direction: THREE.Vector3): void {
    this.preload(cls);
    this.lightning(cls, this.classes[cls]?.fields ?? {}, at, direction, this._q.identity());
  }

  /** A glowing picture of one class, standing or flying (the quickening's sparks and flares). */
  glint(cls: string, at: THREE.Vector3, size: number, life: number, color: THREE.Color, velocity: THREE.Vector3 | null): void {
    const s = this.blank(this.sheetOf(cls) ?? this.plain(), at);
    if (!s) return;
    s.width = s.height = size;
    s.life = life;
    if (velocity) {
      s.vx = velocity.x;
      s.vy = velocity.y;
      s.vz = velocity.z;
    }
    s.r = s.r2 = color.r;
    s.g = s.g2 = color.g;
    s.b = s.b2 = color.b;
  }

  /** How a spark class lays its picture along its way: field "UV Rotation" (44 of the original's 53 spark classes set it). */
  private sparkMode(cls: string): 3 | 4 {
    return this.num(this.classes[cls]?.fields ?? {}, 'UV Rotation') !== 0 ? 4 : 3;
  }

  /** One streak in the picture of a class, drawn along its way as the sparks are; it fades over the last third (SoulReturn). */
  streak(cls: string, at: THREE.Vector3, width: number, length: number, life: number, color: THREE.Color, velocity: THREE.Vector3): void {
    const speed = velocity.length();
    const s = speed > 1e-4 ? this.blank(this.sheetOf(cls) ?? this.plain(), at) : null;
    if (!s) return;
    s.mode = this.sparkMode(cls);
    s.ax = velocity.x / speed;
    s.ay = velocity.y / speed;
    s.az = velocity.z / speed;
    s.width = width;
    s.reach = length;
    s.headSpeed = s.tailSpeed = speed;
    s.life = life;
    s.fade = life / 3;
    s.r = s.r2 = color.r;
    s.g = s.g2 = color.g;
    s.b = s.b2 = color.b;
  }

  /** Distance from a point to Rynn's body. */
  private playerDistance(p: THREE.Vector3): number {
    if (!this.hasPlayer) return Infinity;
    const y = Math.max(this.player.y + RYNN_RADIUS, Math.min(this.player.y + RYNN_HEIGHT - RYNN_RADIUS, p.y));
    return Math.max(0, Math.hypot(p.x - this.player.x, p.y - y, p.z - this.player.z) - RYNN_RADIUS);
  }

  /**
   * A thing falls into pieces of its own shape (0x100a0470), each an object of the class `cls` that flies off at up to
   * 2000 wu/s along each axis of the world, as the original throws them.
   */
  shatter(source: THREE.Object3D, cls: string, least: number, most: number, ice = false): number {
    const c = this.classes[cls];
    if (!c) return 0;
    const pieces = breakApart(source, least, most, ice);
    for (const p of pieces) {
      this._v.set(Math.random(), Math.random(), -Math.random()).multiplyScalar(2000 * WU);
      this.solid(cls, c.rfl ?? PUSHABLE, c.fields ?? {}, p.center, this._v.clone(), new THREE.Quaternion(), -1, p.body);
    }
    return pieces.length;
  }

  private solid(cls: string, rfl: number, f: Fields, at: THREE.Vector3, velocity: THREE.Vector3, turn: THREE.Quaternion, owner: number, piece?: THREE.Object3D): Solid | null {
    if (this.solids.length >= MAX_SOLIDS) return null;
    const look = this.looks[cls];
    const root = new THREE.Group();
    const source = piece ?? (look?.model ? this.model(look.model) : null);
    if (source) {
      const body = source.clone();
      if (rfl === ARROW) body.rotation.y = -Math.PI / 2; // an arrow's model lies along x, its tip at -x
      root.add(body);
    }
    root.position.copy(at);
    root.quaternion.copy(turn);
    this.group.add(root);
    const box = source ? new THREE.Box3().setFromObject(source) : null;
    const radius = box ? Math.max(0.05, box.getSize(this._w).length() / 2 / Math.sqrt(3)) : 0.1;
    const missile = rfl === MISSILE || rfl === THROWN_AXE || rfl === ARROW || rfl === MAGMA || rfl === ICE_SHOT || rfl === LIGHTNING_BALL || rfl === BOUNCER || rfl === FOLLOWER;
    const boulder = rfl === PUSHABLE;
    const dir = velocity.clone();
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, -1).applyQuaternion(turn);
    dir.normalize();
    const axis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)][this.num(f, 'Rotation Axis') % 3];
    const made: Solid = {
      mine: owner === RYNNS_OWN, by: null, target: null, seek: missile && this.num(f, 'Seek Type...') !== 0 ? this.num(f, 'Seek Factor (0-2)', 1) : 0,
      root, cls, velocity: velocity.clone(), dir, axis,
      spin: missile ? this.num(f, 'Spin Speed (r/s)') * Math.PI * 2 : rfl === SMOKE ? THREE.MathUtils.degToRad(this.num(f, 'Rotation Speed (+/- degrees/s)')) : 0,
      accel: missile ? this.num(f, 'Acceleration') * LU : 0,
      accelLeft: missile ? this.num(f, 'Acceleration Period(s)') : 0,
      drift: null,
      top: missile ? this.num(f, 'Top Speed (lu/s)', 10) * LU : 1e9,
      gravity: this.gravity * (missile ? this.num(f, 'Gravity Factor (0-1)') : rfl === SPLATTER ? this.num(f, 'Gravity Coefficient (0-1)', 1) : boulder ? 1 : 0),
      age: 0,
      life: rfl === THROWN_AXE ? this.num(f, "Respawn time (into rynn's hand)", 6) : missile ? this.num(f, 'Life Time (sec)', 5) : boulder ? this.num(f, 'LifeTime (0=Forever)') || Infinity : rfl === SPLATTER ? this.num(f, 'Life Time', 1) : 2,
      ignore: missile ? this.num(f, 'Ignore Building & Ground Collisions (s)') : rfl === SMOKE ? Infinity : 0,
      damage: missile ? this.num(f, rfl === THROWN_AXE ? 'Damage Maximum' : 'Damage') : 0,
      damagePerSpeed: boulder && this.num(f, 'Damage Player', 1) ? this.num(f, 'Damage (per lu/s)') / LU : 0,
      bounce: boulder ? Math.min(0.6, this.num(f, 'Elasticity') * 0.25) : -1,
      radius,
      trails: this.classRefs(f['Special Effect']).filter((c) => this.classes[c]?.rfl === STREAM).map((c) => ({
        link: this.classRef(this.classes[c]?.fields?.['Stream Link']) ?? '', every: Math.max(0.05, this.num(this.classes[c]?.fields ?? {}, 'Spawn Length (lu)', 0.25) * LU), gone: 0 })),
      smoke: this.classRef(f['Smoke Object']),
      smokeEvery: Math.max(0.01, this.num(f, 'Smoke Period (sec)', 0.05)),
      smokeLeft: 0,
      smokeRadius: this.num(f, 'Smoke Radius (wu)') * WU,
      impact: this.classRefs(f['Spawned Explosions']),
      hits: missile || boulder,
      touched: false,
      owner,
      bounces: rfl === BOUNCER ? this.num(f, 'Max Bounces') : 0,
      carried: [], glow: null, leader: null, angle: 0, body: null,
      ball: box ? box.getSize(this._w).length() / 2 : 0.1, fire: null, scorch: 1,
      health: boulder && this.num(f, 'Health (-1 = immortal)', -1) > 0 ? this.num(f, 'Health (-1 = immortal)') : Infinity,
      glances: rfl === THROWN_AXE && this.num(f, 'Ricochet Or Roll') === 1,
    };
    // A piece: a pushable with a "LifeTime". Only a round one that hurts is a boulder and rolls. (Eight of a crossbow's nine parts hurt too: as
    // boulders its boards hovered and rolled off; owner's find, 25 Dec 2026.)
    if (boulder && box && (Number.isFinite(made.life) || made.damagePerSpeed === 0)) {
      const size = box.getSize(this._w);
      const round = Math.min(size.x, size.y, size.z) > 0.7 * Math.max(size.x, size.y, size.z);
      if (made.damagePerSpeed === 0 || !round) made.body = new PieceBody(root, made.velocity, box);
    }
    this.solids.push(made);
    if (missile) {
      if (rfl !== FOLLOWER) this.launchSound(f, at);
      this.carry(made, f, turn);
      this.wear(cls, root, () => this.solids.includes(made), () => true);
    }
    return made;
  }

  /** What a shot carries along: generators, sparks, its flare, and the smaller shots that fly beside it. */
  private carry(s: Solid, f: Fields, turn: THREE.Quaternion): void {
    const followers: Solid[] = [];
    for (const cls of this.classRefs(f['Special Effect'])) {
      const c = this.classes[cls];
      const own = c?.fields ?? {};
      if (c?.rfl === GENERATOR || c?.rfl === SPARKS || c?.rfl === FOUNTAIN) {
        const at = s.root.position;
        s.carried.push(this.makeEmitter({ id: s.owner, kind: 'effect', class: cls, position: [at.x, at.y, at.z] }, cls, c.rfl, own, at, turn.clone()));
      } else if (c?.rfl === FLARE) {
        s.glow = this.flare(cls, own, s.root.position);
      } else if (c?.rfl === FOLLOWER) {
        const beside = this.solid(cls, FOLLOWER, own, s.root.position, s.velocity, turn, s.owner);
        if (beside) followers.push(beside);
      }
    }
    followers.forEach((x, i) => {
      x.leader = s;
      x.angle = (i / followers.length) * Math.PI * 2;
      x.life = Math.max(x.life, s.life);
    });
  }

  /** The model's own copies of its materials (the originals are shared). */
  private ownMaterials(s: Solid): THREE.Material[] {
    if (!s.fading) {
      const own: THREE.Material[] = [];
      const copy = (m: THREE.Material): THREE.Material => {
        const c = m.clone();
        c.userData = {};
        own.push(c);
        return c;
      };
      s.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
      });
      s.fading = own;
    }
    return s.fading;
  }

  /** It turns see-through. */
  private fadePiece(s: Solid, alpha: number): void {
    for (const m of this.ownMaterials(s)) {
      m.transparent = true;
      m.opacity = alpha;
    }
  }

  /** Did this shot, boulder or piece meet her (or her on Arokh) on this step's way? Then it hurts her, once. */
  private strikeRynn(s: Solid, dt: number, step: number): boolean {
    if (!s.hits || s.mine || s.touched) return false;
    const reach = s.bounce >= 0 ? s.radius : Math.min(0.4, s.radius);
    const hp = Math.round(s.damagePerSpeed > 0 ? s.damagePerSpeed * s.velocity.length() : s.damage);
    // A fast bolt passes several metres in one step: look along the way it came.
    const looks = s.bounce >= 0 ? 1 : Math.min(8, Math.max(1, Math.ceil(step / 0.6)));
    for (let n = 0; n < looks; n += 1) {
      this._v.copy(s.root.position).addScaledVector(s.velocity, (-dt * n) / looks);
      const near = this.playerDistance(this._v) <= reach || (!this.hasPlayer && (this.hooks.riderDistance?.(this._v) ?? Infinity) <= reach);
      if (!near) continue;
      s.touched = true;
      if (hp >= 1) this.hurtRynn(this._v, reach, hp, s.cls);
      return true;
    }
    return false;
  }

  /** Shot arrows that stay where they hit, oldest first. */
  private stuck: Array<{ cls: string; root: THREE.Object3D; dir: THREE.Vector3 }> = [];
  private stuckLook = 0;

  private stick(cls: string, root: THREE.Object3D, dir: THREE.Vector3): void {
    this.stuck.push({ cls, root, dir: dir.clone() });
    if (this.stuck.length > MAX_STUCK) this.stuck.shift()!.root.removeFromParent();
  }

  /** The shot arrow she touches, taken out of the world; null when there is none. */
  takeStuck(feet: THREE.Vector3, radius: number, height: number): { cls: string; root: THREE.Object3D } | null {
    for (let i = 0; i < this.stuck.length; i += 1) {
      const p = this.stuck[i].root.position;
      if (Math.hypot(p.x - feet.x, p.z - feet.z) > radius || p.y < feet.y - 0.3 || p.y > feet.y + height) continue;
      const [s] = this.stuck.splice(i, 1);
      s.root.removeFromParent();
      return s;
    }
    return null;
  }

  private stepSolids(dt: number): void {
    this.stepPools(dt);
    this.stuckLook -= dt;
    if (this.stuckLook <= 0 && this.stuck.length > 0) {
      // What it stuck in is gone (a gate that opened, a broken crate): it does not hang in the air.
      this.stuckLook = 0.5;
      this.stuck = this.stuck.filter((s) => {
        this._hit.hit = false;
        this.collision.raycast(this._v.copy(s.root.position).addScaledVector(s.dir, -0.3), s.dir, 0.7, this._hit);
        if (!this._hit.hit) s.root.removeFromParent();
        return this._hit.hit;
      });
    }
    for (let i = this.solids.length - 1; i >= 0; i -= 1) {
      const s = this.solids[i];
      if (!s) continue;
      s.age += dt;
      if (s.leader) {
        // Beside its shot, spreading to "Max Spread" within "Spread Time"; when the shot has ended it flies on alone.
        if (this.solids.includes(s.leader)) {
          const own = this.classes[s.cls]?.fields ?? {};
          const r = Math.abs(this.num(own, 'Max Spread')) * WU * Math.min(1, s.age / Math.max(0.01, this.num(own, 'Spread Time', 1)));
          const l = s.leader;
          this._w.set(0, 1, 0).cross(l.dir).normalize();
          this._v.crossVectors(l.dir, this._w);
          this._v.multiplyScalar(Math.sin(s.angle) * r).addScaledVector(this._w, Math.cos(s.angle) * r).add(l.root.position);
          s.velocity.copy(this._v).sub(s.root.position).divideScalar(Math.max(1e-4, dt));
          if (s.velocity.length() > 200) s.velocity.setLength(200);
          s.dir.copy(l.dir);
        } else {
          s.velocity.copy(s.leader.velocity);
          s.leader = null;
        }
        s.accelLeft = 0;
      }
      if (s.accelLeft > 1e-6) {
        // The nearer to its top speed, the weaker it is pushed (0x100cc8a0); most never quite get there.
        s.accelLeft -= dt;
        s.velocity.addScaledVector(s.dir, s.accel * dt * (s.velocity.dot(s.dir) < 0 ? 1 : Math.max(0, 1 - s.velocity.length() / s.top)));
        if (s.velocity.length() > s.top) s.velocity.setLength(s.top);
      }
      if (s.drift && s.age - dt < s.drift.seconds) s.velocity.addScaledVector(s.drift.speed, -Math.min(dt, s.drift.seconds - s.age + dt) / s.drift.seconds);
      if (s.target && s.seek > 0 && this.hooks.targetPlace?.(s.target, this._v)) {
        // A seeking arrow bends towards what it was aimed at.
        const speed = s.velocity.length();
        this._v.sub(s.root.position).normalize();
        s.dir.lerp(this._v, Math.min(1, s.seek * 6 * dt)).normalize();
        s.velocity.copy(s.dir).multiplyScalar(speed);
        s.root.quaternion.setFromUnitVectors(this._w.set(0, 0, -1), s.dir);
      }
      if (s.fire || s.scorch < 1) this.stepFire(s, dt);
      if (s.body) {
        s.body.step(dt, s.gravity, this.collision);
        if (s.life - s.age < PIECE_FADE_S) this.fadePiece(s, Math.max(0, (s.life - s.age) / PIECE_FADE_S));
        if (!s.body.resting) this.strikeRynn(s, dt, s.velocity.length() * dt);
        if (s.age < s.life) continue;
      }
      s.velocity.y -= s.gravity * dt;
      let end = s.age >= s.life;
      if (s.bounce >= 0 && s.life - s.age < PIECE_FADE_S) this.fadePiece(s, Math.max(0, (s.life - s.age) / PIECE_FADE_S));
      let struck = false, stays = false;
      const step = s.velocity.length() * dt;
      if (step > 1e-6) {
        this._d.copy(s.velocity).normalize();
        const lead = s.bounce >= 0 ? s.radius : 0;
        this._hit.hit = false;
        if (s.age > s.ignore) this.collision.raycast(s.root.position, this._d, step + lead, this._hit);
        const free = this._hit.hit ? this._hit.distance : step;
        let met: string | null = null;
        if (s.mine && s.hits && this.hooks.targetAt) {
          for (let d = 0; d <= free && !met; d += 0.2) met = this.hooks.targetAt(this._v.copy(s.root.position).addScaledVector(this._d, d));
        } else if (!s.mine && s.hits && s.damage > 0 && this.hooks.thingAt) {
          for (let d = 0; d <= free && !met; d += 0.2) {
            this._v.copy(s.root.position).addScaledVector(this._d, d);
            met = (s.by !== null && this.hooks.meets?.(this._v, s.by)) || this.hooks.thingAt(this._v, s.radius);
          }
        }
        if (met) {
          s.root.position.copy(this._v);
          s.touched = struck = true;
          this.hooks.hurtTarget?.(met, s.damage, s.cls, this._d, s.by ?? undefined);
        } else if (this._hit.hit) {
          s.root.position.addScaledVector(this._d, Math.max(0, this._hit.distance - lead));
          if (s.bounce >= 0) {
            const into = s.velocity.dot(this._hit.normal);
            if (into < 0) s.velocity.addScaledVector(this._hit.normal, -into * (1 + (into < -2 ? s.bounce : 0)));
            s.root.position.addScaledVector(this._hit.normal, 0.01);
          } else if (s.glances) {
            // 0x100dabd0: off a wall it flies on level, off a floor or ceiling at half the slant; it no longer spins and nothing pushes it.
            const n = this._hit.normal, up = Math.abs(n.y), speed = s.velocity.length();
            s.velocity.reflect(n);
            s.velocity.y *= up < 0.71 ? 0 : up * 0.5;
            if (s.velocity.lengthSq() < 1e-6) s.velocity.copy(n);
            s.velocity.setLength(speed);
            s.dir.copy(s.velocity).normalize();
            s.root.position.addScaledVector(n, 200 * WU);
            s.root.quaternion.setFromUnitVectors(this._w.set(0, 0, -1), s.dir);
            s.accelLeft = s.spin = 0;
            this.playFrom(this.sounds(this.classes[s.cls]?.fields?.['Bounce/Ricochet Sound'])[0], s.root.position);
          } else if (s.bounces > 0) {
            s.bounces -= 1;
            s.velocity.reflect(this._hit.normal);
            s.dir.copy(s.velocity).normalize();
            s.root.position.addScaledVector(this._hit.normal, 0.02);
            const list = this.sounds(this.classes[s.cls]?.fields?.['Bounce Sound (random)']);
            this.playFrom(list[Math.floor(Math.random() * list.length)], s.root.position);
          } else {
            struck = true;
            // "Collision Type" 0 (plain and burning arrows): the shot stays where it hit, and she can take it back (0x100acd10, 0x100b2030).
            const own0 = this.classes[s.cls];
            stays = s.mine && own0?.rfl === ARROW && this.num(own0.fields ?? {}, 'Collision Type') === 0;
            const stain = this.classRef(this.classes[s.cls]?.fields?.['Pool Object']);
            const own = stain ? this.classes[stain] : null;
            if (stain && own) this.pool(stain, own.fields ?? {}, this._hit.point.clone(), this._hit.normal.clone());
            const splash = this.classRef(this.classes[s.cls]?.fields?.['Splash Generator']); // 0x100d8e30: together with the stain
            if (splash) this.spawn(splash, this._hit.point.clone().add(this._w.set(0, 100 * WU, 0)), new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle(this._w.set(1, 0, 0), Math.PI / 2), s.owner);
          }
        } else {
          s.root.position.addScaledVector(this._d, step);
        }
      }
      for (const e of s.carried) {
        e.position.copy(s.root.position);
        this.stepEmitter(e, dt);
      }
      if (s.glow) {
        s.glow.x = s.root.position.x;
        s.glow.y = s.root.position.y;
        s.glow.z = s.root.position.z;
      }
      for (const t of s.trails) {
        t.gone += step;
        for (let n = 0; t.gone >= t.every && n < 6; n += 1) {
          t.gone -= t.every;
          this._v.copy(s.root.position).addScaledVector(this._d, -t.gone);
          this.streamLink(t.link, this._v);
        }
      }
      if (s.bounce >= 0 && s.radius > 0) {
        // A boulder rolls the way it goes.
        this._w.set(s.velocity.z, 0, -s.velocity.x);
        const flat = this._w.length();
        if (flat > 0.05) s.root.quaternion.premultiply(this._q.setFromAxisAngle(this._w.divideScalar(flat), (flat * dt) / s.radius));
      } else if (s.spin) {
        s.root.quaternion.multiply(this._q.setFromAxisAngle(s.axis, s.spin * dt));
      }
      if (s.smoke) {
        s.smokeLeft -= dt;
        if (s.smokeLeft <= 0) {
          s.smokeLeft = s.smokeEvery;
          this._v.copy(s.root.position);
          this._v.x += (Math.random() * 2 - 1) * s.smokeRadius;
          this._v.y += (Math.random() * 2 - 1) * s.smokeRadius;
          this._v.z += (Math.random() * 2 - 1) * s.smokeRadius;
          this.spawn(s.smoke, this._v, this._w.set(0, 0, 0), s.root.quaternion, s.owner, 1);
        }
      }
      if (this.strikeRynn(s, dt, step) && s.bounce < 0) struck = true;
      if (struck) this.playFrom(this.sounds(this.classes[s.cls]?.fields?.['Impact Sound'])[0], s.root.position);
      end ||= struck;
      if (end) {
        const at = this.solids.indexOf(s);
        if (at >= 0) this.solids.splice(at, 1);
        if (stays) this.stick(s.cls, s.root, this._d);
        else s.root.removeFromParent();
        for (const m of s.fading ?? []) m.dispose();
        for (const e of s.carried) this.endEmitter(e);
        if (s.glow) s.glow.life = 0;
        this.cause = s.by;
        for (const cls of s.impact) this.spawn(cls, s.root.position, this._w.set(0, 0, 0), s.root.quaternion, s.owner, 1);
        this.cause = null;
      }
    }
  }

  /** One link of a Smoke Stream (classes 0x6B, 0x6A): it stays where it was dropped, grows, and fades after its time. */
  private streamLink(cls: string, at: THREE.Vector3): void {
    const look = this.looks[cls];
    const f = this.classes[cls]?.fields ?? {};
    const sheet = this.sheetOf(cls);
    const s = sheet && this.blank(sheet, at);
    if (!s) return;
    s.width = look?.width ?? 1;
    s.height = look?.height ?? 1;
    s.scale = this.num(f, 'Starting Scale', 1);
    s.limit = this.num(f, 'Scale Limit', 1);
    s.grow = this.num(f, 'Scaling Factor');
    s.state = 4;
    s.fade = this.num(f, 'Fade Time');
    s.life = this.num(f, 'Life Time (sec)', 0.2) + s.fade;
    s.turn = Math.random() * Math.PI * 2;
  }

  /** Lens Flare (class 0x87): its centre picture; "Sizes" in land units, one per picture. */
  private flare(cls: string, f: Fields, at: THREE.Vector3): Sprite | null {
    const pictures = this.looks[cls]?.pictures ?? [];
    const centre = Math.min(this.num(f, 'Center Texture'), pictures.length - 1);
    const sheet = pictures[centre] ? this.ready.get(`${pictures[centre].sheet}+`) : null;
    const s = sheet && this.blank(sheet, at);
    if (!s) return null;
    const sizes = Array.isArray(f.Sizes) ? (f.Sizes as number[]) : [1];
    s.width = s.height = (sizes[centre] ?? sizes[0] ?? 1) * LU;
    s.life = this.num(f, 'Life Time (0 = imortal) (s)') || 1;
    s.fade = this.num(f, 'Fade over life time?') ? s.life : 0;
    s.grow = this.num(f, 'Grow Speed (X/Sec)');
    s.limit = this.num(f, 'Max Grow Size', 1);
    s.state = s.grow > 0 ? 4 : 0;
    return s;
  }

  /** Lightning (class 0x3A): a jagged bolt along the generator's axis up to the first wall or its greatest length. */
  private lightning(cls: string, f: Fields, at: THREE.Vector3, velocity: THREE.Vector3, turn: THREE.Quaternion, owner = -1): void {
    if (owner === RYNNS_OWN && this.hooks.strike) {
      const way = velocity.lengthSq() > 1e-6 ? velocity.clone().normalize() : new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
      const struck = this.hooks.strike(at, way, cls);
      if (struck.length) {
        this.launchSound(f, at);
        for (const p of struck) {
          this.bolt(cls, at, p);
          for (const next of this.classRefs(f['Strike Explosion'])) this.spawn(next, p, new THREE.Vector3(), turn, owner, 1);
        }
        return;
      }
    }
    const sheet = this.sheetOf(cls);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
    if (velocity.lengthSq() > 1e-6) dir.copy(velocity).normalize();
    const max = this.num(f, 'Max Length (lu)', 10) * LU;
    this.collision.raycast(at, dir, max, this._hit);
    const length = this._hit.hit ? this._hit.distance : max;
    const width = this.num(f, 'Width (wu)') * WU;
    const n = Math.max(1, Math.min(40, Math.round(length / Math.max(0.2, this.num(f, 'Segment Length (lu)', 0.5) * LU))));
    const swing = width * this.num(f, 'Jaggedness');
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i += 1) {
      const p = at.clone().addScaledVector(dir, (length * i) / n);
      if (i > 0 && i < n) p.add(this._w.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(swing));
      points.push(p);
    }
    const every = this.num(f, 'Seconds Per Frame', 0.1);
    if (sheet && this.bolts.length < 60) {
      this.bolts.push({ sheet, points, width, age: 0, life: Math.max(1, this.num(f, 'Animation Frames', 1)) * every, frameEvery: every,
        color: new THREE.Color(String(f.Color ?? '#ffffff')) });
    }
    this.launchSound(f, at);
    if (owner !== RYNNS_OWN) for (const p of points) {
      if (this.hurtRynn(p, Math.max(width, length / n / 2), this.num(f, 'Damage'), cls)) break;
    }
    if (this._hit.hit) for (const next of this.classRefs(f['Strike Explosion'])) this.spawn(next, points[n], new THREE.Vector3(), turn, -1, 1);
  }

  /** Particle Fountain, 0x100a2f40. */
  private stepFountain(e: Emitter, dt: number, far: boolean): void {
    const f = e.fields;
    const loop = this.sounds(f['Looped Sound'])[0];
    if (loop) {
      const close = e.position.distanceToSquared(this.eye) < 28 * 28;
      if (close && !e.stopSound) e.stopSound = this.hooks.loopSound(loop, e.position);
      else if (!close && e.stopSound) {
        e.stopSound();
        e.stopSound = null;
      }
    }
    const spin = this.num(f, 'Rotational Speed (r/s)');
    if (spin) e.quaternion.multiply(this._q.setFromAxisAngle(this._w.set(0, 1, 0), spin * dt * Math.PI * 2));
    if (far) return;
    e.owed += this.num(f, 'Particles Per Second') * this.density * dt;
    const speed = this.num(f, 'Release Velocity (lu/s)') * LU;
    const arc = THREE.MathUtils.degToRad(this.num(f, 'Release Angle Range (0 - 360)', 360));
    this._c.set(String(f.Color ?? '#ffffff'));
    for (; e.owed >= 1; e.owed -= 1) {
      const sheet = this.sheetOf(e.cls);
      const s = sheet && this.blank(sheet, e.position);
      if (!s) continue;
      const angle = Math.random() * arc;
      const out = this._v.set(Math.cos(angle), 0, Math.sin(angle)).applyQuaternion(e.quaternion);
      const spread = Math.random() * this.num(f, 'Spread Factor') * speed;
      const up = this._d.set(0, 1, 0).applyQuaternion(e.quaternion).multiplyScalar((Math.random() + 1) * 0.5 * speed);
      s.vx = up.x + out.x * spread;
      s.vy = up.y + out.y * spread;
      s.vz = up.z + out.z * spread;
      const min = this.num(f, 'Minimum Radius (lu)') * LU;
      const r = min + Math.random() * (this.num(f, 'Max Radius (lu)') * LU - min);
      s.x += out.x * r;
      s.y += out.y * r;
      s.z += out.z * r;
      const lo = this.num(f, 'Min Particle Size (wu)') * WU;
      s.width = s.height = lo + Math.random() * (this.num(f, 'Max Particle Size (wu)') * WU - lo);
      s.life = this.num(f, 'Particle Life Time', 1);
      s.fade = s.life;
      s.gravity = this.num(f, 'Affected by Gravity?') ? this.gravity : 0;
      s.r = s.r2 = this._c.r;
      s.g = s.g2 = this._c.g;
      s.b = s.b2 = this._c.b;
    }
  }

  /**
   * Graviting Particle Spawner, 0x1009d250 / 0x1009d6e0: particles spread in a cone for a moment, then most fly to the
   * nearest object the spawner links to (one in five to any of them) and go out there. Colour runs from first to final.
   */
  private stepGravity(e: Emitter, dt: number, far: boolean): void {
    const f = e.fields;
    const burst = this.num(f, 'Burst Time');
    const pause = this.num(f, 'Time between bursts');
    e.turn += dt;
    if (far || (burst > 0 && e.turn % (burst + pause) > burst)) return;
    const goals = (e.node.links ?? []).map((id) => this.places.get(id)).filter((p): p is THREE.Vector3 => p !== undefined);
    const sheet = this.sheetOf(e.cls) ?? this.plain();
    const cone = THREE.MathUtils.degToRad(this.num(f, 'Release Angle Range (-360 to 360)')) / 2;
    const speed = this.num(f, 'Initial Particle Velocity (lu/s)') * LU;
    const size = this.num(f, 'Particle Size (wu)', 60) * WU;
    const first = this._c.set(String(f['Initial Color'] ?? '#ffffff')).clone();
    const last = this._c.set(String(f['Final Color'] ?? '#ffffff'));
    e.owed += this.num(f, 'Particles Per Second') * this.density * dt;
    for (; e.owed >= 1; e.owed -= 1) {
      const s = this.blank(sheet, e.position);
      if (!s) continue;
      const tilt = Math.random() * cone;
      const round = Math.random() * Math.PI * 2;
      s.vx = (Math.cos(round) * Math.cos(tilt) * speed) / 12;
      s.vy = (Math.sin(tilt) * speed) / 12;
      s.vz = (-Math.sin(round) * Math.cos(tilt) * speed) / 12;
      s.width = s.height = size;
      s.pull = this.num(f, 'Initial Spread Time');
      s.pullSpeed = speed;
      if (goals.length) {
        const near = goals.reduce((a, b) => (a.distanceToSquared(e.position) <= b.distanceToSquared(e.position) ? a : b));
        s.goal = Math.random() <= 0.8 ? near : goals[Math.floor(Math.random() * goals.length)];
      }
      s.life = s.pull + (s.goal ? (s.goal.distanceTo(e.position) / Math.max(0.05, speed)) * 3 : 2);
      s.r = first.r; s.g = first.g; s.b = first.b;
      s.r2 = last.r; s.g2 = last.g; s.b2 = last.b;
    }
  }

  /** Shrapnel Generator (sparks and flares), 0x100a7e30: streaks that grow out of the middle and then let go. */
  private stepSparks(e: Emitter, dt: number, far: boolean): void {
    if (far) return;
    const f = e.fields;
    e.owed += this.num(f, 'Number (chunks / second)') * this.density * dt;
    const min = this.num(f, 'Minimum Cone of release (degrees)') / 2;
    const max = this.num(f, 'Maximum Cone of release (degrees)') / 2;
    const base = this.num(f, 'Release Base Radius (wu)') * WU;
    const first = this._c.set(String(f['Initial Color'] ?? '#ffffff')).clone();
    const last = this._c.set(String(f['Final Color'] ?? '#ffffff'));
    const mode = this.sparkMode(e.cls);
    for (; e.owed >= 1; e.owed -= 1) {
      const sheet = this.sheetOf(e.cls);
      const s = sheet && this.blank(sheet, e.position);
      if (!s) continue;
      const tilt = THREE.MathUtils.degToRad(min + Math.random() * (max - min));
      const round = Math.random() * Math.PI * 2;
      const dir = this._v.set(Math.sin(tilt) * Math.cos(round), Math.cos(tilt), Math.sin(tilt) * Math.sin(round)).applyQuaternion(e.quaternion);
      s.mode = mode;
      s.ax = dir.x;
      s.ay = dir.y;
      s.az = dir.z;
      s.x += dir.x * base;
      s.y += dir.y * base;
      s.z += dir.z * base;
      s.width = this.num(f, 'Thickness (wu)') * WU;
      s.headSpeed = this.num(f, 'Shrapnel Expansion speed (wu/s)') * WU;
      s.reach = this.num(f, 'Length of shrapnel before detaching (wu)') * WU;
      s.tailSpeed = this.num(f, 'Detached-end travel speed (wu/s)') * WU;
      s.life = this.num(f, 'Total Life Time (s)', 1);
      s.fade = this.num(f, 'Fade Time (s)');
      s.r = first.r; s.g = first.g; s.b = first.b;
      s.r2 = last.r; s.g2 = last.g; s.b2 = last.b;
    }
  }

  /**
   * "Ice Effect" (class 0x53, 0x100bee80, 0x100bf950, 0x100bf1b0): particles come off the surface of the linked object, more
   * while it moves, and sink straight down; on the ground they lie for a while before they melt.
   */
  private stepTrail(e: Emitter, dt: number, far: boolean): void {
    const link = e.node.links?.[0];
    if (link === undefined) return;
    const object = this.hooks.objectOf?.(link) ?? null;
    const place = this.places.get(link) ?? e.position;
    const at = object ? object.getWorldPosition(this._d) : this._d.copy(place);
    // The original's own measure: way per picture times seconds per picture (30 pictures a second taken here).
    const speed = e.next > 0 ? at.distanceTo(e.position) / dt / WU / 900 : 0; // `next` marks that a last place is known
    e.next = 1;
    e.position.copy(at);
    if (far) return;
    const f = e.fields;
    const still = speed < this.num(f, 'Standing-still threshhold (wu/s)');
    e.owed += still
      ? (Math.random() + 0.5) * dt * this.num(f, 'Particles released in standstill (/sec)')
      : (Math.random() * 0.37 + 0.8) * dt * this.num(f, 'Ratio-Particles released while moving (wu/s * X)') * speed;
    e.owed = Math.min(e.owed, Math.max(1, this.num(f, 'Max Particles per sec') * dt) + 1);
    const colour = this._c.set(String(f.Color ?? '#ffffff'));
    for (; e.owed >= 1; e.owed -= 1) {
      const from = (object && this.surfacePoint(object)) ?? this._v.copy(at);
      const sheet = this.sheetOf(e.cls) ?? this.plain();
      const s = this.blank(sheet, from);
      if (!s) return;
      const deviation = this.num(f, 'Speed Deviation (+/-)');
      s.vy = (this.num(f, 'Particle Speed (wu/s)') + (Math.random() * 2 - 1) * deviation) * WU;
      s.width = s.height = this.num(f, 'Particle Size') * WU;
      s.life = 25; // 0x100bf1b0: 25 s, unless it meets the ground
      s.r = s.r2 = colour.r;
      s.g = s.g2 = colour.g;
      s.b = s.b2 = colour.b;
      if (s.vy < 0) {
        this.collision.raycast(from, this._w.set(0, -1, 0), 200, this._hit);
        if (this._hit.hit) {
          s.floor = this._hit.point.y + 5 * WU;
          s.melt = Math.max(0.01, this.num(f, 'Time before melting (on ground) (s)') + Math.random() * 2 - 1);
        }
      }
    }
  }

  /** A random point on a random triangle of an object, in the world. */
  private surfacePoint(object: THREE.Object3D): THREE.Vector3 | null {
    const meshes: THREE.Mesh[] = [];
    object.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    if (!meshes.length) return null;
    const mesh = meshes[Math.floor(Math.random() * meshes.length)];
    const index = mesh.geometry.index;
    const n = Math.floor((index?.count ?? mesh.geometry.attributes.position.count) / 3);
    if (!n) return null;
    const t = Math.floor(Math.random() * n) * 3;
    let u = Math.random();
    let v = Math.random();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const at = this._v.set(0, 0, 0);
    [1 - u - v, u, v].forEach((share, k) => at.addScaledVector(mesh.getVertexPosition(index ? index.getX(t + k) : t + k, this._w), share));
    return at.applyMatrix4(mesh.matrixWorld);
  }

  /** Poison Gas (class 0x45): clouds that rise and grow; whoever stands in them loses health every second. */
  private stepGas(e: Emitter, dt: number): void {
    const f = e.fields;
    const loop = this.sounds(f['Looped Sound'])[0];
    if (loop && !e.stopSound) e.stopSound = this.hooks.loopSound(loop, e.position);
    const reach = this.num(f, 'Max Particle Size') * WU;
    e.owed += this.num(f, 'Spawn Rate (particles/sec)') * dt;
    for (; e.owed >= 1; e.owed -= 1) {
      const sheet = this.sheetOf(e.cls);
      const s = sheet && this.blank(sheet, e.position);
      if (!s) continue;
      const lo = this.num(f, 'Min Particle Size') * WU;
      s.width = s.height = reach;
      s.scale = lo / Math.max(0.01, reach);
      s.life = this.num(f, 'Particle Life Time', 1);
      s.grow = (1 - s.scale) / s.life;
      s.limit = 1;
      s.state = 4;
      s.fade = s.life;
      s.vy = this.num(f, 'Upward Velocity') * WU;
      s.turn = Math.random() * Math.PI * 2;
    }
    if (e.node.id !== RYNNS_OWN && this.playerDistance(e.position) <= reach) {
      e.turn += this.num(f, 'Damage / sec') * dt;
      if (e.turn >= 1) {
        this.hooks.hurtPlayer(Math.floor(e.turn), e.cls);
        e.turn -= Math.floor(e.turn);
      }
    }
  }

  private stepSprites(dt: number): void {
    let kept = 0;
    for (let i = 0; i < this.sprites.length; i += 1) {
      const s = this.sprites[i];
      s.px = s.x;
      s.py = s.y;
      s.pz = s.z;
      s.age += dt;
      let alive = s.age < s.life;
      if (s.state === 4) {
        s.scale += s.grow * dt;
        if (s.scale >= s.limit) {
          if (s.after === 3) alive = false;
          s.state = s.after;
        }
      } else if (s.state === 1) {
        s.scale -= s.shrink * dt;
        if (s.scale <= 0.1) alive = false;
      } else if (s.state === 2) {
        s.alpha -= s.shrink * dt;
        if (s.alpha <= 0.05) alive = false;
      }
      if (alive && s.goal && s.age > s.pull) {
        // 0x1009d6e0: towards the goal at 0.36 to 0.5 of the speed times the time since the spread ended.
        const dx = s.goal.x - s.x, dy = s.goal.y - s.y, dz = s.goal.z - s.z;
        const d = Math.hypot(dx, dy, dz);
        const step = (0.363 + Math.random() * 0.134) * s.pullSpeed * dt * s.age;
        if (d <= Math.max(0.1, step)) alive = false;
        else {
          s.x += (dx / d) * step;
          s.y += (dy / d) * step;
          s.z += (dz / d) * step;
        }
      }
      if (!alive) continue;
      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.floor !== undefined && s.vy < 0 && s.y < s.floor) {
        s.y = s.floor;
        s.vy = 0;
        s.age = 0;
        s.life = s.melt ?? 0.01;
      }
      if (s.spin && s.age > s.spinDelay) {
        const t = s.age - s.spinDelay;
        s.turn = s.spinUp > 0 && t < s.spinUp ? (s.spin / s.spinUp) * t * t * 0.5 : s.turn + s.spin * dt;
      }
      if (s.mode === 1 || s.mode > 2) {
        s.head += s.headSpeed * dt;
        if (s.head - s.tail >= s.reach && s.reach > 0) {
          // Let go: the far end keeps its speed, the near end follows at its own.
          s.tail = Math.max(s.tail, s.tailSpeed > 0 ? s.tail + s.tailSpeed * dt : s.head - s.reach);
        }
      }
      this.sprites[kept] = s;
      kept += 1;
    }
    this.sprites.length = kept;
  }

  // --- weather --------------------------------------------------------------------------------------------------------

  private addWeather(node: EffectNode): void {
    const fields = { ...(this.classes[node.class]?.fields ?? {}), ...(node.fields ?? {}) };
    const n = Math.max(0, this.num(fields, 'Number of particles'));
    const drops = new Float32Array(n * 4);
    for (let i = 0; i < n; i += 1) {
      drops[i * 4] = Math.random();
      drops[i * 4 + 1] = Math.random();
      drops[i * 4 + 2] = Math.random();
      drops[i * 4 + 3] = Math.random() * 2 - 1;
    }
    this.weather.set(node.id, { node, fields, on: false, amount: 0, drops, sheet: null, stopSound: null });
    this.preload(node.class);
  }

  private startWeather(w: Weather): void {
    w.on = true;
    w.amount = 1;
    const loop = this.sounds(w.fields['Looped Ambient Sound'])[0];
    if (loop && !w.stopSound) w.stopSound = this.hooks.loopSound(loop, null);
  }

  private stepWeather(w: Weather, dt: number): void {
    if (!w.on && w.amount > 0) {
      const fade = this.num(w.fields, 'Fade-Out Time (s)');
      w.amount = fade > 0 ? Math.max(0, w.amount - dt / fade) : 0;
      if (w.amount === 0) {
        w.stopSound?.();
        w.stopSound = null;
      }
    }
    if (w.amount <= 0) return;
    const r = this.num(w.fields, 'Radius of sphere (wu)', 3000) * WU;
    const fall = (this.num(w.fields, 'Vertical Speed (wu/s)', -3000) * WU * dt) / (2 * r);
    // 0x10093c30: "Horizontal Force" of that speed goes sideways too, along x and z alike; each drop flies at 0.7 to 1.3 times it.
    const aside = fall * this.num(w.fields, 'Horizontal Force (0-1)');
    for (let i = 0; i < w.drops.length; i += 4) {
      const own = 0.7 + 0.6 * ((i * 0.1545085) % 1);
      w.drops[i] += aside * own;
      w.drops[i + 1] += fall * own;
      w.drops[i + 2] += aside * own;
      for (let k = i; k < i + 3; k += 1) w.drops[k] -= Math.floor(w.drops[k]);
    }
  }

  private drawWeather(w: Weather): void {
    if (w.amount <= 0) return;
    w.sheet ??= this.sheetOf(w.node.class) ?? this.plain();
    const f = w.fields;
    const r = this.num(f, 'Radius of sphere (wu)', 3000) * WU;
    const edge = Math.max(0.01, this.num(f, 'Fade-out distance (wu)') * WU);
    const rain = this.num(f, 'Rain-style Particles') !== 0;
    const size = this.num(f, 'Particle Size (wu)', 30) * WU;
    const dev = this.num(f, 'Deviation in Size (+/-)') * WU;
    const wrap = (v: number, c: number): number => {
      // The drops stand still in the world sideways while the sphere moves with the camera.
      const span = 2 * r;
      const p = v * span - c;
      return p - Math.floor(p / span) * span - r;
    };
    const n = Math.floor((w.drops.length / 4) * this.density);
    for (let i = 0; i < n; i += 1) {
      const x = wrap(w.drops[i * 4], this.eye.x);
      const y = wrap(w.drops[i * 4 + 1], this.eye.y);
      const z = wrap(w.drops[i * 4 + 2], this.eye.z);
      const d = Math.hypot(x, y, z);
      if (d > r) continue;
      const a = Math.min(1, (r - d) / edge) * w.amount;
      const s = Math.max(0.002, size + w.drops[i * 4 + 3] * dev);
      if (!this.openSky.at(this.eye.x + x, this.eye.z + z, this.eye.y)) continue;
      const at = this._v.set(this.eye.x + x, this.eye.y + y, this.eye.z + z);
      if (rain) w.sheet.batch.add(at.x, at.y, at.z, s * 0.25, s, 0, 0, 1, 1, 1, a, 1, 0, -s * 6, 0);
      else w.sheet.batch.add(at.x, at.y, at.z, s, s, 0, 0, 1, 1, 1, a);
    }

  }

  private plainSheet: Sheet | null = null;

  /** Snow has no flat picture of its own (its class shows a small model): a soft white dot. */
  private plain(): Sheet {
    if (!this.plainSheet) {
      const px = new Uint8Array(16 * 16 * 4);
      for (let i = 0; i < 256; i += 1) {
        const d = Math.hypot((i % 16) - 7.5, Math.floor(i / 16) - 7.5) / 7.5;
        px.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d))], i * 4);
      }
      const t = new THREE.DataTexture(px, 16, 16);
      t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      this.plainSheet = { batch: new SpriteBatch(t, 1, false, BATCH_CAPACITY), frames: 1, fps: 1 };
      this.group.add(this.plainSheet.batch.mesh);
      this.ready.set('plain', this.plainSheet);
    }
    return this.plainSheet;
  }

  // --- tornado and rings ----------------------------------------------------------------------------------------------

  private stepTornado(t: Tornado, dt: number): boolean {
    const f = t.fields;
    t.age += dt;
    const life = this.num(f, 'Effect Timer');
    if (life > 0 && t.age > life) {
      t.stopSound();
      return false;
    }
    if (this.hasPlayer) {
      this._d.copy(this.player).sub(t.position).setY(0);
      const d = this._d.length();
      if (d > 0.1) t.velocity.addScaledVector(this._d.divideScalar(d), this.num(f, 'Thrust (wu/s^2)') * WU * dt);
      const top = this.num(f, 'Max Speed (wu/s)') * WU;
      if (t.velocity.length() > top) t.velocity.setLength(top);
      t.hurtLeft -= dt;
      if (d < this.num(f, 'Top Radius') * WU && Math.abs(this.player.y - t.position.y) < this.num(f, 'Height') * WU && t.hurtLeft <= 0) {
        t.hurtLeft = 0.25;
        this.hooks.hurtPlayer(Math.round(this.num(f, 'Damage per second') * 0.25), 'tornado');
      }
    }
    const step = t.velocity.length() * dt;
    if (step > 1e-6) {
      this._d.copy(t.velocity).normalize();
      this._v.copy(t.position).setY(t.position.y + this.num(f, 'Minimum wall height (wu)') * WU);
      this.collision.raycast(this._v, this._d, step + this.num(f, 'Top Radius') * WU * 0.5, this._hit);
      if (this._hit.hit) t.velocity.reflect(this._w.copy(this._hit.normal).setY(0).normalize());
      else t.position.addScaledVector(this._d, step);
    }
    return true;
  }

  private drawTornado(t: Tornado): void {
    const f = t.fields;
    const sheet = t.sheet ?? this.plain();
    const h = this.num(f, 'Height') * WU;
    const lo = this.num(f, 'Bottom Radius') * WU;
    const hi = this.num(f, 'Top Radius') * WU;
    const size = this.num(f, 'Particle Size') * WU;
    const climb = (this.num(f, 'Vertical Particle Speed (wu/s)') * WU) / Math.max(0.1, h);
    for (let i = 0; i < t.seeds.length; i += 1) {
      const u = (t.seeds[i] + t.age * climb) % 1;
      const a = (i * 2.399 + t.age * this.num(f, 'Rotation Speed (revs/sec)') * Math.PI * 2) % (Math.PI * 2);
      const r = lo + (hi - lo) * u;
      sheet.batch.add(t.position.x + Math.cos(a) * r, t.position.y + u * h, t.position.z + Math.sin(a) * r, size, size, 0, 0, 1, 1, 1, 0.8);
    }
  }

  private stepRing(r: Ring, dt: number): boolean {
    r.age += dt;
    const reach = r.age * r.speed;
    if (r.mine) {
      this.hooks.hurtBetween?.(r.position, reach - r.size, reach + r.size * 0.5, r.size + 1, r.damage, r.cls, r.struck);
      return r.age < r.life;
    }
    if (!r.hit && this.hasPlayer && Math.abs(this.player.y - r.position.y) < r.size + 1) {
      const d = Math.hypot(this.player.x - r.position.x, this.player.z - r.position.z);
      if (Math.abs(d - reach) < r.size * 0.5 + RYNN_RADIUS) {
        r.hit = true;
        this.hooks.hurtPlayer(r.damage, 'ring');
      }
    }
    return r.age < r.life;
  }

  private drawRing(r: Ring): void {
    const sheet = r.sheet ?? this.plain();
    const reach = r.age * r.speed;
    const n = Math.max(12, Math.min(96, Math.round((reach * Math.PI * 2) / Math.max(0.2, r.size))));
    const a = Math.max(0, 1 - r.age / r.life);
    for (let i = 0; i < n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      sheet.batch.add(r.position.x + Math.cos(t) * reach, r.position.y + r.size * 0.5, r.position.z + Math.sin(t) * reach, r.size, r.size, 0, 0, 1, 1, 1, a);
    }
  }

  // --- shapes that change ---------------------------------------------------------------------------------------------

  private async addShape(node: EffectNode, serial: number): Promise<void> {
    const f = { ...(this.classes[node.class]?.fields ?? {}), ...(node.fields ?? {}) };
    const terrain = node.kind === 'morph';
    const group = new THREE.Group();
    const shape: Shape = {
      node, fields: f, group, parts: [], time: 0, dir: 1, gone: false, visible: !node.hidden || terrain,
      times: terrain ? [Math.max(0.01, this.num(f, 'Morph Time', 1))]
        : (Array.isArray(f['Morph Time to Next Model']) ? (f['Morph Time to Next Model'] as number[]) : [1]),
      running: !terrain && this.num(f, 'Start when created') !== 0,
      loop: terrain ? this.num(f, 'Loop Type', 2) : this.num(f, 'Looping'),
      smooth: terrain && this.num(f, 'Interpolation') === 0,
      shake: terrain ? this.num(f, 'Max Camera Shake (Land Units)') * LU : 0,
      terrain, destruct: !terrain && this.num(f, 'Destruct when end is reached') !== 0,
      solid: true, colliderLeft: 0, stopSound: null, value: -1,
    };
    this.shapes.set(node.id, shape);
    const files = terrain ? node.terrain ?? [] : node.shape ? [{ model: node.shape, water: false }] : [];
    for (const file of files) {
      const gltf = await this.assets?.loadGltf(file.model);
      if (!gltf || serial !== this.serial) return;
      const root = gltf.scene.clone();
      root.updateMatrixWorld(true);
      await this.setFlowing?.(root);
      if (serial !== this.serial) return;
      if (file.water) shape.solid = false;
      const states = new Map<string, THREE.Mesh[]>();
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = /^(a0|a1|b0|b1|s\d+)/.exec(mesh.name || '')?.[1] ?? /^(a0|a1|b0|b1|s\d+)/.exec(mesh.parent?.name ?? '')?.[1];
        if (name) states.set(name, [...(states.get(name) ?? []), mesh]);
      });
      if (terrain) {
        this.addParts(shape, states.get('a0'), states.get('a1'), 0, false);
        this.addParts(shape, states.get('b0'), states.get('b1'), 0, true);
      } else {
        const count = [...states.keys()].length;
        for (let i = 0; i < Math.max(1, count - 1); i += 1) this.addParts(shape, states.get(`s${i}`), states.get(`s${Math.min(count - 1, i + 1)}`), i, false);
      }
    }
    if (!terrain) {
      group.position.set(...node.position);
      group.quaternion.setFromEuler(new THREE.Euler(...(node.rotation ?? [0, 0, 0]), 'XYZ'));
      group.scale.set(...(node.scale ?? [1, 1, 1]));
    }
    group.visible = shape.visible;
    this.group.add(group);
    this.poseShape(shape);
    this.updateCollider(shape);
  }

  /** Two states of the same triangles: their corners come in the same order, so each can move to its partner. */
  private addParts(shape: Shape, from: THREE.Mesh[] | undefined, to: THREE.Mesh[] | undefined, segment: number, second: boolean): void {
    if (!from) return;
    from.forEach((mesh, i) => {
      const a = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      const target = to?.[i]?.geometry;
      const b = target ? (target.index ? target.toNonIndexed() : target) : a;
      const start = Float32Array.from(a.getAttribute('position').array as Float32Array);
      const goal = b.getAttribute('position').count === a.getAttribute('position').count
        ? Float32Array.from(b.getAttribute('position').array as Float32Array) : start;
      const copy = new THREE.Mesh(a, mesh.material);
      copy.receiveShadow = true;
      shape.parts.push({ mesh: copy, from: start, to: goal, segment, second });
      shape.group.add(copy);
    });
  }

  private shapeMessage(s: Shape, msg: number): void {
    if (s.gone) return;
    if (msg === MSG_ON) {
      if (!s.running) {
        s.running = true;
        const loop = this.sounds(s.fields['Morph Sound (looped)'] ?? s.fields.Sound);
        if (loop[0]) {
          if (s.terrain || this.num(s.fields, 'Sound Loops')) s.stopSound = this.hooks.loopSound(loop[0], s.terrain ? null : s.group.position);
          else this.playFrom(loop[0], s.group.position);
        }
      }
    } else if (msg === MSG_OFF) {
      this.pauseShape(s);
    } else if (msg === MSG_TRIGGERED && !s.terrain) {
      s.dir = -s.dir; // 0x100a2990: a Morphing Object turns round
    }
  }

  private pauseShape(s: Shape): void {
    s.running = false;
    s.stopSound?.();
    s.stopSound = null;
  }

  private stepShape(s: Shape, dt: number): void {
    if (!s.running || s.gone) return;
    const total = s.times.reduce((a, b) => a + b, 0);
    s.time += dt * s.dir;
    let done = false;
    if (s.terrain) {
      if (s.loop === 1 && s.time > total) s.time -= total;
      else if (s.loop === 2 && s.time >= total) {
        s.time = total;
        done = true;
      } else if (s.loop === 0 && s.time > 2 * total) s.time -= 2 * total; // the cosine curve swings back by itself
    } else if (s.time > total || s.time < 0) {
      if (s.destruct) {
        s.gone = true;
        s.group.visible = false;
        this.collision.removeChunk(`shape_${s.node.id}`);
        this.pauseShape(s);
        return;
      }
      if (s.loop) s.time = s.time < 0 ? s.time + total : s.time - total;
      else {
        s.time = Math.max(0, Math.min(total, s.time));
        done = true;
      }
    }
    this.poseShape(s);
    s.colliderLeft -= dt;
    if (done || s.colliderLeft <= 0) {
      s.colliderLeft = 0.2;
      this.updateCollider(s);
    }
    if (done) {
      this.pauseShape(s);
      if (s.terrain) this.hooks.send(s.node.id, MSG_IM_DEAD);
    }
  }

  private poseShape(s: Shape): void {
    let left = s.time;
    let segment = 0;
    let t = 0;
    if (s.terrain) {
      const u = s.time / s.times[0];
      t = s.smooth ? 0.5 - Math.cos(u * Math.PI) * 0.5 : Math.min(1, u);
    } else {
      while (segment < s.times.length - 1 && left > s.times[segment]) {
        left -= s.times[segment];
        segment += 1;
      }
      t = Math.max(0, Math.min(1, left / Math.max(0.001, s.times[segment] ?? 1)));
    }
    const value = segment + t;
    if (value === s.value) return;
    s.value = value;
    const last = s.parts.reduce((m, p) => Math.max(m, p.segment), 0);
    for (const p of s.parts) {
      p.mesh.visible = s.terrain ? p.second === t > 0.5 : p.segment === Math.min(segment, last);
      if (!p.mesh.visible) continue;
      const attr = p.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const out = attr.array as Float32Array;
      for (let i = 0; i < out.length; i += 1) out[i] = p.from[i] + (p.to[i] - p.from[i]) * t;
      attr.needsUpdate = true;
      p.mesh.geometry.computeVertexNormals();
      p.mesh.geometry.computeBoundingSphere();
    }
  }

  private updateCollider(s: Shape): void {
    const id = `shape_${s.node.id}`;
    if (!s.solid || !s.parts.length || !s.visible || s.gone) this.collision.removeChunk(id);
    else this.collision.addChunk(id, s.group);
  }

  // --- every step and every frame -------------------------------------------------------------------------------------

  /** `player`: Rynn's feet, or null while she cannot be hurt (scenes, riding). */
  fixedUpdate(dt: number, player: THREE.Vector3 | null, eye: THREE.Vector3): void {
    this.hasPlayer = player !== null;
    if (player) this.player.copy(player);
    this.eye.copy(eye);
    for (const e of this.emitters.values()) this.stepEmitter(e, dt);
    for (const e of this.spawnedEmitters.slice()) this.stepEmitter(e, dt);
    this.spawnedEmitters = this.spawnedEmitters.filter((e) => !e.gone);
    for (const w of this.weather.values()) this.stepWeather(w, dt);
    let shake = 0;
    for (const s of this.shapes.values()) {
      this.stepShape(s, dt);
      if (s.running && s.shake > shake) shake = s.shake;
    }
    this.stepSolids(dt);
    this.stepWorn(dt);
    this.stepHelices(dt);
    this.stepSprites(dt);
    this.tornados = this.tornados.filter((t) => this.stepTornado(t, dt));
    this.rings = this.rings.filter((r) => this.stepRing(r, dt));
    for (const b of this.bolts) b.age += dt;
    this.bolts = this.bolts.filter((b) => b.age < b.life);
    if (this.blastShakeLeft > 0) {
      this.blastShakeLeft -= dt;
      shake = Math.max(shake, this.blastShake * Math.max(0, this.blastShakeLeft / this.blastShakeSeconds));
    }
    if (shake !== this.lastShake) {
      this.lastShake = shake;
      this.hooks.shake(shake);
    }
  }

  /** Broken pieces, boulders and shots in flight. */
  flying(): readonly { root: THREE.Object3D }[] {
    return this.solids;
  }

  /** Hand all sprites to the graphics card, once per drawn frame; `alpha`: how far from the last game step to the next. */
  render(eye: THREE.Vector3, alpha = 1): void {
    const back = 1 - alpha;
    this.eye.copy(eye);
    for (const s of this.ready.values()) s.batch.begin();
    for (const s of this.sprites) {
      const u = s.age / s.life;
      const a = s.alpha * (s.fade > 0 ? Math.min(1, (s.life - s.age) / s.fade) : 1);
      const frame = s.loop ? (s.age * s.sheet.fps) % s.sheet.frames : Math.min(s.sheet.frames - 1, s.age * s.sheet.fps);
      const r = s.r + (s.r2 - s.r) * u;
      const g = s.g + (s.g2 - s.g) * u;
      const b = s.b + (s.b2 - s.b) * u;
      const x = s.px === undefined ? s.x : s.x + (s.px - s.x) * back;
      const y = s.py === undefined ? s.y : s.y + (s.py - s.y) * back;
      const z = s.pz === undefined ? s.z : s.z + (s.pz - s.z) * back;
      if (s.mode === 1 || s.mode > 2) {
        const len = Math.max(0.01, s.head - s.tail);
        s.sheet.batch.add(x + s.ax * s.tail, y + s.ay * s.tail, z + s.az * s.tail, s.width, 1, 0, frame, r, g, b, a, s.mode, s.ax * len, s.ay * len, s.az * len);
      } else {
        s.sheet.batch.add(x, y, z, s.width * s.scale, s.height * s.scale, s.turn, frame, r, g, b, a, s.mode);
      }
    }
    for (const b of this.bolts) {
      const frame = Math.floor(b.age / b.frameEvery) % b.sheet.frames;
      for (let i = 0; i + 1 < b.points.length; i += 1) {
        const p = b.points[i];
        const q = b.points[i + 1];
        b.sheet.batch.add(p.x, p.y, p.z, b.width, 1, 0, frame, b.color.r, b.color.g, b.color.b, 1, 1, q.x - p.x, q.y - p.y, q.z - p.z);
      }
    }
    for (const w of this.weather.values()) this.drawWeather(w);
    for (const t of this.tornados) this.drawTornado(t);
    for (const r of this.rings) this.drawRing(r);
    for (const s of this.ready.values()) s.batch.end();
  }

  /** For the tests: how much is going on. */
  stats(): Record<string, number> {
    return { emitters: this.emitters.size, running: [...this.emitters.values()].filter((e) => e.on && !e.gone).length, spawned: this.spawnedEmitters.length,
      sprites: this.sprites.length, solids: this.solids.length, bolts: this.bolts.length, sheets: this.ready.size, shapes: this.shapes.size };
  }

  // --- pictures and models --------------------------------------------------------------------------------------------

  private sheet(path: string, frames: number, fps: number, additive: boolean): Promise<Sheet | null> {
    const key = path + (additive ? '+' : '');
    let wait = this.sheets.get(key);
    if (!wait) {
      wait = this.loadSheet(path, frames, fps, additive).then((s) => {
        if (s) this.ready.set(key, s);
        return s;
      });
      this.sheets.set(key, wait);
    }
    return wait;
  }

  /** Set by the engine: water and lava on a model start to flow (FlowingSurfaces). */
  setFlowing: ((root: THREE.Object3D) => Promise<boolean>) | null = null;

  private async loadSheet(path: string, frames: number, fps: number, additive: boolean): Promise<Sheet | null> {
    const url = await this.assets?.resolveUrl(path);
    if (!url) return null;
    try {
      // A blob URL also works in builds that carry the bundle inside the page.
      const blob = await (await fetch(url)).blob();
      const local = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/png' }));
      const texture = await new THREE.TextureLoader().loadAsync(local);
      URL.revokeObjectURL(local);
      texture.colorSpace = THREE.SRGBColorSpace;
      const batch = new SpriteBatch(texture, frames, additive, BATCH_CAPACITY);
      this.group.add(batch.mesh);
      return { batch, frames, fps };
    } catch {
      return null;
    }
  }

  private model(path: string): THREE.Object3D | null {
    const known = this.models.get(path);
    if (known === undefined) {
      this.models.set(path, 'loading');
      void this.assets?.loadGltf(path).then((g) => this.models.set(path, g?.scene ?? null));
      return null;
    }
    return known === 'loading' ? null : known;
  }
}

