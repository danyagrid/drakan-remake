import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { EnemyBalance, RaycastHit } from '../core/types';
import { ClipPlayer } from '../modes/flight/ClipPlayer';
import type { CapsuleResolution, CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity } from '../world/WorldManager';
import type { Navaros } from './Navaros';

interface Flyer {
  id: string;
  root: THREE.Group;
  anim: ClipPlayer;
  home: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  aggro: number;
  orbit: number;
  angle: number;
  speed: number;
  damage: number;
  cooldown: number;
  radius: number;
  /** Half its width in the air: this much stays clear of the walls. */
  room: number;
  wide: number;
  dead: boolean;
  /** Hidden until a script message, a scene or (old bundles) a trigger shows it. */
  dormant: boolean;
  startedDormant: boolean;
  /** Seconds a one-shot clip still runs; time since death once dead. */
  busy: number;
}

export type FlyerShot = (from: THREE.Vector3, direction: THREE.Vector3, damage: number) => void;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

/** Dragons, drones and succubi: they wait, close in, circle their target and spit fire. */
export class EnemyDragons {
  private readonly flyers: Flyer[] = [];
  private readonly wakes = new Map<string, string[]>();
  private readonly _to = new THREE.Vector3();
  private readonly _want = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  private readonly _solve: CapsuleResolution = { grounded: false, hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3(0, 1, 0) };

  /** The last enemy is hit, aimed at and woken by the same ways as the flyers. */
  boss: Navaros | null = null;

  constructor(
    private readonly collision: CollisionWorld,
    private readonly eventBus: EventBus,
  ) {
    eventBus.on('trigger:entered', ({ triggerId }) => {
      if (this.scripted) return; // the level's scripts send the message themselves
      for (const id of this.wakes.get(triggerId) ?? []) this.appear(id);
    });
  }

  private scripted = false;

  /** Who may make a sound here (gameplay/CreatureVoices.ts). */
  getFlyers(): ReadonlyArray<{ readonly id: string; readonly root: THREE.Object3D; readonly dead: boolean; readonly dormant: boolean }> {
    return this.flyers;
  }

  /** The level has scripts: they wake flyers, not the triggers' target lists (those are for old bundles). */
  setScripted(scripted: boolean): void {
    this.scripted = scripted;
  }

  has(id: string): boolean {
    return this.flyers.some((f) => f.id === id) || this.boss?.has(id) === true;
  }

