import * as THREE from 'three';

interface LayerSpec {
  kind: string;
  bounds: [[number, number, number], [number, number, number]];
  light: string;
  ambient: string;
  lightDir?: number;
  lightAsc?: number;
}

export interface PlaceLightValues {
  ambient: THREE.Color;
  light: THREE.Color;
  /** The light of the ceiling layer above her, for what faces down; black under the open sky. */
  ceiling: THREE.Color;
  /** Points towards the light. */
  dir: THREE.Vector3;
}

const BLEND_PER_S = 1.5;
const ABOVE_M = 14;

/**
 * The original gives every layer of a level (a yard, a cellar, a cave) its own light: a colour with a direction, and an
 * ambient colour. Together at most what the picture shows: Ruined Village's nights reach a third of full brightness
 * outdoors and less inside. Here the layer she stands on sets the light, and it goes over within a second or so (the
 * original lights each surface by its own layer).
 */
export class PlaceLight {
  private layers: Array<{ spec: LayerSpec; area: number; values: PlaceLightValues }> = [];
  private readonly now: PlaceLightValues = { ambient: new THREE.Color(), light: new THREE.Color(), ceiling: new THREE.Color(), dir: new THREE.Vector3(0, 1, 0) };
  private last: PlaceLightValues | null = null;
  private timer = 0;

  constructor(private readonly apply: (v: PlaceLightValues) => void) {}

  setLayers(layers: readonly unknown[] | undefined): void {
    this.last = null;
    this.timer = 0;
    this.layers = ((layers ?? []) as LayerSpec[]).filter((l) => l.kind !== 'between' && l.light && l.ambient).map((spec) => {
      // Radians. Some halls (Volcano, Riftworld) have a negative height; taken as light from above too, or their floors
      // would be black. From which side the direction counts is an estimate as well.
      const a = spec.lightDir ?? 2.36;
      const up = Math.abs(spec.lightAsc ?? 0.79);
      return {
        spec,
        area: (spec.bounds[1][0] - spec.bounds[0][0]) * (spec.bounds[1][2] - spec.bounds[0][2]),
        values: {
          ambient: new THREE.Color(spec.ambient), light: new THREE.Color(spec.light), ceiling: new THREE.Color(0, 0, 0),
          dir: new THREE.Vector3(Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a)),
        },
      };
    });
  }

  private at(p: THREE.Vector3): PlaceLightValues | null {
    let best: (typeof this.layers)[number] | null = null;
    for (const l of this.layers) {
      const [min, max] = l.spec.bounds;
      if (p.x < min[0] || p.x > max[0] || p.z < min[2] || p.z > max[2] || p.y < min[1] - 1 || p.y > max[1] + ABOVE_M) continue;
      if (l.spec.kind === 'floor' && (!best || l.area < best.area)) best = l;
    }
    if (!best) return null;
    let over: (typeof this.layers)[number] | null = null;
    for (const l of this.layers) {
      const [min, max] = l.spec.bounds;
      if (l.spec.kind !== 'ceiling' || p.x < min[0] || p.x > max[0] || p.z < min[2] || p.z > max[2] || max[1] < p.y + 1.5) continue;
      if (!over || l.area < over.area) over = l;
    }
    best.values.ceiling.set(0, 0, 0);
    if (over) best.values.ceiling.copy(over.values.light);
    return best.values;
  }

  update(dt: number, p: THREE.Vector3): void {
    if (!this.layers.length) return;
    this.timer -= dt;
    const first = this.last === null;
    if (this.timer <= 0) {
      this.timer = 0.2;
      this.last = this.at(p) ?? this.last;
    }
    if (!this.last) return;
    const k = first ? 1 : Math.min(1, dt * BLEND_PER_S);
    this.now.ambient.lerp(this.last.ambient, k);
    this.now.light.lerp(this.last.light, k);
    this.now.ceiling.lerp(this.last.ceiling, k);
    this.now.dir.lerp(this.last.dir, k);
    if (this.now.dir.lengthSq() < 1e-4) this.now.dir.set(0, 1, 0);
    this.apply(this.now);
  }
}
