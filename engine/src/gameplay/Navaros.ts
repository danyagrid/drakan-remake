import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { ClipPlayer } from '../modes/flight/ClipPlayer';
import type { EffectSystem } from '../world/EffectSystem';
import type { SpawnedEntity } from '../world/WorldManager';

/** What the last enemy needs from the game around him. */
export interface NavarosHooks {
  /** Metres from a point to Rynn's body, or to Arokh's with her in the saddle. */
  distance(point: THREE.Vector3): number;
  hurt(amount: number): void;
  play(file: string, at: THREE.Vector3): void;
  /** Everything Rynn and Arokh have in the air. */
  shots(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void;
  model(path: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>;
}

/** The original's damped spring (dragon.rfl 0x101214b0, 0x10121c20). */
interface Spring {
  v: number;
  a: number;
  goal: number;
  at: number;
  max: number;
  gain: number;
}

type State = 'waiting' | 'emerging' | 'idle' | 'bite' | 'aim' | 'sweep' | 'breath' | 'dodge' | 'vulnerable' | 'dying' | 'dead';

interface Head {
  id: string;
  root: THREE.Object3D;
  anim: ClipPlayer;
  bones: THREE.Object3D[];
  /** The bones' turns as the clip leaves them, before the curve is added. */
  base: THREE.Quaternion[];
  touch: THREE.Object3D[];
  head: THREE.Object3D;
  mouth: THREE.Object3D;
  state: State;
  time: number;
  timer: number;
  hp: number;
  /** Damage left until he reels. */
  nerve: number;
  yaw: number;
  yawSpeed: number;
  /** Out of the head's sight: only then, or while attacking, the neck turns. */
  lost: boolean;
  sees: boolean;
  committed: boolean;
  touched: boolean;
  lower: Spring;
  upper: Spring;
  middle: Spring;
  side: Spring;
  whip: Spring;
  phase: number;
  peak: number;
  from: number;
  /** How far the "ready" clip, which already holds the resting curve, has taken over from the straight one. */
  rest: number;
  axis: THREE.Vector3;
  look: Spring[];
  segments: number[];
  length: number;
  ambient: number;
  startedDormant: boolean;
  params: Record<string, unknown>;
  headless: THREE.Object3D | null;
  headlessAnim: ClipPlayer | null;
}

const LU = 4;
const WU = LU / 2048;
/** The neck at rest: bend of the lower and the upper half, lean of the first joint, bend in the middle (radians). */
const LOWER = -2.5;
const UPPER = 2.5;
const LEAN = 1.25;
const MIDDLE = 0.5;
const START_BEND = 2.3561945;
/** Thickness of neck and head (metres; estimate from the model). */
const THICK = 1.7;
const DODGE_RADIUS = 12000 * WU;
const DODGE_PASS = 3000 * WU;
const BITE_HEIGHT = 6000 * WU;
const BITE_REACH = 30000 * WU;
const FIRE_AT = 0.5;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, -1);

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const names = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const clamp = THREE.MathUtils.clamp;
const spring = (at: number, max: number, gain: number): Spring => ({ v: 0, a: 0, goal: at, at, max, gain });

/**
 * Navaros, the last enemy: class 0x5C "Dr. Evil" (dragon.rfl 0x1011d860). Four necks, each an enemy of its own with its own
 * weapon. A message wakes them; each waits, then bites or sweeps what its neck can reach and breathes its missile at what is
 * farther. 250 damage anywhere make a head reel for 4 s, and only then hits on the head itself take its health. Each death
 * sends the head's message; the fourth ends the game. All numbers are class fields or constants of the original's code;
 * pipeline/ORIGINAL_SCRIPTS_REFERENCE.md has the whole trace.
 */
export class Navaros {
  private readonly heads: Head[] = [];
  private serial = 0;
  private readonly centre = new THREE.Vector3();
  private readonly _p = new THREE.Vector3();
  private readonly _d = new THREE.Vector3();
  private readonly _a = new THREE.Vector3();
  private readonly _b = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _r = new THREE.Quaternion();
  private readonly _w = new THREE.Quaternion();
  private readonly turns = new Array<number>(11).fill(0);
  private readonly restTurns = new Array<number>(11).fill(0);

  constructor(
    private readonly effects: EffectSystem,
    private readonly eventBus: EventBus,
    private readonly hooks: NavarosHooks,
  ) {
    this.curve(LOWER, UPPER, MIDDLE, this.restTurns);
  }

