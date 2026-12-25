import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const STEP_M = 0.03;

/**
 * The original's Tracer Effect (class 0x3C, 0x100dc750, 0x100dccf0): a band between the ways of two points of a thing (the
 * tip of a blade and a point nearer to the hand). Every link fades within "Fade Out Time"; with 0 there only the last step
 * shows. At most "Maximum Polygons" links; the way between them is smoothed.
 */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly places: Float32Array;
  private readonly tints: Float32Array;
  private readonly uvs: Float32Array;
  private readonly links: Array<{ a: THREE.Vector3; b: THREE.Vector3; age: number }> = [];
  private readonly most: number;
  private readonly fade: number;

  constructor(map: THREE.Texture | null, additive: boolean, polygons: number, fade: number) {
    this.most = Math.max(4, Math.round(polygons));
    this.fade = Math.max(fade, 1 / 30);
    const n = this.most * 2;
    this.places = new Float32Array(n * 3);
    this.tints = new Float32Array(n * 4).fill(1);
    this.uvs = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.places, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.tints, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < this.most - 1; i += 1) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    g.setIndex(index);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.mesh.frustumCulled = false;
  }

  /** One step; the two points of the thing now, or null while it draws nothing new. True as long as something shows. */
  step(dt: number, tip: THREE.Vector3 | null, inner: THREE.Vector3 | null): boolean {
    const l = this.links;
    for (const k of l) k.age += dt;
    // One faded link stays at the end: the band runs out towards it.
    while (l.length > 1 && l[1].age >= this.fade) l.shift();
    if (l.length === 1 && l[0].age >= this.fade * 2) l.length = 0;
    if (tip && inner) {
      const last = l[l.length - 1];
      if (!last || last.a.distanceTo(tip) > STEP_M || last.b.distanceTo(inner) > STEP_M) {
        l.push({ a: tip.clone(), b: inner.clone(), age: 0 });
        this.smooth();
      }
      while (l.length > this.most) l.shift();
    }
    this.draw();
    return l.length > 0;
  }

  /** Between the last three links a curve instead of a corner (Catmull-Rom, as the original). */
  private smooth(): void {
    const l = this.links;
    const n = l.length;
    if (n < 4 || n >= this.most) return;
    const [p, q, r, s] = l.slice(n - 4);
    if (q.a.distanceTo(r.a) < STEP_M * 4) return;
    const mid = (u: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3, x: THREE.Vector3): THREE.Vector3 =>
      new THREE.Vector3().addScaledVector(u, -0.0625).addScaledVector(v, 0.5625).addScaledVector(w, 0.5625).addScaledVector(x, -0.0625);
    l.splice(n - 2, 0, { a: mid(p.a, q.a, r.a, s.a), b: mid(p.b, q.b, r.b, s.b), age: (q.age + r.age) / 2 });
  }

  private draw(): void {
    const l = this.links;
    const n = l.length;
    for (let i = 0; i < n; i += 1) {
      const k = l[i];
      const alpha = Math.max(0, 1 - k.age / this.fade);
      _a.copy(k.a).toArray(this.places, i * 6);
      _b.copy(k.b).toArray(this.places, i * 6 + 3);
      this.tints[i * 8 + 3] = this.tints[i * 8 + 7] = alpha;
      const u = n > 1 ? i / (n - 1) : 0;
      this.uvs.set([u, 1, u, 0], i * 4);
    }
    const g = this.mesh.geometry;
    for (const name of ['position', 'color', 'uv']) g.attributes[name].needsUpdate = true;
    g.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.mesh.visible = n > 1;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** The farthest point of a thing along each of its own axes (m). */
export function reachOf(thing: THREE.Object3D): THREE.Vector3 {
  thing.updateWorldMatrix(true, true);
  const back = thing.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  thing.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union((mesh.geometry.boundingBox as THREE.Box3).clone().applyMatrix4(back.clone().multiply(mesh.matrixWorld)));
  });
  return box.isEmpty() ? new THREE.Vector3() : box.max;
}
