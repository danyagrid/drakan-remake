import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { CollisionWorld } from './CollisionWorld';
import { freeSkeletons } from '../render/AnimationSystem';
import type { EffectNode } from './EffectSystem';

type Fields = Record<string, unknown>;

const FLOCK = 0x41;
const SHIP = 0x82;
const DROPLET = 0x90;
const LU = 4;
const WU = LU / 2048;
/** Behaviour types of class Boids, field 9. */
const PERCHING = 2;
const BATS = 3;
const FISH = 4;
/** A flock is calculated only this near the camera (the original likewise only updates what is in range). */
const NEAR_M = 160;
const MAX_LOOPS = 6;

interface Boid {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationAction>;
  at: THREE.Vector3;
  velocity: THREE.Vector3;
}

interface Flock {
  node: EffectNode;
  type: number;
  home: THREE.Vector3;
  centre: THREE.Vector3;
  drift: THREE.Vector3;
  turnIn: number;
  speed: number;
  cohesion: number;
  sensor: number;
  collide: number;
  detect: number;
  scan: number;
  boids: Boid[];
  /** Perching birds: the tree they fly to, one bird after the other vanishing in it. */
  goal: THREE.Vector3 | null;
  resting: boolean;
  wait: number;
  next: number;
  appear: boolean;
  hanging: boolean;
  sounds: string[];
  playMode: number;
  /** Tree tops, from the exporter. */
  perches: THREE.Vector3[];
  quiet: [number, number];
  soundIn: number;
  stopSound: (() => void) | null;
}

interface Ship {
  root: THREE.Object3D;
  path: THREE.CatmullRomCurve3 | null;
  length: number;
  gone: number;
  speed: number;
  id: number;
  /** Sailing; one whose first way point says "Move To When..." 3 lies there until "Move to WayPoint" comes (0x1011c460, 0x1011c6b0). */
  going: boolean;
  /** The last way point's "Message to send" and what it goes to (the toggler that takes the pirate ships away). */
  end: { targets: number[]; message: number } | null;
}

/** [sailing, metres sailed, visible] by node id. */
export type ShipState = Record<string, [boolean, number, boolean]>;
const MSG_MOVE_TO_WAYPOINT = 7;
const WHEN_TOLD = 3;

interface Drip {
  at: THREE.Vector3;
  period: number;
  deviation: number;
  left: number;
}

export interface AmbientHooks {
  playAt(file: string, at: THREE.Vector3): void;
  loopSound(file: string, at: THREE.Vector3): () => void;
  drop(at: THREE.Vector3): void;
  send(targets: readonly number[], message: number): void;
}

/**
 * Small life of the levels, after dragon.rfl: Boids (class 0x41, 0x10089530…0x1008c0b0: birds, bats, fish), the Way Point
 * Follower (0x82, 0x1011b570: ships) and Water Droplets (0x90, 0x1009c9d0). See ORIGINAL_ENGINE_NOTES.md.
 */
export class AmbientSystem {
  private readonly flocks: Flock[] = [];
  private readonly ships: Ship[] = [];
  private readonly drips: Drip[] = [];
  private readonly group = new THREE.Group();
  private serial = 0;
  private readonly _a = new THREE.Vector3();
  private readonly _b = new THREE.Vector3();
  private readonly _c = new THREE.Vector3();
  private readonly _hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(
    scene: THREE.Object3D,
    private readonly collision: CollisionWorld,
    private readonly hooks: AmbientHooks,
  ) {
    this.group.name = 'ambient';
    scene.add(this.group);
  }

  /** A script's message to a ship. */
  receive(id: number, msg: number): void {
    if (msg !== MSG_MOVE_TO_WAYPOINT) return;
    for (const s of this.ships) if (s.id === id) s.going = true;
  }

  /** A visibility toggler shows, hides or (null) turns it round. */
  show(id: number, visible: boolean | null): void {
    for (const s of this.ships) if (s.id === id) s.root.visible = visible ?? !s.root.visible;
  }

  getState(): ShipState {
    return Object.fromEntries(this.ships.map((s) => [s.id, [s.going, s.gone, s.root.visible]]));
  }

