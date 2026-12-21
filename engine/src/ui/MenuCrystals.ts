import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';

/** What MenuCrystals needs from menu/menu.json. */
export interface CrystalMenuData {
  size: [number, number];
  innerRing?: string;
  outerRing?: string;
  crystalScale?: number;
  colors: { idle: string; hover: string };
  buttons: { id: string; center: [number, number]; diameter: number; crystal?: string }[];
}

interface Gem {
  id: string;
  pivot: THREE.Group;
  crystal: THREE.Object3D;
  rings: THREE.Object3D[];
  materials: THREE.MeshBasicMaterial[];
  spin: number;
  glow: number;
  enabled: boolean;
}

/** Spinning speeds; the original turns its crystals slowly and faster under the mouse (estimates). */
const IDLE_SPIN = 0.6;
const HOVER_SPIN = 2.4;
const RING_SPIN = 1.7;
/** The menu colours are multiplied with a dark texture; this brings them to the original's brightness (estimate). */
const BRIGHTNESS = 1.9;

/**
 * The original main menu shows a 3D crystal in each hole of the cross. They spin; the one under the
 * mouse turns pink and gets two gold rings spinning around it. Rendered on a see-through canvas that
 * sits between the click areas (below) and the cross picture (above), so they show through the holes.
 */
export class MenuCrystals {
  readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly gems: Gem[] = [];
  private readonly idle: THREE.Color;
  private readonly hover: THREE.Color;
  private hovered: string | null = null;
  private frame = 0;
  private last = 0;
  private disposed = false;

  constructor(private readonly data: CrystalMenuData) {
    this.canvas.className = 'menu-crystals';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const [w, h] = data.size;
    // Picture pixels as world units, y pointing up: a button at (x, y) sits at (x, -y).
    this.camera = new THREE.OrthographicCamera(0, w, 0, -h, -500, 500);
    this.idle = new THREE.Color(data.colors.idle);
    this.hover = new THREE.Color(data.colors.hover);
  }

  /** Load every crystal; false when none could be shown (the painted circles stay then). */
  async load(assets: IAssetProvider, enabled: (id: string) => boolean): Promise<boolean> {
    const [inner, outer] = await Promise.all([
      this.data.innerRing ? assets.loadGltf(this.data.innerRing) : null,
      this.data.outerRing ? assets.loadGltf(this.data.outerRing) : null,
    ]);
    const scale = this.data.crystalScale ?? 0.58;
    for (const b of this.data.buttons) {
      const gltf = b.crystal ? await assets.loadGltf(b.crystal) : null;
      if (!gltf || this.disposed) {
        continue;
      }
      const materials: THREE.MeshBasicMaterial[] = [];
      const crystal = this.prepare(gltf.scene.clone(true), materials, true);
      const radius = new THREE.Box3().setFromObject(crystal).getBoundingSphere(new THREE.Sphere()).radius || 1;
      // crystalScale is the share of the hole the crystal fills (from the menu's own data).
      crystal.scale.setScalar(((b.diameter / 2) * Math.min(1.15, scale * 1.9)) / radius);
      const pivot = new THREE.Group();
      pivot.position.set(b.center[0], -b.center[1], 0);
      pivot.add(crystal);
      const rings: THREE.Object3D[] = [];
      for (const ring of [inner, outer]) {
        if (ring) {
          const r = this.prepare(ring.scene.clone(true), materials, false);
          r.scale.setScalar((b.diameter / 2) / 2.0);
          r.visible = false;
          pivot.add(r);
          rings.push(r);
        }
      }
      this.scene.add(pivot);
      this.gems.push({ id: b.id, pivot, crystal, rings, materials, spin: Math.random() * Math.PI * 2, glow: 0, enabled: enabled(b.id) });
    }
    if (!this.gems.length) {
      return false;
    }
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    return true;
  }

  setHovered(id: string | null): void {
    this.hovered = id;
  }

  private prepare(root: THREE.Object3D, out: THREE.MeshBasicMaterial[], tinted: boolean): THREE.Object3D {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const old = mesh.material as THREE.MeshStandardMaterial;
      // Unlit like the original interface; crystals take the menu's idle/hover colour over their texture.
      const mat = new THREE.MeshBasicMaterial({ map: old.map ?? null, color: tinted ? this.idle : 0xffffff });
      mat.userData.tinted = tinted;
      mesh.material = mat;
      out.push(mat);
    });
    return root;
  }

  private readonly tick = (now: number): void => {
    if (this.disposed) {
      return;
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w > 0 && h > 0 && (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(h * this.renderer.getPixelRatio()))) {
      this.renderer.setSize(w, h, false);
    }
    for (const g of this.gems) {
      const hot = g.enabled && g.id === this.hovered;
      g.glow += ((hot ? 1 : 0) - g.glow) * Math.min(1, dt * 8);
      g.spin += dt * (IDLE_SPIN + (HOVER_SPIN - IDLE_SPIN) * g.glow) * (g.enabled ? 1 : 0.3);
      g.crystal.rotation.set(0.35, g.spin, 0.15);
      g.rings.forEach((r, i) => {
        r.visible = g.glow > 0.05;
        r.rotation.set(now / 1000 * RING_SPIN * (i ? -1 : 1), now / 1000 * RING_SPIN * 0.6, 0);
      });
      for (const m of g.materials) {
        if (m.userData.tinted) {
          m.color.copy(this.idle).lerp(this.hover, g.glow).multiplyScalar(BRIGHTNESS);
          if (!g.enabled) {
            m.color.multiplyScalar(0.45);
          }
        }
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.tick);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        (mesh.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
