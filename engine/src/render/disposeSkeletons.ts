import type { Object3D, SkinnedMesh } from 'three';

/**
 * Call when a cloned character is thrown away. Its geometry and materials are shared and stay cached, but
 * SkeletonUtils.clone gives every skinned part a skeleton of its own, each with a texture on the GPU that nothing
 * else frees. Harmless on a body still in use: three.js makes the texture again.
 */
export function disposeSkeletons(root: Object3D): void {
  root.traverse((obj) => {
    if ((obj as SkinnedMesh).isSkinnedMesh) (obj as SkinnedMesh).skeleton.dispose();
  });
}
