import * as THREE from 'three';
import type { CollisionWorld } from './CollisionWorld';
import type { RaycastHit } from '../core/types';

const WU = 4 / 2048;
const DOWN = new THREE.Vector3(0, -1, 0);
const FRICTION = 0.55;
const RESTING_SPEED = 0.25; // m/s and
const RESTING_TURN = 1; // rad/s under which a piece that touches the ground comes to rest
const REST_S = 0.25;

/**
 * Metres per second a blast gives a loose thing with a ball of this radius (0x1008f37c, 0x10021940): 2000 wu/s times 1 - min(1, 489 / radius x
 * nearness), so what is small and close stays; then 0.65 of that or of its own speed, whichever is more. 0: it is not moved.
 */
export function blastThrow(share: number, ball: number, own: number): number {
  const push = (1 - Math.min(1, (489 / Math.max(1, ball / WU)) * share)) * 2000 * WU;
  return push > 1e-6 ? 0.65 * Math.max(push, own) : 0;
}

/**
 * One broken-off piece (a stave, a lid, a board) as a box that tumbles, lands on its corners and lies down flat. The
 * original rolls its loose bodies by their speed and puts them to rest once slow (dragon.rfl 0x10020120); the box is ours,
 * because a ball lets flat boards hover and roll on.
 */
export class PieceBody {
  resting = false;
  private readonly half = new THREE.Vector3();
  private readonly middle = new THREE.Vector3();
  private readonly inverse = new THREE.Vector3(); // of the inertia for a mass of 1, along its own axes
  private readonly turning = new THREE.Vector3(); // rad/s, world
  private readonly groundAt = new THREE.Vector3();
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private ground = false;
  private slow = 0;
  private look = 0;
  private readonly hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly centre = new THREE.Vector3();
  private readonly arm = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly back = new THREE.Quaternion();

  constructor(private readonly root: THREE.Object3D, readonly velocity: THREE.Vector3, box: THREE.Box3) {
    box.getCenter(this.middle);
    box.getSize(this.half).multiplyScalar(0.5).max(this.t.set(0.015, 0.015, 0.015));
    const { x, y, z } = this.half;
    this.inverse.set(3 / (y * y + z * z), 3 / (x * x + z * z), 3 / (x * x + y * y));
  }

  /** `turn` changed by the piece's inertia: from an angular push to a change of its turning. */
  private spin(v: THREE.Vector3): THREE.Vector3 {
    this.back.copy(this.root.quaternion).invert();
    return v.applyQuaternion(this.back).multiply(this.inverse).applyQuaternion(this.root.quaternion);
  }

  /** Thrown: it goes this way and rolls with it. */
  fling(v: THREE.Vector3): void {
    this.velocity.copy(v);
    this.turning.set(v.z, 0, -v.x).divideScalar(Math.max(0.1, this.half.length()));
    this.resting = false;
    this.slow = this.look = 0;
  }

  step(dt: number, gravity: number, world: CollisionWorld): void {
    if (this.resting) return;
    const { root, velocity: v } = this;
    v.y -= gravity * dt;
    this.centre.copy(this.middle).applyQuaternion(root.quaternion).add(root.position);
    // A wall in its way: it bounces off with part of its speed.
    const way = v.length() * dt;
    const small = Math.min(this.half.x, this.half.y, this.half.z);
    if (way > 1e-5) {
      this.t.copy(v).normalize();
      this.hit.hit = false;
      world.raycast(this.centre, this.t, way + small, this.hit);
      if (this.hit.hit && this.hit.normal.y < 0.6) {
        const into = v.dot(this.hit.normal);
        if (into < 0) v.addScaledVector(this.hit.normal, -into * 1.3);
      }
    }
    this.centre.addScaledVector(v, dt);
    const speed = this.turning.length();
    if (speed > 25) this.turning.multiplyScalar(25 / speed);
    if (speed > 1e-4) {
      root.quaternion.premultiply(this.q.setFromAxisAngle(this.t.copy(this.turning).divideScalar(speed), Math.min(speed, 25) * dt)).normalize();
    }

    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.05;
      this.hit.hit = false;
      this.u.copy(this.centre).y += 0.25;
      world.raycast(this.u, DOWN, 6, this.hit);
      this.ground = this.hit.hit && this.hit.normal.y > 0.3;
      if (this.ground) {
        this.groundAt.copy(this.hit.point);
        this.normal.copy(this.hit.normal);
      }
    }
    let deepest = 0, touching = 0;
    if (this.ground) {
      // Several passes over the corners: with one, a board lying on four of them never came to rest.
      for (let i = 0; i < 48; i += 1) {
        const k = i & 7;
        this.arm.set(k & 1 ? this.half.x : -this.half.x, k & 2 ? this.half.y : -this.half.y, k & 4 ? this.half.z : -this.half.z).applyQuaternion(root.quaternion);
        const depth = -this.at.copy(this.centre).add(this.arm).sub(this.groundAt).dot(this.normal);
        if (depth < -0.004) continue;
        if (i < 8) touching += 1;
        deepest = Math.max(deepest, depth);
        // The corner's own speed, and the push that stops it.
        this.u.crossVectors(this.turning, this.arm).add(v);
        const into = this.u.dot(this.normal);
        if (into >= 0) continue;
        const bounce = i < 8 && into < -1.2 ? 0.25 : 0;
        const j = (-(1 + bounce) * into) / this.give(this.normal);
        this.kick(this.normal, j);
        this.u.crossVectors(this.turning, this.arm).add(v);
        this.t.copy(this.u).addScaledVector(this.normal, -this.u.dot(this.normal));
        const slide = this.t.length();
        if (slide > 1e-4) {
          this.t.divideScalar(-slide);
          this.push.copy(this.t);
          this.kick(this.push, Math.min(FRICTION * j, slide / this.give(this.push)));
        }
      }
      if (deepest > 0) this.centre.addScaledVector(this.normal, deepest);
    }
    if (touching) this.turning.multiplyScalar(Math.max(0, 1 - 3 * dt));
    root.position.copy(this.middle).applyQuaternion(root.quaternion).negate().add(this.centre);

    const still = touching >= 3 && v.lengthSq() < RESTING_SPEED * RESTING_SPEED && this.turning.length() < RESTING_TURN;
    this.slow = still ? this.slow + dt : 0;
    if (this.slow > REST_S) {
      this.resting = true;
      v.set(0, 0, 0);
    }
  }

  /** How easily the corner at `arm` gives way along `n` (mass 1). */
  private give(n: THREE.Vector3): number {
    return 1 + this.spin(this.at.crossVectors(this.arm, n)).cross(this.arm).dot(n);
  }

  private kick(n: THREE.Vector3, j: number): void {
    this.velocity.addScaledVector(n, j);
    this.turning.add(this.spin(this.at.crossVectors(this.arm, n)).multiplyScalar(j));
  }
}
