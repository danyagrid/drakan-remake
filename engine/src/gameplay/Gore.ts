import * as THREE from 'three';
import type { EffectSystem } from '../world/EffectSystem';

const WU = 4 / 2048;

type Fields = Record<string, unknown>;

/** 0 none, 1 blood, 2 blood and body parts: the original's own "Violence" setting (default 2). */
export type Violence = 0 | 1 | 2;

/** Whoever bleeds: an enemy, or Rynn. */
export interface Bleeder {
  readonly id: string;
  readonly position: THREE.Vector3;
  readonly hitRadius: number;
  readonly hitHeight: number;
  readonly root: THREE.Object3D;
}

/**
 * Blood, lost limbs and bodies torn to pieces, by the original's rules (dragon.rfl 0x10088390, 0x10087f20, 0x100890e0;
 * pipeline/ORIGINAL_ENGINE_NOTES.md, "Blood"): every hit releases the class's "Got Hit Blood Gen."; a blade may cut off
 * a limb it strikes ("Choppable Chan's", "Body Part Percentage"); health at or below "Gib Cutoff" tears the body apart.
 */
export class Gore {
  violence: Violence = 2;
  private readonly chopped = new Map<string, { root: THREE.Object3D; joints: Map<number, THREE.Object3D> }>();
  private readonly _at = new THREE.Vector3();
  private readonly _p = new THREE.Vector3();
  private readonly _v = new THREE.Vector3();
  private readonly _still = new THREE.Vector3();
  private readonly _turn = new THREE.Quaternion();

  /** A limb came off. */
  onLimbLost: ((id: string) => void) | null = null;

  constructor(private readonly effects: EffectSystem) {}

  /** Loads what a class can bleed before it is needed. */
  prepare(fields: Fields): void {
    for (const key of ['Got Hit Blood Gen.', 'Amputation Blood Gen.', 'Body Part', 'Body Part (large)', 'Gib Gen. (small)', 'Gib Gen. (large)']) {
      for (const cls of classes(fields[key])) this.effects.prepare(cls);
    }
  }

  /** A hit from direction (dirX, dirZ: the way the blow goes). Returns true when nothing of the body is left. */
  hit(who: Bleeder, fields: Fields, healthLeft: number, dirX: number, dirZ: number, blade: boolean): boolean {
    if (this.violence === 0) return false;
    const len = Math.hypot(dirX, dirZ);
    const kx = len > 1e-4 ? dirX / len : 0;
    const kz = len > 1e-4 ? dirZ / len : 0;
    // Where the blow met it: the side it came from, a little above the middle.
    this._at.set(who.position.x - kx * who.hitRadius * 0.5, who.position.y + who.hitHeight * 0.6, who.position.z - kz * who.hitRadius * 0.5);
    if (this.violence === 2 && healthLeft <= num(fields['Gib Cutoff'], -Infinity)) {
      this._at.set(who.position.x, who.position.y + who.hitHeight * 0.5, who.position.z);
      this._turn.identity();
      for (const key of ['Gib Gen. (small)', 'Gib Gen. (large)']) {
        for (const cls of classes(fields[key])) this.effects.spawn(cls, this._at, this._still, this._turn);
      }
      return true;
    }
    this._turn.identity();
    for (const cls of classes(fields['Got Hit Blood Gen.'])) this.effects.spawn(cls, this._at, this._still, this._turn);
    if (blade && this.violence === 2) this.chop(who, fields);
    return false;
  }

  /** The limb nearest the blow comes off, if it is one that can. */
  private chop(who: Bleeder, fields: Fields): void {
    const list = Array.isArray(fields["Choppable Chan's (alive)"]) ? (fields["Choppable Chan's (alive)"] as unknown[]) : [];
    if (!list.length || Math.random() >= num(fields['Body Part Percentage'], 0)) return;
    const joints: Array<{ channel: number; joint: THREE.Object3D; far: number }> = [];
    who.root.traverse((o) => {
      const m = /^j_(\d+)_/.exec(o.name);
      if (m) joints.push({ channel: Number(m[1]), joint: o, far: o.getWorldPosition(this._p).distanceTo(this._at) });
    });
    joints.sort((a, b) => a.far - b.far);
    const struck = joints.slice(0, 3).find((j) => list.includes(j.channel));
    const lost = this.chopped.get(who.id);
    if (!struck || lost?.joints.has(struck.channel)) return;
    if (lost) lost.joints.set(struck.channel, struck.joint);
    else this.chopped.set(who.id, { root: who.root, joints: new Map([[struck.channel, struck.joint]]) });
    struck.joint.getWorldPosition(this._p);
    struck.joint.getWorldQuaternion(this._turn);
    const wild = num(fields['Body Part Velocity (0-1)'], 0.5);
    const side = (): number => (Math.random() * 2 - 1) * 3000 * WU * wild;
    for (const cls of classes(fields['Body Part'])) {
      this.effects.spawn(cls, this._p, this._v.set(side(), (1500 + Math.random() * 2500) * WU * wild, side()), this._turn);
    }
    for (const cls of classes(fields['Amputation Blood Gen.'])) this.effects.spawn(cls, this._p, this._still, this._turn);
    this.onLimbLost?.(who.id);
  }

  /** Keeps the lost limbs away: after the animations have posed the bodies. */
  apply(): void {
    for (const body of this.chopped.values()) {
      if (!body.root.visible) continue;
      for (const joint of body.joints.values()) joint.scale.setScalar(0.001);
    }
  }

  clear(): void {
    this.chopped.clear();
  }
}

function classes(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : [raw]).map((r) => (r as { class?: unknown } | null | undefined)?.class).filter((c): c is string => typeof c === 'string');
}

function num(raw: unknown, fallback: number): number {
  return typeof raw === 'number' ? raw : fallback;
}
