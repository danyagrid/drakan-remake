import * as THREE from 'three';
import { catmullRom } from './CutscenePlayer';

interface Key { time: number; position: readonly number[]; rotation?: readonly number[]; curve?: string }

const _q = new THREE.Quaternion();

/**
 * The place between two keys, as the original works it out (drakan.exe 0x0042dac0): a straight line at an even pace, or, for a key marked as a
 * curve, a Catmull-Rom curve through its neighbours, whatever kind those are. The last key has no neighbour: a straight line.
 */
export function placeAt(out: THREE.Vector3, keys: readonly Key[], i: number, u: number): THREE.Vector3 {
  const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)], next = keys[i + 2];
  if (next && (k1.curve === 'spline' || k1.curve === 'spline_in')) catmullRom(out, keys[Math.max(0, i - 1)].position, k0.position, k1.position, next.position, u);
  else out.set(k0.position[0] + (k1.position[0] - k0.position[0]) * u, k0.position[1] + (k1.position[1] - k0.position[1]) * u, k0.position[2] + (k1.position[2] - k0.position[2]) * u);
  return out;
}

/** The turn on the way to a `spline` key sets off and arrives gently ((1 - cos) / 2); any other goes at an even pace. */
export function turnShare(curve: string | undefined, u: number): number {
  return curve === 'spline' ? 0.5 - 0.5 * Math.cos(Math.PI * u) : u;
}

export function turnAt(out: THREE.Quaternion, k0: Key, k1: Key, u: number): THREE.Quaternion {
  out.fromArray(k0.rotation as number[]);
  return k1.rotation ? out.slerp(_q.fromArray(k1.rotation as number[]), turnShare(k1.curve, u)) : out;
}
