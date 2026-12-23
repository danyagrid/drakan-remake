import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/** Rynn reaches into the pocket at her right hip (she is right-handed). The owner's idea for opening the inventory; not in the original. */
export const POCKET_CLIP = 'pocket';

const FPS = 30; // as the original recordings
const SECONDS = 1.3;

/** Right wrist and the way the fingers point, in metres from Rynn's feet (she looks along -z, her left is -x). */
interface HandKey {
  t: number;
  wrist: [number, number, number];
  fingers: [number, number, number];
}

// Before the first and after the last key the hand is where her idle clip has it.
const HAND: HandKey[] = [
  { t: 0.3, wrist: [0.235, 1.03, -0.06], fingers: [-0.35, -0.9, -0.05] },
  { t: 0.5, wrist: [0.155, 0.96, -0.045], fingers: [-0.3, -0.95, 0] },
  { t: 0.64, wrist: [0.145, 0.935, -0.06], fingers: [-0.25, -0.95, -0.15] },
  { t: 0.78, wrist: [0.147, 0.93, -0.035], fingers: [-0.3, -0.95, 0.1] },
  { t: 0.96, wrist: [0.23, 1.03, -0.075], fingers: [-0.3, -0.9, -0.2] },
];
const ELBOW_SIDE = new THREE.Vector3(0.75, 0, 0.65); // the elbow points out and back

/** Turns added to the idle pose at full reach (degrees: nod down, turn and lean; minus is to the right). */
const LEAN: [string, number, number, number][] = [
  ['j_03_chest', 4, -5, -3],
  ['j_04_neck', 9, -9, 0],
  ['j_05_head', 11, -9, 0],
];

const smooth = (from: number, to: number, t: number): number => THREE.MathUtils.smoothstep(t, from, to);

/** Turns `bone` (world space) so that its child direction `from` points along `to`. */
function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  turn(bone, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
}

function turn(bone: THREE.Object3D, by: THREE.Quaternion): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(by).multiply(world)).normalize();
  bone.updateWorldMatrix(false, true);
}

/**
 * Makes the clip from Rynn's own skeleton and idle clip: it starts and ends in her idle pose, and only the right arm, the
 * chest, the head and the hair differ from it. Null when the model lacks one of the bones or the idle clip.
 */
export function makePocketClip(model: THREE.Object3D, clips: readonly THREE.AnimationClip[]): THREE.AnimationClip | null {
  const idle = clips.find((c) => c.name === 'idle');
  if (!idle) return null;
  const body = SkeletonUtils.clone(model);
  body.position.set(0, 0, 0);
  body.quaternion.identity();
  body.scale.setScalar(1);
  const bone = (name: string): THREE.Object3D | undefined => body.getObjectByName(name);
  const [upper, fore, hand, tip] = ['j_15_ruparm', 'j_16_rforearm', 'j_17_rhand', 'j_18_rweapon'].map(bone);
  const tail = bone('j_06_hair1');
  const lean = LEAN.map(([name, ...turns]) => ({ bone: bone(name), turns }));
  if (!upper || !fore || !hand || !tip || !tail || lean.some((l) => !l.bone)) return null;

  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(idle).play();
  const at = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(new THREE.Vector3());
  const moved = [...lean.map((l) => l.bone!), tail, upper, fore, hand];
  let idlePose: THREE.Quaternion[] = [];
  const times: number[] = [];
  const values: number[][] = moved.map(() => []);

  for (let frame = 0; frame <= SECONDS * FPS; frame += 1) {
    const t = frame / FPS;
    // The mixer writes only bones whose recorded value changed, so its own pose goes back first.
    idlePose.forEach((q, i) => moved[i].quaternion.copy(q));
    mixer.setTime(t);
    idlePose = moved.map((m) => m.quaternion.clone());
    body.updateWorldMatrix(true, true);
    // The eyes go first, the hand follows; both are back before the clip ends.
    const look = smooth(0, 0.35, t) * (1 - smooth(0.8, SECONDS - 0.05, t));
    const hanging = tail.getWorldQuaternion(new THREE.Quaternion());
    for (const { bone: b, turns: [nod, yaw, roll] } of lean) {
      const [x, y, z] = [-nod, yaw, roll].map((v) => THREE.MathUtils.degToRad(v) * look);
      turn(b!, new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')));
    }

    turn(tail, hanging.multiply(tail.getWorldQuaternion(new THREE.Quaternion()).invert())); // the hair keeps hanging down

    // Path of the wrist: idle, the keys, idle again, as one smooth curve.
    const idleWrist = at(hand);
    const idleFingers = at(tip).sub(idleWrist).normalize();
    const keyTimes = [0, ...HAND.map((k) => k.t), SECONDS];
    const wrists = [idleWrist, ...HAND.map((k) => new THREE.Vector3(...k.wrist)), idleWrist];
    const fingers = [idleFingers, ...HAND.map((k) => new THREE.Vector3(...k.fingers).normalize()), idleFingers];
    const wrist = curve(keyTimes, wrists, t);
    const finger = curve(keyTimes, fingers, t).normalize();

    // Shoulder and elbow for that wrist. At the ends the elbow is where the idle clip has it.
    const shoulder = at(upper);
    const a = at(fore).distanceTo(shoulder);
    const b = at(hand).distanceTo(at(fore));
    const reach = wrist.clone().sub(shoulder);
    const d = Math.min(reach.length(), (a + b) * 0.999);
    reach.normalize();
    const share = smooth(0, HAND[0].t, t) * (1 - smooth(HAND[HAND.length - 1].t, SECONDS, t));
    const side = at(fore).sub(shoulder).projectOnPlane(reach).normalize().lerp(ELBOW_SIDE, share).projectOnPlane(reach).normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const elbow = shoulder.clone().addScaledVector(reach, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
    aim(upper, at(fore).sub(shoulder), elbow.clone().sub(shoulder));
    aim(fore, at(hand).sub(at(fore)), shoulder.clone().addScaledVector(reach, d).sub(at(fore)));
    aim(hand, at(tip).sub(at(hand)), finger);

    times.push(t);
    moved.forEach((m, i) => values[i].push(...m.quaternion.toArray()));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(body);
  const tracks = moved.map((m, i) => new THREE.QuaternionKeyframeTrack(`${m.name}.quaternion`, times, values[i]));
  return new THREE.AnimationClip(POCKET_CLIP, times[times.length - 1], tracks);
}

/** Smooth curve through points at uneven times, at rest at both ends. */
function curve(times: number[], points: THREE.Vector3[], t: number): THREE.Vector3 {
  let i = 0;
  while (i < times.length - 2 && t >= times[i + 1]) i += 1;
  const slope = (k: number): THREE.Vector3 =>
    k === 0 || k === times.length - 1
      ? new THREE.Vector3()
      : points[k + 1].clone().sub(points[k - 1]).divideScalar(times[k + 1] - times[k - 1]);
  const h = times[i + 1] - times[i];
  const u = THREE.MathUtils.clamp((t - times[i]) / h, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return points[i].clone().multiplyScalar(2 * u3 - 3 * u2 + 1)
    .addScaledVector(slope(i), (u3 - 2 * u2 + u) * h)
    .addScaledVector(points[i + 1], -2 * u3 + 3 * u2)
    .addScaledVector(slope(i + 1), (u3 - u2) * h);
}
