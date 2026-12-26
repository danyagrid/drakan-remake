import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';

/** What a surface sounds like when a weapon strikes it (fx/fx.json "surfaces"). */
export interface SurfaceSounds {
  weaponHits?: string[];
  /** The pitch moves by up to this many notes, up or down. */
  weaponHitNotes?: number;
}

/** A texture without a material class of its own has the game's default one. */
const DEFAULT_SURFACE = 'dirt';

/**
 * The sound of a blade that strikes something, as the original picks it (0x100df770): the point of the struck model nearest to the blade, the
 * material of the texture there (flesh, fur, plate armour, shell, wood), one of that material's "Weapon Hit Sounds" at random, the pitch
 * moved by up to its "Weapon Freq Shift Range". Until 26 Dec 2026 everything sounded like "flesh01".
 */
export class HitSounds {
  private table: Record<string, SurfaceSounds> = {};
  private readonly _v = new THREE.Vector3();
  private readonly _near = new THREE.Vector3();
  /** The last sound played, for the checks. */
  last: { surface: string; file: string; rate: number } | null = null;

  constructor(private readonly audio: AudioManager) {}

  setTable(table: Record<string, SurfaceSounds>): void {
    this.table = table;
  }

  /** `root`: what is struck; `at`: where the blade is. */
  strike(root: THREE.Object3D | null, at: THREE.Vector3): void {
    this.play((root && this.surfaceOf(root, at)) || DEFAULT_SURFACE, at);
  }

  play(surface: string, at: THREE.Vector3): void {
    const own = this.table[surface];
    // (older bundles name no surface on creatures: the old sound)
    if (!this.table[DEFAULT_SURFACE]?.weaponHits) {
      this.audio.play('hit', at);
      return;
    }
    const files = own?.weaponHits;
    if (!files?.length) return; // water and lava have none
    const file = files[Math.floor(Math.random() * files.length)];
    const rate = 2 ** (((Math.random() * 2 - 1) * (own?.weaponHitNotes ?? 0)) / 12);
    this.last = { surface, file, rate };
    this.audio.playFile(file, at, rate);
  }

  /** The surface at the point of `root` nearest to `at`. A creature is its skinned body: not its weapon, hat, or the health bar over it. */
  surfaceOf(root: THREE.Object3D, at: THREE.Vector3): string | null {
    let best = Infinity, surface: string | null = null, body = false;
    root.traverse((o) => { body ||= (o as THREE.SkinnedMesh).isSkinnedMesh === true; });
    root.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true); // (a skinned mesh brings its bind matrix up to date only here)
    const visit = (o: THREE.Object3D): void => {
      if (!o.visible || o.name === 'held_weapon') return;
      const mesh = o as THREE.Mesh;
      const position = mesh.isMesh && (!body || (mesh as THREE.SkinnedMesh).isSkinnedMesh) ? mesh.geometry.getAttribute('position') : null;
      if (position) {
        const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
        const index = mesh.geometry.getIndex();
        const parts = Array.isArray(mesh.material)
          ? mesh.geometry.groups.map((g) => ({ from: g.start, to: g.start + g.count, material: (mesh.material as THREE.Material[])[g.materialIndex ?? 0] }))
          : [{ from: 0, to: index?.count ?? position.count, material: mesh.material }];
        for (const part of parts) {
          for (let i = part.from; i < Math.min(part.to, index?.count ?? position.count); i += 1) {
            const n = index ? index.getX(i) : i;
            this._v.fromBufferAttribute(position as THREE.BufferAttribute, n);
            if (skinned) skinned.applyBoneTransform(n, this._v);
            const d = this._v.applyMatrix4(mesh.matrixWorld).distanceToSquared(at);
            if (d < best) {
              best = d;
              this._near.copy(this._v);
              const named: unknown = part.material?.userData.surface;
              surface = typeof named === 'string' ? named : null;
            }
          }
        }
      }
      for (const child of o.children) visit(child);
    };
    visit(root);
    return surface;
  }
}
