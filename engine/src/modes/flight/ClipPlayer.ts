import * as THREE from 'three';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();

type Sampler = { evaluate(t: number): ArrayLike<number> };

/** s: over so long the end of a round is led to its beginning. */
const LOOP_END = 0.25;

/**
 * A round that does not end as it began makes the joint spring once per round: in Arokh's walk every joint closes but his right forearm,
 * 31 degrees off in the original's own data (his hand sprang 0.32 m every 1.25 s). Its last quarter second is led to the start.
 */
function closeRound(clip: THREE.AnimationClip): void {
  const a = new THREE.Quaternion(), b = new THREE.Quaternion(), off = new THREE.Quaternion(), none = new THREE.Quaternion();
  for (const track of clip.tracks) {
    const { times, values } = track, last = times.length - 1;
    if (!track.name.endsWith('.quaternion') || last < 3 || times[last] < clip.duration - 1e-3) continue;
    a.fromArray(values, 0);
    b.fromArray(values, last * 4);
    if (a.angleTo(b) < 0.05) continue;
    off.copy(b).invert().multiply(a);
    for (let i = 1; i <= last; i += 1) {
      const k = 1 - (times[last] - times[i]) / LOOP_END;
      if (k > 0) b.fromArray(values, i * 4).multiply(a.copy(none).slerp(off, k * k * (3 - 2 * k))).toArray(values, i * 4);
    }
  }
}

/** Plays one named clip at a time with cross-fades. */
export class ClipPlayer {
  public current = '';
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly bones: THREE.Object3D[] = [];
  /** The pose last shown, and the pose a blend starts from (position and rotation of every bone). */
  private readonly shown: Float32Array;
  private readonly from: Float32Array;
  /**
   * The pose as the clip gives it, before any blend. three.js writes a joint only when the value of its clip changes, so a joint that the
   * clip holds still kept what the blend had left in it: after every landing his wings stayed spread, 4.5 m from where they rest (owner,
   * 26 Dec 2026: "arokhs wings are bugged after landing").
   */
  private readonly raw: Float32Array;
  private readonly closed = new Set<string>();
  private blendFor = 0;
  private blendAt = 0;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  /** A clip that plays on one limb only, over whatever the body does (the original's bite plays from the neck up, 0x100498a0). */
  private over: { limbs: Array<{ i: number; place: Sampler | null; turn: Sampler | null }>; at: number; length: number; speed: number } | null = null;

  constructor(root: THREE.Object3D, clips: readonly THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    root.traverse((o) => { if ((o as THREE.Bone).isBone) this.bones.push(o); });
    this.shown = new Float32Array(this.bones.length * 7);
    this.from = new Float32Array(this.bones.length * 7);
    this.raw = new Float32Array(this.bones.length * 7);
    this.keep(this.raw);
    for (const clip of clips) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
      this.clips.set(clip.name, clip);
    }
  }

  duration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 0;
  }

  /** Returns false when the model has no such clip; the running clip then goes on. */
  play(name: string, fade = 0.25, once = false, speed = 1, at = 0): boolean {
    const next = this.actions.get(name);
    if (!next) {
      return false;
    }
    if (!once && !this.closed.has(name)) {
      this.closed.add(name);
      closeRound(next.getClip());
    }
    next.timeScale = speed;
    if (this.current === name) {
      return true;
    }
    // The original blends from the pose last shown (drakan.exe 0x004167d0). Fading the two clips against each other instead made
    // him leap when keys were tapped quickly: a clip half faded out counted in full again (tail 1.5 m in one picture, 25 Dec 2026).
    if (this.current && fade > 0) {
      this.from.set(this.shown);
      this.blendFor = fade;
      this.blendAt = 0;
    } else {
      this.blendFor = 0;
    }
    this.mixer.stopAllAction();
    next.reset();
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(speed);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.play();
    next.time = Math.min(at, next.getClip().duration);
    this.keep(this.raw);
    // Stopping the old clip puts the bones back to the bare model: whoever is drawn before the next update showed that for one picture.
    if (this.blendFor > 0) {
      this.wear(this.shown);
    } else {
      this.mixer.update(0);
      this.keep(this.raw);
      this.keep(this.shown);
    }
    this.current = name;
    return true;
  }

  /** Plays `name` once on `limb` and what hangs from it, over the running clip. */
  playOver(name: string, limb: THREE.Object3D, speed = 1): boolean {
    const clip = this.clips.get(name);
    if (!clip) return false;
    const limbs = [];
    for (let i = 0; i < this.bones.length; i += 1) {
      let up: THREE.Object3D | null = this.bones[i];
      while (up && up !== limb) up = up.parent;
      if (!up) continue;
      const of = (what: string): Sampler | null => {
        const track = clip.tracks.find((t) => t.name === `${this.bones[i].name}.${what}`) as unknown as { createInterpolant(): Sampler } | undefined;
        return track?.createInterpolant() ?? null;
      };
      limbs.push({ i, place: of('position'), turn: of('quaternion') });
    }
    this.over = { limbs, at: 0, length: clip.duration, speed };
    return true;
  }

  /** How far the clip on the limb has come (0 to 1), or -1 when none plays. */
  overAt(): number {
    return this.over ? this.over.at / this.over.length : -1;
  }

  update(dt: number): void {
    this.wear(this.raw);
    this.mixer.update(dt);
    this.keep(this.raw);
    this.blendAt += dt;
    const u = this.blendFor > 0 ? this.blendAt / this.blendFor : 1;
    const { bones, shown, from } = this;
    if (u < 1) {
      const k = u * u * (3 - 2 * u);
      for (let i = 0, j = 0; i < bones.length; i += 1, j += 7) {
        const b = bones[i];
        b.position.lerp(_p.fromArray(from, j), 1 - k);
        b.quaternion.slerp(_q.fromArray(from, j + 3), 1 - k);
      }
    } else {
      this.blendFor = 0;
    }
    this.keep(shown);
    if (this.over) this.stepOver(dt);
  }

  private keep(pose: Float32Array): void {
    for (let i = 0, j = 0; i < this.bones.length; i += 1, j += 7) {
      this.bones[i].position.toArray(pose, j);
      this.bones[i].quaternion.toArray(pose, j + 3);
    }
  }

  private wear(pose: Float32Array): void {
    for (let i = 0, j = 0; i < this.bones.length; i += 1, j += 7) {
      this.bones[i].position.fromArray(pose, j);
      this.bones[i].quaternion.fromArray(pose, j + 3);
    }
  }

  private stepOver(dt: number): void {
    const o = this.over!;
    o.at += dt * o.speed;
    if (o.at >= o.length) {
      this.over = null;
      return;
    }
    const k = Math.min(1, o.at / 0.15, (o.length - o.at) / 0.25);
    for (const l of o.limbs) {
      const b = this.bones[l.i];
      if (l.place) b.position.lerp(_p.fromArray(l.place.evaluate(o.at) as number[]), k);
      if (l.turn) b.quaternion.slerp(_q.fromArray(l.turn.evaluate(o.at) as number[]), k);
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}
