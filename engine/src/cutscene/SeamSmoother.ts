import * as THREE from 'three';

/** How long a jump is glided over: the first value, plus up to the second for a bone turning right round. */
const SECONDS = 0.15;
const SECONDS_MORE = 0.2;
/** In the frame a clip starts over or switches, a bone turning at least this far, and FACTOR times what the pose did
 * just before, is a jump. */
const MIN_JUMP = THREE.MathUtils.degToRad(5);
const FACTOR = 1.5;
/** Pose switches this soon after a camera cut belong to the cut (the data has them up to some frames late). */
const CUT_SECONDS = 0.1;

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _identity = new THREE.Quaternion();

/**
 * Glides over pose jumps of a scene actor in the middle of a shot: a repeated clip whose end does not meet its start
 * (1.2a's Crimson Knight: 122 degrees, 31 times) or a hard clip switch without a camera cut. The owner's rule is that
 * repeats are seamless. Fast moves inside a recording are never touched. At a camera cut the pose switches at once, as the original means it. Joint rotations only:
 * places, heights and root motion stay exactly as ScenePlayer works them out from the clips' own pose, which restore()
 * puts back before the next frame.
 */
export class SeamSmoother {
  private readonly bones: THREE.Object3D[] = [];
  private readonly raw: Float32Array;
  private readonly last: Float32Array; // as shown in the last frame
  private readonly offset: Float32Array;
  private known = false;
  private changed = false;
  private speed = 0; // fastest joint in the frame before (rad/s)
  private left = 0; // s
  private seconds = SECONDS;
  private clips = new Map<string, number>(); // running clips and their times in the frame before

  constructor(root: THREE.Object3D) {
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.push(o);
    });
    const size = this.bones.length * 4;
    this.raw = new Float32Array(size);
    this.last = new Float32Array(size);
    this.offset = new Float32Array(size);
  }

  /** The clips' own pose back on the bones. */
  restore(): void {
    if (!this.changed) return;
    this.changed = false;
    this.bones.forEach((b, i) => b.quaternion.fromArray(this.raw, i * 4));
  }

  /** True when a clip started, ended, switched or began again since the last frame. */
  private clipsChanged(actions: ReadonlyMap<string, THREE.AnimationAction>): boolean {
    const now = new Map<string, number>();
    let changed = false;
    for (const [name, action] of actions) {
      if (action.getEffectiveWeight() <= 0.01 || !action.enabled) continue;
      const before = this.clips.get(name);
      if (before === undefined || action.time < before) changed = true;
      now.set(name, action.time);
    }
    changed ||= now.size !== this.clips.size;
    this.clips = now;
    return changed;
  }

  /** After the frame's pose is set. `seen`: the actor is drawn; `sinceCut`: s since the camera (or the actor) jumped. */
  apply(dt: number, seen: boolean, sinceCut: number, actions: ReadonlyMap<string, THREE.AnimationAction>): void {
    const seam = this.clipsChanged(actions);
    if (!seen || dt <= 0) {
      this.known = false;
      this.left = 0;
      return;
    }
    const { bones, raw, last, offset } = this;
    let most = 0;
    for (let i = 0; i < bones.length; i += 1) {
      const k = i * 4;
      if (this.known) {
        // Compared with the clips' own pose of the frame before (raw), not with a pose still gliding.
        most = Math.max(most, _a.fromArray(raw, k).angleTo(bones[i].quaternion));
      }
      bones[i].quaternion.toArray(raw, k);
    }
    if (sinceCut < CUT_SECONDS) {
      this.left = 0;
    } else if (this.known && seam && most > MIN_JUMP && most > FACTOR * this.speed * dt) {
      for (let k = 0; k < raw.length; k += 4) {
        _a.fromArray(last, k).multiply(_b.fromArray(raw, k).invert()).toArray(offset, k);
      }
      this.seconds = SECONDS + SECONDS_MORE * (most / Math.PI);
      this.left = this.seconds;
      most = this.speed * dt; // the jump is not a movement
    }
    this.speed = most / dt;
    this.known = true;

    this.left = Math.max(0, this.left - dt);
    if (this.left > 0) {
      const u = this.left / this.seconds;
      const share = u * u * (3 - 2 * u);
      bones.forEach((b, i) => b.quaternion.premultiply(_a.slerpQuaternions(_identity, _b.fromArray(offset, i * 4), share)));
      this.changed = true;
    }
    bones.forEach((b, i) => b.quaternion.toArray(last, i * 4));
  }
}
