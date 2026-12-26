import { scaledHealth } from './EnemyAI';
import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { EnemyBalance, RaycastHit } from '../core/types';
import { ClipPlayer } from '../modes/flight/ClipPlayer';
import type { CapsuleResolution, CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity } from '../world/WorldManager';
import type { Navaros } from './Navaros';

const LU = 4;

/** What the class of a flying creature says (its own names in classes.json), in metres and seconds. */
interface Kind {
  speed: number;
  accel: number;
  turn: number;
  turnAccel: number;
  strafe: number;
  strafeAccel: number;
  floor: number;
  detect: number;
  lose: number;
  hear: number;
  attack: number;
  seesCos: number;
  aimCos: number;
  neckCos: number;
  suicide: number;
  flinch: number;
  sting: number;
  avoid: number;
  weapons: string[];
  fields: Record<string, unknown>;
}

/** rest: nothing noticed. follow: along its way points. near: closes in. hold: hovers before its target. dodge: off to a new place.
 * sting, back: a drone's dive and its way out of it. ram: a run past the target. hit: the blow shows. fall, crash, lie: its death. */
type Mind = 'rest' | 'follow' | 'near' | 'hold' | 'dodge' | 'sting' | 'back' | 'ram' | 'hit' | 'fall' | 'crash' | 'lie';

interface Path {
  points: THREE.Vector3[];
  loopTo: number | null;
}

interface Flyer {
  id: string;
  root: THREE.Group;
  anim: ClipPlayer;
  home: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  kind: Kind;
  mind: Mind;
  /** Where it flies to. */
  goal: THREE.Vector3;
  /** It has noticed Rynn (or Arokh with her), and saw her last there. */
  hunting: boolean;
  /** Turning, radians a second. */
  spin: number;
  /** Seconds since its last shot, and what the missile's class wants between two ("Reloading Time (sec)"). */
  since: number;
  reload: number;
  /** Seconds the present move still lasts. */
  left: number;
  stung: boolean;
  way: Path | null;
  wayAt: number;
  /** It flies this route to its end before it does anything else. */
  first: boolean;
  onSight: Path | null;
  onMessage: Path | null;
  /** Shots of the old kind for the queen, whose class names no missile (ours). */
  damage: number;
  radius: number;
  /** Half its width in the air: this much stays clear of the walls. */
  room: number;
  wide: number;
  dead: boolean;
  /** Hidden until a script message, a scene or (old bundles) a trigger shows it. */
  dormant: boolean;
  startedDormant: boolean;
  /** Seconds since its death. */
  busy: number;
}

export type FlyerShot = (from: THREE.Vector3, direction: THREE.Vector3, damage: number) => void;

export interface FlyerHooks {
  /** The class's fields of a placed creature. */
  fields(id: string): Record<string, unknown> | null;
  shoot(cls: string, from: THREE.Vector3, direction: THREE.Vector3): void;
  /** Metres from here to Rynn's body, or to Arokh's with her on him. */
  distance(from: THREE.Vector3): number;
  hurt(amount: number): void;
  play(file: string, at: THREE.Vector3): void;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const spread = (range: number): number => {
  const v = (Math.random() * 2 - 1) * range; // 0x100f1300: never less than a third to a side
  return Math.abs(v) < range / 3 ? (Math.sign(v) * range) / 3 : v;
};

/**
 * Dragons, drones and succubi, after the original's flying creatures (dragon.rfl class 0x1E, 0x100ec150): one that notices Rynn closes in to
 * its attack radius, gets level with her (never steeper than 45 degrees, 0x100efb90), and whenever its missile is loaded and its head points
 * at her ("Attack Accuracy", 0x100f0530) it shoots, then darts to a new place beside, above or below (0x100f1300). Within its "Strafe Radius"
 * of that place it drifts sideways and backwards with its eyes on her (0x100ef190), further off it flies nose first (0x100ef630). Some make
 * runs past her ("Suicide Run %", 0x100f0f10); a drone dives in, stings and gets away (0x100f09c0). See ORIGINAL_ENGINE_NOTES.md.
 */
export class EnemyDragons {
  private readonly flyers: Flyer[] = [];
  private readonly wakes = new Map<string, string[]>();
  private readonly _to = new THREE.Vector3();
  private readonly _want = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _ray = new THREE.Vector3();
  private readonly _try = new THREE.Vector3();
  private readonly _was = new THREE.Vector3();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  private readonly _solve: CapsuleResolution = { grounded: false, hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3(0, 1, 0) };

