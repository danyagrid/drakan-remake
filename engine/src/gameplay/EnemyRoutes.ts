import * as THREE from 'three';

/** "Move To When...": what sends a creature to a way point. */
export const WHEN = { idle: 0, seen: 1, fleeing: 2, message: 3, unreachable: 4 } as const;
export type When = (typeof WHEN)[keyof typeof WHEN];

type Fields = Record<string, unknown>;

interface Point {
  id: number;
  at: THREE.Vector3;
  next: number[];
  /** What its message goes to: links that are no way points. */
  targets: number[];
  when: number;
  run: boolean;
  /** "Chance of idling on way": per cent a second that it stops for a while. */
  dawdle: number;
  ignorePlayer: boolean;
  ignoreDamage: boolean;
  ignoreCollisions: boolean;
  stay: boolean;
  staySeen: number;
  sleep: boolean;
  clips: string[];
  sounds: string[];
  /** 0 one clip all the time, 1 another one each time, 2 the list in its order (`times` counts whole rounds). */
  choose: number;
  seconds: number;
  spread: number;
  times: number;
  message: number;
}

type Phase = 'walk' | 'pause' | 'at' | 'seen' | 'rise' | 'doze_in' | 'doze' | 'doze_out';

interface Route {
  /** The way points it is linked to; the one it is on takes its predecessor's place (0x1011cf10). */
  links: number[];
  slot: number;
  point: Point | null;
  phase: Phase;
  left: number;
  count: number;
  index: number;
  clip: string | null;
  sleepLeft: number | null;
  urge: number;
  stuck: number;
  lastX: number;
  lastZ: number;
}

export interface RouteHooks {
  /** The model's own clip for a way point's animation, or null. */
  clipFor(id: string, source: string): string | null;
  length(id: string, clip: string): number | null;
  /** Runs a clip over and over, or once; asked for again and again it just goes on. */
  play(id: string, clip: string, loop: boolean): void;
  stop(id: string): void;
  sound(file: string, at: THREE.Vector3): void;
  /** One of its class's sounds. */
  own(id: string, field: string): void;
  send(targets: readonly number[], message: number): void;
}

/** What the creature does this step. */
export type RouteStep =
  | { do: 'stand' }
  | { do: 'go'; to: THREE.Vector3; run: boolean }
  /** It has finished its way: on to what it was after. */
  | { do: 'fight' }
  /** Out of its sleep. */
  | { do: 'awake' }
  | { do: 'over' };

const STAND: RouteStep = { do: 'stand' };
const OVER: RouteStep = { do: 'over' };
const FIGHT: RouteStep = { do: 'fight' };

/** 0x101175d0: it has arrived this close, walking (146.3 wu) or running (256 wu). */
const ARRIVED_WALKING = 0.286;
const ARRIVED_RUNNING = 0.5;
/** Something is in its way: this near it takes it as there, else it rests before it tries again (estimates). */
const NEARLY = 0.9;
const STUCK_S = 1.5;
const ROLLS_PER_SECOND = 30;

