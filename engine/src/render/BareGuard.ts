/**
 * Her guard with empty hands (owner, 25 Dec 2026: "like in kickboxing ... follow spirit of original animations"). The original has none.
 * Put together from her own clips only: legs from her block stance ("Block"), fists from the take-off of her jump, where they are before her face
 * with the elbows in. Ours are the angles between them, how deep she stands, and its time.
 */
import * as THREE from 'three';

export const BARE_GUARD = 'bare_guard';
export const BARE_GUARD_HOLD_S = 0.3;
const BACK_DOWN_S = 0.64; // as long as her block clip
const FISTS_AT = 0.26; // s of the jump clip
const LEGS_AT = 0.3; // s of the block clip: the blade is up
const STANCE = 0.6; // share of the block's deep stance; the rest is standing
const CHEST_TURN = THREE.MathUtils.degToRad(-22); // left side ahead
const CHIN_DOWN = THREE.MathUtils.degToRad(-8);
const LEGS = /lowerbody|hip$|thigh|calf|foot|toe/;
const FEET = /foot|toe/;

type Pose = Map<string, { q: THREE.Quaternion; p: THREE.Vector3; s: THREE.Vector3 }>;

export function makeBareGuard(root: THREE.Object3D, clips: ReadonlyMap<string, THREE.AnimationClip>): THREE.AnimationClip | null {
  const block = clips.get('parry'), jump = clips.get('jump'), rest = clips.get('nc_rest') ?? clips.get('idle');
  const hips = root.getObjectByName('j_00_wrynn');
  if (!block || !jump || !rest || !hips) return null;
  const joints: THREE.Object3D[] = [];
  hips.traverse((o) => { if (/^j_\d+_/.test(o.name)) joints.push(o); });
  const named = new Map(joints.map((o) => [o.name, o]));
  const at = (clip: THREE.AnimationClip, t: number): Pose => {
    const pose: Pose = new Map(joints.map((o) => [o.name, { q: o.quaternion.clone(), p: o.position.clone(), s: new THREE.Vector3(1, 1, 1) }]));
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.'), part = pose.get(track.name.slice(0, dot));
      if (!part) continue;
      const v = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant().evaluate(t) as ArrayLike<number>;
      if (track.name.endsWith('.quaternion')) part.q.set(v[0], v[1], v[2], v[3]).normalize();
      else if (track.name.endsWith('.position')) part.p.set(v[0], v[1], v[2]);
      else if (track.name.endsWith('.scale')) part.s.set(v[0], v[1], v[2]); // her clips stretch the joints a little
    }
    return pose;
  };
  /** Turn of a joint in her own frame, and where it is. */
  const world = (pose: Pose, name: string): THREE.Matrix4 => {
    const m = new THREE.Matrix4();
    for (let o: THREE.Object3D | null = named.get(name) ?? null; o && named.has(o.name); o = o.parent) {
      const part = pose.get(o.name)!;
      m.premultiply(new THREE.Matrix4().compose(part.p, part.q, part.s));
    }
    return m;
  };
  const turn = (pose: Pose, name: string): THREE.Quaternion => {
    const q = new THREE.Quaternion();
    for (let o: THREE.Object3D | null = named.get(name) ?? null; o && named.has(o.name); o = o.parent) q.premultiply(pose.get(o.name)!.q);
    return q;
  };
  const lowest = (pose: Pose): number => Math.min(...joints.filter((o) => FEET.test(o.name)).map((o) => world(pose, o.name).elements[13]));
  const find = (end: string): string => joints.find((o) => o.name.endsWith(end))?.name ?? '';

  const standing = at(rest, 0), legs = at(block, LEGS_AT), fists = at(jump, FISTS_AT), guard = at(rest, 0);
  for (const [name, part] of guard) {
    if (name === hips.name || LEGS.test(name)) {
      part.q.slerp(legs.get(name)!.q, STANCE);
      part.p.lerp(legs.get(name)!.p, STANCE);
      part.s.lerp(legs.get(name)!.s, STANCE);
    } else {
      part.q.copy(fists.get(name)!.q);
      part.s.copy(fists.get(name)!.s);
    }
  }
  // Her chest a little side-on, upright as when she stands; the arms keep their place before it.
  const upper = find('_upperbody'), chest = find('_chest'), neck = find('_neck'), head = find('_head');
  if (!upper || !chest || !neck || !head) return null;
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const want = turn(fists, chest).slerp(turn(standing, chest), 0.35).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, CHEST_TURN));
  const above = turn(guard, upper).invert().multiply(turn(guard, chest));
  guard.get(upper)!.q.copy(turn(guard, hips.name).invert().multiply(want).multiply(above.invert()));
  // She looks ahead over her fists, the chin down.
  guard.get(neck)!.q.copy(standing.get(neck)!.q);
  const look = turn(standing, head).premultiply(new THREE.Quaternion().setFromAxisAngle(X, CHIN_DOWN));
  guard.get(head)!.q.copy(turn(guard, neck).invert().multiply(look));
  // Both arms come round with her chest: turned back until the fists are in the middle before her face.
  const arms = ['_luparm', '_ruparm'].map(find), hands = ['_lhand', '_rhand'].map(find);
  if (arms.some((n) => !n) || hands.some((n) => !n)) return null;
  const own = arms.map((n) => guard.get(n)!.q.clone());
  const aside = (angle: number): number => {
    arms.forEach((n, i) => {
      const part = guard.get(n)!;
      part.q.copy(own[i]);
      const to = turn(guard, n).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, angle));
      const parent = named.get(n)!.parent!;
      part.q.copy(turn(guard, parent.name).invert().multiply(to));
    });
    const x = (n: string): number => world(guard, n).elements[12];
    return (x(hands[0]) + x(hands[1])) / 2 - x(head);
  };
  let best = 0;
  for (let k = -20; k <= 60; k += 1) {
    const angle = THREE.MathUtils.degToRad(k);
    if (Math.abs(aside(angle)) < Math.abs(aside(best))) best = angle;
  }
  aside(best);
  guard.get(hips.name)!.p.y += lowest(standing) - lowest(guard);

  const times = [0, 0.1, 0.2, BARE_GUARD_HOLD_S, 0.36, 0.45, 0.55, BACK_DOWN_S];
  const share = [0, 0.3, 0.85, 1, 1, 0.7, 0.2, 0];
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [name, part] of guard) {
    const from = standing.get(name)!;
    if (from.q.dot(part.q) < 0) part.q.set(-part.q.x, -part.q.y, -part.q.z, -part.q.w);
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, share.flatMap((s) => from.q.clone().slerp(part.q, s).toArray())));
    for (const [what, key] of [['position', 'p'], ['scale', 's']] as const) {
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.${what}`, times, share.flatMap((s) => from[key].clone().lerp(part[key], s).toArray())));
    }
  }
  return new THREE.AnimationClip(BARE_GUARD, BACK_DOWN_S, tracks);
}
