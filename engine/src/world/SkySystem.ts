import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';

interface SkyNode {
  id: number;
  kind: string;
  class: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  links?: number[];
  fields?: Record<string, unknown>;
  model?: string;
  box?: { min: [number, number, number]; max: [number, number, number] };
}

interface Sky {
  root: THREE.Group;
  materials: THREE.MeshBasicMaterial[];
  meshes: THREE.Mesh[];
  order: number;
  radius: number;
  follow: number;
  down: number;
  y: number;
}

interface Changer {
  position: THREE.Vector3;
  inverse: THREE.Quaternion;
  min: THREE.Vector3;
  max: THREE.Vector3;
  positive: THREE.Color;
  negative: THREE.Color;
  links: number[];
}

const WU = 4 / 2048;

/**
 * The original's skies (class Domed Sky, dragon.rfl 0x10032810 / 0x10032970) and its Fog+Sky Switchers (0x10035900):
 * a dome that goes with the camera, drawn behind everything; inside a switcher's box the fog's colour, and the sky if
 * it links to two of them, change with the place along the box's own z axis.
 */
export class SkySystem {
  private readonly skies = new Map<number, Sky>();
  private changers: Changer[] = [];
  private current = -1;
  private fog: THREE.Color | null = null;
  private serial = 0;
  private readonly _p = new THREE.Vector3();
  private readonly _c = new THREE.Color();

  constructor(private readonly scene: THREE.Scene, private readonly setFog: (color: THREE.Color | null) => void) {}

  clear(): void {
    this.serial += 1;
    for (const s of this.skies.values()) {
      s.root.removeFromParent();
      for (const m of s.materials) m.dispose();
    }
    this.skies.clear();
    this.changers = [];
    this.current = -1;
    this.fog = null;
    this.setFog(null);
  }

  async load(nodes: readonly SkyNode[], classes: Record<string, { fields?: Record<string, unknown> }>, assets: IAssetProvider): Promise<void> {
    this.clear();
    const serial = this.serial;
    for (const node of nodes) {
      const f = { ...(classes[node.class]?.fields ?? {}), ...(node.fields ?? {}) };
      if (node.kind === 'sky_fog_changer' && node.box) {
        this.changers.push({
          position: new THREE.Vector3(...node.position),
          inverse: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(node.rotation ?? [0, 0, 0]), 'XYZ')).invert(),
          min: new THREE.Vector3(...node.box.min), max: new THREE.Vector3(...node.box.max),
          positive: new THREE.Color(String(f['Positive Fog'] ?? '#000000')), negative: new THREE.Color(String(f['Negative Fog'] ?? '#000000')),
          links: node.links ?? [],
        });
      } else if (node.kind === 'sky' && node.model) {
        const gltf = await assets.loadGltf(node.model);
        if (serial !== this.serial) return;
        if (!gltf) continue;
        const root = new THREE.Group();
        root.add(gltf.scene.clone());
        if (node.rotation) root.rotation.set(...node.rotation);
        const materials: THREE.MeshBasicMaterial[] = [];
        const meshes: THREE.Mesh[] = [];
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const old = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
          const m = new THREE.MeshBasicMaterial({ map: old.map, side: THREE.DoubleSide, fog: false, toneMapped: false, depthTest: false, depthWrite: false,
            // Not "transparent": those are drawn after the world, and a sky belongs behind it. The blending is set by hand instead.
            blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor,
            blendDst: old.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor });
          materials.push(m);
          mesh.material = m;
          mesh.frustumCulled = false;
          meshes.push(mesh);
        });
        const box = new THREE.Box3().setFromObject(root);
        root.visible = false;
        this.scene.add(root);
        const num = (k: string): number => (typeof f[k] === 'number' ? (f[k] as number) : 0);
        this.skies.set(node.id, { root, materials, meshes, order: 0, radius: Math.max(1, box.min.length(), box.max.length()), follow: num('Follow Mode'),
          down: num('Offset Down') * WU, y: node.position[1] });
        // All "Primary Sky" domes are drawn in turn until a switcher picks one, so the last one is what shows.
        if (num('Primary Sky')) this.current = node.id;
      }
    }
    if (this.current < 0) this.current = this.skies.keys().next().value ?? -1;
  }

  update(eye: THREE.Vector3, far: number, underwater: boolean): void {
    let second = -1;
    let share = 0;
    for (const c of this.changers) {
      this._p.copy(eye).sub(c.position).applyQuaternion(c.inverse);
      if (this._p.x < c.min.x || this._p.x > c.max.x || this._p.y < c.min.y || this._p.y > c.max.y || this._p.z < c.min.z - 1 || this._p.z > c.max.z + 1) continue;
      const t = Math.max(0, Math.min(1, (this._p.z - c.min.z) / Math.max(0.01, c.max.z - c.min.z)));
      this.fog = this._c.copy(c.negative).lerp(c.positive, t);
      this.setFog(this.fog);
      if (c.links.length >= 2 && this.skies.has(c.links[0]) && this.skies.has(c.links[1])) {
        if (t <= 0) this.current = c.links[0];
        else if (t >= 1) this.current = c.links[1];
        else {
          second = this.current === c.links[0] ? c.links[1] : c.links[0];
          share = this.current === c.links[0] ? t : 1 - t;
        }
      }
      break;
    }
    for (const [id, s] of this.skies) {
      s.root.visible = !underwater && (id === this.current || id === second);
      if (!s.root.visible) continue;
      if (s.follow !== 3) {
        s.root.position.set(eye.x, s.follow === 2 ? eye.y - s.down : s.y, eye.z);
        // Drawn about the camera it looks the same at any size, so it always fits before the far end of the view.
        const k = Math.min(1, (far * 0.9) / s.radius);
        s.root.scale.setScalar(k);
        s.root.position.y = eye.y + (s.root.position.y - eye.y) * k;
      }
      for (const m of s.materials) m.opacity = id === second ? share : 1;
      this.order(s, id === second ? -500 : -1000);
    }
  }

  /** The sky that fades in lies over the other. */
  private order(s: Sky, first: number): void {
    if (s.order === first) return;
    s.order = first;
    s.meshes.forEach((m, i) => { m.renderOrder = first + i; });
  }

  stats(): { skies: number; changers: number; current: number; fog: string | null } {
    return { skies: this.skies.size, changers: this.changers.length, current: this.current, fog: this.fog ? `#${this.fog.getHexString()}` : null };
  }
}
