import * as THREE from 'three';
import type { AnimationSystem } from '../render/AnimationSystem';
import type { RaycastHit } from '../core/types';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { EnemyActor } from './EnemyAI';

const LU = 4;
/** How far the body reaches down from the ceiling (m). */
const BODY = 0.62;
/** Read from the spider's own clips (m): the body's joint over its feet, where "Let Go" leaves it, how far "Land" goes. */
const JOINT = 0.32;
const LET_GO_DOWN = 1.13;
const LAND_DOWN = 1.27;
const LAND_FORWARD = 0.23;
/** The thread's model is this long (m). */
const WEB_LENGTH = 0.581;
const GRAVITY = 11.7188;

/** `strike`: "Hanging Attack"; `fall`: killed up there, it dies when it reaches the ground. */
export type HangPhase = 'hang' | 'let_go' | 'sink' | 'strike' | 'land' | 'fall';

export interface Hanging {
  phase: HangPhase;
  /** The ceiling above it (m). */
  ceiling: number;
  /** Where its thread holds it: the origin of its model. */
  readonly at: THREE.Vector3;
  /** Which way its back is turned while it sinks (radians). */
  yaw: number;
  readonly tilt: readonly [number, number];
  t: number;
  speed: number;
  spin: number;
  change: number;
  wait: number;
  falling: number;
  struck: boolean;
  headDown: boolean;
  /** The floor below it (m), looked up when it lets go. */
  ground: number;
  /** Too near the floor to turn over in time: the body starts lower by this much and evens out. */
  short: number;
  readonly dropRadius: number;
  readonly dropSpeed: number;
  readonly strikeClip: string | null;
  web: THREE.Object3D | null;
  webAsked: boolean;
  readonly webModel: string | null;
  killer: string;
}

export interface Crawler extends EnemyActor {
  readonly velocity: THREE.Vector3;
}

/**
 * Crawlers (class 0x28) placed nearer to a ceiling than to a floor hang there (dragon.rfl 0x100e5020): they walk upside
 * down, let go over Rynn ("Drop Radius", 0x100e52b0, 0x100e6030), come down head first on a thread (0x100e6480), strike
 * on the way ("Hanging Attack", 0x100e6ce0) and turn over just above the ground ("Land", 0x100e6890).
 */
export class CeilingCrawlers {
  private readonly webs = new Set<THREE.Object3D>();
  private readonly _from = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(
    private readonly collision: CollisionWorld,
    private readonly animation: AnimationSystem,
    private readonly loadModel: (path: string) => Promise<THREE.Object3D | null>,
  ) {}

  /** Null for one that stands on a floor (and in bundles before v23). */
  start(params: Record<string, unknown>, fields: Record<string, unknown> | null, id: string, x: number, z: number): Hanging | null {
    const from = params.hangsFrom;
    if (typeof from !== 'number' || !fields) return null;
    const num = (key: string, fallback: number): number => (typeof fields[key] === 'number' ? (fields[key] as number) : fallback);
    if (typeof params.web === 'string') void this.loadModel(params.web); // ready when it is needed
    const strike = (fields['Hanging Attack'] as { clip?: string } | undefined)?.clip;
    return {
      phase: 'hang', ceiling: from, at: new THREE.Vector3(x, from, z), yaw: 0,
      tilt: [Math.random() * 0.2 - 0.1, Math.random() * 0.2 - 0.1],
      t: 0, speed: 0, spin: 0, change: 0, wait: 0, falling: 0, struck: false, headDown: false, ground: -Infinity, short: 0,
      dropRadius: num('Drop Radius (lu)', 1) * LU, dropSpeed: num('Drop Speed (lu/s)', 1.5) * LU,
      strikeClip: strike ? this.animation.clipFrom(id, strike) : null,
      web: null, webAsked: false, webModel: typeof params.web === 'string' ? params.web : null, killer: '',
    };
  }