  spawn(entities: readonly SpawnedEntity[]): void {
    this.clear();
    const serial = this.serial;
    for (const { def, root, bodyPivot, clips } of entities) {
      if (def.type !== 'enemy_boss') continue;
      const p = def.params;
      const bone = (name: string): THREE.Object3D => bodyPivot.getObjectByName(name) ?? bodyPivot;
      const bones = names(p.neck).map(bone);
      if (bones.length < 11) continue;
      bodyPivot.traverse((o) => { o.frustumCulled = false; });
      const ahead = this._d.set(0, 0, -1).applyQuaternion(root.quaternion);
      const yaw = Math.atan2(-ahead.x, -ahead.z);
      root.rotation.set(0, yaw, 0);
      const segments = bones.map((_, i) => (i + 1 < bones.length ? bones[i + 1].position.length() : 0));
      const anim = new ClipPlayer(bodyPivot, clips);
      const h: Head = {
        id: def.id, root, anim, bones, base: bones.map((b) => b.quaternion.clone()), touch: names(p.touch).map(bone),
        head: bone(String(p.head)), mouth: bone(String(p.mouth)), state: 'waiting', time: 0, timer: 0, hp: num(p.hp, 250),
        nerve: num(p.reactionDamage, 250), yaw, yawSpeed: 0, lost: false, sees: false, committed: false, touched: false,
        lower: spring(LOWER, 4, 0.6), upper: spring(UPPER, 4, 0.6), middle: spring(MIDDLE, 16, 0.6), side: spring(0, 0.2, 0.5),
        whip: spring(0, 0.2, 1), phase: 0, peak: 0, from: 0, rest: 1, axis: Y.clone(),
        look: [spring(0, 2, 0.5), spring(0, 2, 0.5), spring(1, 2, 0.5)], segments,
        length: segments.slice(1, 10).reduce((s, v) => s + v, 0), ambient: 0, startedDormant: p.dormant === true, params: p,
        headless: null, headlessAnim: null,
      };
      h.ambient = this.ambientWait(h);
      root.visible = false;
      this.heads.push(h);
      for (const w of [...names(p.weapons), ...names(p.gibs)]) this.effects.prepare(w);
      if (typeof p.headless === 'string') {
        void this.hooks.model(p.headless).then((m) => {
          if (!m || serial !== this.serial) return;
          m.scene.traverse((o) => { o.frustumCulled = false; });
          m.scene.visible = false;
          root.add(m.scene);
          h.headless = m.scene;
          h.headlessAnim = new ClipPlayer(m.scene, m.animations);
          if (h.state === 'dying' || h.state === 'dead') this.behead(h);
        });
      }
      if (!h.startedDormant) this.emerge(h);
    }
  }

  clear(): void {
    this.serial += 1;
    for (const h of this.heads) {
      h.anim.dispose();
      h.headlessAnim?.dispose();
    }
    this.heads.length = 0;
  }

  // --- messages and saves ---

  has(id: string): boolean {
    return this.heads.some((h) => h.id === id);
  }

  receiveMessage(id: string, msg: number): void {
    const h = this.heads.find((x) => x.id === id);
    if (h?.state === 'waiting' && (msg === 1 || msg === 6)) this.emerge(h);
  }

  getDefeatedIds(): string[] {
    return this.heads.filter((h) => h.state === 'dying' || h.state === 'dead').map((h) => h.id);
  }

  getWokenIds(): string[] {
    return this.heads.filter((h) => h.state !== 'waiting').map((h) => h.id);
  }

  applyState(defeated: readonly string[], woken: readonly string[]): void {
    for (const h of this.heads) {
      if (defeated.includes(h.id)) {
        h.root.visible = true;
        h.state = 'dead';
        h.anim.play('death', 0, true);
        h.anim.update(10);
        this.behead(h);
      } else if (woken.includes(h.id) && h.state === 'waiting') {
        h.root.visible = true;
        this.rest(h, num(h.params.idleSeconds, 4));
      }
    }
    this.findCentre();
  }

  /** For tests: what each head is doing. */
  report(): Array<{ id: string; state: State; hp: number; nerve: number }> {
    return this.heads.map((h) => ({ id: h.id, state: h.state, hp: h.hp, nerve: h.nerve }));
  }

  // --- his moves ---

