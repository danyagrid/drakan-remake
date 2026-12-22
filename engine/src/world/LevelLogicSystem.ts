import * as THREE from 'three';
import type { CollisionWorld } from './CollisionWorld';
import type { SpawnedEntity } from './WorldManager';
import type { RaycastHit } from '../core/types';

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
  progress: number; // 0..1 along the move
  dir: 0 | 1 | -1; // running forward, back, or stopped
  pause: number;
  running: boolean; // a looping mover keeps going
  collidable: boolean;
  hurtCooldown: number;
}

interface Pendulum {
  rope: LogicNode;
  blades: Mover[];
  pivot: THREE.Vector3;
  axis: THREE.Vector3;
  period: number;
  amplitude: number;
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
  leanFor: number;
  /** Trunk centre (x, z) and half width near the ground, from the model's lowest 1.5 m. */
  trunk: [number, number, number];
}
/** Seconds a pushed tree takes to reach the ground: from the level data, where the push starts a 1.65 s timer that
 *  gibs the Wartok sitting where the tree lands (Ruined Village 464 -> timer 1219 -> 1211). The curve is ours. */
const TREE_FALL_S = 1.65;
/** Our estimate: how long Rynn walks into the trunk before it gives way. */
const TREE_PUSH_S = 0.4;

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
 * lu/s); the rolling and bounce rules are the engine's own (no original reference).
 */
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
  friction: number;
  bounce: number;
  damagePerMps: number;
  hitCooldown: number;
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
  ent: SpawnedEntity;
  delay: number;
  onMessageOnly: boolean;
  timer: number; // > 0: breaking
  fall: number; // seconds falling
  broken: boolean;
}

export interface LogicHooks {
  playScene(id: string): void;
  setDoorOpen(entityId: string, open: boolean): void;
  hurtPlayer(amount: number, source: string): void;
  carryPlayer(delta: THREE.Vector3): void;
  hasKeyForLock(lockCode: number): string | null;
  toast(message: string): void;
  playSound(file: string): void;
  /** A Triggered Sound object (Sound Effect class) got a message: play one of its files. `distance` is from Rynn to
   *  the object (Location 0, at the effect site), or null for Location 1/2 (at the player / camera). */
  playSoundObject?(file: string, distance: number | null): void;
  /** A torch entity was shown or hidden: its light follows its flame. */
  setTorchLit?(entityId: string, lit: boolean): void;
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
  movers: Record<string, [number, number, number]>; // progress, dir, running
  shown: string[];
  hidden: string[];
  platesDown: number[];
  /** Optional, newer saves: per plate [state, enabled, sentBottom]. */
  plateStates?: Record<string, [number, boolean, boolean]>;
  floorsBroken: string[];
  pushed?: Record<string, [number, number, number]>;
  /** Optional, newer saves: boulder centre and whether it still waits for its trigger. */
  boulders?: Record<string, [number, number, number, boolean]>;
  /** Optional, newer saves: pushed-over trees and the way each fell (x, z). */
  treesDown?: Record<string, [number, number]>;
}

/**
 * A4, confirmed in binary (dragon.rfl, the player's push contact at 0x10079380, factor 0.2 at 0x1016c5b4): while Rynn
 * pushes, her velocity is scaled by 0.2, so a block moves at a fifth of the speed she walks or runs. The block's
 * "Friction" only enters the engine's physics as a drag coefficient (x 0.001 at 0x1004386c: the statue's 4 -> 0.004),
 * too small to change that speed, so it no longer divides it.
 */
const PUSH_VELOCITY_SCALE = 0.2;
/** m/s: how fast Rynn's walk into a free boulder sets it rolling (estimate, no original reference). */
const PUSH_SPEED = 2.0;
/** Boulder estimates (no original reference): gravity, rolling share of it, how much of the friction slows it. */
const BOULDER_GRAVITY = 9.8;
const BOULDER_ROLL_SHARE = 5 / 7; // a solid ball rolling without slipping
const BOULDER_FRICTION_SCALE = 0.35;
const BOULDER_HURT_SPEED = 1.5; // m/s: slower contact does not hurt
const BOULDER_MAX_DAMAGE = 200;
const RYNN_RADIUS = 0.35;