  /** One step. 'hang': it thinks and walks as usual; 'busy': done for this step; 'down': it stands; 'dead': it hit the ground. */
  step(enemy: Crawler, h: Hanging, dt: number, rynn: THREE.Vector3, hunting: boolean, touches: () => boolean, strike: () => void): 'hang' | 'busy' | 'down' | 'dead' {
    h.t += dt;
    h.wait = Math.max(0, h.wait - dt);
    const size = enemy.root.scale.x;
    if (h.phase === 'hang') {
      if (!hunting || Math.hypot(rynn.x - enemy.position.x, rynn.z - enemy.position.z) >= h.dropRadius) return 'hang';
      this.letGo(enemy, h);
    }
    if (h.phase === 'let_go') {
      if (h.t >= (this.animation.getClipDuration(enemy.id, 'let_go') ?? 0)) {
        h.headDown = true;
        enemy.root.userData.cut = true;
        h.yaw = enemy.facingYaw + Math.PI;
        h.at.y -= LET_GO_DOWN * size;
        this.sink(enemy, h);
        h.spin = (Math.random() * 2 - 1) * 0.4;
      }
    } else if (h.phase === 'sink') {
      h.change -= dt;
      if (h.change <= 0) {
        this.newPace(h);
        h.spin = (Math.random() * 2 - 1) * 0.8;
      }
      h.yaw += h.spin * dt;
      const lowest = h.ground + (JOINT + LAND_DOWN) * size;
      h.at.y = Math.max(h.at.y - h.speed * dt, Math.min(h.at.y, lowest));
      const away = Math.hypot(rynn.x - h.at.x, rynn.y + 1 - h.at.y, rynn.z - h.at.z);
      if (h.at.y <= lowest) this.land(enemy, h, size);
      else if (hunting && h.strikeClip && h.wait <= 0 && away < enemy.attackRange && this.animation.playMove(enemy.id, h.strikeClip)) {
        h.phase = 'strike';
        h.t = 0;
        h.struck = false;
      }
    } else if (h.phase === 'strike') {
      if (!h.struck && touches()) {
        h.struck = true;
        strike();
      }
      if (h.t >= (this.animation.getClipDuration(enemy.id, h.strikeClip ?? '') ?? 0)) {
        h.wait = 1; // before it strikes again (estimate)
        this.sink(enemy, h);
      }
    } else if (h.phase === 'land') {
      if (h.t >= (this.animation.getClipDuration(enemy.id, 'land') ?? 0)) {
        enemy.position.x -= Math.sin(enemy.facingYaw) * LAND_FORWARD * size;
        enemy.position.z -= Math.cos(enemy.facingYaw) * LAND_FORWARD * size;
        this.stand(enemy, h);
        return 'down';
      }
    } else {
      h.falling += GRAVITY * dt;
      const ground = h.ground;
      h.at.y -= h.falling * dt;
      if (h.at.y <= ground + BODY * size || h.at.y < h.ceiling - 200) {
        h.at.y = Math.max(ground, h.ceiling - 200);
        if (h.headDown) enemy.facingYaw = h.yaw;
        enemy.position.copy(h.at);
        this.stand(enemy, h);
        return 'dead';
      }
    }
    this.pose(enemy, h);
    return 'busy';
  }

  /** Struck: it lets go, again if it hangs on its thread already (0x100e7a20). While it lands it goes on landing (our choice). */
  struck(enemy: Crawler, h: Hanging): void {
    if (h.phase === 'land' || h.phase === 'fall') return;
    if (h.headDown) {
      h.headDown = false;
      enemy.root.userData.cut = true;
      enemy.facingYaw = h.yaw - Math.PI;
      h.at.y = Math.min(h.ceiling, h.at.y + JOINT * enemy.root.scale.x);
    }
    this.letGo(enemy, h);
  }

  /** Killed up there it falls (0x100e7bc0). False: it is as good as down, it dies where it is. */
  killed(enemy: Crawler, h: Hanging, killer: string): boolean {
    if (h.phase === 'land') {
      this.stand(enemy, h);
      return false;
    }
    if (h.phase === 'hang') this.settle(enemy, h);
    h.phase = 'fall';
    h.falling = 0;
    h.killer = killer;
    this.drop(h);
    return true;
  }

  /** Creeps along the ceiling; at its end, or at a wall, it stays. */
  creep(enemy: Crawler, h: Hanging, dt: number): void {
    const dx = enemy.velocity.x * dt;
    const dz = enemy.velocity.z * dt;
    const way = Math.hypot(dx, dz);
    enemy.velocity.y = 0;
    if (way > 1e-5) {
      this._from.set(enemy.position.x, h.ceiling - BODY / 2, enemy.position.z);
      this.collision.raycast(this._from, this._dir.set(dx / way, 0, dz / way), way + 0.45, this._hit);
      let free = !this._hit.hit;
      if (free) {
        this._from.set(enemy.position.x + dx, h.ceiling - 1, enemy.position.z + dz);
        this.collision.raycast(this._from, this._dir.set(0, 1, 0), 2, this._hit);
        free = this._hit.hit;
      }
      if (free) {
        enemy.position.x += dx;
        enemy.position.z += dz;
        h.ceiling = this._hit.point.y;
      } else {
        enemy.velocity.x = 0;
        enemy.velocity.z = 0;
      }
    }
    h.at.set(enemy.position.x, h.ceiling, enemy.position.z);
    this.pose(enemy, h);
  }