  private emerge(h: Head): void {
    h.root.visible = true;
    h.state = 'emerging';
    h.time = 0;
    h.anim.play('riseup', 0, true);
  }

  /** Back to waiting (0x1011fdd0): the curve springs back, and nothing happens for a while. */
  private rest(h: Head, seconds: number): void {
    h.state = 'idle';
    h.time = 0;
    h.timer = seconds;
    h.committed = false;
    h.anim.play('ready', 0.4);
    h.lower.goal = LOWER;
    h.upper.goal = UPPER;
    h.middle.goal = MIDDLE;
    h.side.goal = h.whip.goal = 0;
    h.lower.max = h.upper.max = 4;
    h.middle.max = 16;
  }

  private act(h: Head, state: State, clip: string, sound?: string): void {
    h.state = state;
    h.time = 0;
    h.touched = false;
    h.anim.play(clip, 0.1, state !== 'vulnerable');
    if (sound) this.sound(h, sound);
  }

  private sound(h: Head, key: string): void {
    const file = (h.params.sounds as Record<string, string> | undefined)?.[key];
    if (file) this.hooks.play(file, h.head.getWorldPosition(this._p));
  }

  private ambientWait(h: Head): number {
    const [period, spread] = Array.isArray(h.params.ambientPeriod) ? (h.params.ambientPeriod as number[]) : [10, 1.5];
    return period + (Math.random() * 2 - 1) * spread;
  }

  private alive(): Head[] {
    return this.heads.filter((h) => h.state !== 'waiting' && h.state !== 'emerging' && h.state !== 'dying' && h.state !== 'dead');
  }

  /** The middle of the heads that live: each looks outwards from it, within its sector (0x10126610, 0x10126390). */
  private findCentre(): void {
    const all = this.alive();
    this.centre.set(0, 0, 0);
    for (const h of all) this.centre.add(h.root.position);
    if (all.length) this.centre.divideScalar(all.length);
  }

  fixedUpdate(dt: number, target: THREE.Vector3, found: boolean): void {
    for (const h of this.heads) {
      if (h.state === 'waiting') continue;
      h.time += dt;
      for (let i = 0; i < h.bones.length; i += 1) h.bones[i].quaternion.copy(h.base[i]);
      h.anim.update(dt);
      h.headlessAnim?.update(dt);
      for (let i = 0; i < h.bones.length; i += 1) h.base[i].copy(h.bones[i].quaternion);
      if (h.state === 'dead') continue;
      if (h.state === 'dying') {
        if (h.time >= h.anim.duration('death')) h.state = 'dead';
        continue;
      }
      if (h.state === 'emerging') {
        if (h.time < h.anim.duration('riseup')) continue;
        this.rest(h, num(h.params.idleSeconds, 4));
        this.findCentre();
      }
      h.rest = h.state === 'sweep' ? 0 : Math.min(1, h.rest + dt / 0.4);
      this.think(h, dt, target, found);
      this.turn(h, dt, target, found);
      this.pose(h, dt, target, found);
      if ((h.state === 'bite' || h.state === 'sweep') && !h.touched && h.touch.some((n) => this.hooks.distance(n.getWorldPosition(this._p)) <= THICK)) {
        h.touched = true;
        this.hooks.hurt(num(h.params.damage, 30));
      }
      h.ambient -= dt;
      if (h.ambient <= 0) {
        h.ambient = this.ambientWait(h);
        this.sound(h, 'ambient');
      }
    }
  }

  private think(h: Head, dt: number, target: THREE.Vector3, found: boolean): void {
    const idle = num(h.params.idleSeconds, 4);
    switch (h.state) {
      case 'idle':
        h.timer -= dt;
        if (h.timer <= 0 && found && h.sees && this.attack(h, target)) break;
        this.dodge(h, dt);
        break;
      case 'aim':
        this.startSweep(h, target);
        break;
      case 'sweep':
        this.sweep(h, dt, target);
        break;
      case 'breath':
        if (h.time >= FIRE_AT && h.time - dt < FIRE_AT) {
          this.breathe(h, target, found);
          h.committed = false;
        }
        if (h.time >= h.anim.duration('breath')) this.rest(h, idle);
        break;
      case 'bite':
        if (h.time >= h.anim.duration('maul')) this.rest(h, idle);
        break;
      case 'dodge':
        if (h.time >= h.anim.duration(h.anim.current)) this.rest(h, idle);
        break;
      case 'vulnerable':
        h.timer -= dt;
        if (h.timer <= 0) {
          h.nerve = num(h.params.reactionDamage, 250);
          this.rest(h, num(h.params.idleAfterReaction, 1));
        }
        break;
      default:
        break;
    }
  }

