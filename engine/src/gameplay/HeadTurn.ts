import * as THREE from 'three';

/** Somebody whose head follows what it is after. */
export interface Watcher {
  id: string;
  root: THREE.Object3D;
  fields: Record<string, unknown> | undefined;
  /** The middle of what it is after, or null when it is after nothing. */
  target: THREE.Vector3 | null;
}

interface Neck {
  root: THREE.Object3D;
  joint: THREE.Object3D;
  /** Cosines of "Up", "Down" and "Side Neck Limit". */
  up: number;
  down: number;
  side: number;
  /** Turn shown now, in the body's own space. */
  turn: THREE.Quaternion;
  /** The joint as its clip left it, while the turned one is shown. */
  own: THREE.Quaternion;
  shown: boolean;
  seen: number;
}

/** How fast a head gets to where it looks (share per second). The original has it there at once; from one picture to the next that is a jump. */
const FOLLOW = 9;
const NONE = new THREE.Quaternion();

/**
 * A creature turns its neck ("Neck Channel") towards what it is after, whatever it does (dragon.rfl 0x100f45d0; limits set up in 0x100f32c0).
 * Upwards and downwards the direction's height is held under the cosine of its limit, sideways its part ahead is kept at that cosine at least:
 * at 45 degrees it can look 55 degrees aside, and at what is right behind it, straight ahead.
 *
 * `turn` goes after the clips have posed the bodies, `restore` after the picture is drawn: a clip that keeps a joint still does not write it again.
 */
export class HeadTurn {
  private readonly necks = new Map<string, Neck | null>();
  private readonly body = new THREE.Quaternion();
  private readonly parent = new THREE.Quaternion();
  private readonly want = new THREE.Quaternion();
  private readonly dir = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly above = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private picture = 0;

  /** `more`: the same picture goes on with other creatures. */
  turn(dt: number, watchers: Iterable<Watcher>, more = false): void {
    if (!more) {
      this.restore();
      this.picture += 1;
    }
    for (const w of watchers) {
      let neck = this.necks.get(w.id);
      if (neck === undefined || (neck && neck.root !== w.root)) this.necks.set(w.id, neck = this.find(w));
      if (!neck) continue;
      const fresh = neck.seen < this.picture - 1;
      neck.seen = this.picture;
      const want = w.target ? this.towards(neck, w.target) : NONE;
      if (fresh) neck.turn.copy(want);
      else neck.turn.slerp(want, 1 - Math.exp(-FOLLOW * dt));
      if (neck.turn.w > 0.99999) continue;
      const { joint } = neck;
      neck.own.copy(joint.quaternion);
      neck.shown = true;
      // The turn is about the body's own axes: brought into the joint's parent.
      neck.root.getWorldQuaternion(this.body);
      joint.parent?.getWorldQuaternion(this.parent);
      this.parent.invert().multiply(this.body);
      joint.quaternion.premultiply(this.want.copy(this.parent).invert()).premultiply(neck.turn).premultiply(this.parent);
    }
  }

  /** The joints as the clips left them. */
  restore(): void {
    for (const neck of this.necks.values()) {
      if (!neck?.shown) continue;
      neck.joint.quaternion.copy(neck.own);
      neck.shown = false;
    }
  }

  clear(): void {
    this.restore();
    this.necks.clear();
  }

  /** For the checks: how far a head is turned now (rad), and its limit sideways. */
  angleOf(id: string): number | null {
    const neck = this.necks.get(id);
    return neck ? 2 * Math.acos(Math.min(1, Math.abs(neck.turn.w))) : null;
  }

  private find(w: Watcher): Neck | null {
    const f = w.fields ?? {};
    const channel = f['Neck Channel'];
    if (typeof channel !== 'number' || channel < 0) return null;
    const name = new RegExp(`^j_0*${channel}_`);
    let joint: THREE.Object3D | null = null;
    w.root.traverse((o) => { if (!joint && name.test(o.name)) joint = o; });
    if (!joint) return null;
    const cos = (key: string): number => Math.cos(THREE.MathUtils.degToRad(typeof f[key] === 'number' ? (f[key] as number) : 45));
    return {
      root: w.root, joint, up: cos('Up Neck Limit'), down: cos('Down Neck Limit'), side: cos('Side Neck Limit'),
      turn: new THREE.Quaternion(), own: new THREE.Quaternion(), shown: false, seen: -1,
    };
  }

  private towards(neck: Neck, target: THREE.Vector3): THREE.Quaternion {
    neck.joint.getWorldPosition(this.from);
    neck.root.getWorldQuaternion(this.body);
    const d = this.dir.subVectors(target, this.from);
    if (d.lengthSq() < 1e-4) return NONE;
    d.normalize().applyQuaternion(this.body.invert());
    d.y = THREE.MathUtils.clamp(d.y, -neck.down, neck.up);
    d.z = Math.min(d.z, -neck.side);
    d.normalize();
    this.right.set(-d.z, 0, d.x).normalize();
    this.above.crossVectors(this.right, d);
    return this.want.setFromRotationMatrix(this.basis.makeBasis(this.right, this.above, d.negate()));
  }
}
