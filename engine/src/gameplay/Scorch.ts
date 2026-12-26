import * as THREE from 'three';

/** What burns gets no darker than this (0x100b3680). */
const DARKEST = 0.3;
/** The colour comes back over this long (as for loose things). */
const BACK_S = 6;

interface Body {
  materials: () => THREE.Material[];
  dark: number;
  /** Seconds left and all of the fire, or null: it is out. */
  fire: { left: number; total: number } | null;
}

/** Living things that burn turn dark while they do, and get their colour back afterwards (dragon.rfl 0x100b34b0, 0x100b3680). */
export class Scorch {
  private readonly bodies = new Map<string, Body>();

  /** `root`: the body to darken; its materials become its own. Or a list of materials that already are. */
  burn(id: string, left: number, total: number, root: THREE.Object3D | (() => THREE.Material[])): void {
    let body = this.bodies.get(id);
    if (!body) this.bodies.set(id, body = { materials: typeof root === 'function' ? root : this.own(root), dark: 1, fire: null });
    body.fire = { left, total };
  }

  step(dt: number): void {
    for (const [id, b] of this.bodies) {
      if (b.fire) {
        b.fire.left -= dt;
        b.dark = Math.max(DARKEST, Math.min(b.dark, b.fire.left / b.fire.total));
        if (b.fire.left <= 0) b.fire = null;
      } else b.dark = Math.min(1, b.dark + dt / BACK_S);
      this.paint(b);
      if (b.dark >= 1 && !b.fire) this.bodies.delete(id);
    }
  }

  /** The fire is out before its time (it died, or water). */
  out(id: string): void {
    const b = this.bodies.get(id);
    if (b) b.fire = null;
  }

  /** For the checks. */
  darkOf(id: string): number {
    return this.bodies.get(id)?.dark ?? 1;
  }

  clear(): void {
    for (const b of this.bodies.values()) {
      b.dark = 1;
      this.paint(b);
    }
    this.bodies.clear();
  }

  private paint(b: Body): void {
    for (const m of b.materials()) {
      const c = (m as THREE.MeshStandardMaterial).color as THREE.Color | undefined;
      if (c) c.copy((m.userData.plain as THREE.Color | undefined) ?? (m.userData.plain = c.clone())).multiplyScalar(b.dark);
    }
  }

  private own(root: THREE.Object3D): () => THREE.Material[] {
    const list: THREE.Material[] = [];
    const copy = (m: THREE.Material): THREE.Material => {
      const own = m.userData.scorched ? m : m.clone();
      if (own !== m) own.userData = { ...m.userData, plain: undefined, scorched: true };
      list.push(own);
      return own;
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
    });
    return () => list;
  }
}