  /** What he does next (0x101210e0): breath beyond his neck's reach; else a bite near the head's height, or a sweep. */
  private attack(h: Head, target: THREE.Vector3): boolean {
    const dist = h.root.position.distanceTo(target);
    if (dist >= num(h.params.range, 200)) return false;
    h.committed = true;
    if (dist > h.length) {
      this.act(h, 'breath', 'breath');
    } else {
      const d = this._d.copy(target).sub(h.mouth.getWorldPosition(this._p));
      if (Math.abs(d.y) < BITE_HEIGHT && d.length() < BITE_REACH) this.act(h, 'bite', 'maul', 'maul');
      else h.state = 'aim';
    }
    return true;
  }

  private breathe(h: Head, target: THREE.Vector3, found: boolean): void {
    const weapons = names(h.params.weapons);
    if (!weapons.length) return;
    const from = h.mouth.getWorldPosition(new THREE.Vector3());
    const dir = AHEAD.clone().applyQuaternion(h.head.getWorldQuaternion(this._q));
    // Where the mouth points; straight at her when that is less than about 45 degrees off (0x10124420).
    this._d.copy(target).sub(from).normalize();
    if (found && this._d.dot(dir) > 0.7) dir.copy(this._d);
    this.effects.shoot(weapons[Math.floor(Math.random() * weapons.length)], from, dir, false, found ? 'rynn' : null);
  }

  /** A shot of hers that comes within 23 m and would pass within 6 m of the neck: half the time he sways aside (0x1011f7d0). */
  private dodge(h: Head, dt: number): void {
    let clip = '';
    this.hooks.shots((p, v) => {
      if (clip || v.lengthSq() < 1) return;
      const head = h.head.getWorldPosition(this._b);
      const now = this._a.copy(p).sub(head);
      if (now.length() > DODGE_RADIUS || now.addScaledVector(v, -dt).length() < DODGE_RADIUS) return;
      // The shortest way between the shot's line and the neck's upright axis.
      const side = this._d.crossVectors(v, Y);
      if (side.lengthSq() < 1e-6) return;
      side.normalize();
      const off = side.dot(this._a.copy(p).sub(h.root.position));
      if (Math.abs(off) > DODGE_PASS || Math.floor(Math.random() * 99) + 1 >= num(h.params.dodgePct, 50)) return;
      if (off < 0) side.negate();
      const local = side.applyQuaternion(this._q.copy(h.root.quaternion).invert());
      if (local.x > 0.7) clip = 'sway_l';
      else if (local.x < -0.7) clip = 'sway_r';
      else if (local.z < -0.7) clip = 'sway_back';
    });
    if (clip) this.act(h, 'dodge', clip);
  }

  // --- the sweep ---

  /** Bends for a neck that reaches a point `out` metres away and `up` metres high (0x10120660). */
  private reach(h: Head, out: number, up: number): [number, number, number] {
    const chord = (first: number, last: number, bend: number): number => {
      const step = bend / (last - first) / 2;
      let x = 0;
      let y = 0;
      for (let i = first; i < last; i += 1) {
        const t = step * (2 * (i - first) + 1);
        x += Math.sin(t) * h.segments[i];
        y += Math.cos(t) * h.segments[i];
      }
      return Math.hypot(x, y);
    };
    const solve = (a: number, b: number): [number, number] => {
      let x = out;
      let y = up;
      const far = Math.hypot(x, y);
      if (far > a + b) {
        x *= ((a + b) * 0.9999) / far;
        y *= ((a + b) * 0.9999) / far;
      }
      const c = clamp((x * x + y * y - a * a - b * b) / (2 * a * b), -1, 1);
      const s = Math.sqrt(1 - c * c);
      return [Math.atan2(x, y) - Math.atan2(s * b, a + c * b), Math.atan2(s, c)];
    };
    let lower = START_BEND;
    let upper = START_BEND;
    let [lean, middle] = solve(chord(1, 5, lower), chord(5, 10, upper));
    lean = clamp(lean, 0, 1.256637);
    middle = clamp(middle, 0, Math.PI / 4);
    for (let i = 0; i < 5; i += 1) {
      const twice = 2 * (lean - LEAN);
      lower = (twice + lower) / 2;
      upper = (2 * middle - twice + upper) / 2;
      [lean, middle] = solve(chord(1, 5, lower), chord(5, 10, upper));
      lean = clamp(lean, 0, LEAN + Math.PI / 8);
      middle = clamp(middle, 0, Math.PI / 4);
    }
    return [lower, upper, middle - upper / 2 - lower / 2];
  }