const MSG_OFF = 0;
const MSG_ON = 1;
/** The original's internal "plate released" message (0x1002): a plate rising sends it on to the plates it links to. */
const MSG_PLATE_RELEASE = 0x1002;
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
  private pendulums: Pendulum[] = [];
  private timers = new Map<number, Timer>();
  private counters = new Map<number, number>();
  private plates: Plate[] = [];
  private pushables: Pushable[] = [];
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
  private readonly _box = new THREE.Box3();
  private readonly _v = new THREE.Vector3();
  private readonly _prev = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _dir = new THREE.Vector3();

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
            // On unless its Initial State says off; one placed hidden waits for a message to switch it on.
            this.enabled.set(node.id, this.num(node, 'Initial State', 1) !== 0 && !node.hidden);
          }
          break;
        }
        default:
          break;
      }
    }
    for (const node of this.nodes.values()) {
      if (node.kind === 'rope') {
        this.addPendulum(node);
      }
    }
    for (const ent of spawned) {
      const brk = ent.def.params.breakFloor as { onMessageOnly?: boolean; delay?: number } | undefined;
      if (ent.def.type === 'prop_static' && brk) {
        this.floors.set(ent.def.id, {
          ent, delay: Math.max(0.15, brk.delay ?? 0.5), onMessageOnly: !!brk.onMessageOnly, timer: 0, fall: 0, broken: false,
        });
      }
    }
    for (const ent of spawned) {
      const over = ent.def.params.pushOver as { whenPushed?: number | null; afterPushed?: number | null; hitGroundSound?: string | null } | undefined;
      if (ent.def.type === 'prop_static' && over) {
        this.trees.push({
          ent, node: this.byEntity.get(ent.def.id), whenPushed: over.whenPushed ?? null, afterPushed: over.afterPushed ?? null,
          sound: over.hitGroundSound ?? null, t: -1, dirX: 0, dirZ: 0, base: ent.root.quaternion.clone(), leanFor: 0,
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
        bounce: Math.min(0.6, Math.max(0, ((roll.elasticity ?? 1) - 1) * 0.6)), damagePerMps: Math.max(0, roll.damagePerMps ?? 0),
        hitCooldown: 0, soundLeft: 0, still: 0,
      });
    }
    for (const ent of spawned) {
      if (ent.def.params.hidden === true && (ent.def.type === 'prop_static' || ent.def.type === 'light_torch')) {
        this.setVisible(ent.def.id, false); // placed hidden: a visibility toggler shows it
      }
    }
    for (const m of this.movers.values()) {
      if (m.def.startsOn === 'start') {
        this.startMover(m, MSG_ON);
      }
    }
  }

  clear(): void {
    this.nodes.clear();
    this.byEntity.clear();
    this.entities.clear();
    this.movers.clear();
    this.pendulums.length = 0;
    this.timers.clear();
    this.counters.clear();
    this.plates.length = 0;
    this.pushables.length = 0;
    this.trees.length = 0;
    this.boulders.length = 0;
    this.hazards.length = 0;
    this.floors.clear();
    this.enabled.clear();
    this.done.clear();
    this.shown.clear();
    this.hiddenIds.clear();
  }

  /** InteractableSystem asks before a trigger fires: a detector the scripts have switched off does not. */
  isTriggerEnabled(entityId: string): boolean {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'detector') {
      return node?.kind !== 'pressure_plate'; // plates are pressed here, not by the plain trigger
    }
    return this.enabled.get(node.id) === true && !this.done.has(node.id);
  }

  onTriggerEntered(entityId: string): void {
    const node = this.byEntity.get(entityId);
    if (!node || node.kind !== 'detector' || !this.isTriggerEnabled(entityId)) {
      return;
    }
    if (this.num(node, 'Detect Only Once?', 1) === 1) {
      this.done.add(node.id);
    }
    this.sendLinks(node, this.num(node, 'Trigger Message', MSG_ON), 0);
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

  /** A key, crystal or other item Rynn picked up: the original sends its links an On. */
  onPickup(entityId: string): void {
    const node = this.byEntity.get(entityId);
    if (node && !this.done.has(node.id)) {
      this.done.add(node.id);
      this.sendLinks(node, MSG_ON, 0);
    }
  }

  /** moveDir: Rynn's wanted walking direction (unit or zero), for pushing blocks. */
  fixedUpdate(dt: number, player: THREE.Vector3 | null, grounded: boolean, moveDir: THREE.Vector3 | null = null, wantedSpeed = 0): void {
    this.time += dt;
    if (player) this.lastPlayer.copy(player);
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
      this.updateLocks(player);
      if (moveDir && grounded) this.updatePushables(dt, player, moveDir, wantedSpeed);
      this.updateTrees(dt, player, grounded ? moveDir : null);
      this.updateBoulders(dt, player, moveDir ?? null);
      this.updatePlates(dt, player, grounded);
      this.updateHazards(dt, player);
    }
    for (const m of this.movers.values()) {
      this.stepMover(m, dt, player, grounded);
    }
    for (const p of this.pendulums) {
      this.stepPendulum(p, player);
    }
    this.updateFloors(dt, player, grounded);
  }

  getState(): LogicState {
    const movers: Record<string, [number, number, number]> = {};
    for (const [id, m] of this.movers) {
      movers[id] = [m.progress, m.dir, m.running ? 1 : 0];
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
      movers,
      shown: [...this.shown],
      hidden: [...this.hiddenIds],
      platesDown: this.plates.filter((p) => p.down).map((p) => p.node.id),
      plateStates: Object.fromEntries(this.plates.map((p) => [String(p.node.id), [p.state, p.enabled, p.sentBottom]])),
      floorsBroken: [...this.floors.values()].filter((f) => f.broken || f.timer > 0).map((f) => f.ent.def.id),
      pushed: Object.fromEntries(this.pushables.map((b) => [b.ent.def.id, b.ent.root.position.toArray() as [number, number, number]])),
      boulders: Object.fromEntries(this.boulders.map((b) => [b.ent.def.id, [b.center.x, b.center.y, b.center.z, b.waiting] as [number, number, number, boolean]])),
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
    for (const [id, [progress, dir, running]] of Object.entries(state.movers ?? {})) {
      const m = this.movers.get(Number(id));
      if (!m) continue;
      m.progress = progress;
      m.dir = (dir === 1 || dir === -1 ? dir : 0) as 0 | 1 | -1;
      m.running = running === 1;
      this.poseMover(m);
      this.refreshCollision(m);
    }
    for (const id of state.hidden ?? []) this.setVisible(id, false);
    for (const id of state.shown ?? []) this.setVisible(id, true);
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
    }
    for (const id of state.floorsBroken ?? []) {
      const f = this.floors.get(id);
      if (f) this.breakNow(f);
    }
  }

  // -- messages ---------------------------------------------------------------------------------------------------------

  private sendLinks(from: LogicNode, msg: number, depth: number): void {
    for (const id of from.links ?? []) {
      this.receive(id, msg, depth + 1);
    }
  }

  private receive(id: number, msg: number, depth: number): void {
    const node = this.nodes.get(id);
    if (!node || depth > MAX_DEPTH) {
      return;
    }
    switch (node.kind) {
      case 'fire':
        if (this.enabled.has(id)) this.enabled.set(id, msg !== MSG_OFF); // a death zone switched off or on
        break;
      case 'detector':
        this.enabled.set(id, msg !== MSG_OFF);
        if (msg !== MSG_OFF) this.done.delete(id);
        break;
      case 'timer': {
        const t = this.timers.get(id);
        if (!t || t.done) break;
        const disableMsg = this.num(node, 'Disable/Re-Enable Message', 0);
        if (disableMsg !== 0 && msg === disableMsg) {
          t.disabled = !t.disabled;
        } else {
          t.running = true;
          t.left = this.num(node, 'Time Until Trigger', 5);
        }
        break;
      }
      case 'counter': {
        // The original's Count Down To Zero (confirmed in binary): "When Triggered?" 0 counts any message down;
        // otherwise its increment / decrement / reset messages change the count (no floor at zero). After any
        // message, a count of exactly zero sends "Message To Send" to its links.
        const before = this.counters.get(id) ?? 0;
        let after = before;
        if (this.num(node, 'When Triggered?', 1) === 0) after = before - 1;
        else if (msg === this.num(node, 'Increment (+1) Message', MSG_OFF)) after = before + 1;
        else if (msg === this.num(node, 'Decrement (-1) Message', MSG_ON)) after = before - 1;
        else if (msg === this.num(node, 'Reset Message', 5)) after = this.num(node, 'Initial Counter Value', 1);
        this.counters.set(id, after);
        if (after === 0) this.sendLinks(node, this.num(node, 'Message To Send', MSG_ON), depth);
        break;
      }
      case 'mover': {
        const m = this.movers.get(id);
        if (m) this.startMover(m, msg);
        break;
      }
      case 'door':
        if (node.entity) this.hooks.setDoorOpen(node.entity, msg !== MSG_OFF);
        break;
      case 'visibility_toggler': {
        // Original class fields: Trigger Mode 0 toggles on every message; 1 shows on the Show Message, hides on the
        // Hide Message and ignores the rest (defaults: mode 0, both messages 0 = Off).
        const byMessage = this.num(node, 'Trigger Mode', 0) === 1;
        const show = this.num(node, 'Show Message', 0);
        const hide = this.num(node, 'Hide Message', 0);
        for (const target of node.links ?? []) {
          const ent = this.nodes.get(target)?.entity;
          if (!ent) continue;
          const visible = !byMessage ? this.hiddenIds.has(ent) : msg === show ? true : msg === hide ? false : null;
          if (visible !== null) this.setVisible(ent, visible);
        }
        break;
      }
      case 'cutscene_player': {
        const list = this.field(node, 'Sequence List');
        const first = Array.isArray(list) ? (list[0] as { sequence?: string } | undefined)?.sequence : undefined;
        if (msg !== MSG_OFF && first) this.hooks.playScene(first);
        break;
      }
      case 'pressure_plate': {
        // Confirmed in binary: "When Triggered" 1 or 2: any message enables the plate; 1 does nothing more. 0 or 2:
        // the release message lifts a plate that is down (or sinking) and not stood on; "Send Off Message When
        // Triggered?" passes the release on to its links if it had reached the bottom.
        const plate = this.plates.find((p) => p.node === node);
        if (!plate) break;
        const mode = this.num(node, 'When Triggered', 0);
        if (mode !== 0) plate.enabled = true;
        if (mode === 1 || plate.pressFrames > 0 || msg !== MSG_PLATE_RELEASE) break;
        if (plate.state !== 1 && plate.state !== 3) break;
        this.startPlateRise(plate, this.num(node, 'Send Off Message When Triggered?', 0) > 0, depth);
        break;
      }
      case 'enemy_orc':
      case 'enemy_scavenger':
      case 'enemy_spider':
        if (node.entity) this.hooks.enemyMessage?.(node.entity, msg);
        break;
      case 'pushable': {
        // "Wait For Trigger?": a message frees the boulder and it starts to roll.
        const b = this.boulders.find((x) => x.node === node);
        if (b && b.waiting && msg !== MSG_OFF) {
          b.waiting = false;
          this.wakeBoulder(b);
        }
        break;
      }
      case 'breakable_floor': {
        const f = node.entity ? this.floors.get(node.entity) : undefined;
        if (f && !f.broken && f.timer <= 0) f.timer = f.delay;
        break;
      }
      case 'fader':
        this.startFader(node, msg);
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
        const dist = at ? Math.hypot(p[0] - this.lastPlayer.x, p[1] - this.lastPlayer.y, p[2] - this.lastPlayer.z) : null;
        this.hooks.playSoundObject?.(file, dist);
        break;
      }
      default:
        break;
    }
  }

  // -- locks and plates -------------------------------------------------------------------------------------------------

  /** An item lock (the altar: the flamebook) opens when Rynn comes to it carrying the key with its Lock Code. */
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
      this.sendLinks(p.node, MSG_PLATE_RELEASE, depth);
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
    const ent = node.entity ? this.entities.get(node.entity) : undefined;
    const def = node.mover ?? (ent?.def.params.mover as MoverDef | undefined);
    if (!ent || !def) return;
    const root = ent.root;
    const baseQuat = root.quaternion.clone();
    const m: Mover = {
      node, def, ent,
      basePos: root.position.clone(),
      baseQuat,
      slideDir: (AXES[def.slide?.axis ?? 'y'] ?? AXES.y).clone().applyQuaternion(baseQuat),
      rotAxis: (AXES[def.rotate?.axis ?? 'y'] ?? AXES.y).clone(),
      progress: 0, dir: 0, pause: 0, running: false,
      collidable: ent.def.params.collidable === true,
      hurtCooldown: 0,
    };
    this.movers.set(node.id, m);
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
    m.dir = msg === MSG_OFF ? -1 : 1;
  }

  private duration(m: Mover): number {
    return Math.max(m.def.slide?.seconds ?? 0, m.def.rotate?.seconds ?? 0, 0.05);
  }

  private stepMover(m: Mover, dt: number, player: THREE.Vector3 | null, grounded: boolean): void {
    m.hurtCooldown = Math.max(0, m.hurtCooldown - dt);
    if (m.dir === 0) {
      if (m.running && m.def.loop) m.dir = 1;
      else return;
    }
    if (m.pause > 0) {
      m.pause -= dt;
      return;
    }
    const riding = player && grounded && m.collidable && this.standsOn(m, player);
    if (riding) this._prev.copy(m.ent.root.position);
    m.progress += (m.dir * dt) / this.duration(m);
    if (m.progress >= 1 || m.progress <= 0) {
      const end = m.progress >= 1;
      m.progress = end ? 1 : 0;
      if (m.def.loop && m.running) {
        m.dir = end ? -1 : 1;
        m.pause = end ? m.def.pauseForward : m.def.pauseBackward;
      } else {
        m.dir = 0;
      }
    }
    this.poseMover(m);
    this.refreshCollision(m);
    if (riding) this.hooks.carryPlayer(this._v.copy(m.ent.root.position).sub(this._prev));
    if (player && m.def.damage > 0) this.hurtIfTouching(m, player);
  }

  private poseMover(m: Mover): void {
    const smooth = (t: number, d?: MotionDef) => (d && (d.accelerate > 0 || d.decelerate > 0) ? t * t * (3 - 2 * t) : t);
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
    this._box.setFromObject(m.ent.root);
    return (
      player.x > this._box.min.x - 0.3 && player.x < this._box.max.x + 0.3 &&
      player.z > this._box.min.z - 0.3 && player.z < this._box.max.z + 0.3 &&
      player.y > this._box.max.y - 0.7 && player.y < this._box.max.y + 0.45
    );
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
      if (tr.t < 0) {
        const at = tr.ent.root.position;
        const dx = tr.trunk[0] - player.x, dz = tr.trunk[1] - player.z, d = Math.hypot(dx, dz);
        // Walking into the trunk: against it and heading at it.
        const pushing = !!moveDir && moveDir.lengthSq() > 0.25 && d < tr.trunk[2] + RYNN_RADIUS + 0.35 && d > 1e-3
          && Math.abs(player.y - at.y) < 1.5 && (moveDir.x * dx + moveDir.z * dz) / d > 0.6;
        tr.leanFor = pushing ? tr.leanFor + dt : 0;
        if (tr.leanFor >= TREE_PUSH_S) this.fellTree(tr, dx / d, dz / d, true);
        continue;
      }
      if (tr.t >= TREE_FALL_S) continue;
      tr.t = Math.min(TREE_FALL_S, tr.t + dt);
      this.poseTree(tr);
      if (tr.t >= TREE_FALL_S) {
        tr.ent.root.updateMatrixWorld(true);
        if (tr.ent.def.params.collidable === true) this.collisionWorld.addChunk(`prop_${tr.ent.def.id}`, tr.ent.root);
        if (tr.sound) this.hooks.playSound(tr.sound);
        if (tr.node && tr.afterPushed !== null) this.sendLinks(tr.node, tr.afterPushed, 0);
      }
    }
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
    tr.dirX = dirX;
    tr.dirZ = dirZ;
    tr.t = live ? 0 : TREE_FALL_S;
    this.collisionWorld.removeChunk(`prop_${tr.ent.def.id}`);
    if (!live) {
      this.poseTree(tr);
      tr.ent.root.updateMatrixWorld(true);
      if (tr.ent.def.params.collidable === true) this.collisionWorld.addChunk(`prop_${tr.ent.def.id}`, tr.ent.root);
      return;
    }
    if (tr.node && tr.whenPushed !== null) this.sendLinks(tr.node, tr.whenPushed, 0);
  }

  /** Turns the tree about its foot, away from where it was pushed: accelerating like a falling pole. */
  private poseTree(tr: PushTree): void {
    const k = tr.t / TREE_FALL_S;
    const angle = (Math.PI / 2) * k * k;
    this._dir.set(tr.dirZ, 0, -tr.dirX); // up x fall direction
    const q = new THREE.Quaternion().setFromAxisAngle(this._dir, angle);
    tr.ent.root.quaternion.copy(q.multiply(tr.base));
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
  private updateBoulders(dt: number, player: THREE.Vector3 | null, moveDir: THREE.Vector3 | null): void {
    for (const b of this.boulders) {
      if (!b.ent.root.visible) continue;
      b.hitCooldown = Math.max(0, b.hitCooldown - dt);
      b.soundLeft = Math.max(0, b.soundLeft - dt);
      if (b.waiting) continue;
      if (b.resting && player && moveDir && moveDir.lengthSq() > 0.25) {
        const dx = b.center.x - player.x, dz = b.center.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d < b.radius + RYNN_RADIUS + 0.2 && player.y > b.center.y - b.radius - 0.6 && player.y < b.center.y + 0.3 &&
            (moveDir.x * dx + moveDir.z * dz) / Math.max(1e-4, d) > 0.7) {
          this.wakeBoulder(b);
          b.vel.x += moveDir.x * PUSH_SPEED;
          b.vel.z += moveDir.z * PUSH_SPEED;
        }
      }
      if (b.resting) continue;
      // Ground under the centre: roll along it; in the air: fall.
      this._v.set(b.center.x, b.center.y + 0.3, b.center.z);
      this._prev.set(0, -1, 0);
      this.collisionWorld.raycast(this._v, this._prev, b.radius + 1.2, this._hit);
      const onGround = this._hit.hit && this._hit.distance <= b.radius + 0.45;
      if (onGround) {
        const n = this._hit.normal;
        // Downhill pull: gravity's share along the slope.
        this._dir.set(-n.x * n.y, 1 - n.y * n.y, -n.z * n.y).multiplyScalar(-BOULDER_GRAVITY * BOULDER_ROLL_SHARE);
        this._dir.y = 0;
        b.vel.x += this._dir.x * dt;
        b.vel.z += this._dir.z * dt;
        const speed = Math.hypot(b.vel.x, b.vel.z);
        const slow = b.friction * BOULDER_GRAVITY * BOULDER_FRICTION_SCALE * n.y * dt;
        if (speed > 1e-4) {
          const k = Math.max(0, speed - slow) / speed;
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
            b.vel.x -= (1 + b.bounce) * vn * this._hit.normal.x;
            b.vel.z -= (1 + b.bounce) * vn * this._hit.normal.z;
            if (b.node && hs > 1 && b.soundLeft <= 0) {
              this.playClassSound(b.node, 'Bounce Sound');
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
      if (player && b.damagePerMps > 0 && speed > BOULDER_HURT_SPEED && b.hitCooldown <= 0) {
        const dx = player.x - b.center.x, dz = player.z - b.center.z;
        const d = Math.hypot(dx, dz);
        // Only when it rolls into her: a boulder she pushes rolls away from her and does not hurt her.
        const towards = d > 1e-3 ? (b.vel.x * dx + b.vel.z * dz) / d : 0;
        if (d < b.radius + RYNN_RADIUS && towards > BOULDER_HURT_SPEED && player.y < b.center.y + b.radius && player.y + 1.8 > b.center.y - b.radius) {
          this.hooks.hurtPlayer(Math.min(BOULDER_MAX_DAMAGE, Math.round(b.damagePerMps * speed)), b.ent.def.id);
          b.hitCooldown = 1.0;
        }
      }
      if (onGround && speed < 0.2) b.still += dt;
      else b.still = 0;
      if (b.still > 0.6 || b.center.y < -500) {
        b.resting = true;
        b.vel.set(0, 0, 0);
        this.collisionWorld.addChunk(`prop_${b.ent.def.id}`, b.ent.root);
      }
    }
  }

  private updateHazards(dt: number, player: THREE.Vector3): void {
    for (const h of this.hazards) {
      h.cooldown = Math.max(0, h.cooldown - dt);
      if (h.cooldown > 0 || !this.enabled.get(h.node.id)) continue;
      const p = h.node.position;
      let inside = false;
      for (const up of [0.1, 0.9, 1.5]) {
        this._v.set(player.x - p[0], player.y + up - p[1], player.z - p[2]).applyQuaternion(h.inverse);
        if (this._v.x >= h.min.x && this._v.x <= h.max.x && this._v.y >= h.min.y && this._v.y <= h.max.y &&
            this._v.z >= h.min.z && this._v.z <= h.max.z) {
          inside = true;
          break;
        }
      }
      if (inside) {
        h.cooldown = 0.5;
        this.hooks.hurtPlayer(Math.max(1, Math.round(h.damage * 0.5)), h.node.class);
      }
    }
  }

  private hurtIfTouching(m: Mover, player: THREE.Vector3): void {
    if (m.hurtCooldown > 0 || player.distanceToSquared(m.ent.root.position) > 64) return;
    this._box.setFromObject(m.ent.root).expandByScalar(0.3);
    const hit = this._box.containsPoint(this._v.set(player.x, player.y + 0.9, player.z));
    if (hit) {
      m.hurtCooldown = 1;
      this.hooks.hurtPlayer(m.def.damage, m.ent.def.id);
    }
  }

  /** A rope swings the blade hanging on it: "Swing Period (s)", "Maximum Swing (0-1)" of a quarter turn. */
  private addPendulum(rope: LogicNode): void {
    const blades = (rope.links ?? []).map((id) => this.movers.get(id)).filter((m): m is Mover => !!m);
    if (!blades.length) return;
    const r = rope.rotation ?? [0, 0, 0];
    const axis = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ'));
    axis.y = 0;
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    this.pendulums.push({
      rope, blades,
      pivot: new THREE.Vector3(...rope.position),
      axis: axis.normalize(),
      period: Math.max(0.2, this.num(rope, 'Swing Period (s)', 1)),
      amplitude: this.num(rope, 'Maximum Swing (0-1)', 0.5) * Math.PI * 0.5,
    });
    for (const b of blades) b.dir = 0; // swung here, not slid
  }

  private stepPendulum(p: Pendulum, player: THREE.Vector3 | null): void {
    const angle = p.amplitude * Math.sin((this.time * Math.PI * 2) / p.period);
    this._q.setFromAxisAngle(p.axis, angle);
    for (const b of p.blades) {
      const root = b.ent.root;
      root.position.copy(b.basePos).sub(p.pivot).applyQuaternion(this._q).add(p.pivot);
      root.quaternion.copy(this._q).multiply(b.baseQuat);
      root.updateMatrixWorld(true);
      if (player && b.def.damage > 0) this.hurtIfTouching(b, player);
    }
  }

  // -- floors and visibility --------------------------------------------------------------------------------------------

  private updateFloors(dt: number, player: THREE.Vector3 | null, grounded: boolean): void {
    for (const f of this.floors.values()) {
      if (f.broken) {
        if (f.fall < 1.2) {
          f.fall += dt;
          f.ent.root.position.y -= 9.8 * f.fall * dt;
          if (f.fall >= 1.2) f.ent.root.visible = false;
        }
        continue;
      }
      if (f.timer > 0) {
        f.timer -= dt;
        if (f.timer <= 0) this.breakNow(f);
        continue;
      }
      if (!f.onMessageOnly && player && grounded && player.distanceToSquared(f.ent.root.position) < 36) {
        this._box.setFromObject(f.ent.root);
        if (
          player.x > this._box.min.x && player.x < this._box.max.x &&
          player.z > this._box.min.z && player.z < this._box.max.z &&
          Math.abs(player.y - this._box.max.y) < 0.6
        ) {
          f.timer = f.delay;
        }
      }
    }
  }

  private breakNow(f: Floor): void {
    f.broken = true;
    f.timer = 0;
    this.collisionWorld.removeChunk(`prop_${f.ent.def.id}`);
  }

  private setVisible(entityId: string, visible: boolean): void {
    const ent = this.entities.get(entityId);
    if (!ent) return;
    ent.root.visible = visible;
    if (ent.def.type === 'light_torch') this.hooks.setTorchLit?.(entityId, visible);
    if (visible) {
      this.hiddenIds.delete(entityId);
      this.shown.add(entityId);
      if (ent.def.params.collidable === true) this.collisionWorld.addChunk(`prop_${entityId}`, ent.root);
    } else {
      this.hiddenIds.add(entityId);
      this.shown.delete(entityId);
      this.collisionWorld.removeChunk(`prop_${entityId}`);
    }
  }

  // -- fields -----------------------------------------------------------------------------------------------------------

  /** A placed object's field, else its class default (classes.json). */
  private field(node: LogicNode, name: string): unknown {
    if (node.fields && name in node.fields) return node.fields[name];
    return this.classes[node.class]?.fields?.[name];
  }

  /**
   * Fader: any message starts its cycle; "off" (4098, as the backstory's second fader gets it 1.3 s after "on") lets a
   * fader held "until triggered" clear. Fields and defaults from the class (fade in 2 s, held -1, fade out 2 s).
   */
  private startFader(node: LogicNode, msg: number): void {
    if (msg === MSG_PLATE_RELEASE) {
      this.hooks.fade?.('release');
      return;
    }
    const c = this.field(node, 'Color');
    const color = typeof c === 'string' ? c : typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : '#000000';
    this.hooks.fade?.({
      color,
      fadeIn: Math.max(0, this.num(node, 'Fade In Time (s)', 2)),
      hold: this.num(node, 'Faded Time (-1.0s = trigger)', -1),
      fadeOut: Math.max(0, this.num(node, 'Fade Out Time (s)', 2)),
    });
  }

  /**
   * A scene sent message `msg` to level object `id`. Scenes use the engine's codes 4097 (on) and 4098 (off); a logic
   * object gets them as its On / Off, like a link message (Ruined Village: "Book 1A" ends by hiding the temple floor
   * through toggler 1834; "Entrance Stomp" starts timer 1835, whose fader brings the picture back from black).
   */
  sceneMessage(id: number, msg: number): void {
    const node = this.nodes.get(id);
    if (!node) return;
    if (node.kind === 'fader') {
      this.startFader(node, msg);
      return;
    }
    this.receive(id, msg === 4097 ? MSG_ON : msg === 4098 ? MSG_OFF : msg, 0);
  }

  /** Faders with Start Mode 0 run as the level starts (the opening fade from black). */
  startLevelFaders(): void {
    for (const node of this.nodes.values()) {
      if (node.kind === 'fader' && this.num(node, 'Start Mode', 1) === 0) this.startFader(node, 0);
    }
  }

  private num(node: LogicNode, name: string, fallback: number): number {
    const v = this.field(node, name);
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }

  private playClassSound(node: LogicNode, name: string): void {
    const v = this.field(node, name) as { sound?: string } | undefined;
    if (v?.sound) this.hooks.playSound(v.sound);
  }
}
