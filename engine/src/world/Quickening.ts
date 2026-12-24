import * as THREE from 'three';
import type { EffectNode } from './EffectSystem';

/**
 * "Quickening Effect" (class 0x50, dragon.rfl 0x100a52a0): the scenes in which Arokh takes in a new power.
 * His body breaks into its triangles (0x100a5e30: each lets go between 9 and 15 s and flies outwards), they appear as
 * the linked ball (17 s, 0x100a6b00), stream past his place and circle it (0x100a7080, 9 s) and become him again
 * (0x100a74c0, 5 s). His rider is not drawn meanwhile. Sparks run along the flying triangles, flares circle him and
 * lightning strikes ever faster until 13 s.
 */
export interface QuickeningHooks {
  spark(cls: string, at: THREE.Vector3, size: number, life: number, color: THREE.Color, velocity: THREE.Vector3 | null): void;
  bolt(cls: string, at: THREE.Vector3, direction: THREE.Vector3): void;
  loadModel(path: string): Promise<THREE.Object3D | null>;
}

const WU = 4 / 2048;
const LET_GO_FROM = 9;
const LET_GO_SPREAD = 6;
const PUSH_AFTER = 0.4;
const BALL_AT = 17;
const CIRCLE_S = 9;
const REBUILD_S = 5;
const OUTWARD = 4000 * WU;
const PUSH = 750 * WU;
const STREAM = 250 * WU;
const HIDDEN_LAYER = 31;

interface Piece {
  mesh: THREE.SkinnedMesh;
  /** Corner numbers in his mesh; first corner number in our own geometry. */
  a: number; b: number; c: number;
  out: THREE.BufferAttribute;
  first: number;
  v: THREE.Vector3;
  start: number;
  owed: number;
  pushed: boolean;
  circling: boolean;
  nearest: number;
  spin: number;
  sparks: boolean;
  burst: boolean;
}

export class Quickening {
  private readonly nodes = new Map<number, { node: EffectNode; ball: EffectNode | null; fields: Record<string, unknown> }>();
  private figure: THREE.Object3D | null = null;
  private rider: THREE.Object3D | null = null;
  /** The speeds belong to the model, so they grow with the object's scale. */
  private scale = 1;
  private pending: EffectNode | null = null;
  private waiting = false;
  private cls = '';
  private fields: Record<string, unknown> = {};
  private group: THREE.Group | null = null;
  private pieces: Piece[] = [];
  private ball: Float32Array | null = null; // world corners of the ball's triangles
  private time = 0;
  private phase = 0;
  private since = 0;
  private nextBolt = 0;
  private flareSpeed = 0;
  private flareAngles: Array<{ angle: number; second: boolean }> = [];
  private readonly centre = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Vector3();
  private readonly _r = new THREE.Vector3();
  private readonly _d = new THREE.Vector3();
  private readonly dull = new THREE.Color();
  private readonly bright = new THREE.Color();
  private readonly white = new THREE.Color('#ffffff');
  private serial = 0;

  constructor(private readonly scene: THREE.Object3D, private readonly hooks: QuickeningHooks) {}

  /** The level's quickening objects; their ball is the first object they link to. */
  load(nodes: readonly EffectNode[], classes: Record<string, { fields?: Record<string, unknown> }>): void {
    this.stop();
    this.nodes.clear();
    for (const node of nodes) {
      if (node.kind !== 'quickening_effect') continue;
      const ball = nodes.find((n) => n.id === node.links?.[0]) ?? null;
      this.nodes.set(node.id, { node, ball, fields: { ...classes[node.class]?.fields, ...node.fields } });
    }
  }

  has(id: number): boolean {
    return this.nodes.has(id);
  }

  isRunning(): boolean {
    return this.phase > 0;
  }

  report(): Record<string, number> {
    return { time: this.time, phase: this.phase, pieces: this.pieces.length, away: this.pieces.filter((p) => p.sparks).length };
  }

  /** Any message starts it (0x100a52a0, case 0x20), while it is not already running. */
  start(id: number, figure: THREE.Object3D | null, rider: THREE.Object3D | null = null): void {
    const entry = this.nodes.get(id);
    if (!entry || !figure || this.phase > 0) return;
    const serial = ++this.serial;
    this.cls = entry.node.class;
    this.fields = entry.fields;
    this.dull.set(String(this.fields['Particle Color'] ?? '#939393'));
    this.bright.set(String(this.fields['Bright Particle Color'] ?? '#ffffff'));
    this.time = 0;
    this.phase = 1;
    this.since = 0;
    this.nextBolt = 4;
    this.flareSpeed = 0.35;
    this.ball = null;
    this.figure = figure;
    this.rider = rider;
    this.pending = entry.ball;
    this.waiting = true;
    const model = entry.ball?.model;
    if (model && entry.ball) {
      const node = entry.ball;
      void this.hooks.loadModel(model).then((root) => {
        if (root && serial === this.serial) this.ball = this.corners(root, node);
      });
    }
  }