  private aimCurve(h: Head, target: THREE.Vector3): void {
    this._d.copy(target).sub(h.root.position);
    const out = Math.hypot(this._d.x, this._d.z);
    const up = this._d.y + (Math.random() * 400 - 200) * WU;
    [h.lower.goal, h.upper.goal, h.middle.goal] = this.reach(h, out, up);
    const len = Math.hypot(out, up) || 1;
    h.axis.set(0, out / len, up / len);
  }

  private startSweep(h: Head, target: THREE.Vector3): void {
    this.aimCurve(h, target);
    const far = clamp(Math.max(Math.abs(h.lower.goal - h.lower.at), Math.abs(h.upper.goal - h.upper.at)), 2.5, 5.7);
    h.lower.max = h.upper.max = (far - 2.5) * 0.703125 + 1.5;
    h.middle.max = 3;
    h.lower.v = h.upper.v = h.middle.v = h.side.v = h.whip.v = 0;
    const way = Math.random() > 0.5 ? -1 : 1;
    h.side.at = 0;
    h.side.goal = h.peak = 0.15 * way;
    h.side.a = 3.5 * way;
    h.whip.at = h.whip.goal = 0;
    h.phase = 0;
    this.act(h, 'sweep', 'upright', 'maul');
    h.anim.play('upright', 0, true);
  }

  /** Draw back to one side, whip through to the other, straighten (0x10123b40, 0x10123100). */
  private sweep(h: Head, dt: number, target: THREE.Vector3): void {
    const s = h.side;
    if (s.at * h.peak > 0) this.aimCurve(h, target);
    if (h.phase === 5) this.pull(s);
    this.move(h, s, dt, h.phase === 5);
    if (h.phase === 2) h.whip.at = 2 * (h.peak - s.at);
    else if (h.phase === 3) h.whip.at = 2 * (h.peak - h.from + (s.at - h.from));
    else if (h.phase >= 4) {
      this.pull(h.whip);
      this.move(h, h.whip, dt, true);
    }
    switch (h.phase) {
      case 0:
        if (Math.abs(s.goal) < Math.abs(s.at) && s.goal * s.at >= 0) {
          h.phase = 1;
          s.a *= -1;
        }
        break;
      case 1:
        if (s.v * h.peak < 0) {
          h.phase = 2;
          h.peak = s.at;
        }
        break;
      case 2:
        if (Math.abs(s.at) < Math.abs(h.peak) / 2) {
          h.phase = 3;
          h.from = s.at;
        }
        break;
      case 3:
        if (h.peak * s.at < 0) {
          // Past the middle: the curve starts back to rest.
          h.lower.goal = LOWER;
          h.upper.goal = UPPER;
          h.middle.goal = MIDDLE;
          h.middle.max = 4 * 0.3;
          if (Math.abs(s.at) > Math.abs(h.peak) / 2) {
            h.phase = 4;
            s.a *= -1;
            h.whip.v = s.v;
            h.whip.goal = 0;
          }
        }
        break;
      case 4:
        if (s.v * s.at < 0) {
          h.phase = 5;
          s.goal = 0;
        }
        break;
      default:
        if (h.peak * s.at >= 0) {
          h.whip.goal = 0;
          this.rest(h, num(h.params.idleSeconds, 4));
        }
        break;
    }
    if (h.time > 8) this.rest(h, num(h.params.idleSeconds, 4)); // never hangs, whatever the numbers
  }

  private pull(s: Spring): void {
    const gap = s.goal - s.at;
    s.a = gap * 4;
    if (gap * s.v < 0) s.a -= s.v * 15;
  }

