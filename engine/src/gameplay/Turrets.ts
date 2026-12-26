import { scaledHealth } from './EnemyAI';
import * as THREE from 'three';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity } from '../world/WorldManager';
import type { EffectSystem } from '../world/EffectSystem';

interface Turret {
  id: string;
  root: THREE.Object3D;
  chunk: string;
  hp: number;
  range: number;
  detect: number;
  reload: number;
  aimSpeed: number;
  /** How fast it is turning now, rad/s. */
  swing: number;
  shots: number;
  height: number;
  pitchMin: number;
  pitchMax: number;
  projectile: string;
  explosion: string | null;
  radius: number;
  yaw: number;
  pitch: number;
  wait: number;
  left: number;
  active: boolean;
  dead: boolean;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** 0x100276c0: it turns at "Aiming Speed", getting there and stopping at SWING_EASE of the gap a second, and fires once it points this well at her (level). */
const AIMED = Math.acos(0.999);
const ON_LINE = Math.acos(0.9999);
const SWING_EASE = 3;

/**
 * The original's Weapon Batteries (class 0x25, dragon.rfl 0x10025fb0, 0x10026f10, 0x10027270): ballistas and crystals that
 * turn towards Rynn, or Arokh with her, inside their attack radius, fire when they bear on her with a clear line, and
 * reload. An invisible Rynn is not found. Radii, reload, turning speed, pitch limits and projectile are class fields.
 */
export class Turrets {
  private readonly turrets: Turret[] = [];
  private readonly bases: THREE.Object3D[] = [];
  private readonly chunks: string[] = [];
  private serial = 0;
  private readonly _from = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(
    private readonly collision: CollisionWorld,
    private readonly effects: EffectSystem,
    private readonly loadModel: (path: string) => Promise<THREE.Object3D | null>,
  ) {}

  private healthScale = 1;

  /** Difficulty: health times the scale (GameSettings.ts). */
  setHealthScale(scale: number): void {
    for (const f of this.turrets) if (f.hp > 0) f.hp *= scale / this.healthScale;
    this.healthScale = scale;
  }

  spawn(entities: readonly SpawnedEntity[]): void {
    this.clear();
    const serial = this.serial;
    for (const ent of entities) {
      if (ent.def.type !== 'enemy_ballista') continue;
      const p = ent.def.params;
      const root = ent.root;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const pitch = Array.isArray(p.pitch) ? (p.pitch as number[]) : [-45, 45];
      const e = this._e.setFromQuaternion(root.quaternion);
      const t: Turret = {
        id: ent.def.id, root, chunk: `turret_${ent.def.id}`, hp: scaledHealth(num(p.hp, 45), this.healthScale), range: num(p.range, 80), detect: num(p.detectRadius, 90),
        reload: num(p.reload, 2), aimSpeed: num(p.aimSpeed, 1), swing: 0, shots: Math.max(1, num(p.shots, 1)), height: num(p.fireHeight, 0),
        pitchMin: THREE.MathUtils.degToRad(num(pitch[0], -45)), pitchMax: THREE.MathUtils.degToRad(num(pitch[1], 45)),
        projectile: String(p.projectile ?? ''), explosion: typeof p.explosion === 'string' ? p.explosion : null,
        radius: box.isEmpty() ? 1.5 : Math.max(0.8, box.getSize(new THREE.Vector3()).length() * 0.3),
        yaw: e.y, pitch: e.x, wait: num(p.reload, 2) / 2, left: 1, active: false, dead: false,
      };
      this.turrets.push(t);
      this.effects.prepare(t.projectile);
      if (t.explosion) this.effects.prepare(t.explosion);
      if (typeof p.base === 'string') {
        // The base stands at the turret's own place and does not turn (0x10026f10).
        void this.loadModel(p.base).then((model) => {
          if (!model || serial !== this.serial) return;
          model.position.copy(root.position);
          model.rotation.set(0, t.yaw, 0);
          root.parent?.add(model);
          model.updateMatrixWorld(true);
          this.bases.push(model);
          this.collision.addChunk(`${t.chunk}_base`, model);
          this.chunks.push(`${t.chunk}_base`);
        });
      }
    }
  }