  /** The last enemy is hit, aimed at and woken by the same ways as the flyers. */
  boss: Navaros | null = null;

  constructor(
    private readonly collision: CollisionWorld,
    private readonly eventBus: EventBus,
    private readonly hooks: FlyerHooks,
  ) {
    eventBus.on('trigger:entered', ({ triggerId }) => {
      if (this.scripted) return; // the level's scripts send the message themselves
      for (const id of this.wakes.get(triggerId) ?? []) this.appear(id);
    });
  }

  private scripted = false;

  /** Who may make a sound here (gameplay/CreatureVoices.ts). */
  getFlyers(): ReadonlyArray<{ readonly id: string; readonly root: THREE.Object3D; readonly dead: boolean; readonly dormant: boolean }> {
    return this.flyers;
  }

  /** The level has scripts: they wake flyers, not the triggers' target lists (those are for old bundles). */
  setScripted(scripted: boolean): void {
    this.scripted = scripted;
  }

  has(id: string): boolean {
    return this.flyers.some((f) => f.id === id) || this.boss?.has(id) === true;
  }

  /** Show a hidden one, where a scene leaves it. False when it is unknown, dead or already there. */
  appear(id: string, position: readonly number[] | null = null, yaw: number | null = null): boolean {
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead || !f.dormant) return false;
    f.dormant = false;
    f.root.visible = true;
    if (position) {
      f.root.position.set(position[0], position[1], position[2]);
      f.home.copy(f.root.position);
    }
    if (yaw !== null) f.root.rotation.y = yaw;
    return true;
  }