  /** Puts the model where it is; `position` is the lowest point of its body, as for the others. */
  pose(enemy: Crawler, h: Hanging): void {
    const root = enemy.root;
    const size = root.scale.x;
    if (h.phase === 'land') {
      root.position.set(enemy.position.x, enemy.position.y + LAND_DOWN * size - h.short * Math.max(0, 1 - h.t / 0.5), enemy.position.z);
      root.rotation.set(0, enemy.facingYaw, 0, 'XYZ');
    } else if (h.headDown) {
      root.position.copy(h.at);
      root.rotation.set(-Math.PI / 2, h.yaw, 0, 'YXZ');
      enemy.position.set(h.at.x, h.at.y - BODY * size, h.at.z);
    } else {
      root.position.copy(h.at);
      root.rotation.set(h.tilt[0], enemy.facingYaw, Math.PI + h.tilt[1], 'YXZ');
      enemy.position.set(h.at.x, h.at.y - BODY * size, h.at.z);
    }
    if (!h.web) return;
    const from = this._from.copy(h.at);
    const joint = root.getObjectByName('j_00_mspider');
    if (joint) joint.getWorldPosition(from);
    h.web.visible = root.visible;
    h.web.position.copy(from);
    h.web.scale.set(1, Math.max(0.01, (h.ceiling - from.y) / WEB_LENGTH), 1);
  }

  /** Out of sight, or gone: the thread goes with it. */
  hide(h: Hanging): void {
    if (h.web) h.web.visible = false;
  }

  drop(h: Hanging): void {
    if (!h.web) return;
    h.web.removeFromParent();
    this.webs.delete(h.web);
    h.web = null;
  }

  clear(): void {
    for (const web of this.webs) web.removeFromParent();
    this.webs.clear();
  }

  private letGo(enemy: Crawler, h: Hanging): void {
    if (h.phase === 'hang') this.settle(enemy, h);
    h.phase = 'let_go';
    h.t = 0;
    enemy.velocity.set(0, 0, 0);
    this.animation.playMove(enemy.id, 'let_go', undefined, false, 0.2);
    if (h.webAsked || !h.webModel) return;
    h.webAsked = true;
    void this.loadModel(h.webModel).then((web) => {
      const parent = enemy.root.parent;
      if (!web || !parent || enemy.hp <= 0 || h.phase === 'land' || h.phase === 'fall') return;
      h.web = web;
      this.webs.add(web);
      parent.add(web);
    });
  }

  private sink(enemy: Crawler, h: Hanging): void {
    const first = h.phase === 'let_go';
    h.phase = 'sink';
    h.t = 0;
    this.newPace(h);
    this.animation.loopMove(enemy.id, 'walk', first ? -1 : 0.15);
  }

  /** 25 to 100 % of "Drop Speed", for 0.75 to 3 seconds. */
  private newPace(h: Hanging): void {
    h.speed = h.dropSpeed * (0.25 + Math.random() * 0.75);
    h.change = 0.75 + Math.random() * 2.25;
  }

  private land(enemy: Crawler, h: Hanging, size: number): void {
    h.short = Math.max(0, h.ground + (JOINT + LAND_DOWN) * size - h.at.y);
    h.phase = 'land';
    h.t = 0;
    enemy.root.userData.cut = true;
    h.headDown = false;
    enemy.facingYaw = h.yaw;
    enemy.position.set(h.at.x - Math.sin(h.yaw) * JOINT * size, h.ground, h.at.z - Math.cos(h.yaw) * JOINT * size);
    this.drop(h);
    this.animation.playMove(enemy.id, 'land', undefined, false, 0.2, -1);
  }

  private stand(enemy: Crawler, h: Hanging): void {
    this.drop(h);
    enemy.velocity.set(0, 0, 0);
    enemy.root.userData.cut = true;
    enemy.root.position.copy(enemy.position);
    enemy.root.rotation.set(0, enemy.facingYaw, 0, 'XYZ');
    this.animation.endMove(enemy.id, true);
  }

  /** From here on it goes straight down. */
  private settle(enemy: Crawler, h: Hanging): void {
    h.at.set(enemy.position.x, h.ceiling, enemy.position.z);
    h.ground = this.collision.footing(h.at.x, h.ceiling - 0.1, h.at.z, 0, 80)?.y ?? -Infinity;
  }
}
