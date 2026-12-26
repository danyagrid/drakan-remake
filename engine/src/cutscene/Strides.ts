import * as THREE from 'three';

/**
 * Legs that go with the path. A scene moves people by keys and lets a walk play at its own pace; where the two differ the feet glide (1.1,
 * 24.97 s: a Wartok goes 1.32 m/s on legs that walk 1.99 m/s; owner, 26 Dec 2026: "wartok still gliding"), and where the keys end
 * before the clip does he walks on the spot. In the original both are at the edge of its narrower picture. Ours: the pace of the legs follows
 * the path, and who has arrived stands. The paths, their times and every other clip stay the original's.
 */

interface Clip { time: number; clip: string; duration: number; speed: number; blend?: number; loop?: boolean; ours?: boolean; channel?: number; rootMotion?: string[]; startAt?: number; legs?: { goes: number; before: number; best: number; pace: number } }
interface Key { time: number; position: number[]; rotation?: number[]; curve?: string }

const FEET = /foot|toe|ankle|heel|hoof|paw|claw/i;
const WALKS = /^(walk|run|alphawalk|alpharun)/i;
/** s: a walk on the spot longer than this is no turn. */
const SPOT = 1;
const STANDS = /^(idle|ready|idle_waiting|wait)/i;
const SAMPLES = 48;
/** m: a foot joint this little over its least height is on the ground. */
const ON_GROUND = 0.04;
/** m/s: slower feet than this are no walk; and so much less sliding is worth another pace. */
const LEAST = 0.4;
export const LEAST_WAY = LEAST;
const NOT_SEEN = 0.08;
/** The legs are never slowed or hurried more than this. */
export const SLOWEST = 0.55, FASTEST = 1.8;
/** s: walking on the spot for less than this stays. */
const SHORT = 0.12;
const TO_STAND = 0.3;
const SET_OFF = 0.4;

type Steps = THREE.Vector3[][];

/** The feet on the ground through one round of the clip: how fast each goes in the model's own space (m/s, unscaled). */
function stepsOf(root: THREE.Object3D, clip: THREE.AnimationClip): Steps {
  const feet: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone && FEET.test(o.name)) feet.push(o); });
  if (!feet.length || clip.duration < 0.2) return [];
  const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip), back = new THREE.Matrix4();
  action.play();
  const dt = clip.duration / SAMPLES, poses: THREE.Vector3[][] = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    mixer.setTime(i * dt);
    root.updateMatrixWorld(true);
    back.copy(root.matrixWorld).invert();
    poses.push(feet.map((f) => f.getWorldPosition(new THREE.Vector3()).applyMatrix4(back)));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  // Only a foot on the ground carries: in a run both are in the air at times. Each joint has its own least height (a heel, a toe).
  const low = feet.map((_, n) => Math.min(...poses.map((p) => p[n].y))), least = Math.min(...low);
  const steps: Steps = [];
  for (let i = 1; i < SAMPLES; i += 1) {
    const down = feet.map((_, n) => n).filter((n) => low[n] < least + 0.12 && Math.max(poses[i][n].y, poses[i - 1][n].y) < low[n] + ON_GROUND);
    if (down.length) steps.push(down.map((n) => new THREE.Vector3().subVectors(poses[i][n], poses[i - 1][n]).setY(0).divideScalar(dt)));
  }
  return steps;
}

/** How fast the foot that stands best slides over the ground, on average (m/s), with the clip at `pace` and the body going `x`, `z` m/s. */
function slide(steps: Steps, pace: number, x: number, z: number): number {
  let sum = 0;
  for (const s of steps) {
    let least = Infinity;
    for (const v of s) least = Math.min(least, Math.hypot(v.x * pace + x, v.z * pace + z));
    sum += least;
  }
  return steps.length ? sum / steps.length : 0;
}

/** Seconds and metres of the path between two times. */
function pathOf(keys: Key[], from: number, to: number): { far: number; x: number; z: number; first: number; last: number; moving: number } {
  // x, z: the way in his own space, m
  const r = { far: 0, x: 0, z: 0, first: Infinity, last: -Infinity, moving: 0 }, way = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let i = 1; i < keys.length; i += 1) {
    const a = keys[i - 1], b = keys[i];
    const start = Math.max(from, a.time), end = Math.min(to, b.time), long = b.time - a.time;
    if (b.curve === 'cut' || end - start < 1e-3 || long < 1e-3) continue;
    const speed = Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2]) / long;
    if (speed < LEAST) continue;
    r.far += speed * (end - start);
    r.moving += end - start;
    way.set(b.position[0] - a.position[0], 0, b.position[2] - a.position[2]).multiplyScalar((end - start) / long);
    if (a.rotation) way.applyQuaternion(q.fromArray(a.rotation).invert());
    r.x += way.x;
    r.z += way.z;
    r.first = Math.min(r.first, start);
    r.last = Math.max(r.last, end);
  }
  return r;
}