const num = (v: unknown, or = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const names = (v: unknown, key: string): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((e) => (e as Record<string, unknown> | null)?.[key]).filter((s): s is string => typeof s === 'string');

/**
 * The original's way points (class 0x70, dragon.rfl 0x10117490-0x10117b90, 0x1011c6b0-0x1011d5a0): where creatures walk, what they
 * act there, how long they stay, whom they tell, and where they sleep. The rules are in pipeline/ORIGINAL_SCRIPTS_REFERENCE.md.
 */
export class EnemyRoutes {
  private readonly points = new Map<number, Point>();
  private readonly routes = new Map<string, Route>();

  constructor(private readonly hooks: RouteHooks) {}

  load(
    nodes: ReadonlyArray<{ id: number; kind: string; class: string; position: readonly number[]; links?: number[]; entity?: string; fields?: Fields }>,
    classes: Record<string, { fields?: Fields }>,
  ): void {
    this.clear();
    const stops = new Set(nodes.filter((n) => n.kind === 'waypoint').map((n) => n.id));
    for (const n of nodes) {
      const links = n.links ?? [];
      const f = { ...classes[n.class]?.fields, ...n.fields };
      if (stops.has(n.id)) {
        this.points.set(n.id, {
          id: n.id,
          at: new THREE.Vector3(n.position[0], n.position[1], n.position[2]),
          next: links.filter((l) => stops.has(l)),
          targets: links.filter((l) => !stops.has(l)),
          when: num(f['Move To When...']),
          run: num(f['Move To By...']) !== 0,
          dawdle: num(f['Chance of idling on way %(0-100)']),
          ignorePlayer: num(f['Ignore Player?']) === 1,
          ignoreDamage: num(f['Ignore Damage?']) === 1,
          ignoreCollisions: num(f['Ignore Collisions?']) === 1,
          stay: num(f['Stay until player seen?']) === 1,
          staySeen: num(f['Stay for X secs after player seen']),
          sleep: num(f['Sleep at Waypoint?']) === 1,
          clips: names(f['Anim to Play'], 'clip'),
          sounds: names(f['Sound to Play'], 'sound'),
          choose: num(f['Choose animation when...']),
          seconds: num(f['Play animation for X secs']),
          spread: num(f['Play time perturbation (secs)']),
          times: num(f['Play animation X times']),
          message: num(f['Message to send']),
        });
      } else if (n.entity) {
        this.routes.set(n.entity, {
          links: links.filter((l) => stops.has(l)), slot: -1, point: null, phase: 'walk', left: 0, count: 0, index: 0,
          clip: null, sleepLeft: null, urge: 0, stuck: 0, lastX: 0, lastZ: 0,
        });
      }
    }
  }

  clear(): void {
    this.points.clear();
    this.routes.clear();
  }

  /** Placed by a level that has the way points themselves (older bundles only have ready-made paths). */
  knows(id: string): boolean {
    return this.routes.has(id);
  }

  /** 0x1011c6b0: of its own way points the last one for this occasion. False when it has none. */
  begin(id: string, when: When): boolean {
    const r = this.routes.get(id);
    if (!r) return false;
    for (let i = r.links.length - 1; i >= 0; i -= 1) {
      const p = this.points.get(r.links[i]);
      if (p?.when !== when) continue;
      this.quiet(id, r);
      r.slot = i;
      this.head(r, p);
      return true;
    }
    return false;
  }

  active(id: string): boolean {
    return !!this.routes.get(id)?.point;
  }

  occasion(id: string): number | null {
    return this.routes.get(id)?.point?.when ?? null;
  }

  phaseOf(id: string): string | null {
    const r = this.routes.get(id);
    return r?.point ? r.phase : null;
  }

  asleep(id: string): boolean {
    const r = this.routes.get(id);
    return !!r?.point && r.phase === 'doze';
  }

  /** It takes no notice of her: "Ignore Player?", deep asleep, or getting up. */
  blind(id: string): boolean {
    const r = this.routes.get(id);
    return !!r?.point && ((r.point.ignorePlayer && (r.phase === 'walk' || r.phase === 'at')) || r.phase === 'doze' || r.phase === 'doze_out' || r.phase === 'rise' || r.phase === 'seen');
  }

  /** "Ignore Damage?" on its way there and while it is there (0x10114fe3): it neither flinches nor turns on anyone. */
  ignoresDamage(id: string): boolean {
    const r = this.routes.get(id);
    return !!r?.point?.ignoreDamage && (r.phase === 'walk' || r.phase === 'at');
  }

  /** "Ignore Collisions?" on its way there and while it is there (0x10113390): it walks through everything, on the ground. */
  passesThrough(id: string): boolean {
    const r = this.routes.get(id);
    return !!r?.point?.ignoreCollisions && (r.phase === 'walk' || r.phase === 'at');
  }

  /** It leaves its way (a fight, a noise); afterwards it goes on from the same way point. */
  leave(id: string): void {
    const r = this.routes.get(id);
    if (!r?.point) return;
    this.quiet(id, r);
    r.point = null;
  }

  /** It has seen her. What it does about it: fight at once, or finish what its way point asks for. */
  sees(id: string): 'fight' | 'later' {
    const r = this.routes.get(id);
    if (!r?.point || r.phase === 'walk' || r.phase === 'pause' || r.phase === 'doze_in') {
      if (r && r.point?.when !== WHEN.seen && this.begin(id, WHEN.seen)) return 'later';
      return r?.point?.when === WHEN.seen ? 'later' : 'fight';
    }
    if (r.point.when !== WHEN.seen && this.begin(id, WHEN.seen)) return 'later';
    if (r.phase === 'at' && (r.point.when === WHEN.idle || r.point.when === WHEN.message)) {
      r.phase = 'seen';
      r.left = r.point.staySeen;
    }
    return 'later';
  }

  /** A noise reached it in its sleep. */
  rouse(id: string): void {
    const r = this.routes.get(id);
    if (r?.point && r.phase === 'doze') this.wakeUp(id, r);
  }

  /** `hunting`: it knows of her already; `near`: she is within its reach. */
  step(id: string, at: THREE.Vector3, dt: number, hunting: boolean, near: boolean): RouteStep {
    const r = this.routes.get(id);
    const p = r?.point;
    if (!r || !p) return OVER;
    switch (r.phase) {
      case 'walk': return this.walk(id, r, p, at, dt, hunting);
      case 'pause':
        r.left -= dt;
        if (r.left <= 0) this.head(r, p);
        return STAND;
      case 'at':
        if (p.when === WHEN.unreachable && near) {
          this.leave(id);
          return FIGHT;
        }
        return this.stay(id, r, p, at, dt, hunting);
      case 'seen':
        if (r.clip) this.hooks.play(id, r.clip, true);
        r.left -= dt;
        if (r.left > 0) return STAND;
        this.quiet(id, r);
        if (p.when === WHEN.idle && this.hooks.length(id, 'rise_up')) {
          r.phase = 'rise';
          this.once(id, r, 'rise_up');
          return STAND;
        }
        r.point = null;
        return FIGHT;
      case 'rise':
        r.left -= dt;
        if (r.left > 0) return STAND;
        this.leave(id);
        return FIGHT;
      case 'doze_in':
        r.left -= dt;
        if (r.left <= 0) this.sleep(id, r);
        return STAND;
      case 'doze':
        if (r.clip) this.hooks.play(id, r.clip, true);
        if (r.sleepLeft !== null && (r.sleepLeft -= dt) <= 0) this.wakeUp(id, r);
        return STAND;
      case 'doze_out':
        r.left -= dt;
        if (r.left > 0) return STAND;
        this.quiet(id, r);
        return { do: 'awake' };
    }
  }

  /** On to the next way point for the same occasion, any one of those linked (0x1011d130). False at the end of the way. */
  onward(id: string): boolean {
    const r = this.routes.get(id);
    const p = r?.point;
    if (!r || !p) return false;
    const ways = p.next.map((l) => this.points.get(l)).filter((q): q is Point => q?.when === p.when);
    const next = ways[Math.floor(Math.random() * ways.length)];
    if (!next) {
      r.links.splice(r.slot, 1);
      this.leave(id);
      return false;
    }
    r.links[r.slot] = next.id;
    this.head(r, next);
    return true;
  }

  private head(r: Route, p: Point): void {
    r.point = p;
    r.phase = 'walk';
    r.stuck = 0;
  }

  private walk(id: string, r: Route, p: Point, at: THREE.Vector3, dt: number, hunting: boolean): RouteStep {
    const way = Math.hypot(p.at.x - at.x, p.at.z - at.z);
    const moved = Math.hypot(at.x - r.lastX, at.z - r.lastZ);
    r.lastX = at.x;
    r.lastZ = at.z;
    r.stuck = moved < 0.3 * dt ? r.stuck + dt : 0;
    if (way <= (p.run ? ARRIVED_RUNNING : ARRIVED_WALKING) || (r.stuck > STUCK_S && way < NEARLY)) {
      this.arrive(id, r, p, at);
      return STAND;
    }
    // On its rounds it rests before it tries again; sent for, it keeps at it (a door may be about to open).
    if (r.stuck > STUCK_S && p.when === WHEN.idle) return this.rest(r);
    if (!hunting && p.dawdle > 0) {
      r.urge += p.dawdle * dt;
      if (r.urge > 0 && Math.random() < 1 - (1 - Math.min(1, r.urge / 100)) ** (dt * ROLLS_PER_SECOND)) {
        r.urge -= 100;
        return this.rest(r);
      }
    }
    return { do: 'go', to: p.at, run: p.run };
  }

  private rest(r: Route): RouteStep {
    r.phase = 'pause';
    r.left = 3 + Math.random() * 3;
    return STAND;
  }

  /** 0x1011c8b0. */
  private arrive(id: string, r: Route, p: Point, at: THREE.Vector3): void {
    r.phase = 'at';
    r.count = p.times > 0 ? p.times : Infinity; // 0 in the lists' modes: it never counts down to the end
    r.index = p.choose === 2 ? 0 : Math.floor(Math.random() * p.clips.length);
    this.act(id, r, p, at);
    if (p.choose === 0 && r.clip) r.left = p.times === 0 ? p.seconds + (Math.random() * 2 - 1) * p.spread : r.left * p.times;
  }

  private act(id: string, r: Route, p: Point, at: THREE.Vector3): void {
    r.clip = p.clips.length ? this.hooks.clipFor(id, p.clips[r.index]) : null;
    r.left = r.clip ? this.hooks.length(id, r.clip) ?? 0 : 0;
    if (p.choose !== 0) r.left = Math.max(0, r.left - 0.034); // the next clip takes over before this one starts again (a picture of its first pose showed)
    if (r.clip) this.hooks.play(id, r.clip, true);
    else this.hooks.stop(id);
    const sound = p.sounds[r.index];
    if (sound && p.clips.length) this.hooks.sound(sound, at);
  }

  /** 0x1011cc20, then what follows (0x10117890). */
  private stay(id: string, r: Route, p: Point, at: THREE.Vector3, dt: number, hunting: boolean): RouteStep {
    if (r.clip) this.hooks.play(id, r.clip, true);
    r.left -= dt;
    if (r.left > 0) return STAND;
    if (p.choose !== 0 && p.clips.length && r.clip) {
      const next = p.choose === 2 ? (r.index + 1) % p.clips.length : Math.floor(Math.random() * p.clips.length);
      if (p.choose !== 2 || next === 0) r.count -= 1;
      if (r.count > 0 || (p.stay && !hunting)) {
        r.index = next;
        this.act(id, r, p, at);
        return STAND;
      }
    }
    if (p.stay && !hunting) return STAND;
    this.quiet(id, r);
    if (p.targets.length) this.hooks.send(p.targets, p.message);
    if (r.point !== p) return STAND; // its own message sent it elsewhere
    if (p.sleep) {
      r.sleepLeft = p.seconds > 0 ? p.seconds + (Math.random() * 2 - 1) * p.spread : null;
      r.phase = 'doze_in';
      if (this.hooks.length(id, 'doze_in')) this.once(id, r, 'doze_in');
      else r.left = 0;
      return STAND;
    }
    if (this.onward(id)) return STAND;
    return hunting ? FIGHT : OVER;
  }

  private sleep(id: string, r: Route): void {
    r.phase = 'doze';
    r.clip = this.hooks.length(id, 'doze') ? 'doze' : null;
    if (r.clip) this.hooks.play(id, r.clip, true);
    this.hooks.own(id, 'Sleep Sound');
  }

  private wakeUp(id: string, r: Route): void {
    r.phase = 'doze_out';
    r.clip = null;
    r.left = 0;
    if (this.hooks.length(id, 'doze_out')) this.once(id, r, 'doze_out');
  }

  private once(id: string, r: Route, clip: string): void {
    r.clip = null;
    r.left = this.hooks.length(id, clip) ?? 0;
    this.hooks.play(id, clip, false);
  }

  private quiet(id: string, r: Route): void {
    r.clip = null;
    this.hooks.stop(id);
  }
}