  /** At the first picture after the message: only then has the scene put him in his place. */
  private begin(): void {
    const figure = this.figure;
    const ball = this.pending;
    this.waiting = false;
    if (!figure) return;
    figure.updateMatrixWorld(true);
    this.scale = figure.getWorldScale(this._p).x;
    this.build(figure);
    const place = ball ? new THREE.Vector3(...ball.position) : this.centre.clone();
    this.push.subVectors(place, this.centre);
    if (this.push.lengthSq() > 1e-6) this.push.setLength(PUSH * this.scale);
    this.flareAngles = [];
    for (const [key, second] of [['Number of flares (1)', false], ['Number of flares 92)', true]] as const) {
      const n = Math.round(this.num(key));
      for (let i = 0; i < n; i += 1) this.flareAngles.push({ angle: n > 1 ? (6.28 / (n - 1)) * i : 0, second });
    }
  }

  /** The scene is over: the player's own Arokh takes the place of the scene's. */
  follow(figure: THREE.Object3D | null, rider: THREE.Object3D | null = null): void {
    if (this.phase === 0 || !figure || figure === this.figure) return;
    const time = this.time;
    // Another mesh with the same triangles in the same order, or he is simply whole again.
    const meshes = this.meshes(figure, rider);
    let at = 0;
    for (const mesh of meshes) at += this.count(mesh);
    if (at !== this.pieces.length) {
      this.stop();
      return;
    }
    this.hide(false);
    this.figure = figure;
    this.rider = rider;
    let i = 0;
    for (const mesh of meshes) {
      const index = mesh.geometry.index;
      for (let t = 0; t < this.count(mesh); t += 1, i += 1) {
        const p = this.pieces[i];
        p.mesh = mesh;
        p.a = index ? index.getX(t * 3) : t * 3;
        p.b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        p.c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      }
    }
    this.hide(true);
    this.time = time;
  }

  stop(): void {
    this.serial += 1;
    if (this.phase > 0) this.hide(false);
    this.phase = 0;
    this.figure = null;
    this.rider = null;
    this.pieces = [];
    this.ball = null;
    if (this.group) {
      this.group.removeFromParent();
      this.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      this.group = null;
    }
  }

  /** Once per drawn frame, after the figure was posed. */
  update(dt: number): void {
    if (this.phase === 0 || dt <= 0) return;
    if (this.waiting) this.begin();
    this.time += dt;
    const t = this.time;
    if (this.phase === 1) {
      for (const p of this.pieces) this.letGo(p, dt);
      if (t > BALL_AT) {
        this.flareSpeed = 0.75;
        this.phase = 2;
      }
    } else if (this.phase === 2) {
      this.becomeBall();
      this.phase = 3;
      this.since = t;
    } else if (this.phase === 3) {
      for (const p of this.pieces) this.circle(p, dt);
      if (t > this.since + CIRCLE_S) {
        for (const p of this.pieces) p.start = Math.random() * 0.8 + 2;
        this.phase = 5;
        this.since = t;
        this.flareSpeed = 1;
      }
    } else {
      for (const p of this.pieces) this.rebuild(p);
      if (t - this.since > REBUILD_S) {
        this.stop();
        return;
      }
    }
    if (t > this.nextBolt) {
      this.lightning();
      this.nextBolt = t + (t <= 13 ? (14 - t) * 0.2 : Math.random() * 0.6 + 0.4);
    }
    for (const p of this.pieces) if (p.sparks) this.sparks(p, dt);
    this.flares(dt);
    for (const mesh of this.group?.children ?? []) {
      const geometry = (mesh as THREE.Mesh).geometry;
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals();
    }
  }

  private num(key: string): number {
    const v = this.fields[key];
    return typeof v === 'number' ? v : 0;
  }

