import * as THREE from 'three';
import { MeshBVH, type ExtendedTriangle } from 'three-mesh-bvh';

/**
 * The real shape of a moving object, to ask whether it touches a body (a trap's blade and Rynn). Built once in the
 * object's own space, so a fast moving blade costs no rebuild per step.
 */
export class TouchShape {
  private readonly bvh: MeshBVH | null;
  private readonly inverse = new THREE.Matrix4();
  private readonly box = new THREE.Box3();
  private readonly segment = new THREE.Line3();
  private readonly world = new THREE.Triangle();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly ray = new THREE.Ray();

  constructor(private readonly root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const out: number[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const pos = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
      if (!pos) return;
      m.multiplyMatrices(toRoot, mesh.matrixWorld);
      const index = mesh.geometry.getIndex();
      for (let i = 0; i < (index ? index.count : pos.count); i += 1) {
        v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
        out.push(v.x, v.y, v.z);
      }
    });
    if (out.length < 9) {
      this.bvh = null;
      return;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
    this.bvh = new MeshBVH(geometry);
  }

  /** Does it touch an upright body standing at `feet`? */
  touches(feet: THREE.Vector3, radius: number, height: number): boolean {
    if (!this.bvh) return false;
    const matrix = this.root.matrixWorld;
    this.segment.start.set(feet.x, feet.y + radius, feet.z);
    this.segment.end.set(feet.x, feet.y + Math.max(radius, height - radius), feet.z);
    this.box.setFromPoints([this.segment.start, this.segment.end]).expandByScalar(radius);
    this.box.applyMatrix4(this.inverse.copy(matrix).invert());
    return this.bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(this.box),
      intersectsTriangle: (tri: ExtendedTriangle) => {
        this.world.a.copy(tri.a).applyMatrix4(matrix);
        this.world.b.copy(tri.b).applyMatrix4(matrix);
        this.world.c.copy(tri.c).applyMatrix4(matrix);
        return this.distance() <= radius;
      },
    });
  }

  /** Distance between the segment and the triangle in the world. */
  private distance(): number {
    const { start, end } = this.segment;
    const t = this.world;
    this.ray.origin.copy(start);
    this.ray.direction.subVectors(end, start);
    const length = this.ray.direction.length();
    if (length > 1e-6) {
      this.ray.direction.divideScalar(length);
      const hit = this.ray.intersectTriangle(t.a, t.b, t.c, false, this.a);
      if (hit && hit.distanceTo(start) <= length) return 0;
    }
    let best = Math.min(t.closestPointToPoint(start, this.a).distanceTo(start), t.closestPointToPoint(end, this.a).distanceTo(end));
    for (const [p, q] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
      const d = Math.sqrt(this.ray.distanceSqToSegment(p, q, this.a, this.b));
      // The ray runs on past her head: beyond it, her head is the nearest part.
      best = Math.min(best, this.a.distanceTo(start) > length ? this.edgeToEnd(p, q, end) : d);
    }
    return best;
  }

  private edgeToEnd(p: THREE.Vector3, q: THREE.Vector3, end: THREE.Vector3): number {
    const edge = this.b.subVectors(q, p);
    const k = THREE.MathUtils.clamp(this.a.subVectors(end, p).dot(edge) / Math.max(1e-9, edge.lengthSq()), 0, 1);
    return this.a.copy(p).addScaledVector(edge, k).distanceTo(end);
  }
}
