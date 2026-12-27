const CELL_M = 4;
const STOREY = 1;

interface Floor {
  x: number;
  z: number;
  w: number;
  h: number;
  low: number;
  step: number;
  heights: Uint8Array;
  solid: Uint8Array;
  open: Uint8Array | null;
}

const bytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/**
 * Where rain and snow fall. The level's makers marked the corners of the ground that lie open to the sky (bit 1 of a corner's second byte); round the
 * camera the original asks for the ground under each corner, and drops over an unmarked one are not drawn (dragon.rfl 0x10094280, 0x10094a80). So it
 * is dry in caves and houses, whatever is overhead.
 */
export class OpenSky {
  private floors: Floor[] = [];
  private marked = false;
  private readonly known = new Map<number, boolean>();
  private knownAt = Infinity;

  setLayers(layers: readonly unknown[] | undefined): void {
    this.known.clear();
    this.floors = [];
    for (const l of (layers ?? []) as { kind?: string; bounds: [number[], number[]]; cells?: [number, number]; heights?: string; solid?: string; open?: string }[]) {
      if (l.kind !== 'floor' || !l.cells || !l.heights || !l.solid) continue;
      this.floors.push({
        x: Math.round(l.bounds[0][0] / CELL_M), z: Math.round(l.bounds[0][2] / CELL_M), w: l.cells[0], h: l.cells[1], low: l.bounds[0][1],
        step: (l.bounds[1][1] - l.bounds[0][1]) / 65535, heights: bytes(l.heights), solid: bytes(l.solid), open: l.open ? bytes(l.open) : null,
      });
    }
    this.marked = this.floors.some((f) => f.open);
  }

  /** Whether drops are seen in the column of this place, for a camera at height `eyeY`. (Exports before v41 have no marks: everywhere.) */
  at(x: number, z: number, eyeY: number): boolean {
    if (!this.marked) return true;
    if (Math.abs(eyeY - this.knownAt) > STOREY || this.known.size > 400) {
      this.known.clear();
      this.knownAt = eyeY;
    }
    const i = Math.floor(x / CELL_M), k = Math.floor(z / CELL_M), key = i * 65536 + k;
    let open = this.known.get(key);
    if (open === undefined) this.known.set(key, (open = this.look(i, k)));
    return open;
  }

  /** The mark of the ground under the camera's height at this corner, else of the nearest above it. */
  private look(i: number, k: number): boolean {
    let below = -Infinity, above = Infinity, under = false, over = false;
    for (const f of this.floors) {
      const a = i - f.x, b = k - f.z;
      if (a < 0 || b < 0 || a >= f.w || b >= f.h) continue;
      const cell = b * f.w + a, n = b * (f.w + 1) + a;
      if (!(f.solid[cell >> 3] & (1 << (cell & 7)))) continue;
      const y = f.low + (f.heights[2 * n] | (f.heights[2 * n + 1] << 8)) * f.step, open = !!f.open && !!(f.open[n >> 3] & (1 << (n & 7)));
      if (y <= this.knownAt && y > below) {
        below = y;
        under = open;
      } else if (y > this.knownAt && y < above) {
        above = y;
        over = open;
      }
    }
    return below > -Infinity ? under : over;
  }
}
