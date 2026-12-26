import * as THREE from 'three';

/** A part of a creature's body: the box round the skin that hangs on this joint, in the joint's own space. */
export interface ClawPart {
  joint: THREE.Object3D;
  box: THREE.Box3;
}

/** Round a joint with next to no skin of its own (m). */
const BARE = 0.1;
const boxes = new WeakMap<THREE.BufferGeometry, Map<number, THREE.Box3>>();

/** The boxes of all joints of one skinned model, each round the corners that follow that joint most. */
function boxesOf(mesh: THREE.SkinnedMesh): Map<number, THREE.Box3> {
  let known = boxes.get(mesh.geometry);
  if (known) return known;
  boxes.set(mesh.geometry, known = new Map());
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!position || !skinIndex || !skinWeight) return known;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    let best = 0;
    for (let k = 1; k < 4; k += 1) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    const bone = skinIndex.getComponent(i, best);
    const inverse = mesh.skeleton.boneInverses[bone];
    if (!inverse) continue;
    v.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(inverse);
    let box = known.get(bone);
    if (!box) known.set(bone, box = new THREE.Box3());
    box.expandByPoint(v);
  }
  return known;
}

/** The parts of a body that belong to these channels of its class. */
export function clawParts(root: THREE.Object3D, channels: readonly number[]): ClawPart[] {
  const joints = new Map<THREE.Object3D, THREE.Box3>();
  root.traverse((o) => {
    const m = /^j_(\d+)_/.exec(o.name);
    if (m && channels.includes(Number(m[1]))) joints.set(o, new THREE.Box3());
  });
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const own = boxesOf(mesh);
    mesh.skeleton.bones.forEach((bone, i) => {
      const box = own.get(i);
      if (box) joints.get(bone)?.union(box);
    });
  });
  const size = new THREE.Vector3();
  return [...joints].map(([joint, box]) => {
    if (box.isEmpty()) box.set(new THREE.Vector3(), new THREE.Vector3());
    if (box.getSize(size).length() < BARE) box.expandByScalar(BARE / 2);
    return { joint, box };
  });
}