  clear(): void {
    this.serial += 1;
    for (const b of this.bases) b.removeFromParent();
    for (const c of this.chunks) this.collision.removeChunk(c);
    this.bases.length = this.chunks.length = this.turrets.length = 0;
  }

  fixedUpdate(dt: number, target: THREE.Vector3 | null, found: boolean): void {
    for (const t of this.turrets) {
      if (t.dead) continue;
      const dist = target && found ? t.root.position.distanceTo(target) : Infinity;
      if (!t.active) t.active = dist <= t.range;
      else if (dist > t.detect) t.active = false;
      if (!t.active || !target) continue;
      t.wait -= dt;
      this._from.set(0, t.height, 0).applyQuaternion(t.root.quaternion).add(t.root.position);
      this._dir.copy(target).sub(this._from).normalize();
      const yaw = Math.atan2(-this._dir.x, -this._dir.z);
      const pitch = Math.max(t.pitchMin, Math.min(t.pitchMax, Math.asin(Math.max(-1, Math.min(1, this._dir.y)))));
      const turn = t.aimSpeed * dt;
      const dy = Math.atan2(Math.sin(yaw - t.yaw), Math.cos(yaw - t.yaw));
      t.swing += ((Math.abs(dy) < ON_LINE ? 0 : Math.sign(dy) * t.aimSpeed) - t.swing) * Math.min(1, SWING_EASE * dt);
      t.yaw += t.swing * dt;
      t.pitch += Math.max(-turn, Math.min(turn, pitch - t.pitch));
      t.root.rotation.set(t.pitch, t.yaw, 0, 'YXZ');
      if (t.wait > 0 || dist > t.range) continue;
      const aim = this._e.set(t.pitch, t.yaw, 0);
      const bore = new THREE.Vector3(0, 0, -1).applyEuler(aim);
      if (Math.abs(dy) > AIMED || Math.abs(pitch - t.pitch) > AIMED) continue;
      this._hit.hit = false;
      this._from.addScaledVector(bore, t.radius); // clear of its own base
      this.collision.raycast(this._from, bore, Math.max(0, target.distanceTo(this._from) - 1), this._hit);
      if (this._hit.hit) continue; // no clear line
      this.effects.shoot(t.projectile, this._from, bore, false, null, t.id);
      t.left -= 1;
      if (t.left <= 0) {
        t.left = t.shots;
        t.wait = t.reload;
      } else t.wait = 0.2;
    }
  }

  /** The turret at a point, or null. */
  at(point: THREE.Vector3, extra = 0): string | null {
    return this.turrets.find((t) => !t.dead && t.root.position.distanceTo(point) < t.radius + extra)?.id ?? null;
  }

  forEach(visit: (id: string, position: THREE.Vector3, radius: number) => void): void {
    for (const t of this.turrets) if (!t.dead) visit(t.id, t.root.position, t.radius);
  }

  hurt(id: string, amount: number): void {
    const t = this.turrets.find((x) => x.id === id);
    if (!t || t.dead) return;
    t.hp -= amount;
    if (t.hp > 0) return;
    if (t.explosion) this.effects.spawn(t.explosion, t.root.position, new THREE.Vector3(), t.root.quaternion);
    this.remove(t);
  }

  damageAround(point: THREE.Vector3, radius: number, amount: number, share?: (off: number, id: string) => number): void {
    for (const t of this.turrets) {
      const off = t.root.position.distanceTo(point) - t.radius;
      if (t.dead || off >= radius) continue;
      const hit = share ? share(off, t.id) : amount;
      if (hit > 0) this.hurt(t.id, hit);
    }
  }

  private remove(t: Turret): void {
    t.dead = true;
    t.root.visible = false;
  }

  getDestroyed(): string[] {
    return this.turrets.filter((t) => t.dead).map((t) => t.id);
  }

  applyState(gone: readonly string[] | undefined): void {
    for (const t of this.turrets) if (gone?.includes(t.id)) this.remove(t);
  }
}
