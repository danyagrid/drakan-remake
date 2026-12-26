import * as THREE from 'three';

/**
 * What the original did beside its picture. Its scenes were made for 4:3: people outside that frame are put somewhere else, change their pose,
 * come and go in the middle of a shot, and nobody saw it. A wide screen shows it (1.1, 42.85 s: Delon slides a metre aside at 1.35 half widths;
 * owner, 26 Dec 2026: "rynns brother dissappears on wide screen and jumps"). Such a change waits for the camera's next cut, or, for somebody
 * coming in, has happened by the last one. Whatever the 4:3 picture shows stays exactly as it is.
 */

interface Key { time: number; position: number[]; rotation?: number[]; curve?: string }
interface Clip { time: number; clip: string; speed: number; blend?: number; channel?: number; startAt?: number; givesWay?: number }
interface Event { time: number; visible?: boolean }
interface Actor { class: string; keys?: Key[]; clips?: Clip[]; events?: Event[] }
interface Frame { time: number; position: readonly number[]; lookAt: readonly number[]; fov?: number }

/** Half widths of the 4:3 picture: the least a figure's middle is out by, and the most the widest screens show (32:9). */
const OUT = 1.1, WIDEST = 2.8;
const FAR = 60;
const LEAST_MOVE = 0.2, LEAST_TURN = 0.2;
/** s: a body clip this close to the key belongs to the same change. */
const SAME = 0.35;
const AT_CUT = 0.05;

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Quaternion();

/** How far beside the middle of the picture a place is at a time, in half widths of a 4:3 picture; null: behind, or too far to see. */
function beside(frames: readonly Frame[], t: number, at: readonly number[]): number | null {
  let i = 0;
  while (i + 1 < frames.length && frames[i + 1].time <= t) i += 1;
  const a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)];
  const u = b === a ? 0 : Math.min(1, Math.max(0, (t - a.time) / Math.max(1e-4, b.time - a.time)));
  const mix = (x: readonly number[], y: readonly number[], out: THREE.Vector3): THREE.Vector3 => out.set(x[0] + (y[0] - x[0]) * u, x[1] + (y[1] - x[1]) * u, x[2] + (y[2] - x[2]) * u);
  mix(a.position, b.position, _p);
  mix(a.lookAt, b.lookAt, _f).sub(_p).normalize();
  _r.crossVectors(_f, _u.set(0, 1, 0));
  if (_r.lengthSq() < 1e-4) return null; // straight down: which way is up is not worth guessing
  _r.normalize();
  _p.set(at[0], at[1], at[2]).sub(_u.copy(mix(a.position, b.position, _u)));
  const deep = _p.dot(_f);
  if (deep < 0.3 || deep > FAR) return null;
  return _p.dot(_r) / deep / (Math.tan(THREE.MathUtils.degToRad((a.fov ?? 60) / 2)) * (4 / 3));
}

/** Changes only the loaded copy of the scene. `cuts`: when the camera cuts. */
export function keepBesideStill(actors: readonly Actor[], frames: readonly Frame[], cuts: readonly number[], end: number): void {
  if (!frames.length) return;
  const all = [...new Set(cuts)].sort((a, b) => a - b);
  const before = (t: number): number => Math.max(0, ...all.filter((c) => c <= t));
  const after = (t: number): number => Math.min(end, ...all.filter((c) => c > t));
  const atCut = (t: number): boolean => t <= AT_CUT || all.some((c) => Math.abs(c - t) < AT_CUT);
  for (const a of actors) {
    const keys = a.keys;
    if (a.class === 'camera' || !keys?.length) continue;
    const aside = (t: number, at: readonly number[]): boolean => {
      const x = beside(frames, t, at);
      return x !== null && Math.abs(x) > OUT && Math.abs(x) < WIDEST;
    };
    const hidden = (t: number, at: readonly number[]): boolean => {
      const x = beside(frames, t, at);
      return x === null || Math.abs(x) > OUT;
    };
    // He comes in with his first key, or is shown, after the shot began.
    const first = keys[0];
    if (!atCut(first.time) && first.time - before(first.time) < 1.5 && (first.time - before(first.time) < 0.3 || aside(first.time, first.position))) first.time = before(first.time);
    for (let i = 1; i < keys.length; i += 1) {
      const k = keys[i], old = keys[i - 1];
      if (k.curve !== 'cut' || atCut(k.time)) continue;
      const far = Math.hypot(k.position[0] - old.position[0], k.position[2] - old.position[2]);
      const turn = k.rotation && old.rotation ? _q.fromArray(k.rotation).angleTo(_s.fromArray(old.rotation)) : 0;
      if (far < LEAST_MOVE && turn < LEAST_TURN) continue;
      if (!(hidden(k.time, old.position) && hidden(k.time, k.position) && (aside(k.time, old.position) || aside(k.time, k.position)))) continue;
      const cut = after(k.time);
      if (keys[i + 1] && keys[i + 1].time <= cut) continue;
      const body = (a.clips ?? []).filter((c) => (c.channel ?? 0) === 0).sort((x, y) => x.time - y.time);
      const at = body.findIndex((c) => Math.abs(c.time - k.time) < SAME);
      const clip = body[at];
      if (clip && !(body[at + 1] && body[at + 1].time <= cut)) {
        if (at > 0) body[at - 1].givesWay = clip.time; // it holds its last picture meanwhile
        clip.startAt = (clip.startAt ?? 0) + (cut - clip.time) * clip.speed;
        clip.time = cut;
        clip.blend = 0;
      }
      k.time = cut;
    }
    for (const e of a.events ?? []) {
      if (typeof e.visible !== 'boolean' || atCut(e.time) || e.time < keys[0].time) continue;
      const k = [...keys].reverse().find((x) => x.time <= e.time) ?? keys[0];
      if (aside(e.time, k.position)) e.time = e.visible ? before(e.time) : after(e.time);
    }
    a.events?.sort((x, y) => x.time - y.time);
    a.clips?.sort((x, y) => x.time - y.time);
  }
}