  applyState(state: ShipState | undefined): void {
    for (const s of this.ships) {
      const kept = state?.[s.id];
      if (!kept) continue;
      [s.going, s.gone, s.root.visible] = kept;
      if (!s.path || s.gone <= 0) continue;
      s.path.getPointAt(Math.min(1, s.gone / s.length), s.root.position);
      const t = s.path.getTangentAt(Math.min(1, s.gone / s.length), this._a);
      s.root.rotation.set(0, Math.atan2(-t.x, -t.z), 0);
    }
  }

  private classes: Record<string, { rfl?: number; fields?: Fields }> = {};

  clear(): void {
    this.serial += 1;
    for (const f of this.flocks) {
      f.stopSound?.();
      for (const b of f.boids) b.mixer?.stopAllAction();
    }
    freeSkeletons(this.group);
    this.group.clear();
    this.flocks.length = this.ships.length = this.drips.length = 0;
  }

  async load(
    nodes: readonly EffectNode[],
    classes: Record<string, { rfl?: number; fields?: Fields }>,
    assets: IAssetProvider,
    model: (cls: string) => string | null,
  ): Promise<void> {
    this.clear();
    const serial = this.serial;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    this.classes = classes;
    for (const node of nodes) {
      const c = classes[node.class];
      const f = { ...(c?.fields ?? {}), ...(node.fields ?? {}) };
      const at = new THREE.Vector3(...node.position);
      if (c?.rfl === DROPLET) {
        this.drips.push({ at: at.clone().setY(at.y - 10 * WU), period: num(f['Period (s)'], 2), deviation: num(f['Deviation (+/- s)'], 0), left: Math.random() * 4 });
        continue;
      }
      if (c?.rfl !== FLOCK && c?.rfl !== SHIP) continue;
      const file = model(node.class);
      const gltf = file ? await assets.loadGltf(file) : null;
      if (serial !== this.serial) return;
      if (!gltf) continue;
      if (c.rfl === SHIP) this.addShip(node, byId, f, gltf.scene);
      else this.addFlock(node, f, at, gltf.scene, gltf.animations);
    }
  }

  private addShip(node: EffectNode, byId: Map<number, EffectNode>, f: Fields, model: THREE.Object3D): void {
    const root = model.clone();
    root.position.set(...node.position);
    if (node.rotation) root.rotation.set(node.rotation[0], node.rotation[1], node.rotation[2], 'XYZ');
    this.group.add(root);
    const points: THREE.Vector3[] = [root.position.clone()];
    const seen = new Set<number>([node.id]);
    let first: EffectNode | null = null, last: EffectNode | null = null;
    for (let n = (node.links ?? []).map((i) => byId.get(i)).find((m) => m?.kind === 'waypoint'); n && !seen.has(n.id);) {
      seen.add(n.id);
      first ??= n;
      last = n;
      points.push(new THREE.Vector3(...n.position));
      n = (n.links ?? []).map((i) => byId.get(i)).find((m) => m?.kind === 'waypoint');
    }
    const field = (n: EffectNode | null, name: string): unknown => n?.fields?.[name] ?? (n ? this.classes[n.class]?.fields?.[name] : undefined);
    const targets = (last?.links ?? []).filter((i) => byId.get(i)?.kind !== 'waypoint');
    // "Use spline interpolation?": a curve through the waypoints, sailed at "Velocity (lu)" per second.
    const path = points.length > 1 ? new THREE.CatmullRomCurve3(points, false, 'catmullrom', num(f['Use spline interpolation?'], 1) ? 0.5 : 0) : null;
    this.ships.push({ root, path, length: path?.getLength() ?? 0, gone: 0, speed: num(f['Velocity (lu)'], 1) * LU, id: node.id,
      going: num(field(first, 'Move To When...'), 0) !== WHEN_TOLD,
      end: targets.length ? { targets, message: num(field(last, 'Message to send'), 0) } : null });
  }