  private move(h: Head, s: Spring, dt: number, stop: boolean): void {
    const step = dt * clamp(num(h.params.attackSpeed, 0.333) * 15, 0.05, 15);
    const before = s.v;
    const was = s.at;
    const push = step * s.gain * s.a;
    s.v = clamp(s.v + (s.v * s.a < 0 ? push : ((s.max - Math.abs(s.v)) / s.max) * push), -s.max, s.max);
    s.at += (step * (before + s.v)) / 2;
    if (stop && ((was < s.goal && s.at >= s.goal) || (was > s.goal && s.at <= s.goal))) {
      s.at = s.goal;
      s.v = 0;
    }
  }

  // --- where he looks, and his shape ---

  /** Turning (0x101267f0): only when his head cannot follow her any more, or as he attacks, and only inside his sector. */
  private turn(h: Head, dt: number, target: THREE.Vector3, found: boolean): void {
    if (!found || h.state === 'vulnerable' || (!h.lost && !h.committed)) {
      h.yawSpeed = 0;
      return;
    }
    const all = this.alive().length;
    const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
    let want = Math.atan2(-(target.x - h.root.position.x), -(target.z - h.root.position.z));
    let gap = wrap(want - h.yaw);
    if (all >= 2) {
      const sectors = Array.isArray(h.params.sectors) ? (h.params.sectors as number[]) : [270, 180, 120];
      const half = THREE.MathUtils.degToRad(sectors[Math.min(all, 4) - 2]) / 2;
      const out = Math.atan2(-(h.root.position.x - this.centre.x), -(h.root.position.z - this.centre.z));
      want = clamp(wrap(want - out), -half, half);
      gap = want - wrap(h.yaw - out); // never through the forbidden part
    }
    const top = num(h.params.turnSpeed, 1) * Math.PI * 2;
    if (Math.abs(gap) < Math.PI / 2) {
      h.yawSpeed = 2 * Math.sin(gap);
    } else {
      const push = num(h.params.turnAcceleration, 1) * Math.PI * 2 * (h.committed ? 2 : 1);
      h.yawSpeed = clamp(h.yawSpeed + Math.sign(gap) * push * dt, -top, top);
    }
    h.yaw += h.yawSpeed * dt;
    h.root.rotation.set(0, h.yaw, 0);
  }

  /** The turn of each joint for a curve (0x10120330, 0x101201c0): half a share at both ends of each half. */
  private curve(lower: number, upper: number, middle: number, out: number[]): void {
    out.fill(0);
    for (const [first, last, bend] of [[1, 5, lower], [5, 10, upper]] as const) {
      const share = bend / (last - first);
      out[first] += share / 2;
      for (let i = first + 1; i < last; i += 1) out[i] = share;
      out[last] += share / 2;
    }
    if (upper < 0) out[10] -= upper;
    out[1] += LEAN;
    out[5] += middle;
  }

  private pose(h: Head, dt: number, target: THREE.Vector3, found: boolean): void {
    for (const s of [h.lower, h.upper, h.middle]) {
      this.pull(s);
      this.move(h, s, dt, true);
    }
    if (h.state !== 'sweep') {
      h.side.goal = h.whip.goal = 0;
      for (const s of [h.side, h.whip]) {
        this.pull(s);
        this.move(h, s, dt, true);
      }
    }
    this.curve(h.lower.at, h.upper.at, h.middle.at, this.turns);
    const w = this._w.identity();
    for (let i = 0; i < h.bones.length; i += 1) {
      const b = h.bones[i];
      const lean = this.turns[i] - this.restTurns[i] * h.rest;
      b.quaternion.copy(h.base[i]);
      if (i === 0) {
        b.quaternion.premultiply(this._q.setFromAxisAngle(Y, h.side.at));
      } else {
        // The whip bends across the way to her: a turn in the neck's own space, brought into the joint's.
        const bend = (h.whip.at / 9) * (i === 1 || i === 10 ? 0.5 : 1);
        if (Math.abs(bend) > 1e-5) {
          this._q.copy(w).invert().multiply(this._r.setFromAxisAngle(h.axis, bend)).multiply(w);
          b.quaternion.premultiply(this._q);
        }
        if (Math.abs(lean) > 1e-5) b.quaternion.multiply(this._q.setFromAxisAngle(X, -lean));
      }
      w.multiply(b.quaternion);
    }
    h.root.updateMatrixWorld(true);
    // The head follows her with a spring, up to about 60 degrees from where the neck holds it (0x10121d10, 0x10124e90).
    const head = h.bones[10];
    const local = this._d.copy(target).sub(head.getWorldPosition(this._p)).normalize().applyQuaternion(head.getWorldQuaternion(this._q).invert());
    const sight = -local.z;
    if (!h.lost && sight < 0.3) h.lost = true;
    else if (h.lost && sight > 0.4) h.lost = false;
    h.sees = sight >= 0.3;
    if (!found || h.state === 'vulnerable') local.set(0, 0, -1);
    else if (sight < 0.5) local.setZ(-0.5).normalize();
    const goal = [local.x, local.y, -local.z];
    h.look.forEach((s, i) => {
      s.goal = goal[i];
      this.pull(s);
      this.move(h, s, dt, true);
    });
    this._d.set(h.look[0].at, h.look[1].at, -Math.max(0.05, h.look[2].at)).normalize();
    head.quaternion.multiply(this._q.setFromUnitVectors(AHEAD, this._d));
    head.updateMatrixWorld(true);
  }

