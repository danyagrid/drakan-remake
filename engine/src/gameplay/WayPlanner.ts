import * as THREE from 'three';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { RaycastHit } from '../core/types';

/** The search goes over squares of 256 wu (0x101061d0). */
const CELL = 0.5;
/** A step from one square to the next goes up or down this much at most. */
const STEP = 0.5;
/** "Max Search Nodes": the same for all classes, each game step. */
const NODES_A_STEP = 10;
/** 0x10106b80: more squares than this, and there is no way. */
const NODES_AT_ALL = 0x4fe;
/** It is there at less than this (squared, in squares): about 1.4 m. */
const THERE = 8;
/** "Min Search Radius": it plans anew once its goal has moved this far. */
export const PLANS_ANEW_FROM = 8;
/** Free round every creature, whatever its size (1.75 squares across, 0x10107580). Where that leaves no way it looks once more with less (ours). */
const ROOM = 0.875;
const ROOM_LEAST = 0.1;
/** The eight ways, one eighth of a turn apart. */
const WAYS: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

const BESIDE: ReadonlyArray<readonly [number, number]> = [[0, -1], [0, 1], [Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2]];

interface Square {
  i: number;
  k: number;
  y: number;
  cost: number;
  /** The way it was entered by, -1 at the start. */
  way: number;
  from: Square | null;
}

/** A creature's way round what stands between it and what it is after. */
export interface Way {
  state: 'searching' | 'found' | 'none';
  goal: THREE.Vector3;
  points: THREE.Vector3[];
  /** The point it is going to. */
  at: number;
  /** Seconds until it may taunt her again, when there is no way. */
  quiet: number;
  start: THREE.Vector3;
  reach: number;
  body: number;
  /** Room it wants where it comes to. */
  room: number;
  open: Square[];
  seen: Set<string>;
  count: number;
}

/**
 * The original's planner (dragon.rfl 0x101061d0 start, 0x10106b80 search, 0x101067f0 next point): of the squares found so far the one nearest to
 * the goal is looked at next, turning costs extra, and a few squares are done each step. Whether a body fits is asked of our own collision.
 */
export class WayPlanner {
  private readonly from = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(private readonly collision: CollisionWorld, private readonly tooDeep: (x: number, y: number, z: number) => boolean) {}

  /** `sees`: the creature's detect radius; the way never leads further from its start than this or than the goal is. */
  start(from: THREE.Vector3, goal: THREE.Vector3, sees: number, body: number): Way {
    const first: Square = { i: 0, k: 0, y: from.y, cost: 0, way: -1, from: null };
    const way: Way = {
      state: 'searching', goal: goal.clone(), points: [], at: 0, quiet: 0, start: from.clone(),
      reach: Math.max(sees, Math.hypot(goal.x - from.x, goal.z - from.z)), body, room: Math.max(body + ROOM_LEAST, ROOM), open: [first], seen: new Set(['0,0']), count: 1,
    };
    first.cost = this.costOf(way, first, 0);
    return way;
  }

  /** One game step's share of the search. */
  search(way: Way): void {
    for (let n = 0; n < NODES_A_STEP && way.state === 'searching'; n += 1) {
      let best = -1;
      for (let i = 0; i < way.open.length; i += 1) if (best < 0 || way.open[i].cost < way.open[best].cost) best = i;
      if (best < 0 || way.count > NODES_AT_ALL) {
        if (way.room > way.body + ROOM_LEAST) {
          const first: Square = { i: 0, k: 0, y: way.start.y, cost: 0, way: -1, from: null };
          first.cost = this.costOf(way, first, 0);
          way.room = way.body + ROOM_LEAST;
          way.open = [first];
          way.seen = new Set(['0,0']);
          way.count = 1;
        } else this.end(way, null);
        return;
      }
      const square = way.open[best];
      way.open[best] = way.open[way.open.length - 1];
      way.open.pop();
      if (square.cost < THERE) {
        this.end(way, square);
        return;
      }
      for (let w = 0; w < WAYS.length; w += 1) this.enter(way, square, w);
    }
  }

  private end(way: Way, last: Square | null): void {
    way.open = [];
    way.seen.clear();
    way.state = last ? 'found' : 'none';
    for (let s = last; s?.from; s = s.from) {
      // Of a straight stretch only its end.
      const after = way.points[0];
      if (after && s.way === (after as THREE.Vector3 & { way?: number }).way) continue;
      const p: THREE.Vector3 & { way?: number } = new THREE.Vector3(way.start.x + s.i * CELL, s.y, way.start.z + s.k * CELL);
      p.way = s.way;
      way.points.unshift(p);
    }
  }

  private enter(way: Way, s: Square, w: number): void {
    const i = s.i + WAYS[w][0], k = s.k + WAYS[w][1], key = `${i},${k}`;
    if (way.seen.has(key)) return;
    const x = way.start.x + i * CELL, z = way.start.z + k * CELL;
    if (Math.hypot(i * CELL, k * CELL) > way.reach) return;
    const ground = this.collision.footing(x, s.y, z, STEP, STEP);
    if (!ground || ground.steep) return;
    const y = ground.y;
    if (this.tooDeep(x, y, z) || !this.fits(way, s, w)) return;
    way.seen.add(key);
    way.count += 1;
    const next: Square = { i, k, y, cost: 0, way: w, from: s };
    const turned = s.way < 0 ? 0 : Math.min((w - s.way + 8) % 8, (s.way - w + 8) % 8);
    next.cost = this.costOf(way, next, turned);
    way.open.push(next);
  }

  /** Nothing in the way of the body, from the middle of one square to the next. */
  private fits(way: Way, s: Square, w: number): boolean {
    const [di, dk] = WAYS[w], l = Math.hypot(di, dk), r = way.body;
    const dx = di / l, dz = dk / l, x = way.start.x + s.i * CELL, z = way.start.z + s.k * CELL;
    for (const side of [0, -1, 1]) {
      this.from.set(x - dz * r * side, s.y + STEP + 0.2, z + dx * r * side);
      this.hit.hit = false;
      this.collision.raycast(this.from, this.dir.set(dx, 0, dz), l * CELL + (side ? r * 0.5 : r), this.hit);
      if (this.hit.hit && Math.abs(this.hit.normal.y) < 0.5) return false;
    }
    // And room beside it where it comes to: it does not walk exactly along the line.
    for (const [ahead, side] of BESIDE) {
      this.from.set(x + dx * l * CELL, s.y + STEP + 0.2, z + dz * l * CELL);
      this.hit.hit = false;
      this.collision.raycast(this.from, this.dir.set(dx * ahead - dz * side, 0, dz * ahead + dx * side), way.room, this.hit);
      if (this.hit.hit && Math.abs(this.hit.normal.y) < 0.5) return false;
    }
    return true;
  }

  private costOf(way: Way, s: Square, turned: number): number {
    const x = (way.goal.x - way.start.x) / CELL - s.i, y = (way.goal.y - s.y) / CELL, z = (way.goal.z - way.start.z) / CELL - s.k;
    return x * x + y * y + z * z + (2 * turned) ** 2;
  }
}