  private addFlock(node: EffectNode, f: Fields, at: THREE.Vector3, model: THREE.Object3D, animations: THREE.AnimationClip[]): void {
    const spread = num(f['Initial Spread Distance (wu)'], 500) * WU;
    const type = num(f['Behavior Type'], 1);
    const home = at.clone();
    if (type === BATS) {
      // They hang from the ceiling above the marker.
      this._hit.hit = false;
      this.collision.raycast(at, this._a.set(0, 1, 0), 60, this._hit);
      if (this._hit.hit) home.y = this._hit.point.y;
    }
    const boids: Boid[] = [];
    for (let i = 0; i < num(f['Population Size'], 10); i += 1) {
      const root = SkeletonUtils.clone(model);
      root.traverse((o) => { o.frustumCulled = true; });
      const mixer = animations.length ? new THREE.AnimationMixer(root) : null;
      const clips = new Map(animations.map((a) => [a.name, mixer!.clipAction(a)] as const));
      const p = home.clone().add(this._a.set(rand() * spread, type === BATS ? 0 : rand() * spread * (type === FISH ? 0.2 : 1), rand() * spread));
      if (type === BATS) {
        this._hit.hit = false;
        this.collision.raycast(this._b.copy(p).setY(at.y), this._a.set(0, 1, 0), 60, this._hit);
        if (this._hit.hit) p.y = this._hit.point.y;
        else p.copy(home);
      }
      root.position.copy(p);
      this.group.add(root);
      const boid = { root, mixer, clips, at: p, velocity: new THREE.Vector3() };
      play(boid, type === BATS ? 'hanging' : 'flying');
      boids.push(boid);
    }
    this.flocks.push({
      node, type, home, centre: home.clone(), drift: new THREE.Vector3(rand(), 0, rand()), turnIn: 0,
      speed: num(f['Movement Speed (lu/s)'], 0.5) * LU, cohesion: num(f['Cohesion Factor'], 0.5),
      sensor: num(f['Boid Sensor Range (wu)'], 600) * WU, collide: num(f['Boid Collide Range (wu)'], 200) * WU,
      detect: num(f['Bat Detection Range (lu)'], 3) * LU, scan: num(f['Bird Scan Range (lu)'], 7) * LU,
      boids, goal: null, resting: false, wait: 5 + Math.random() * 10, next: 0, appear: false, hanging: type === BATS,
      sounds: (Array.isArray(f.Sounds) ? f.Sounds : [f.Sounds]).map((s) => (s as { sound?: string } | null)?.sound).filter((s): s is string => !!s),
      playMode: num(f['Play Mode'], 0), quiet: [num(f['Minimum Silence Interval (s)'], 3), num(f['Maximum Silence Interval (s)'], 10)],
      soundIn: 0, stopSound: null, perches: (node.perches ?? []).map((p) => new THREE.Vector3(...p)),
    });
  }

  fixedUpdate(dt: number, player: THREE.Vector3 | null, eye: THREE.Vector3): void {
    for (const d of this.drips) {
      d.left -= dt;
      if (d.left > 0) continue;
      d.left = Math.max(0.1, d.period + rand() * d.deviation);
      if (d.at.distanceTo(eye) < 40) this.hooks.drop(d.at);
    }
    for (const s of this.ships) {
      if (!s.going || !s.path || s.gone >= s.length) continue;
      s.gone = Math.min(s.length, s.gone + s.speed * dt);
      const u = s.gone / s.length;
      s.path.getPointAt(u, s.root.position);
      const t = s.path.getTangentAt(Math.min(1, u), this._a);
      s.root.rotation.set(0, Math.atan2(-t.x, -t.z), 0);
      if (s.gone >= s.length && s.end) this.hooks.send(s.end.targets, s.end.message);
    }
    for (const f of this.flocks) {
      const away = f.centre.distanceTo(eye);
      const near = away < NEAR_M;
      for (const b of f.boids) if (!near) b.root.visible = false;
      if (!near) {
        f.stopSound?.();
        f.stopSound = null;
        continue;
      }
      this.sound(f, dt, away);
      this.lead(f, dt, player);
      if (!f.hanging) this.flock(f, dt);
      f.boids.forEach((b, i) => {
        const out = f.resting || (f.goal !== null && !f.appear && i < f.next) || (f.appear && i >= f.next);
        b.root.visible = !out;
        if (b.root.visible) b.mixer?.update(dt);
      });
    }
  }

  private sound(f: Flock, dt: number, away: number): void {
    if (!f.sounds.length || f.resting || f.hanging) {
      f.stopSound?.();
      f.stopSound = null;
      return;
    }
    if (f.playMode === 0) {
      // Continuous: only near enough to be heard, never too many at once.
      if (!f.stopSound && away < 30 && this.flocks.filter((x) => x.stopSound).length < MAX_LOOPS) f.stopSound = this.hooks.loopSound(f.sounds[0], f.centre);
      else if (f.stopSound && away > 40) {
        f.stopSound();
        f.stopSound = null;
      }
      return;
    }
    f.soundIn -= dt;
    if (f.soundIn > 0) return;
    f.soundIn = f.quiet[0] + Math.random() * Math.max(0, f.quiet[1] - f.quiet[0]);
    this.hooks.playAt(f.sounds[Math.floor(Math.random() * f.sounds.length)], f.centre);
  }

