import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { EnemyBalance, RaycastHit } from '../core/types';
import { ClipPlayer } from '../modes/flight/ClipPlayer';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity } from '../world/WorldManager';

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
  dead: boolean;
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

  constructor(
    private readonly collision: CollisionWorld,
    private readonly eventBus: EventBus,
  ) {
    eventBus.on('trigger:entered', ({ triggerId }) => {
      for (const id of this.wakes.get(triggerId) ?? []) {
        const flyer = this.flyers.find((f) => f.id === id);
        if (flyer && !flyer.dead) {
          flyer.root.visible = true;
        }
      }
    });
  }

  spawn(entities: readonly SpawnedEntity[], balance: Record<string, EnemyBalance>): void {
    this.clear();
    for (const { def, root, bodyPivot, clips } of entities) {
      if (def.type === 'trigger' && Array.isArray(def.params.targets)) {
        this.wakes.set(def.id, def.params.targets.map(String));
      }
      if (def.type !== 'enemy_dragon') {
        continue;
      }
      const stats = balance[`enemy_${String(def.params.species)}`];
      const height = new THREE.Box3().setFromObject(root).getSize(this._to).y;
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
        dead: false,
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
    for (const f of this.flyers) {
      if (!f.dead && f.root.visible) {
        visit(f.root.position, f.velocity);
      }
    }
  }

  touches(point: THREE.Vector3): boolean {
    return this.flyers.some((f) => !f.dead && f.root.visible && f.root.position.distanceToSquared(point) < f.radius * f.radius);
  }

  damageAround(point: THREE.Vector3, radius: number, damage: number): void {
    for (const f of this.flyers) {
      if (f.dead || !f.root.visible || f.root.position.distanceTo(point) > radius + f.radius) {
        continue;
      }
      f.hp -= damage;
      f.busy = 0.5;
      f.anim.play('hit', 0.1, true);
      if (f.hp <= 0) {
        f.dead = true;
        f.busy = 0;
        f.velocity.multiplyScalar(0.4);
        f.anim.play('fall', 0.2);
        this.eventBus.emit('enemy:killed', { entityId: f.id, enemyType: 'enemy_dragon', killerId: 'player' });
      }
    }
  }

  clear(): void {
    for (const f of this.flyers) {
      f.anim.dispose();
    }
    this.flyers.length = 0;
    this.wakes.clear();
  }
}