  private meshes(figure: THREE.Object3D, rider: THREE.Object3D | null): THREE.SkinnedMesh[] {
    const out: THREE.SkinnedMesh[] = [];
    const visit = (o: THREE.Object3D): void => {
      if (o === rider) return; // his rider is hidden, not taken apart
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh);
      o.children.forEach(visit);
    };
    visit(figure);
    return out;
  }

  private count(mesh: THREE.Mesh): number {
    return Math.floor((mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3);
  }

  /** His whole figure (and his rider's) is not drawn while the triangles stand in for her. */
  private hide(on: boolean): void {
    for (const root of [this.figure, this.rider]) root?.traverse((o) => o.layers.set(on ? HIDDEN_LAYER : 0));
  }

  private build(figure: THREE.Object3D): void {
    this.group = new THREE.Group();
    this.group.name = 'quickening';
    this.pieces = [];
    figure.getWorldQuaternion(this.turn);
    const box = new THREE.Box3();
    for (const mesh of this.meshes(figure, this.rider)) {
      const n = this.count(mesh);
      const index = mesh.geometry.index;
      const uv = mesh.geometry.attributes.uv;
      const colour = mesh.geometry.attributes.color;
      const geometry = new THREE.BufferGeometry();
      const out = new THREE.BufferAttribute(new Float32Array(n * 9), 3);
      out.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', out);
      const uvs = new Float32Array(n * 6);
      const colours = colour ? new Float32Array(n * 3 * colour.itemSize) : null;
      for (let t = 0; t < n; t += 1) {
        const c = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k));
        for (let k = 0; k < 3; k += 1) {
          if (uv) {
            uvs[(t * 3 + k) * 2] = uv.getX(c[k]);
            uvs[(t * 3 + k) * 2 + 1] = uv.getY(c[k]);
          }
          if (colour && colours) for (let i = 0; i < colour.itemSize; i += 1) colours[(t * 3 + k) * colour.itemSize + i] = colour.getComponent(c[k], i);
          box.expandByPoint(this.skinned(mesh, c[k], this._p));
          out.setXYZ(t * 3 + k, this._p.x, this._p.y, this._p.z);
        }
        this.pieces.push({
          mesh, a: c[0], b: c[1], c: c[2], out, first: t * 3, v: new THREE.Vector3(), start: Math.random() * LET_GO_SPREAD + LET_GO_FROM,
          owed: Math.random() * 1.3, pushed: false, circling: false, nearest: Infinity, spin: 0, sparks: false, burst: false,
        });
      }
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      if (colour && colours) geometry.setAttribute('color', new THREE.BufferAttribute(colours, colour.itemSize));
      geometry.computeVertexNormals();
      const from = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const material = from.clone();
      material.side = THREE.DoubleSide;
      const own = new THREE.Mesh(geometry, material);
      own.frustumCulled = false;
      this.group.add(own);
    }
    figure.getWorldPosition(this.centre); // the object's own middle
    if (!box.containsPoint(this.centre)) box.getCenter(this.centre);
    for (const p of this.pieces) {
      p.v.set(p.out.getX(p.first), p.out.getY(p.first), p.out.getZ(p.first)).sub(this.centre);
      if (p.v.lengthSq() > 1e-8) p.v.setLength(OUTWARD * this.scale);
    }
    this.scene.add(this.group);
    this.hide(true);
  }

  private skinned(mesh: THREE.SkinnedMesh, corner: number, out: THREE.Vector3): THREE.Vector3 {
    return mesh.getVertexPosition(corner, out).applyMatrix4(mesh.matrixWorld);
  }

  private move(p: Piece, dt: number): void {
    const a = p.out.array as Float32Array;
    for (let k = 0; k < 3; k += 1) {
      const i = (p.first + k) * 3;
      a[i] += p.v.x * dt;
      a[i + 1] += p.v.y * dt;
      a[i + 2] += p.v.z * dt;
    }
  }

  private letGo(p: Piece, dt: number): void {
    if (this.time <= p.start) {
      const c = [p.a, p.b, p.c];
      for (let k = 0; k < 3; k += 1) {
        this.skinned(p.mesh, c[k], this._p);
        p.out.setXYZ(p.first + k, this._p.x, this._p.y, this._p.z);
      }
      return;
    }
    if (!p.pushed && p.start + PUSH_AFTER < this.time) {
      p.pushed = true;
      p.sparks = true;
      p.v.add(this.push);
    }
    this.move(p, dt);
  }

  private corners(root: THREE.Object3D, node: EffectNode): Float32Array {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...node.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(node.rotation ?? [0, 0, 0]), 'XYZ')),
      new THREE.Vector3(...(node.scale ?? [1, 1, 1])),
    );
    const out: number[] = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const at = mesh.geometry.attributes.position;
      const index = mesh.geometry.index;
      const n = index?.count ?? at.count;
      for (let i = 0; i < n; i += 1) {
        this._p.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).applyMatrix4(m);
        out.push(this._p.x, this._p.y, this._p.z);
      }
    });
    return new Float32Array(out);
  }

  private becomeBall(): void {
    const ball = this.ball;
    const n = ball ? ball.length / 9 : 0;
    // The point the stream heads for: 4000 wu along his side.
    const goal = this._q.set(OUTWARD * this.scale, 0, 0).applyQuaternion(this.turn).add(this.centre);
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      if (ball && n > 1) {
        const from = (i > n - 1 ? i % (n - 1) : i) * 9;
        (p.out.array as Float32Array).set(ball.subarray(from, from + 9), p.first * 3);
      }
      const last = p.first + 2;
      p.v.set(goal.x - p.out.getX(last), goal.y - p.out.getY(last), goal.z - p.out.getZ(last));
      if (p.v.lengthSq() > 1e-8) p.v.setLength((Math.random() + 0.5) * STREAM * this.scale);
      p.nearest = Infinity;
      p.circling = false;
    }
  }

  private circle(p: Piece, dt: number): void {
    if (!p.circling) {
      p.v.multiplyScalar(1 + 0.4 * dt);
      this.move(p, dt);
      const d = this._p.set(p.out.getX(p.first), p.out.getY(p.first), p.out.getZ(p.first)).distanceToSquared(this.centre);
      if (d <= p.nearest) p.nearest = d;
      else {
        p.circling = true;
        p.v.set(0, 0, 1).applyQuaternion(this.turn);
        p.spin = Math.random() * 3 + 1;
      }
      return;
    }
    p.spin += 0.3 * dt;
    // The first corner circles him; the other two keep their places beside it.
    this._p.set(p.out.getX(p.first), p.out.getY(p.first), p.out.getZ(p.first));
    this._q.copy(this._p).sub(this.centre).applyAxisAngle(p.v, p.spin * dt * 0.6977778).add(this.centre).sub(this._p);
    const a = p.out.array as Float32Array;
    for (let k = 0; k < 3; k += 1) {
      const i = (p.first + k) * 3;
      a[i] += this._q.x;
      a[i + 1] += this._q.y;
      a[i + 2] += this._q.z;
    }
  }

  private rebuild(p: Piece): void {
    const left = Math.max(0, p.start - (this.time - this.since));
    const share = left / p.start;
    const c = [p.a, p.b, p.c];
    for (let k = 0; k < 3; k += 1) {
      const i = p.first + k;
      this.skinned(p.mesh, c[k], this._p);
      p.out.setXYZ(i, this._p.x + (p.out.getX(i) - this._p.x) * share, this._p.y + (p.out.getY(i) - this._p.y) * share, this._p.z + (p.out.getZ(i) - this._p.z) * share);
    }
    if (!p.burst && left < 1.5) p.burst = true;
  }

  /** 0x100a60b0: more sparks on larger triangles, one in five bright; as a triangle comes home it throws one last long spark. */
  private sparks(p: Piece, dt: number): void {
    const a = this._p.set(p.out.getX(p.first), p.out.getY(p.first), p.out.getZ(p.first));
    const b = this._q.set(p.out.getX(p.first + 1), p.out.getY(p.first + 1), p.out.getZ(p.first + 1)).sub(a);
    const c = this._r.set(p.out.getX(p.first + 2), p.out.getY(p.first + 2), p.out.getZ(p.first + 2)).sub(a);
    let size = this._d.crossVectors(b, c).length() / (WU * WU * this.scale * this.scale);
    if (size < 6000) size += 12000;
    p.owed += (size / Math.max(1, this.num('Particle Density (particles/lu squared)'))) * dt;
    const n = Math.floor(p.owed);
    if (n < 1) return;
    p.owed -= n;
    const big = this.num('Particle Size (sparks)') * WU;
    for (let i = 0; i < n; i += 1) {
      let u = Math.random();
      let v = Math.random();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      this._d.copy(a).addScaledVector(b, u).addScaledVector(c, v);
      const colour = Math.random() > 0.8 ? this.bright : this.dull;
      if (p.burst) {
        const out = this._d.clone().sub(this.centre);
        if (out.lengthSq() > 1e-8) out.setLength(10500 * WU);
        this.hooks.spark(this.cls, this._d, big, 3, colour, out);
        p.sparks = false;
        p.burst = false;
        return;
      }
      this.hooks.spark(this.cls, this._d, big, dt + 0.1, colour, null);
    }
  }

  private flares(dt: number): void {
    for (const f of this.flareAngles) {
      const k = f.second ? '2' : '1';
      f.angle += dt * this.num(`Flare Speed (${k}) radians/s`) * this.flareSpeed;
      const r = this.num(`Flare Radius (${k})`) * WU;
      this._d.set(this.centre.x + Math.sin(f.angle) * r, this.centre.y, this.centre.z + Math.cos(f.angle) * r);
      this.hooks.spark(this.cls, this._d, this.num(`Flare Size (${k})`) * WU, dt * 1.01, this.white, null);
    }
  }

  private lightning(): void {
    const cls = (this.fields['Lightning Object'] as { class?: string } | undefined)?.class;
    if (!cls) return;
    this._p.set((Math.random() * 600 - 300) * WU, 300 * WU, 300 * WU).add(this.centre);
    const turn = new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    this.hooks.bolt(cls, this._p.clone(), new THREE.Vector3(0, 0, -1).applyEuler(turn));
  }
}