  /** Where the flock as a whole is going (0x1008aa50). */
  private lead(f: Flock, dt: number, player: THREE.Vector3 | null): void {
    f.turnIn -= dt;
    const c = f.centre;
    if (f.type === BATS) {
      // They hang until Rynn comes inside "Bat Detection Range", swarm round her, and go back when she has left.
      const seen = player !== null && f.home.distanceTo(player) <= Math.max(f.detect, 0.5) + 2;
      if (seen && f.hanging) {
        f.hanging = false;
        for (const b of f.boids) play(b, 'flying');
      } else if (!seen && !f.hanging && c.distanceTo(f.home) < 300 * WU) {
        f.hanging = true;
        for (const b of f.boids) {
          b.velocity.set(0, 0, 0);
          play(b, 'hanging');
        }
        this.hangUp(f);
        return;
      }
      if (f.hanging) return;
      if (f.turnIn < 0) {
        f.turnIn = 0.2 + Math.random() * 0.3;
        // Every second time a random turn, otherwise towards her, or home when she is gone.
        if (seen && Math.random() < 0.5) f.drift.set(rand(), rand(), rand()).normalize();
        else f.drift.copy(seen && player ? this._a.copy(player).setY(player.y + 1.5) : f.home).sub(c).normalize();
      }
    } else if (f.type === PERCHING && f.perches.length) {
      if (f.appear || (f.goal && f.next > 0)) {
        // One bird every fifth of a second goes into the tree or comes out of it.
        f.wait -= dt;
        if (f.wait < 0) {
          f.next += 1;
          f.wait = 0.2;
          if (f.next >= f.boids.length) {
            f.next = 0;
            if (f.appear) f.appear = false;
            else {
              f.resting = true;
              f.goal = null;
            }
            f.wait = 5 + Math.random() * 10;
          }
        }
        if (!f.appear) return;
      } else {
        f.wait -= dt;
        if (f.resting) {
          if (f.wait > 0) return;
          f.resting = false;
          f.appear = true;
          f.next = 0;
          f.wait = 0.2;
          for (const b of f.boids) b.at.copy(c);
        } else if (!f.goal && f.wait < 0) {
          const found = f.perches.filter((t) => t.distanceTo(c) > 1 && t.distanceTo(c) <= f.scan);
          f.goal = found.length ? found[Math.floor(Math.random() * found.length)] : null;
          if (!f.goal) f.wait = 5 + Math.random() * 10;
        } else if (f.goal && c.distanceTo(f.goal) <= 300 * WU + 0.5) {
          f.next = 1;
          f.wait = 0.2;
        }
      }
      if (f.turnIn < 0) {
        f.turnIn = 0.2 + Math.random() * 1.3;
        if (!f.goal || Math.random() < 0.5) f.drift.set(rand(), rand() * 0.5, rand()).normalize();
        else f.drift.copy(f.goal).sub(c).normalize();
        if (!f.goal && c.distanceTo(f.home) > f.scan) f.drift.copy(f.home).sub(c).normalize();
      }
    } else if (f.type === FISH) {
      if (f.turnIn < 0) {
        f.turnIn = 0.2 + Math.random() * 1.3;
        f.drift.set(rand(), Math.random() * 0.2 - 0.1, rand()).normalize();
      }
    } else {
      // Type 1 follows the object it hangs on; without one it stays.
      return;
    }
    const step = f.speed * dt;
    this._hit.hit = false;
    this.collision.raycast(c, f.drift, step + 1, this._hit);
    if (this._hit.hit) {
      f.drift.reflect(this._hit.normal);
      return;
    }
    c.addScaledVector(f.drift, step);
    if (f.type === FISH) c.y = Math.min(c.y, f.home.y);
    else {
      // At least 500 wu above the ground and below the ceiling.
      this._hit.hit = false;
      this.collision.raycast(c, this._a.set(0, -1, 0), 500 * WU, this._hit);
      if (this._hit.hit) c.y = this._hit.point.y + 500 * WU;
      this._hit.hit = false;
      this.collision.raycast(c, this._a.set(0, 1, 0), 500 * WU, this._hit);
      if (this._hit.hit) c.y = Math.min(c.y, this._hit.point.y - 500 * WU);
    }
  }