/** Changes only the loaded copy of the scene; applying it twice changes nothing. */
export function matchStrides(actor: { clips?: Clip[]; keys?: Key[] }, root: THREE.Object3D, clips: ReadonlyMap<string, THREE.AnimationClip>): void {
  const list = actor.clips, keys = actor.keys;
  if (!list || !keys || keys.length < 2) return;
  const body = list.filter((c) => (c.channel ?? 0) === 0).sort((a, b) => a.time - b.time);
  const known = new Map<string, Steps>();
  const steps = (name: string): Steps => {
    let v = known.get(name);
    if (v === undefined) {
      const clip = clips.get(name);
      known.set(name, (v = clip ? stepsOf(root, clip) : []));
      for (const s of v) for (const p of s) p.multiplyScalar(root.scale.x);
    }
    return v;
  };
  body.forEach((c, i) => {
    if (c.loop === false || !(c.speed > 0) || (c as { paced?: boolean }).paced || (c.rootMotion ?? []).includes('accumulate')) return;
    const until = body[i + 1]?.time ?? Infinity, path = pathOf(keys, c.time, Math.min(until, 1e6));
    if (!(path.moving > 0.3)) {
      // A walk without any way at all: he stands, in his own pose of this scene (Volcano 9.1: a sailor walked on the spot on the deck
      // for 7 s; owner, 26 Dec 2026: "volcano ships are broken and the enemies too").
      const own = body.filter((o) => STANDS.test(o.clip) && clips.has(o.clip)).sort((a, b) => Math.abs(a.time - c.time) - Math.abs(b.time - c.time))[0];
      if (WALKS.test(c.clip) && own && Math.min(until, 1e6) - c.time > SPOT) {
        c.clip = own.clip;
        c.speed = own.speed;
        c.duration = own.duration;
      }
      return;
    }
    const legs = steps(c.clip), x = path.x / path.moving, z = path.z / path.moving, goes = Math.hypot(x, z);
    if (legs.length < 4 || goes < LEAST || slide(legs, c.speed, 0, 0) < LEAST) return; // (feet that rest under a moving body: carried, or no walk)
    let pace = c.speed, best = slide(legs, pace, x, z);
    const before = best;
    for (let k = SLOWEST; k <= FASTEST; k += 0.05) {
      const v = slide(legs, k, x, z);
      if (v < best) [pace, best] = [k, v];
    }
    c.legs = { goes, before, best, pace }; // (read by scenecheck/stridelist.js)
    if (best > goes * 0.6) return; // whatever the pace, these legs do not walk this way: a lunge, a stagger
    (c as { paced?: boolean }).paced = true;
    if (before - best > NOT_SEEN) c.speed = pace;
    // He sets off with his path: the legs begin a moment before it, not seconds, and are at their full stride when he goes.
    if (i > 0) {
      if (path.first - c.time > SET_OFF) c.time = path.first - SET_OFF;
      c.blend = Math.min(c.blend ?? 0.2, Math.max(0.15, path.first - c.time));
    }
    if (until - path.last <= SHORT) return;
    // Arrived: he stands, in a pose he takes in this scene anyway.
    const near = body.filter((o) => STANDS.test(o.clip)).sort((a, b) => Math.abs(a.time - path.last) - Math.abs(b.time - path.last))[0];
    const name = near?.clip ?? ['ready', 'idle'].find((n) => clips.has(n)); // (none in this scene: his model's own)
    const clip = name ? clips.get(name) : undefined;
    if (!name || !clip) return;
    const last = path.last;
    if (last < 0 || !Number.isFinite(last)) return;
    list.push({ time: last, clip: name, duration: clip.duration, speed: near?.speed ?? 1, blend: TO_STAND, loop: true, ours: true, channel: 0, rootMotion: near?.rootMotion ?? ['mesh', 'mesh', 'mesh'] });
  });
  list.sort((a, b) => a.time - b.time);
}
