/** Reads the triangles of a GLB, and writes GLBs of plain boxes and ramps. Enough for level geometry, not a general glTF library. */
import * as THREE from 'three';

type Vec3 = [number, number, number];

/** A box from `min` to `max`. With `topAtMinZ` / `topAtMaxZ` its top slopes along z: a ramp. */
export interface Block {
  min: Vec3;
  max: Vec3;
  surface: string;
  topAtMinZ?: number;
  topAtMaxZ?: number;
}

interface Gltf {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: { mesh?: number; children?: number[]; name?: string; matrix?: number[]; translation?: Vec3; rotation?: number[]; scale?: Vec3 }[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }[] }[];
  materials?: { extras?: { surface?: unknown } }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews?: { byteOffset?: number; byteStride?: number }[];
}

/** The meshes of a GLB as three.js objects without materials' looks; throws with the reason when it is not readable. */
export function readGlb(data: Buffer): THREE.Group {
  if (data.length < 20 || data.readUInt32LE(0) !== 0x46546c67) throw new Error('is not a GLB file');
  if (data.readUInt32LE(4) !== 2) throw new Error('is not glTF 2.0');
  if (data.readUInt32LE(8) > data.length) throw new Error('is cut off');
  const jsonLength = data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8', 20, 20 + jsonLength)) as Gltf;
  const bin = data.subarray(20 + jsonLength + 8);

  const readAccessor = (index: number, size: number, at: (offset: number, type: number) => number): Float64Array => {
    const a = doc.accessors?.[index];
    if (!a || a.bufferView === undefined) throw new Error(`accessor ${index} has no data`);
    const width = ({ 5126: 4, 5125: 4, 5123: 2, 5121: 1 } as Record<number, number>)[a.componentType];
    if (!width) throw new Error(`accessor ${index} has component type ${a.componentType}`);
    const view = doc.bufferViews![a.bufferView];
    const stride = view.byteStride ?? width * size;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float64Array(a.count * size);
    for (let i = 0; i < a.count; i += 1) for (let c = 0; c < size; c += 1) out[i * size + c] = at(start + i * stride + c * width, a.componentType);
    return out;
  };
  const number = (o: number, type: number): number =>
    type === 5126 ? bin.readFloatLE(o) : type === 5125 ? bin.readUInt32LE(o) : type === 5123 ? bin.readUInt16LE(o) : bin.readUInt8(o);

  const build = (index: number, seen: number[]): THREE.Object3D => {
    if (seen.includes(index)) throw new Error('its nodes form a circle');
    const node = doc.nodes![index];
    const group = new THREE.Group();
    group.name = node.name ?? '';
    if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(group.position, group.quaternion, group.scale);
    if (node.translation) group.position.fromArray(node.translation);
    if (node.rotation) group.quaternion.fromArray(node.rotation as [number, number, number, number]);
    if (node.scale) group.scale.fromArray(node.scale);
    for (const p of node.mesh === undefined ? [] : doc.meshes![node.mesh].primitives) {
      if (p.extensions && Object.keys(p.extensions).some((k) => /draco|meshopt/i.test(k))) throw new Error('has compressed geometry, which the engine cannot read');
      if (p.mode !== undefined && p.mode !== 4) continue; // lines and points are not solid
      const geometry = new THREE.BufferGeometry();
      const positions = readAccessor(p.attributes.POSITION, 3, number);
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
      if (p.indices !== undefined) geometry.setIndex(Array.from(readAccessor(p.indices, 1, number)));
      const material = new THREE.MeshBasicMaterial();
      const surface = p.material === undefined ? undefined : doc.materials?.[p.material]?.extras?.surface;
      if (typeof surface === 'string') material.userData.surface = surface;
      group.add(new THREE.Mesh(geometry, material));
    }
    for (const child of node.children ?? []) group.add(build(child, [...seen, index]));
    return group;
  };
  const root = new THREE.Group();
  for (const n of doc.scenes?.[doc.scene ?? 0]?.nodes ?? []) root.add(build(n, []));
  root.updateMatrixWorld(true);
  return root;
}