  /** Show a hidden one, where a scene leaves it. False when it is unknown, dead or already there. */
  appear(id: string, position: readonly number[] | null = null, yaw: number | null = null): boolean {
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead || !f.dormant) return false;
    f.dormant = false;
    f.root.visible = true;
    if (position) {
      f.root.position.set(position[0], position[1], position[2]);
      f.home.copy(f.root.position);
    }
    if (yaw !== null) f.root.rotation.y = yaw;
    return true;
  }

  /** A scene took it away: hidden again until something shows it. */
  vanish(id: string): boolean {
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead) return false;
    f.dormant = true;
    f.startedDormant = true;
    f.root.visible = false;
    this.gone.add(id);
    return true;
  }

  /** Taken away by a scene, for the save. */
  getGoneIds(): string[] {
    return [...this.gone].filter((id) => this.flyers.some((f) => f.id === id && f.dormant && !f.dead));
  }

  private readonly gone = new Set<string>();

  /** A script message, by the rules all creatures share (dragon.rfl 0x100f5a90 / 0x101164a0). */
  receiveMessage(id: string, msg: number): void {
    this.boss?.receiveMessage(id, msg);
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead) return;
    if (msg === 5 || msg === 9) {
      if (f.dormant) {
        f.dead = true; // ends unseen
        this.eventBus.emit('enemy:killed', { entityId: f.id, enemyType: 'enemy_dragon', killerId: 'script' });
      } else {
        this.hurt(f, Infinity, 'script');
      }
    } else if (msg === 1 || msg === 6 || msg === 8 || msg === 0x1004) {
      this.appear(id);
    }
  }

  getDefeatedIds(): string[] {
    return [...this.flyers.filter((f) => f.dead).map((f) => f.id), ...(this.boss?.getDefeatedIds() ?? [])];
  }

  getWokenIds(): string[] {
    return [...this.flyers.filter((f) => !f.dormant && f.startedDormant).map((f) => f.id), ...(this.boss?.getWokenIds() ?? [])];
  }

  /** For a loaded game: who had come out, and who is dead. */
  applyState(defeated: readonly string[], woken: readonly string[], gone: readonly string[] = []): void {
    this.boss?.applyState(defeated, woken);
    for (const id of gone) this.vanish(id);
    for (const id of woken) this.appear(id);
    for (const f of this.flyers) {
      if (!defeated.includes(f.id)) continue;
      f.dead = true;
      f.root.visible = false;
    }
  }

  spawn(entities: readonly SpawnedEntity[], balance: Record<string, EnemyBalance>): void {
    this.clear();
    this.boss?.spawn(entities);
    for (const { def, root, bodyPivot, clips } of entities) {
      if (def.type === 'trigger' && Array.isArray(def.params.targets)) {
        this.wakes.set(def.id, def.params.targets.map(String));
      }
      if (def.type !== 'enemy_dragon') {
        continue;
      }
      const stats = balance[`enemy_${String(def.params.species)}`];
      const size = new THREE.Box3().setFromObject(root).getSize(this._to);
      const height = size.y;
      const span = Math.max(size.x, size.z);
      const anim = new ClipPlayer(bodyPivot, clips);
      anim.play('idle', 0);
      root.rotation.order = 'YXZ';
      root.visible = def.params.dormant !== true;
      this.flyers.push({
        id: def.id,
        root,
        anim,
        home: root.position.clone(),
        velocity: new THREE.Vector3(),
        hp: num(def.params.hp, 50),
        aggro: num(def.params.aggroRadius, 100),
        orbit: THREE.MathUtils.clamp(num(def.params.flightRadius, 16), 10, 30),
        angle: this.flyers.length * 2.4,
        speed: Math.min(16, stats?.moveSpeed.value ?? 12),
        damage: Math.max(3, num(def.params.damage, 5)),
        cooldown: 2 + (this.flyers.length % 5) * 0.6,
        radius: THREE.MathUtils.clamp(height * 0.6, 1.2, 4),
        room: this.roomAt(root.position, THREE.MathUtils.clamp(span * 0.4, 1.2, 4.5)),
        wide: THREE.MathUtils.clamp(span * 0.4, 1.2, 4.5),
        dead: false,
        dormant: def.params.dormant === true,
        startedDormant: def.params.dormant === true,
        busy: 0,
      });
    }
  }

  fixedUpdate(dt: number, target: THREE.Vector3, targetAlive: boolean, shoot: FlyerShot): void {
    for (const f of this.flyers) {
      if (!f.root.visible) {
        continue; // dormant until a trigger shows it, or gone
      }
      const pos = f.root.position;
      if (f.dead) {
        this.fall(f, dt);
        continue;
      }
      this._to.subVectors(target, pos);
      const dist = this._to.length();
      const hunting = targetAlive && dist <= f.aggro;
      if (dist < 160) {
        f.anim.update(dt);
      }
      if (!hunting && pos.distanceToSquared(f.home) < 4) {
        f.anim.play('idle', 0.3);
        continue;
      }

      if (hunting) {
        f.angle += dt * (f.speed / f.orbit) * 0.6;
        this._want.set(
          target.x + Math.cos(f.angle) * f.orbit,
          target.y + 4 + Math.sin(f.angle * 1.7) * 3,
          target.z + Math.sin(f.angle) * f.orbit,
        );
      } else {
        this._want.copy(f.home);
      }
      this._want.sub(pos);
      const far = this._want.length();
      this._want.multiplyScalar(far > 0.01 ? Math.min(f.speed, far * 1.5) / far : 0);
      f.velocity.lerp(this._want, 1 - Math.exp(-2.2 * dt));

      let speed = f.velocity.length();
      if (speed > 0.2) {
        this._dir.copy(f.velocity).divideScalar(speed);
        this.collision.raycast(pos, this._dir, speed * dt + f.radius, this._hit);
        if (this._hit.hit) {
          // Slide along the wall and move on around the circle.
          f.velocity.addScaledVector(this._hit.normal, Math.max(0, -f.velocity.dot(this._hit.normal)) + 1);
          f.angle += dt * 2;
          speed = f.velocity.length();
        }
        pos.addScaledVector(f.velocity, dt);
        this.keepOut(f, dt);
      }

      const look = hunting && dist < f.orbit * 2 ? this._to : f.velocity;
      const yaw = Math.atan2(-look.x, -look.z);
      const turn = Math.atan2(Math.sin(yaw - f.root.rotation.y), Math.cos(yaw - f.root.rotation.y));
      f.root.rotation.set(0, f.root.rotation.y + turn * Math.min(1, dt * 4), THREE.MathUtils.clamp(turn * 0.5, -0.5, 0.5));

      f.busy = Math.max(0, f.busy - dt);
      if (f.busy <= 0) {
        f.anim.play(speed > 5 ? 'run' : 'idle', 0.3);
      }

      f.cooldown -= dt;
      if (hunting && f.cooldown <= 0 && dist < 70) {
        f.cooldown = 2.4 + ((f.angle * 7) % 1);
        this._dir.copy(this._to).divideScalar(Math.max(0.1, dist));
        this.collision.raycast(pos, this._dir, Math.max(0.1, dist - 1), this._hit);
        if (!this._hit.hit) {
          this._want.copy(pos).addScaledVector(this._dir, f.radius);
          shoot(this._want, this._dir, f.damage);
          if (f.anim.play('attack_2', 0.15, true)) {
            f.busy = 0.7;
          }
        }
      }
    }
  }

  /** Body and wings stay out of the rock: one feeler from the middle let them sink in to the spine (owner, 25 Dec 2026). */
  private keepOut(f: Flyer, dt: number): void {
    const pos = f.root.position;
    // One that waited on the ground or by a wall spreads out as it gets away.
    if (f.room < f.wide && pos.distanceToSquared(f.home) > 9) f.room = Math.min(f.wide, f.room + dt);
    pos.y -= f.room;
    this.collision.resolveCapsule(pos, f.velocity, f.room, f.room * 2, 0, false, this._solve);
    pos.y += f.room;
    if (this._solve.hitWall) f.angle += dt * 2; // on around the circle
  }

  /** Its size, or what fits where it waits: some rest close to a wall. */
  private roomAt(at: THREE.Vector3, size: number): number {
    let room = size;
    for (let i = 0; i < 26; i += 1) {
      const k = i < 13 ? i : i + 1; // all 26 ways around, without the middle one
      this._dir.set((k % 3) - 1, (Math.floor(k / 3) % 3) - 1, Math.floor(k / 9) - 1).normalize();
      this.collision.raycast(at, this._dir, size, this._hit);
      if (this._hit.hit) room = Math.min(room, this._hit.distance);
    }
    return Math.max(0.8, room);
  }

  private fall(f: Flyer, dt: number): void {
    const pos = f.root.position;
    f.anim.update(dt);
    f.busy += dt;
    f.velocity.y -= 14 * dt;
    pos.addScaledVector(f.velocity, dt);
    f.root.rotation.z += dt * 1.2;
    this.collision.raycast(pos, this._dir.set(0, -1, 0), 1.5, this._hit);
    if (this._hit.hit || f.busy > 8) {
      f.root.visible = false;
    }
  }

  forEachTarget(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void {
    this.boss?.forEachTarget(visit);
    for (const f of this.flyers) {
      if (!f.dead && f.root.visible) {
        visit(f.root.position, f.velocity);
      }
    }
  }

  touches(point: THREE.Vector3): boolean {
    return this.boss?.at(point, 0.3) != null || this.flyers.some((f) => !f.dead && f.root.visible && f.root.position.distanceToSquared(point) < f.radius * f.radius);
  }

  damageAround(point: THREE.Vector3, radius: number, damage: number): void {
    this.boss?.damageAround(point, radius, damage);
    for (const f of this.flyers) {
      if (f.dead || !f.root.visible || f.root.position.distanceTo(point) > radius + f.radius) {
        continue;
      }
      this.hurt(f, damage, 'player');
    }
  }

  /** Rynn's blade: the same reach, height and arc as against enemies on the ground. Counts each only once per swing. */
  strike(at: THREE.Vector3, forward: THREE.Vector3, range: number, cosArc: number, minY: number, maxY: number, damage: number, struck: Set<string>): number {
    let hits = 0;
    for (const f of this.flyers) {
      if (f.dead || !f.root.visible || struck.has(f.id)) continue;
      const p = f.root.position;
      if (p.y + f.radius < minY || p.y - f.radius > maxY) continue;
      const dx = p.x - at.x;
      const dz = p.z - at.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + f.radius || (dist > 0.35 && (dx * forward.x + dz * forward.z) / dist < cosArc)) continue;
      struck.add(f.id);
      this.hurt(f, damage, 'player');
      hits += 1;
    }
    return hits;
  }

  private hurt(f: Flyer, damage: number, killerId: string): void {
    f.hp -= damage;
    f.busy = 0.5;
    f.anim.play('hit', 0.1, true);
    if (f.hp <= 0) {
      f.dead = true;
      f.busy = 0;
      f.velocity.multiplyScalar(0.4);
      f.anim.play('fall', 0.2);
      this.eventBus.emit('enemy:killed', { entityId: f.id, enemyType: 'enemy_dragon', killerId });
    }
  }

  clear(): void {
    this.boss?.clear();
    for (const f of this.flyers) {
      f.anim.dispose();
    }
    this.flyers.length = 0;
    this.gone.clear();
    this.wakes.clear();
  }
}