  /** A scene took it away: hidden again until something shows it. */
  vanish(id: string): boolean {
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead) return false;
    f.dormant = true;
    f.startedDormant = true;
    f.root.visible = false;
    this.gone.add(id);
    return true;
  }

  /** Taken away by a scene, for the save. */
  getGoneIds(): string[] {
    return [...this.gone].filter((id) => this.flyers.some((f) => f.id === id && f.dormant && !f.dead));
  }

  private readonly gone = new Set<string>();

  /** A script message, by the rules all creatures share (dragon.rfl 0x100f5a90 / 0x101164a0). */
  receiveMessage(id: string, msg: number): void {
    this.boss?.receiveMessage(id, msg);
    const f = this.flyers.find((x) => x.id === id);
    if (!f || f.dead) return;
    if (msg === 5 || msg === 9) {
      if (f.dormant) {
        f.dead = true; // ends unseen
        this.eventBus.emit('enemy:killed', { entityId: f.id, enemyType: 'enemy_dragon', killerId: 'script' });
      } else {
        this.hurt(f, Infinity, 'script');
      }
    } else if (msg === 1 || msg === 6 || msg === 8 || msg === 0x1004) {
      this.appear(id);
    } else if (msg === 7 && f.onMessage) { // "Move to WayPoint"
      this.appear(id);
      f.way = f.onMessage;
      f.wayAt = 0;
      f.onMessage = null;
      f.first = true;
      f.mind = 'follow';
    }
  }

  getDefeatedIds(): string[] {
    return [...this.flyers.filter((f) => f.dead).map((f) => f.id), ...(this.boss?.getDefeatedIds() ?? [])];
  }

  getWokenIds(): string[] {
    return [...this.flyers.filter((f) => !f.dormant && f.startedDormant).map((f) => f.id), ...(this.boss?.getWokenIds() ?? [])];
  }

  /** For a loaded game: who had come out, and who is dead. */
  applyState(defeated: readonly string[], woken: readonly string[], gone: readonly string[] = []): void {
    this.boss?.applyState(defeated, woken);
    for (const id of gone) this.vanish(id);
    for (const id of woken) this.appear(id);
    for (const f of this.flyers) {
      if (!defeated.includes(f.id)) continue;
      f.dead = true;
      f.root.visible = false;
    }
  }

  private healthScale = 1;

  /** Difficulty: health times the scale (GameSettings.ts). */
  setHealthScale(scale: number): void {
    for (const f of this.flyers) if (f.hp > 0) f.hp *= scale / this.healthScale;
    this.healthScale = scale;
  }

  spawn(entities: readonly SpawnedEntity[], balance: Record<string, EnemyBalance>): void {
    this.clear();
    this.boss?.spawn(entities);
    for (const { def, root, bodyPivot, clips } of entities) {
      if (def.type === 'trigger' && Array.isArray(def.params.targets)) {
        this.wakes.set(def.id, def.params.targets.map(String));
      }
      if (def.type !== 'enemy_dragon') {
        continue;
      }
      const stats = balance[`enemy_${String(def.params.species)}`];
      const kind = this.kindOf(def, stats);
      const size = new THREE.Box3().setFromObject(root).getSize(this._to);
      const height = size.y;
      const span = Math.max(size.x, size.z);
      const anim = new ClipPlayer(bodyPivot, clips);
      anim.play('idle', 0);
      root.rotation.order = 'YXZ';
      root.visible = def.params.dormant !== true;
      this.flyers.push({
        id: def.id,
        root,
        anim,
        home: root.position.clone(),
        velocity: new THREE.Vector3(),
        hp: scaledHealth(num(def.params.hp, 50), this.healthScale),
        kind,
        mind: 'rest',
        goal: root.position.clone(),
        hunting: false,
        spin: 0,
        since: 0,
        reload: 1, // 0x100ec270: a second before its first shot
        left: 0,
        stung: false,
        // The export repeats a route that waits for something ("Move To When...") as the plain one.
        way: def.params.seenPath || def.params.messagePath ? null : path(def.params),
        first: false,
        wayAt: 0,
        onSight: path(def.params.seenPath),
        onMessage: path(def.params.messagePath),
        damage: Math.max(3, num(def.params.damage, 5)),
        radius: THREE.MathUtils.clamp(height * 0.6, 1.2, 4),
        room: this.roomAt(root.position, THREE.MathUtils.clamp(span * 0.4, 1.2, 4.5)),
        wide: THREE.MathUtils.clamp(span * 0.4, 1.2, 4.5),
        dead: false,
        dormant: def.params.dormant === true,
        startedDormant: def.params.dormant === true,
        busy: 0,
      });
    }
  }

  private kindOf(def: SpawnedEntity['def'], stats: EnemyBalance | undefined): Kind {
    const f = this.hooks.fields(def.id) ?? {};
    const own = (name: string, fallback: number): number => num(f[name], fallback);
    const list = f['Weapon Objects'];
    return {
      speed: own('Max Speed (lu/s)', (stats?.moveSpeed.value ?? 12) / LU) * (0.95 + Math.random() * 0.2) * LU, // 0x100f32c0
      accel: own('Acceleration (lu/s^2)', 6) * LU,
      turn: own('Max Turn Speed (rot/s)', 2) * Math.PI * 2,
      turnAccel: own('Turn Acceleration (rot/s^2)', 3) * 4,
      strafe: Math.max(1, own('Strafe Radius (lu)', 4)) * LU,
      strafeAccel: own('Strafe Acceleration (lu/s^2)', 5) * LU,
      floor: own('Flight Floor (lu)', 1) * LU,
      detect: own('Detect Radius (lu)', num(def.params.aggroRadius, 100) / LU) * LU,
      lose: own('Break Off Radius (lu)', 50) * LU,
      hear: own('Hearing Distance (lu)', 8) * LU,
      attack: own('Attack Radius (lu)', 8) * LU,
      seesCos: Math.cos(THREE.MathUtils.degToRad(Math.min(360, own('Field of Vision', 180)) / 2)),
      aimCos: own('Attack Accuracy (0-1)', 0.85),
      neckCos: Math.cos(THREE.MathUtils.degToRad(own('Side Neck Limit', 25))),
      suicide: own('Suicide Run % (0-100)', 0),
      flinch: own('Hit Reaction Percent (0-100)', 10),
      sting: f['Physical Attack'] || f['Belly Attack'] ? own('Physical Attack Damage', 0) : 0,
      avoid: own('Avoidance Distance (lu)', 2) * LU,
      weapons: (Array.isArray(list) ? list : []).map((w) => (w as { class?: string } | null)?.class).filter((c): c is string => !!c),
      fields: f,
    };
  }

  /** One of the class's sounds. */
  private sound(f: Flyer, name: string): void {
    const v = f.kind.fields[name];
    const files = (Array.isArray(v) ? v : [v]).map((x) => (x as { sound?: string } | null | undefined)?.sound).filter((x): x is string => !!x);
    if (files.length) this.hooks.play(files[Math.floor(Math.random() * files.length)], f.root.position);
  }

  private seesClear(from: THREE.Vector3, to: THREE.Vector3): boolean {
    this._ray.subVectors(to, from);
    const far = this._ray.length();
    if (far < 1) return true;
    this._hit.hit = false;
    this.collision.raycast(from, this._ray.divideScalar(far), far - 0.8, this._hit);
    return !this._hit.hit;
  }

  /** 0x100f4d60: near enough, before its eyes or heard, and nothing between. One already hunting keeps its eyes on her. */
  private notices(f: Flyer, target: THREE.Vector3, dist: number): boolean {
    if (dist > (f.hunting ? f.kind.lose : f.kind.detect)) return false;
    if (!f.hunting && dist > f.kind.hear) {
      const yaw = f.root.rotation.y;
      const ahead = (-Math.sin(yaw) * (target.x - f.root.position.x) - Math.cos(yaw) * (target.z - f.root.position.z)) / dist;
      if (ahead < f.kind.seesCos) return false;
    }
    return this.seesClear(f.root.position, target);
  }

  /** 0x100f1300: ten tries for a free place around `centre`, to the side, a little up or down, and (`deep`) before or behind. */
  private dodge(f: Flyer, centre: THREE.Vector3, range: number, deep: boolean, target: THREE.Vector3 | null): void {
    if (f.mind === 'dodge') return;
    f.mind = 'dodge';
    const yaw = f.root.rotation.y;
    for (let i = 0; i < 10; i += 1) {
      const side = spread(range), up = spread(range) * 0.15, ahead = deep ? spread(range) * 0.5 : 0;
      this._try.set(
        centre.x + Math.cos(yaw) * side - Math.sin(yaw) * ahead,
        centre.y + up,
        centre.z - Math.sin(yaw) * side - Math.cos(yaw) * ahead,
      );
      if (target) this._try.y = THREE.MathUtils.clamp(this._try.y, target.y - 3 * LU, target.y + 3 * LU);
      if (!this.freePlace(f, this._try)) continue;
      f.goal.copy(this._try);
      return;
    }
    f.goal.copy(f.root.position);
  }

  private freePlace(f: Flyer, at: THREE.Vector3): boolean {
    this._hit.hit = false;
    this.collision.raycast(at, this._ray.set(0, -1, 0), 400, this._hit);
    return this._hit.hit && this._hit.distance >= f.kind.floor && this.seesClear(f.root.position, at);
  }

  fixedUpdate(dt: number, target: THREE.Vector3, targetAlive: boolean, shoot: FlyerShot): void {
    for (const f of this.flyers) {
      if (!f.root.visible) {
        continue; // dormant until a trigger shows it, or gone
      }
      const pos = f.root.position;
      if (f.dead) {
        this.die(f, dt);
        continue;
      }
      this._to.subVectors(target, pos);
      const dist = Math.max(0.01, this._to.length());
      if (dist < 200) f.anim.update(dt);
      f.since += dt;
      f.left -= dt;
      const sees = targetAlive && this.notices(f, target, dist);
      if (sees && !f.hunting) {
        this.sound(f, 'I See You Snd');
        if (f.onSight) {
          f.way = f.onSight; // "Move To When...": seen; it flies there first
          f.wayAt = 0;
          f.onSight = null;
          f.first = true;
          f.mind = 'follow';
        }
      }
      if (!sees && f.hunting && f.mind !== 'hit') f.mind = 'near'; // on to where it saw her last (0x100ec870)
      f.hunting = sees;
      if (sees) this.think(f, target, dist, shoot);
      this.act(f, dt, target, dist);
    }
  }

  /** 0x100efb90: what it does about her. */
  private think(f: Flyer, target: THREE.Vector3, dist: number, shoot: FlyerShot): void {
    const k = f.kind, pos = f.root.position;
    if (f.mind === 'sting' || f.mind === 'back' || f.mind === 'hit') return;
    if (f.mind === 'follow') {
      if (f.first) return;
      f.mind = 'near';
    }
    if (f.mind === 'ram') {
      if (f.since >= f.reload && this.ahead(f, dist) > 0) this.fire(f, dist, shoot);
      return;
    }
    if (dist >= k.attack) {
      if (f.mind !== 'dodge' || f.since >= f.reload) {
        f.goal.copy(target);
        f.mind = 'near';
      }
      return;
    }
    const flat = this._to.x * this._to.x + this._to.z * this._to.z;
    if (this._to.y * this._to.y > flat) {
      if (f.mind === 'dodge') return;
      // Too steep above or below her: to a place level with her, its attack radius away.
      const a = Math.random() * Math.PI * 2;
      f.mind = 'dodge';
      f.goal.set(target.x + Math.cos(a) * k.attack, target.y, target.z + Math.sin(a) * k.attack);
      return;
    }
    if (f.since < f.reload) return;
    if (k.weapons.length === 0 && k.sting > 0) {
      this.dive(f, dist);
      return;
    }
    if (k.sting > 0 && Math.random() <= 0.5) {
      this.dive(f, dist);
      return;
    }
    if (Math.random() * 100 < k.suicide) {
      // Half as far again past her, and a little higher.
      f.mind = 'ram';
      f.goal.copy(target).addScaledVector(this._to, 0.5);
      f.goal.y += LU;
      return;
    }
    this.fire(f, dist, shoot);
    this.dodge(f, pos, k.strafe * 2, false, target);
  }

  /** Cosine between its nose and her. */
  private ahead(f: Flyer, dist: number): number {
    const r = f.root.rotation, c = Math.cos(r.x);
    return (-Math.sin(r.y) * c * this._to.x + Math.sin(r.x) * this._to.y - Math.cos(r.y) * c * this._to.z) / dist;
  }

  /** 0x100f0530: the missile leaves the way the head points, and only when that is near enough at her. */
  private fire(f: Flyer, dist: number, shoot: FlyerShot): void {
    const k = f.kind;
    this._dir.copy(this._to).divideScalar(dist);
    const nose = this.ahead(f, dist);
    if (nose < k.neckCos) {
      // The neck turns as far as it can; the rest is missing.
      const r = f.root.rotation;
      this._want.set(-Math.sin(r.y) * Math.cos(r.x), Math.sin(r.x), -Math.cos(r.y) * Math.cos(r.x));
      const off = Math.acos(THREE.MathUtils.clamp(nose, -1, 1)), neck = Math.acos(k.neckCos);
      if (Math.cos(off - neck) < k.aimCos) return;
      const t = neck / off, w = Math.sin(off);
      if (w > 1e-3) this._dir.multiplyScalar(Math.sin(t * off) / w).addScaledVector(this._want, Math.sin((1 - t) * off) / w).normalize();
    }
    f.since = 0;
    this._want.copy(f.root.position).addScaledVector(this._dir, f.radius);
    if (k.weapons.length) {
      const cls = k.weapons[Math.floor(Math.random() * k.weapons.length)];
      f.reload = Math.max(0.1, this.reloadOf(cls));
      this.hooks.shoot(cls, this._want.clone(), this._dir.clone());
    } else {
      f.reload = 2.4;
      shoot(this._want, this._dir, f.damage);
    }
    f.anim.play('attack_2', 0.15, true);
  }

  /** "Reloading Time (sec)" of a missile's class. */
  reloadOf: (cls: string) => number = () => 1;

  /** 0x100f09c0: straight at her at three times its speed. */
  private dive(f: Flyer, dist: number): void {
    if (f.left > 0) {
      f.mind = 'hold';
      return;
    }
    f.mind = 'sting';
    f.stung = false;
    f.velocity.copy(this._to).multiplyScalar((f.kind.speed * 3) / dist);
    f.left = dist / (f.kind.speed * 3);
    if (!f.anim.play('attack_1', 0.1, true)) f.anim.play('attack_2', 0.1, true);
  }

  private act(f: Flyer, dt: number, target: THREE.Vector3, dist: number): void {
    const k = f.kind, pos = f.root.position;
    switch (f.mind) {
      case 'rest':
        this.steer(f, null, dt);
        f.velocity.multiplyScalar(Math.exp(-2 * dt));
        f.anim.play('idle', 0.3);
        if (f.way) f.mind = 'follow';
        break;
      case 'follow': {
        const way = f.way;
        if (!way || f.wayAt >= way.points.length) {
          f.mind = f.hunting ? 'near' : 'rest';
          f.first = false;
          f.way = null;
          break;
        }
        f.goal.copy(way.points[f.wayAt]);
        if (pos.distanceTo(f.goal) < LU) {
          f.wayAt += 1;
          if (f.wayAt >= way.points.length && way.loopTo !== null) f.wayAt = way.loopTo;
        }
        this.fly(f, dt, 0.5);
        break;
      }
      case 'near':
      case 'dodge': {
        const left = pos.distanceTo(f.goal);
        if (left < 0.5 || (f.mind === 'dodge' && f.hunting && left < 2)) {
          f.mind = f.hunting ? 'hold' : 'rest';
          break;
        }
        if (left < k.strafe) this.drift(f, dt, f.hunting ? target : f.goal);
        else this.fly(f, dt);
        break;
      }
      case 'hold':
        this.steer(f, target, dt);
        f.velocity.multiplyScalar(Math.exp(-3 * dt));
        f.anim.play('idle', 0.3);
        break;
      case 'ram':
        if (pos.distanceTo(f.goal) < LU || !f.hunting) this.dodge(f, pos, k.strafe * 2, false, f.hunting ? target : null);
        else this.fly(f, dt);
        break;
      case 'sting':
        this.steer(f, target, dt);
        f.velocity.copy(this._to).multiplyScalar((k.speed * 3) / dist); // it follows her on the way
        if (!f.stung && this.hooks.distance(pos) < f.radius) {
          f.stung = true;
          this.hooks.hurt(k.sting);
        }
        if (f.stung || f.left <= 0) {
          f.mind = 'back';
          f.left = 0.3; // 0x100f0bc0
          f.velocity.copy(this._to).multiplyScalar((-3 * k.speed) / dist);
          f.anim.play('idle', 0.2);
        }
        break;
      case 'back':
        this.steer(f, target, dt);
        if (f.left <= 0) {
          this.dodge(f, pos, k.strafe * 2, false, target);
          f.left = 2; // 0x100f0cf0: two seconds before the next dive
          f.velocity.multiplyScalar(0.2);
        }
        break;
      case 'hit':
        this.steer(f, target, dt);
        f.velocity.multiplyScalar(Math.exp(-2 * dt));
        if (f.left <= 0) this.dodge(f, pos, k.strafe * 2, false, f.hunting ? target : null);
        break;
      default:
        break;
    }
    this.move(f, dt);
  }

  /** Nose first (0x100ef630): it turns to where it goes and pushes on along its nose, harder the further it is. */
  private fly(f: Flyer, dt: number, pace = 1): void {
    const k = f.kind;
    this._want.subVectors(f.goal, f.root.position);
    const far = this._want.length();
    this.steer(f, f.goal, dt, true);
    const r = f.root.rotation, c = Math.cos(r.x);
    this._ray.set(-Math.sin(r.y) * c, Math.sin(r.x), -Math.cos(r.y) * c);
    const lined = Math.max(0, this._ray.dot(this._want) / Math.max(0.01, far));
    const speed = k.speed * pace * Math.max(0.25, lined) * THREE.MathUtils.clamp((far * far) / (k.strafe * k.strafe), 0.4, 1);
    this.push(f, this._ray.multiplyScalar(speed), k.accel, dt);
    f.anim.play(r.x < -0.35 && f.velocity.length() > k.speed * 0.5 ? 'walk' : 'run', 0.4);
  }

  /** Sideways, backwards, up and down with its eyes on her (0x100ef190). */
  private drift(f: Flyer, dt: number, eyes: THREE.Vector3): void {
    const k = f.kind;
    this._want.subVectors(f.goal, f.root.position);
    const far = this._want.length();
    // As fast as it can still brake from; the last metres twice what is left a second.
    this._want.multiplyScalar(Math.min(k.speed, far < LU ? far * 2 : Math.sqrt(1.6 * k.strafeAccel * far)) / Math.max(0.01, far));
    this.push(f, this._want, k.strafeAccel * 1.8, dt);
    this.steer(f, eyes, dt);
    const yaw = f.root.rotation.y, v = f.velocity;
    const side = v.x * Math.cos(yaw) - v.z * Math.sin(yaw), ahead = -v.x * Math.sin(yaw) - v.z * Math.cos(yaw);
    f.anim.play(Math.abs(side) > 0.5 && Math.abs(side) > Math.abs(ahead) * 0.7 ? (side > 0 ? 'strafe_r' : 'strafe_l') : ahead < -0.5 ? 'fly_back' : ahead > 0.5 ? 'run' : 'idle', 0.4);
  }

  private push(f: Flyer, want: THREE.Vector3, accel: number, dt: number): void {
    this._try.subVectors(want, f.velocity);
    const need = this._try.length();
    if (need > accel * dt) this._try.multiplyScalar((accel * dt) / need);
    f.velocity.add(this._try);
  }

  /** 0x100f4310: twice the sine of what is missing, round at full turn when it lies behind; it leans into the turn while it flies. */
  private steer(f: Flyer, to: THREE.Vector3 | null, dt: number, flying = false): void {
    const k = f.kind, r = f.root.rotation, pos = f.root.position;
    let want = 0, pitch = 0;
    if (to) {
      const dx = to.x - pos.x, dz = to.z - pos.z;
      const off = Math.atan2(-dx, -dz) - r.y, turn = Math.atan2(Math.sin(off), Math.cos(off));
      want = Math.abs(turn) > Math.PI / 2 ? Math.sign(turn) * k.turn : 2 * Math.sin(turn) * (flying ? 1.6 : 1);
      pitch = THREE.MathUtils.clamp(Math.atan2(to.y - pos.y, Math.max(0.5, Math.hypot(dx, dz))), -0.9, 0.9) * (flying ? 1 : 0.5);
    }
    f.spin += THREE.MathUtils.clamp(want - f.spin, -k.turnAccel * dt, k.turnAccel * dt);
    r.y += f.spin * dt;
    const ease = 1 - Math.exp(-3 * dt);
    r.x += (pitch - r.x) * ease;
    r.z += ((flying ? THREE.MathUtils.clamp(f.spin * 0.35, -0.7, 0.7) : 0) - r.z) * ease;
  }

  private move(f: Flyer, dt: number): void {
    const pos = f.root.position;
    for (const o of this.flyers) { // "Avoidance Distance (lu)" (0x100ee2d0)
      if (o === f || o.dead || !o.root.visible) continue;
      this._try.subVectors(pos, o.root.position);
      const far = this._try.length();
      if (far > 0.01 && far < f.kind.avoid) f.velocity.addScaledVector(this._try, (f.kind.strafeAccel * dt * (1 - far / f.kind.avoid)) / far);
    }
    const speed = f.velocity.length();
    if (speed < 0.02) return;
    this._dir.copy(f.velocity).divideScalar(speed);
    this._hit.hit = false;
    this.collision.raycast(pos, this._dir, speed * 0.45 + f.radius, this._hit);
    if (this._hit.hit) {
      // It turns along the wall in time; what is left at the wall itself ends there.
      const into = Math.max(0, -f.velocity.dot(this._hit.normal));
      f.velocity.addScaledVector(this._hit.normal, into * (this._hit.distance < f.radius * 0.6 + speed * dt ? 1 : Math.min(1, dt * 7)) + dt * 4);
      this.blocked(f);
    }
    pos.addScaledVector(f.velocity, dt);
    this.keepOut(f, dt);
  }

  /** The place it wants lies behind something: another one. */
  private blocked(f: Flyer): void {
    if (f.mind === 'dodge' || f.mind === 'ram') f.goal.copy(f.root.position).addScaledVector(f.velocity, 0.3);
  }

  /** Body and wings stay out of the rock: one feeler from the middle let them sink in to the spine (owner, 25 Dec 2026). */
  private keepOut(f: Flyer, dt: number): void {
    const pos = f.root.position;
    // One that waited on the ground or by a wall spreads out as it gets away.
    if (f.room < f.wide && pos.distanceToSquared(f.home) > 9) f.room = Math.min(f.wide, f.room + dt);
    this._was.copy(pos);
    pos.y -= f.room;
    this.collision.resolveCapsule(pos, f.velocity, f.room, f.room * 2, 0, false, this._solve);
    pos.y += f.room;
    // Pushed out over a few pictures, not in one jump.
    const pushed = pos.distanceTo(this._was), most = 6 * dt;
    if (pushed > most) pos.lerpVectors(this._was, pos, most / pushed);
    if (this._solve.hitWall) this.blocked(f);
  }

  /** Its size, or what fits where it waits: some rest close to a wall. */
  private roomAt(at: THREE.Vector3, size: number): number {
    let room = size;
    for (let i = 0; i < 26; i += 1) {
      const k = i < 13 ? i : i + 1; // all 26 ways around, without the middle one
      this._dir.set((k % 3) - 1, (Math.floor(k / 3) % 3) - 1, Math.floor(k / 9) - 1).normalize();
      this.collision.raycast(at, this._dir, size, this._hit);
      if (this._hit.hit) room = Math.min(room, this._hit.distance);
    }
    return Math.max(0.8, room);
  }

  /** It falls with its clip, crashes on the ground and stays there (0x100ec870, states 10 and 11). */
  private die(f: Flyer, dt: number): void {
    const pos = f.root.position, r = f.root.rotation;
    f.busy += dt;
    if (f.mind === 'lie') return;
    f.anim.update(dt);
    if (f.mind === 'fall') {
      f.velocity.y -= 11.7188 * dt;
      f.velocity.x *= Math.exp(-0.5 * dt);
      f.velocity.z *= Math.exp(-0.5 * dt);
      this._hit.hit = false;
      this.collision.raycast(pos, this._ray.set(0, -1, 0), f.radius + Math.max(0, -f.velocity.y) * dt + 0.1, this._hit);
      if (this._hit.hit) {
        f.mind = 'crash';
        f.velocity.set(0, 0, 0);
        this.sound(f, 'Hit Ground Sound');
        f.left = f.anim.play('crash', 0.15, true) ? f.anim.duration('crash') + 0.4 : 0;
        f.goal.copy(this._hit.point);
      } else if (f.busy > 12) {
        f.root.visible = false; // over nothing
        f.mind = 'lie';
      }
      pos.addScaledVector(f.velocity, dt);
      return;
    }
    // Down onto the ground with whatever part of it is lowest.
    f.left -= dt;
    const ease = 1 - Math.exp(-6 * dt);
    r.x -= r.x * ease;
    r.z -= r.z * ease;
    f.root.updateMatrixWorld(true);
    let low = Infinity;
    f.root.traverse((o) => { if ((o as THREE.Bone).isBone) low = Math.min(low, o.matrixWorld.elements[13]); });
    if (low < Infinity) pos.y += (f.goal.y + 0.12 - low) * ease;
    if (f.left <= -0.6) f.mind = 'lie';
  }

  forEachTarget(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void {
    this.boss?.forEachTarget(visit);
    for (const f of this.flyers) {
      if (!f.dead && f.root.visible) {
        visit(f.root.position, f.velocity);
      }
    }
  }

  touches(point: THREE.Vector3): boolean {
    return this.boss?.at(point, 0.3) != null || this.flyers.some((f) => !f.dead && f.root.visible && f.root.position.distanceToSquared(point) < f.radius * f.radius);
  }

  damageAround(point: THREE.Vector3, radius: number, damage: number): void {
    this.boss?.damageAround(point, radius, damage);
    for (const f of this.flyers) {
      if (f.dead || !f.root.visible || f.root.position.distanceTo(point) > radius + f.radius) {
        continue;
      }
      this.hurt(f, damage, 'player');
    }
  }

  /** Rynn's blade: the same reach, height and arc as against enemies on the ground. Counts each only once per swing. */
  strike(at: THREE.Vector3, forward: THREE.Vector3, range: number, cosArc: number, minY: number, maxY: number, damage: number, struck: Set<string>): number {
    let hits = 0;
    for (const f of this.flyers) {
      if (f.dead || !f.root.visible || struck.has(f.id)) continue;
      const p = f.root.position;
      if (p.y + f.radius < minY || p.y - f.radius > maxY) continue;
      const dx = p.x - at.x;
      const dz = p.z - at.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + f.radius || (dist > 0.35 && (dx * forward.x + dz * forward.z) / dist < cosArc)) continue;
      struck.add(f.id);
      this.hurt(f, damage, 'player');
      hits += 1;
    }
    return hits;
  }

  /** 0x100eea10. */
  private hurt(f: Flyer, damage: number, killerId: string): void {
    if (f.dead) return;
    f.hp -= damage;
    if (f.hp > 0) {
      f.hunting = true; // it knows now where she is
      this.sound(f, 'Got Hit Sounds');
      if (damage > 3 && f.mind !== 'hit' && Math.random() * 100 < f.kind.flinch && f.anim.play('hit', 0.1, true)) {
        f.mind = 'hit';
        f.left = f.anim.duration('hit');
      }
      return;
    }
    f.dead = true;
    f.busy = 0;
    f.mind = 'fall';
    f.anim.play('fall', 0.2);
    this.sound(f, 'Death Sound list');
    this.eventBus.emit('enemy:killed', { entityId: f.id, enemyType: 'enemy_dragon', killerId });
  }

  clear(): void {
    this.boss?.clear();
    for (const f of this.flyers) {
      f.anim.dispose();
    }
    this.flyers.length = 0;
    this.gone.clear();
    this.wakes.clear();
  }
}

/** The way points of a placed creature's params ({ waypoints, loopTo }). */
function path(v: unknown): Path | null {
  const p = v as { waypoints?: unknown; loopTo?: unknown } | null | undefined;
  if (!p || !Array.isArray(p.waypoints) || p.waypoints.length === 0) return null;
  return { points: (p.waypoints as [number, number, number][]).map((w) => new THREE.Vector3(...w)), loopTo: typeof p.loopTo === 'number' ? p.loopTo : null };
}