  private hangUp(f: Flock): void {
    f.centre.copy(f.home);
    for (const b of f.boids) {
      this._hit.hit = false;
      this.collision.raycast(b.at, this._a.set(0, 1, 0), 60, this._hit);
      if (this._hit.hit) b.at.y = this._hit.point.y;
      else b.at.copy(f.home);
      b.root.position.copy(b.at);
      b.root.rotation.set(0, Math.random() * Math.PI * 2, 0);
    }
  }

  /** The three flock forces of 0x10089620: with the others' heading, to their middle, and apart; plus back to the flock's own place. */
  private flock(f: Flock, dt: number): void {
    const n = f.boids.length;
    const sensor2 = f.sensor * f.sensor;
    const collide2 = Math.max(1e-6, f.collide * f.collide);
    const heading = this._a;
    const middle = this._b;
    const apart = this._c;
    const pull = new THREE.Vector3();
    for (const b of f.boids) {
      heading.set(0, 0, 0);
      middle.set(0, 0, 0);
      apart.set(0, 0, 0);
      let align = 0;
      let push = 0;
      let count = 0;
      for (const o of f.boids) {
        if (o === b) continue;
        pull.copy(o.at).sub(b.at);
        const d2 = pull.lengthSq();
        if (d2 > sensor2) continue;
        count += 1;
        middle.add(o.at);
        if (d2 < collide2) {
          const w = (1 - Math.sqrt(d2) / f.collide) ** 3 * 20;
          if (w > push) {
            push = w;
            apart.copy(pull).negate();
          }
        }
        align += (1 - d2 / sensor2) / n;
        if (o.velocity.lengthSq() > 1e-9) heading.addScaledVector(pull.copy(o.velocity).normalize(), 1 / n);
      }
      if (apart.lengthSq() > 1e-9) apart.normalize();
      let together = 0;
      if (count > 0) {
        middle.multiplyScalar(1 / count).sub(b.at);
        together = f.cohesion * Math.min(1, middle.lengthSq() / collide2);
        if (middle.lengthSq() > 1e-9) middle.normalize();
      }
      pull.copy(f.centre).sub(b.at);
      let back = pull.lengthSq() / collide2;
      if (back > 2) {
        back = f.cohesion * Math.min(5, back);
        together *= Math.max(0, (back - 2) * 0.5 + 1);
      }
      if (pull.lengthSq() > 1e-9) pull.normalize();
      if (push > 0) {
        const ease = 1 / (push + 1);
        align *= ease;
        together *= ease;
        back *= ease;
      }
      b.velocity.addScaledVector(
        pull.multiplyScalar(back).addScaledVector(middle, together).addScaledVector(heading, align).addScaledVector(apart, push),
        f.speed * dt,
      );
      const top = f.speed * (back > 4 ? 2.4 : 2);
      if (b.velocity.length() > f.speed * 2) b.velocity.setLength(top);
      if (f.type === FISH) {
        // Fish never swim steeply up or down.
        const v = b.velocity.length();
        if (v > 0 && Math.abs(b.velocity.y) / v > 0.5) {
          b.velocity.y = Math.sign(b.velocity.y) * 0.5 * v;
          b.velocity.setLength(v);
        }
      }
    }
    for (const b of f.boids) {
      b.at.addScaledVector(b.velocity, dt);
      b.root.position.copy(b.at);
      if (b.velocity.lengthSq() > 1e-6) {
        const v = b.velocity;
        b.root.rotation.set(Math.asin(Math.max(-1, Math.min(1, v.y / v.length()))) * 0.6, Math.atan2(-v.x, -v.z), 0, 'YXZ');
      }
    }
  }
}

function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function rand(): number {
  return Math.random() * 2 - 1;
}

function play(b: Boid, name: string): void {
  const next = b.clips.get(name) ?? b.clips.values().next().value;
  if (!next || next.isRunning()) return;
  for (const a of b.clips.values()) a.stop();
  next.play();
  next.time = Math.random() * next.getClip().duration;
}
