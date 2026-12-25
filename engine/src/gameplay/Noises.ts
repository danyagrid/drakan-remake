import type * as THREE from 'three';

/** What can be heard (dragon.rfl 0x100e2680, 0x100e2580): something moved, something is up, or another creature's call. */
export type NoiseKind = 'rustle' | 'alarm' | 'huh' | 'there';

export interface Noise {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly kind: NoiseKind;
  /** The creature that made it (it does not hear itself), or null. */
  readonly source: string | null;
  /** What the sound's own quietness takes off its chance to be heard. */
  readonly quiet: number;
  left: number;
}

interface Place { x: number; y: number; z: number }

/** The original forgets a sound when it has ended; a file without a length in the bundle counts this long (estimate). */
const PLAIN_SECONDS = 0.5;
const MIN_DISTANCE = 0.4;
/** The original rolls once a picture; its pictures are taken as 30 a second (estimate). */
const ROLLS_PER_SECOND = 30;

/** The sounds in the world that creatures can hear, each for as long as it lasts. */
export class Noises {
  private readonly list: Noise[] = [];

  constructor(private readonly about: (file: string) => { volume?: number; seconds?: number } | undefined) {}

  make(at: Place, kind: NoiseKind, file: string | null = null, source: string | null = null): void {
    const record = file ? this.about(file) : undefined;
    this.list.push({
      x: at.x, y: at.y, z: at.z, kind, source,
      quiet: 4 * ((record?.volume ?? 0) * 0.0002) ** 2,
      left: record?.seconds ?? PLAIN_SECONDS,
    });
  }

  step(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i -= 1) if ((this.list[i].left -= dt) <= 0) this.list.splice(i, 1);
  }

  clear(): void {
    this.list.length = 0;
  }

  /** 0x101169e0: the chance falls with the square of the way, and with how quiet the sound is. */
  heard(id: string, at: THREE.Vector3, range: number, dt: number): Noise | null {
    if (range <= 0) return null;
    for (const n of this.list) {
      if (n.source === id) continue;
      const d = Math.hypot(n.x - at.x, n.y - at.y, n.z - at.z);
      if (d >= range || d <= MIN_DISTANCE) continue;
      const p = 1 - (d / range) ** 2 - n.quiet;
      if (p > 0 && Math.random() < 1 - (1 - Math.min(1, Math.sqrt(p))) ** (dt * ROLLS_PER_SECOND)) return n;
    }
    return null;
  }
}
