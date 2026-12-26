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

/**
 * The body as a whole: a step this much faster (m/s) and longer (m) than the movement before is a jump, glided over up to
 * BODY_MOST metres (further is a real change of place). Found in the owner's retest of 24 Dec 2026: the bodies hopped 0.1
 * to 1.3 m where a clip with its own travel gave way to the next, a key ended it, or the floor under a runner stepped.
 */
const BODY_FASTER = 5;
const BODY_LEAST = 0.05;
/** The same in the picture where a key or clip takes over: a hop of 3 cm shows (1.1, 22.7 s). */
const BODY_LEAST_SWITCH = 0.015;
const BODY_MOST = 1.8;
const BODY_SECONDS = 0.22;
const BODY_SECONDS_PER_M = 0.25;

const _p = new THREE.Vector3();
const _step = new THREE.Vector3();
const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _identity = new THREE.Quaternion();

/**
 * Glides over pose jumps of a scene actor in the middle of a shot: a repeated clip whose end does not meet its start
 * (1.2a's Crimson Knight: 122 degrees, 31 times) or a hard clip switch without a camera cut. The owner's rule is that
 * repeats are seamless. Fast moves inside a recording are never touched. At a camera cut the pose switches at once, as the original means it. Joint rotations only:
 * places and heights are glided too (glideBody), otherwise they stay as ScenePlayer works them out from the clips' own pose, which restore()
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

  private readonly bodyLast = new THREE.Vector3();
  private readonly bodySpeed = new THREE.Vector3();
  private readonly bodyBefore = new THREE.Vector3(); // m/s, in the picture before, right after a cut
  private readonly bodyOver = new THREE.Vector3(); // m, the last jump
  private readonly bodyOffset = new THREE.Vector3(); // still to glide
  private readonly bodyShown = new THREE.Vector3(); // what is on the root now
  private bodyKnown = false;
  /** False while another actor carries this one: its place is the carrier's. */
  moves = true;
  private bodyLeft = 0;
  private bodyJumped = false;
  private bodyFor = 1;

  constructor(private readonly root: THREE.Object3D) {
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.push(o);
    });
    // His heading too, last: turned by a key in the middle of a shot he spun in one picture (1.1, 42.85 s: Delon 23 degrees, at the side of a wide
    // picture; owner, 26 Dec 2026: "rynns brother ... jumps").
    if (this.bones.length) this.bones.push(root);
    const size = this.bones.length * 4;
    this.raw = new Float32Array(size);
    this.last = new Float32Array(size);
    this.offset = new Float32Array(size);
  }

  /** The clips' own pose back on the bones. */
  restore(): void {
    this.root.position.sub(this.bodyShown);
    this.bodyShown.set(0, 0, 0);
    if (!this.changed) return;
    this.changed = false;
    this.bones.forEach((b, i) => b.quaternion.fromArray(this.raw, i * 4));
  }

  /** True when a clip started, ended, switched or began again since the last frame. */
  private clipsChanged(actions: ReadonlyMap<string, THREE.AnimationAction>): boolean {
    const now = new Map<string, number>();
    let changed = false;
    for (const [name, action] of actions) {
      // (a stopped clip keeps its weight and stays "enabled")
      if (action.getEffectiveWeight() <= 0.01 || !action.enabled || !action.isScheduled()) continue;
      const before = this.clips.get(name);
      if (before === undefined || action.time < before) changed = true;
      now.set(name, action.time);
    }
    // While one clip blends into another the way round between them can flip (more than half a turn apart): 1.1's
    // Huege Y2 spun 90 degrees in one frame.
    changed ||= now.size !== this.clips.size || (now.size > 1 && [...actions.values()].filter((a) => a.enabled && a.isScheduled() && a.getEffectiveWeight() > 0.01 && a.getEffectiveWeight() < 0.99).length > 1);
    this.clips = now;
    return changed;
  }

  /** The body's place: the first joint, which carries a clip's own travel, with the root's place and heading. */
  private glideBody(dt: number, seen: boolean, sinceCut: number, switched: boolean): void {
    const joint = this.bones[0];
    if (!joint) return;
    this.root.updateMatrix();
    _p.copy(joint.position);
    for (let o = joint.parent; o && o !== this.root; o = o.parent) _p.applyMatrix4(o.matrix);
    _p.applyMatrix4(this.root.matrix);
    if (!seen || dt <= 0 || sinceCut < CUT_SECONDS || !this.bodyKnown) {
      this.bodyLeft = 0;
      this.bodyJumped = false;
      this.bodySpeed.set(0, 0, 0);
      if (this.bodyKnown && dt > 0) this.bodySpeed.copy(_p).sub(this.bodyLast).divideScalar(dt);
      // Over 12 m/s once is the cut's own jump; twice alike it is his pace (1.2a, 18.35 s: a Wartok at 15 m/s stood still for one picture).
      _step.copy(this.bodySpeed);
      if (_step.length() > 12 && _step.distanceTo(this.bodyBefore) > 5) this.bodySpeed.set(0, 0, 0);
      this.bodyBefore.copy(_step);
      this.bodyLast.copy(_p);
      this.bodyKnown = seen;
      return;
    }
    _step.copy(_p).sub(this.bodyLast);
    this.bodyLast.copy(_p);
    const over = _step.clone().addScaledVector(this.bodySpeed, -dt);
    const far = over.length();
    const again = this.bodyJumped;
    this.bodyJumped = far > (switched ? BODY_LEAST_SWITCH : BODY_LEAST) && (switched || far > BODY_FASTER * dt) && far > this.bodySpeed.length() * dt;
    const back = this.bodyJumped && again && _step.copy(over).add(this.bodyOver).length() < far * 0.3;
    _step.copy(over).addScaledVector(this.bodySpeed, dt);
    if (this.bodyJumped) this.bodyOver.copy(over);
    if (back) {
      // Up and down again in two pictures: a floor seen for one of them. Both cancel out (Volcano 9.1, 70.7 s: a Wartok sank 0.7 m into the deck).
      this.bodyOffset.multiplyScalar(this.bodyShare()).sub(over).clampLength(0, BODY_MOST);
      this.bodyFor = BODY_SECONDS + BODY_SECONDS_PER_M * this.bodyOffset.length();
      this.bodyLeft = this.bodyFor + dt;
      this.bodyJumped = false;
    } else if (this.bodyJumped && again) {
      this.bodySpeed.copy(_step).divideScalar(dt); // as far again in the next frame: it moves, that was no jump
      this.bodyJumped = false;
    } else if (this.bodyJumped) {
      const share = this.bodyShare();
      if (far < BODY_MOST) {
        this.bodyOffset.multiplyScalar(share).sub(over).clampLength(0, BODY_MOST);
        this.bodyFor = BODY_SECONDS + BODY_SECONDS_PER_M * this.bodyOffset.length();
        this.bodyLeft = this.bodyFor + dt;
      } else {
        this.bodyLeft = 0;
      }
    } else {
      this.bodySpeed.lerp(_step.divideScalar(dt), Math.min(1, dt * 20));
    }
    this.bodyLeft = Math.max(0, this.bodyLeft - dt);
    if (this.bodyLeft > 0) {
      this.bodyShown.copy(this.bodyOffset).multiplyScalar(this.bodyShare());
      this.root.position.add(this.bodyShown);
    }
  }

  private bodyShare(): number {
    const u = Math.min(1, this.bodyLeft / this.bodyFor);
    return u * u * (3 - 2 * u);
  }

  /** After the frame's pose is set. `seen`: the actor is drawn; `sinceCut`: s since the camera (or the actor) jumped. */
  apply(dt: number, seen: boolean, sinceCut: number, actions: ReadonlyMap<string, THREE.AnimationAction>, newKey = false): void {
    const seam = this.clipsChanged(actions);
    if (!seen || dt <= 0) {
      if (this.moves) this.glideBody(dt, seen, sinceCut, seam || newKey);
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
    } else if (this.known && (seam || newKey) && most > MIN_JUMP && most > FACTOR * this.speed * dt) {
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
    // After the turning: his place is worked out with the heading he is shown with.
    if (this.moves) this.glideBody(dt, seen, sinceCut, seam || newKey);
  }
}
