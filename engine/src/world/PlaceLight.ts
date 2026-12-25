import * as THREE from 'three';
import type { PlaceTable } from '../render/SurfaceLight';

interface LayerSpec {
  kind: string;
  bounds: [[number, number, number], [number, number, number]];
  light: string;
  ambient: string;
  lightDir?: number;
  lightAsc?: number;
  /** Floors: cells in x and z, corner heights (16 bit between the bounds), and a bit per cell that is no hole. */
  cells?: [number, number];
  heights?: string;
  solid?: string;
}

export interface PlaceLightValues {
  ambient: THREE.Color;
  light: THREE.Color;
  /** Points towards the light. */
  dir: THREE.Vector3;
}

const BLEND_PER_S = 1.5;
const CELL_M = 4;
const MAX_STOREYS = 8;

const bytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Radians. The z axis of the files counts the other way round; a negative height is light from below (lava, the rift). */
export function towardsLight(spec: { lightDir?: number; lightAsc?: number }): THREE.Vector3 {
  const d = spec.lightDir ?? 2.36;
  const h = spec.lightAsc ?? 0.79;
  return new THREE.Vector3(Math.cos(h) * Math.cos(d), Math.sin(h), -Math.sin(d) * Math.cos(h));
}

/**
 * The original gives every layer of a level (a yard, a cellar, a cave) its own light: a colour with a direction, and an
 * ambient colour. render/SurfaceLight.ts lights each surface by its own layer; this builds its table. The scene's own lights
 * follow the layer Rynn stands on: they serve the glint on metal, the side of our cast shadows, and what no layer lights.
 */
export class PlaceLight {
  private values: PlaceLightValues[] = [];
  private table: PlaceTable | null = null;
  private readonly now: PlaceLightValues = { ambient: new THREE.Color(), light: new THREE.Color(), dir: new THREE.Vector3(0, 1, 0) };
  private last: PlaceLightValues | null = null;
  private timer = 0;

  constructor(private readonly apply: (v: PlaceLightValues) => void, private readonly publish: (t: PlaceTable | null) => void) {}

  setLayers(layers: readonly unknown[] | undefined): void {
    this.last = null;
    this.timer = 0;
    const floors = ((layers ?? []) as LayerSpec[]).filter((l) => l.kind === 'floor' && l.light && l.ambient && l.cells && l.heights && l.solid);
    this.values = floors.map((spec) => ({
      ambient: new THREE.Color(spec.ambient), light: new THREE.Color(spec.light), dir: towardsLight(spec),
    }));
    this.table = this.build(floors);
    this.publish(this.table);
  }

  private build(floors: LayerSpec[]): PlaceTable | null {
    if (!floors.length) return null;
    const at = floors.map((l) => [Math.round(l.bounds[0][0] / CELL_M), Math.round(l.bounds[0][2] / CELL_M)]);
    const minX = Math.min(...at.map((a) => a[0]));
    const minZ = Math.min(...at.map((a) => a[1]));
    const width = Math.max(...floors.map((l, i) => at[i][0] + (l.cells as number[])[0])) - minX;
    const height = Math.max(...floors.map((l, i) => at[i][1] + (l.cells as number[])[1])) - minZ;
    const columns = new Map<number, number[]>();
    let storeys = 1;
    const lights = new Float32Array(floors.length * 12);
    floors.forEach((l, n) => {
      const dir = this.values[n].dir;
      lights.set([...channels(l.light), 1, ...channels(l.ambient), 1, dir.x, dir.y, dir.z, 0], n * 12);
      const [w, h] = l.cells as [number, number];
      const raw = bytes(l.heights as string);
      const solid = bytes(l.solid as string);
      const low = l.bounds[0][1];
      const step = (l.bounds[1][1] - low) / 65535;
      const y = (i: number): number => low + (raw[2 * i] | (raw[2 * i + 1] << 8)) * step;
      for (let c = 0; c < w * h; c += 1) {
        if (!(solid[c >> 3] & (1 << (c & 7)))) continue;
        const row = Math.floor(c / w);
        const a = row * (w + 1) + (c % w);
        const mm = Math.round(1000 * Math.min(y(a), y(a + 1), y(a + w + 1), y(a + w + 2)));
        const key = (at[n][1] - minZ + row) * width + at[n][0] - minX + (c % w);
        const list = columns.get(key) ?? [];
        // Height in the lower 20 bits; the list is sorted by it below.
        list.push(Math.min(0xfffff, Math.max(0, mm)) + (n + 1) * 0x100000);
        columns.set(key, list);
        storeys = Math.max(storeys, Math.min(MAX_STOREYS, list.length));
      }
    });
    const cells = new Uint32Array(width * height * storeys);
    for (const [key, list] of columns) {
      list.sort((p, q) => (p % 0x100000) - (q % 0x100000));
      for (let i = 0; i < Math.min(storeys, list.length); i += 1) cells[i * width * height + key] = list[i];
    }
    return { cells, width, height, storeys, minX, minZ, lights };
  }

  /** Number of the floor under a place (else the lowest above it), or -1; the same rule as in the shader. */
  private at(p: THREE.Vector3): number {
    const t = this.table;
    if (!t) return -1;
    const x = Math.floor(p.x / CELL_M) - t.minX;
    const z = Math.floor(p.z / CELL_M) - t.minZ;
    if (x < 0 || z < 0 || x >= t.width || z >= t.height) return -1;
    let area = 0;
    for (let i = 0; i < t.storeys; i += 1) {
      const c = t.cells[(i * t.height + z) * t.width + x];
      if (!c || (area && (c & 0xfffff) * 0.001 > p.y + 1)) break;
      area = c >>> 20;
    }
    return area - 1;
  }

  update(dt: number, p: THREE.Vector3): void {
    if (!this.table) return;
    this.timer -= dt;
    const first = this.last === null;
    if (this.timer <= 0) {
      this.timer = 0.2;
      this.last = this.values[this.at(p)] ?? this.last;
    }
    if (!this.last) return;
    const k = first ? 1 : Math.min(1, dt * BLEND_PER_S);
    this.now.ambient.lerp(this.last.ambient, k);
    this.now.light.lerp(this.last.light, k);
    this.now.dir.lerp(this.last.dir, k);
    if (this.now.dir.lengthSq() < 1e-4) this.now.dir.set(0, 1, 0);
    this.apply(this.now);
  }
}
