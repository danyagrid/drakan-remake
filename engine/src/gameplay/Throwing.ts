import * as THREE from 'three';
import type { CollisionWorld } from '../world/CollisionWorld';

/** A thing of the level that can be lifted: a loose rock or snowball, or a barrel. */
export interface Liftable {
  id: string;
  /** Its middle. */
  center: THREE.Vector3;
  /** Volume of its box (m^3): a giant lifts what has 0.014 to 0.3 of its own (dragon.rfl 0x100f7be0). */
  volume: number;
  radius: number;
}

export interface LiftHooks {
  each(visit: (thing: Liftable) => void): void;
  /** It is in a hand or in the air: no longer solid, its middle is put here. False: it is gone. */
  place(id: string, center: THREE.Vector3, turn: THREE.Vector3 | null): boolean;
  /** It has struck something: a barrel bursts, a rock goes on by itself with this speed (null: just let go). */
  land(id: string, velocity: THREE.Vector3 | null): void;
  /** Rynn's or Arokh's body, whichever is hunted: feet, radius, height. */
  body(): { feet: THREE.Vector3; radius: number; height: number } | null;
  gravity(): number;
}

interface Flight { id: string; at: THREE.Vector3; velocity: THREE.Vector3; radius: number; spin: THREE.Vector3; age: number }

/** 0x100f7be0 compares squares of volumes: 0.0002 and 0.09. */
const LEAST_VOLUME = Math.sqrt(0.0002), MOST_VOLUME = 0.3;
/** 0x100fa2f0: a rock that has struck goes on with this share of its speed. */
const AFTER_STRIKE = 0.3;
const LONGEST_FLIGHT_S = 10;

/** Things that giants throw (dragon.rfl 0x100f7be0 to 0x100fa2f0): snowballs and boulders in the Grotto, barrels elsewhere. */
export class Throwing {
  private readonly flights: Flight[] = [];
  private readonly carried = new Set<string>();
  private readonly _d = new THREE.Vector3();
  private readonly _hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(private readonly collision: CollisionWorld, private readonly hooks: LiftHooks) {}

  clear(): void {
    this.flights.length = 0;
    this.carried.clear();
  }

  /** The nearest thing it can lift; it must be nearer than whom it hunts. */
  nearest(from: THREE.Vector3, volume: number, within: number): Liftable | null {
    let best: Liftable | null = null;
    let least = within;
    this.hooks.each((t) => {
      if (this.carried.has(t.id) || t.volume < volume * LEAST_VOLUME || t.volume > volume * MOST_VOLUME) return;
      const d = t.center.distanceTo(from);
      if (d < least) {
        least = d;
        best = { ...t, center: t.center.clone() };
      }
    });
    return best;
  }

  /** Where it is now, or null when it is gone or somebody else has it. */
  find(id: string): Liftable | null {
    let found: Liftable | null = null;
    if (!this.carried.has(id)) this.hooks.each((t) => { if (t.id === id) found = { ...t, center: t.center.clone() }; });
    return found;
  }

  /** In the hand. False: it broke meanwhile. */
  carry(id: string, at: THREE.Vector3): boolean {
    this.carried.add(id);
    if (this.hooks.place(id, at, null)) return true;
    this.carried.delete(id);
    return false;
  }

  /** The one who held it is dead or was struck: it drops. */
  drop(id: string): void {
    if (this.carried.delete(id)) this.hooks.land(id, null);
  }

  /** Lets go of it towards a place that moves on with `lead` (m/s): the flat arc of the two that reach it (0x100274f0). */
  hurl(id: string, from: THREE.Vector3, to: THREE.Vector3, lead: THREE.Vector3, speed: number, radius: number): void {
    const g = Math.max(0.1, this.hooks.gravity());
    const aim = to.clone();
    let angle = 0;
    for (let k = 0; k < 3; k += 1) {
      const flat = Math.max(0.1, Math.hypot(aim.x - from.x, aim.z - from.z)), up = aim.y - from.y;
      const s2 = speed * speed, root = s2 * s2 - g * (g * flat * flat + 2 * up * s2);
      angle = root > 0 ? Math.atan2(s2 - Math.sqrt(root), g * flat) : Math.PI / 4;
      const time = flat / Math.max(0.1, speed * Math.cos(angle));
      aim.copy(to).addScaledVector(lead, Math.min(3, time));
    }
    const yaw = Math.atan2(aim.x - from.x, aim.z - from.z);
    const velocity = new THREE.Vector3(Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle)).multiplyScalar(speed);
    this.flights.push({ id, at: from.clone(), velocity, radius, spin: new THREE.Vector3(velocity.z, 0, -velocity.x).normalize().multiplyScalar(6), age: 0 });
  }

  fixedUpdate(dt: number): void {
    for (let i = this.flights.length - 1; i >= 0; i -= 1) {
      const f = this.flights[i];
      f.age += dt;
      f.velocity.y -= this.hooks.gravity() * dt;
      const step = f.velocity.length() * dt;
      this._d.copy(f.velocity).normalize();
      this._hit.hit = false;
      this.collision.raycast(f.at, this._d, step + f.radius, this._hit);
      let struck = this._hit.hit || f.age > LONGEST_FLIGHT_S;
      f.at.addScaledVector(this._d, struck && this._hit.hit ? Math.max(0, this._hit.distance - f.radius) : step);
      const body = this.hooks.body();
      if (body) {
        const y = Math.max(body.feet.y, Math.min(body.feet.y + body.height, f.at.y));
        struck ||= Math.hypot(f.at.x - body.feet.x, f.at.y - y, f.at.z - body.feet.z) < body.radius + f.radius;
      }
      const there = this.hooks.place(f.id, f.at, f.spin.clone().multiplyScalar(dt));
      if (there && !struck) continue;
      this.flights.splice(i, 1);
      this.carried.delete(f.id);
      if (there) this.hooks.land(f.id, f.velocity.multiplyScalar(AFTER_STRIKE));
    }
  }

  /** For a check: what is in the air. */
  inAir(): ReadonlyArray<{ id: string; at: THREE.Vector3 }> {
    return this.flights;
  }
}
