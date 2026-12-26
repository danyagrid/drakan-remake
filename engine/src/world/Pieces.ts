import * as THREE from 'three';

/** One piece of a thing that broke: its share of the thing's own faces around their middle. */
export interface Piece {
  center: THREE.Vector3; // world
  body: THREE.Group;
}

const dressed = (m: THREE.Material): THREE.Material => {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
};

/**
 * dragon.rfl 0x100a0470: a thing breaks into pieces of its own shape. From a face it takes neighbour after neighbour (faces
 * that share a corner) until a piece has a random number of them between `least` and `most` (shares of the whole); what is
 * left over in smaller groups is dropped. A body in motion breaks as it stands at that moment. `ice` gives the pieces the
 * original's cold look: see-through (0x667f7fcc) with a blue shine (0x000040).
 */
export function breakApart(source: THREE.Object3D, least: number, most: number, ice = false): Piece[] {
  source.updateMatrixWorld(true);
  const corners: THREE.Vector3[] = []; // three per face
  const uvs: number[] = [];
  const material: THREE.Material[] = []; // per face
  const at: number[] = []; // per corner: which place in space it is
  const places = new Map<string, number>();
  source.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
    const g = mesh.geometry, index = g.index, uv = g.attributes.uv;
    const all = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: index ? index.count : g.attributes.position.count, materialIndex: 0 }];
    for (const part of groups) {
      const end = Math.min(part.start + part.count, index ? index.count : g.attributes.position.count);
      for (let i = part.start; i + 2 < end; i += 3) {
        material.push(all[part.materialIndex ?? 0] ?? all[0]);
        for (let k = 0; k < 3; k += 1) {
          const v = index ? index.getX(i + k) : i + k;
          const p = mesh.getVertexPosition(v, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
          corners.push(p);
          uvs.push(uv ? uv.getX(v) : 0, uv ? uv.getY(v) : 0);
          const key = `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`;
          let place = places.get(key);
          if (place === undefined) places.set(key, place = places.size);
          at.push(place);
        }
      }
    }
  });
  const faces = material.length;
  const low = Math.max(1, Math.floor(faces * least)), high = Math.max(low, Math.floor(faces * most));
  const around: number[][] = Array.from({ length: places.size }, () => []);
  for (let i = 0; i < at.length; i += 1) around[at[i]].push(Math.floor(i / 3));
  const taken = new Uint8Array(faces);
  const looks = new Map<THREE.Material, THREE.Material>();
  const look = (m: THREE.Material): THREE.Material => {
    let own = looks.get(m);
    if (own) return own;
    looks.set(m, own = dressed(m));
    own.side = THREE.DoubleSide;
    if (ice) {
      own.transparent = true;
      own.opacity = 0.4;
      const c = own as THREE.MeshLambertMaterial;
      c.color?.multiply(new THREE.Color().setRGB(0.5, 0.5, 0.8, THREE.SRGBColorSpace));
      c.emissive?.setRGB(0, 0, 0.25, THREE.SRGBColorSpace);
    }
    return own;
  };
  const out: Piece[] = [];
  for (let first = 0; first < faces; first += 1) {
    if (taken[first]) continue;
    const want = low + Math.floor(Math.random() * (high - low + 1));
    const mine = [first];
    taken[first] = 1;
    for (let n = 0; n < mine.length && mine.length < want; n += 1) {
      for (let k = 0; k < 3 && mine.length < want; k += 1) {
        for (const f of around[at[mine[n] * 3 + k]]) {
          if (taken[f]) continue;
          taken[f] = 1;
          mine.push(f);
          if (mine.length >= want) break;
        }
      }
    }
    if (mine.length < low) continue;
    const center = new THREE.Vector3();
    for (const f of mine) for (let k = 0; k < 3; k += 1) center.add(corners[f * 3 + k]);
    center.divideScalar(mine.length * 3);
    const byLook = new Map<THREE.Material, number[]>();
    for (const f of mine) {
      const list = byLook.get(material[f]);
      if (list) list.push(f);
      else byLook.set(material[f], [f]);
    }
    const body = new THREE.Group();
    for (const [m, list] of byLook) {
      const xyz = new Float32Array(list.length * 9), st = new Float32Array(list.length * 6);
      list.forEach((f, j) => {
        for (let k = 0; k < 3; k += 1) {
          const c = corners[f * 3 + k];
          xyz.set([c.x - center.x, c.y - center.y, c.z - center.z], j * 9 + k * 3);
          st.set([uvs[(f * 3 + k) * 2], uvs[(f * 3 + k) * 2 + 1]], j * 6 + k * 2);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(st, 2));
      g.computeVertexNormals();
      body.add(new THREE.Mesh(g, look(m)));
    }
    out.push({ center, body });
  }
  return out;
}

/** The blue that settles on a body while it freezes (0x100ba4d0: up to 64 of 255) and leaves it as it thaws. */
export class IceLook {
  private readonly meshes: Array<{ mesh: THREE.Mesh; was: THREE.Material | THREE.Material[] }> = [];
  private readonly own = new Map<THREE.Material, { m: THREE.MeshLambertMaterial; base: number }>();

  constructor(root: THREE.Object3D) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const cold = (m: THREE.Material): THREE.Material => {
        let c = this.own.get(m);
        if (!c) {
          const copy = dressed(m) as THREE.MeshLambertMaterial;
          this.own.set(m, c = { m: copy, base: copy.emissive?.b ?? 0 });
        }
        return c.m;
      };
      this.meshes.push({ mesh, was: mesh.material });
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cold) : cold(mesh.material);
    });
  }

  set(share: number): void {
    const blue = new THREE.Color().setRGB(0, 0, 0.25 * share, THREE.SRGBColorSpace).b;
    for (const { m, base } of this.own.values()) if (m.emissive) m.emissive.b = base + blue;
  }

  end(): void {
    for (const { mesh, was } of this.meshes) mesh.material = was;
    for (const { m } of this.own.values()) m.dispose();
  }
}
