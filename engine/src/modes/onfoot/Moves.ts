import type { MoveData } from '../../core/types';

/**
 * Rynn's own moves (dragon.rfl, see pipeline/ORIGINAL_SCRIPTS_REFERENCE.md): the way a clip carries her, and the key
 * taps that turn the next swing into a special attack.
 */

/** Where the move has carried her after `t` seconds: x to her right, y up, z behind her (m, from her place and heading at the start). */
export function wayAt(move: MoveData, t: number, out: { x: number; y: number; z: number }): void {
  const path = move.path;
  if (!path || path.length < 2) {
    const share = Math.min(1, t / Math.max(0.01, move.seconds));
    out.x = move.x * share;
    out.y = move.y * share;
    out.z = move.z * share;
    return;
  }
  let i = 1;
  while (i < path.length - 1 && path[i][0] < t) i += 1;
  const a = path[i - 1], b = path[i];
  const u = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-4, b[0] - a[0])));
  out.x = a[1] + (b[1] - a[1]) * u;
  out.y = a[2] + (b[2] - a[2]) * u;
  out.z = a[3] + (b[3] - a[3]) * u;
}

export type TapKey = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'down';
export type TapMove = 'thrust' | 'left' | 'right' | 'spin' | 'half' | 'leap';

const AGAIN = 0.35; // two presses this close belong together (0x15e ms)
const TAP = 0.25; // a press this short is a tap (0xfa ms)
const KEYS: readonly TapKey[] = ['forward', 'back', 'left', 'right', 'jump', 'down'];

/**
 * The original's key taps (0x1000c6c0 counts them, 0x10073430 combines them, 0x10073560 stores the result):
 * forward = thrust; left then forward, right then forward = the turning cuts; back then forward = the half turn;
 * forward then back = the spin; jump then down = the leap.
 */
export class TapMoves {
  private now = 0;
  private readonly keys = Object.fromEntries(KEYS.map((k) => [k, { held: false, at: -9, count: 0 }])) as
    Record<TapKey, { held: boolean; at: number; count: number }>;
  private move: TapMove | null = null;
  private moveAt = -9;

  step(dt: number, held: Record<TapKey, boolean>): void {
    this.now += dt;
    for (const name of KEYS) {
      const k = this.keys[name];
      if (held[name] === k.held) continue;
      k.held = held[name];
      if (k.held) {
        k.count = this.now - k.at < AGAIN ? k.count + 1 : 0;
        k.at = this.now;
      } else if (k.count === 1 || (k.count === 0 && this.now - k.at < TAP)) {
        k.count = 1;
        this.tapped(name);
      }
    }
  }

  private follows(second: TapKey, first: TapKey): boolean {
    const gap = this.keys[second].at - this.keys[first].at;
    return this.keys[first].count === 1 && gap >= 0 && gap < AGAIN;
  }

  private tapped(name: TapKey): void {
    let move: TapMove | null = null;
    if (name === 'forward') {
      move = this.follows('forward', 'back') ? 'half' : this.follows('forward', 'left') ? 'left' : this.follows('forward', 'right') ? 'right' : 'thrust';
    } else if (name === 'back' && this.follows('back', 'forward')) {
      move = 'spin';
    } else if (name === 'down' && this.follows('down', 'jump')) {
      move = 'leap';
    }
    this.move = move;
    if (move) this.moveAt = this.now;
  }

  /** The move of the last taps, if they ended less than `within` seconds ago. */
  recent(within: number): TapMove | null {
    return this.now - this.moveAt < within ? this.move : null;
  }

  clear(): void {
    this.move = null;
  }
}