  // --- being hit ---

  /** The head and part of it at a point; `extra`: the size of what touches him. */
  at(point: THREE.Vector3, extra = 0): { id: string; head: boolean } | null {
    for (const h of this.heads) {
      if (h.state === 'waiting' || h.state === 'emerging' || h.state === 'dying' || h.state === 'dead') continue;
      if (Math.hypot(point.x - h.root.position.x, point.z - h.root.position.z) > h.length + 15 + extra) continue;
      const nodes = [...h.bones, h.mouth];
      let best = Infinity;
      let part = -1;
      for (let i = 0; i + 1 < nodes.length; i += 1) {
        const a = nodes[i].getWorldPosition(this._a);
        const ab = nodes[i + 1].getWorldPosition(this._b).sub(a);
        const t = clamp(this._p.copy(point).sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
        const d = a.addScaledVector(ab, t).distanceTo(point);
        if (d < best) {
          best = d;
          part = i;
        }
      }
      if (best <= THICK + extra) return { id: h.id, head: part >= 10 };
    }
    return null;
  }

  /** Where the head of this name is (for shots that seek it); false when it is gone. */
  headPlace(id: string, out: THREE.Vector3): boolean {
    const h = this.alive().find((x) => x.id === id);
    if (!h) return false;
    h.head.getWorldPosition(out);
    return true;
  }

  forEachTarget(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void {
    const still = new THREE.Vector3();
    for (const h of this.alive()) visit(h.head.getWorldPosition(new THREE.Vector3()), still);
  }

  damageAround(point: THREE.Vector3, radius: number, damage: number): boolean {
    const met = this.at(point, radius);
    if (met) this.hurt(met.id, damage, met.head);
    return met !== null;
  }

  /** 0x1011f130: any hit wears down his nerve; while he reels, only hits on the head count, and they take his health. */
  hurt(id: string, damage: number, onHead: boolean): void {
    const h = this.heads.find((x) => x.id === id);
    if (!h || !this.alive().includes(h)) return;
    if (h.state === 'vulnerable') {
      if (!onHead) return;
      h.hp -= damage;
      if (h.hp <= 0) this.die(h);
      return;
    }
    h.nerve -= damage;
    if (h.nerve > 0) return;
    h.committed = false;
    h.lower.goal = LOWER;
    h.upper.goal = UPPER;
    h.middle.goal = MIDDLE;
    this.act(h, 'vulnerable', 'reel', 'reel');
    h.timer = num(h.params.vulnerableSeconds, 4);
  }

  private die(h: Head): void {
    h.state = 'dying';
    h.time = 0;
    const at = h.head.getWorldPosition(new THREE.Vector3());
    const turn = h.root.quaternion.clone();
    this.sound(h, 'death');
    h.anim.play('death', 0, true);
    this.behead(h);
    for (const g of names(h.params.gibs)) this.effects.spawn(g, at, new THREE.Vector3(), turn);
    this.findCentre();
    this.eventBus.emit('enemy:killed', { entityId: h.id, enemyType: 'enemy_boss', killerId: 'player' });
  }

  /** The model without a head takes over for the death clip and stays. */
  private behead(h: Head): void {
    if (!h.headless || !h.headlessAnim) return;
    for (const c of h.root.children) if (c !== h.headless) c.visible = false;
    h.headless.visible = true;
    h.headlessAnim.play('death', 0, true);
    h.headlessAnim.update(h.state === 'dead' ? 10 : Math.min(h.time, 10));
  }
}