function blockTriangles(b: Block): { positions: number[]; normals: number[] } {
  const [x0, y0, z0] = b.min;
  const [x1, y1, z1] = b.max;
  const near = b.topAtMinZ ?? y1;
  const far = b.topAtMaxZ ?? y1;
  const quads: Vec3[][] = [
    [[x0, near, z0], [x0, far, z1], [x1, far, z1], [x1, near, z0]], // top
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], // bottom
    [[x0, y0, z1], [x1, y0, z1], [x1, far, z1], [x0, far, z1]], // +z
    [[x1, y0, z0], [x0, y0, z0], [x0, near, z0], [x1, near, z0]], // -z
    [[x1, y0, z1], [x1, y0, z0], [x1, near, z0], [x1, far, z1]], // +x
    [[x0, y0, z0], [x0, y0, z1], [x0, far, z1], [x0, near, z0]], // -x
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const [a, u, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const q of quads) {
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
      a.fromArray(q[i]);
      u.fromArray(q[j]).sub(a);
      v.fromArray(q[k]).sub(a);
      const n = u.cross(v);
      if (n.lengthSq() < 1e-12) continue; // the thin end of a ramp
      n.normalize();
      for (const c of [i, j, k]) {
        positions.push(...q[c]);
        normals.push(n.x, n.y, n.z);
      }
    }
  }
  return { positions, normals };
}

/** One mesh per surface name, each in its own grey; the name is in the material's extras, where the engine looks for it. */
export function writeBlocksGlb(blocks: readonly Block[]): Buffer {
  const surfaces = [...new Set(blocks.map((b) => b.surface))];
  const parts: Buffer[] = [];
  const doc = {
    asset: { version: '2.0', generator: 'level_tool' }, scene: 0,
    scenes: [{ nodes: surfaces.map((_, i) => i) }],
    nodes: surfaces.map((name, mesh) => ({ name: `floor_${name}`, mesh })),
    meshes: [] as object[], materials: [] as object[], accessors: [] as object[], bufferViews: [] as object[], buffers: [] as object[],
  };
  let offset = 0;
  surfaces.forEach((surface, material) => {
    const all = blocks.filter((b) => b.surface === surface).map(blockTriangles);
    const attributes: Record<string, number> = {};
    for (const key of ['positions', 'normals'] as const) {
      const values = new Float32Array(all.flatMap((t) => t[key]));
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      values.forEach((x, i) => {
        min[i % 3] = Math.min(min[i % 3], x);
        max[i % 3] = Math.max(max[i % 3], x);
      });
      const bytes = Buffer.from(values.buffer);
      attributes[key === 'positions' ? 'POSITION' : 'NORMAL'] = doc.accessors.length;
      doc.accessors.push({ bufferView: doc.bufferViews.length, componentType: 5126, count: values.length / 3, type: 'VEC3', min, max });
      doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 });
      parts.push(bytes);
      offset += bytes.length;
    }
    const grey = 0.75 - (0.5 * material) / Math.max(1, surfaces.length);
    doc.meshes.push({ name: surface, primitives: [{ attributes, material }] });
    doc.materials.push({ name: surface, pbrMetallicRoughness: { baseColorFactor: [grey, grey, grey, 1], metallicFactor: 0, roughnessFactor: 1 }, extras: { surface } });
  });
  doc.buffers.push({ byteLength: offset });
  const text = JSON.stringify(doc);
  const json = Buffer.from(text + ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4));
  const header = Buffer.alloc(20);
  const total = 28 + json.length + offset;
  [0x46546c67, 2, total, json.length, 0x4e4f534a].forEach((v, i) => header.writeUInt32LE(v, i * 4));
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(offset, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, json, binHeader, ...parts]);
}
