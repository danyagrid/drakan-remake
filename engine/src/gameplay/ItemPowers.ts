import * as THREE from 'three';
import type { AnimationSystem } from '../render/AnimationSystem';
import type { OnFootMode } from '../modes/onfoot/OnFootMode';
import type { InputManager } from '../core/InputManager';
import { RYNNS_OWN, type EffectSystem } from '../world/EffectSystem';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { CombatSystem } from './CombatSystem';
import type { EnemyManager } from './EnemyAI';
import type { EnemyDragons } from './EnemyDragons';
import type { InteractableSystem } from './InteractableSystem';
import type { Inventory } from './Inventory';
import type { Turrets } from './Turrets';

type Fields = Record<string, unknown>;
type Classes = Record<string, { name?: string; kind?: string; rfl?: number; fields?: Fields }>;

const LU = 4;
const WU = LU / 2048;
const BURN = 0x05;
const FREEZE = 0x20;
const GAS = 0x45;
const BOW = 0x4f;
const FIRE_RING = 0x5a;
const LIGHTNING_POWER = 0x60;
const ICE_SHIELD = 0x77;
/** The power leaves her at this share of the pose (0x100b5250, 0x1005d990, tested in 0x10069500): a crystal's, a blade's fire ring, a blade's others. */
const CRYSTAL_LEAVES_AT = 0.8, RING_LEAVES_AT = 0.3, BLADE_LEAVES_AT = 0.5;
/** The hand is back at the bow with the next arrow at this share of the archer clip (measured from her hands). */
const NEXT_ARROW_SHARE = 0.5;
const NO_ARROWS_EVERY_S = 2;
const TAKE_REACH = 0.7, TAKE_HEIGHT = 2; // m: what counts as touching a shot arrow (inferred)

export interface PowerHooks {
  play(file: string): void;
  loop(file: string): () => void;
  toast(text: string): void;
  model(classId: string): Promise<THREE.Object3D | null>;
  burn(enemyId: string, seconds: number, perSecond: number, sound: string | null): void;
  camera(): THREE.Camera;
}

/**
 * Bows and arrows (classes 0x4F, 0x27, 0x5F), the elemental crystals (0x5B) with their powers (0x5A fire ring, 0x77 ice
 * shield, 0x60 lightning), the magic potions (0x59) and what the magic blades do (Damage Effect, Secondary Attack Object).
 * Rules from dragon.rfl, numbers from the class fields; see pipeline/ORIGINAL_ENGINE_NOTES.md "Bows, crystals, potions".
 */
export class ItemPowers {
  private classes: Classes = {};
  private readonly models = new Map<string, THREE.Object3D | null>();
  private noArrows: string | null = null;
  private reload = 0;
  private reloadAll = 1;
  private complained = 0;
  private cast: { left: number; effect: string } | null = null;
  private invisible = 0;
  private invisibleOff: string | null = null;
  private invulnerable = 0;
  private invulnerableOff: string | null = null;
  private shield: { left: number; cls: string; owed: number } | null = null;
  private charge: { cls: string; share: number; age: number; stop: (() => void) | null } | null = null;
  private look = '';
  private time = 0;
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Vector3();
  private readonly _d = new THREE.Vector3();
  private readonly _hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly ice = new THREE.Color('#bfe6ff');

  constructor(
    private readonly input: InputManager,
    private readonly onFoot: OnFootMode,
    private readonly inventory: Inventory,
    private readonly combat: CombatSystem,
    private readonly enemies: EnemyManager,
    private readonly flyers: EnemyDragons,
    private readonly turrets: Turrets,
    private readonly things: InteractableSystem,
    private readonly effects: EffectSystem,
    private readonly collision: CollisionWorld,
    private readonly animation: AnimationSystem,
    private readonly hooks: PowerHooks,
  ) {
    combat.shootBow = () => this.shoot();
    combat.bowView = () => this.num(this.fields(this.inventory.getEquippedWeapon().id), 'Zoomed FOV', 40);
    combat.bladeHit = (id) => {
      const effect = this.ref(this.fields(this.inventory.getEquippedWeapon().id)['Damage Effect']);
      if (effect) this.afflict(id, effect);
    };
    onFoot.setBowTest((id) => inventory.isBow(id));
  }

  setClasses(classes: Classes): void {
    this.classes = classes;
    const bows = new Map<string, number>();
    for (const [id, c] of Object.entries(classes)) if (c.rfl === BOW) bows.set(id, this.num(c.fields ?? {}, 'Initial Durability Points'));
    this.inventory.setBows(bows);
    this.noArrows = this.sound(this.fields('rynn')['No Arrows Sound']);
  }

  // --- reading the classes ---

  /**
   * Lightning of Rynn's or Arokh's looks for its targets itself: at most "Max Attractors" within its length and in front of
   * it: the tangent of half the cone is its "Seek Factor", and within 8 m it is up to five times as wide (0x100c55e0). They are hurt at once.
   */
  strike(from: THREE.Vector3, dir: THREE.Vector3, cls: string): THREE.Vector3[] {
    const f = this.fields(cls);
    const reach = this.num(f, 'Max Length (lu)', 10) * LU;
    const cos = Math.cos(Math.atan(this.num(f, 'Seek Factor (0-1)')));
    const near: Array<{ id: string; d: number; p: THREE.Vector3 }> = [];
    const consider = (id: string, p: THREE.Vector3): void => {
      const d = p.distanceTo(from);
      if (d > reach || d < 0.01) return;
      this._d.copy(p).sub(from).divideScalar(d);
      const wider = d < 2 * LU ? 1 + 4 * (1 - (d / (2 * LU)) ** 2) : 1;
      if (this._d.dot(dir) * wider < cos) return;
      this._hit.hit = false;
      this.collision.raycast(from, this._d, Math.max(0, d - 0.8), this._hit);
      if (!this._hit.hit) near.push({ id, d, p: p.clone() });
    };
    for (const e of this.enemies.getEnemies()) {
      if (e.state !== 'dead') consider(e.id, this._q.copy(e.position).setY(e.position.y + e.hitHeight * 0.6).clone());
    }
    this.turrets.forEach((id, p) => consider(`turret:${id}`, p));
    this.flyers.forEachTarget((p) => consider(this.targetAt(p) ?? 'flyer:', p));
    near.sort((x, y) => x.d - y.d);
    const hit = near.slice(0, Math.max(1, this.num(f, 'Max Attractors', 1)));
    for (const t of hit) {
      if (t.id === 'flyer:') this.flyers.damageAround(t.p, 1, this.num(f, 'Damage'));
      else this.hurtTarget(t.id, this.num(f, 'Damage'), cls, t.p.clone().sub(from).normalize());
    }
    return hit.map((t) => t.p);
  }

  private fields(cls: string | null): Fields {
    return (cls && this.classes[cls]?.fields) || {};
  }

  private num(f: Fields, key: string, d = 0): number {
    const v = f[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : d;
  }

  private ref(v: unknown): string | null {
    const one = Array.isArray(v) ? v[0] : v;
    const c = (one as { class?: unknown } | null)?.class;
    return typeof c === 'string' ? c : null;
  }

  private sound(v: unknown): string | null {
    const one = Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v;
    const s = (one as { sound?: unknown } | null)?.sound;
    return typeof s === 'string' ? s : null;
  }

  // --- what a shot can meet ---

  targetAt(p: THREE.Vector3): string | null {
    for (const e of this.enemies.getEnemies()) {
      if (e.state === 'dead') continue;
      if (Math.hypot(e.position.x - p.x, e.position.z - p.z) < e.hitRadius + 0.05 && p.y > e.position.y && p.y < e.position.y + e.hitHeight) return e.id;
    }
    const neck = this.flyers.boss?.at(p);
    if (neck) return `boss:${neck.head ? 'head' : 'neck'}:${neck.id}`;
    if (this.flyers.touches(p)) return 'flyer:';
    const t = this.turrets.at(p);
    if (t) return `turret:${t}`;
    for (const b of this.things.getDestructibles()) {
      if (b.alive && Math.hypot(b.position.x - p.x, b.position.z - p.z) < b.hitRadius && p.y > b.position.y && p.y < b.position.y + b.height) return `thing:${b.id}`;
    }
    return null;
  }

  targetPlace(id: string, out: THREE.Vector3): boolean {
    if (id === 'flyer:') {
      let near = Infinity;
      const from = out.clone();
      this.flyers.forEachTarget((p) => {
        const d = p.distanceTo(from);
        if (d < near) {
          near = d;
          out.copy(p);
        }
      });
      return near < Infinity;
    }
    if (id.startsWith('boss:')) return this.flyers.boss?.headPlace(id.slice(10), out) ?? false;
    if (id.startsWith('turret:')) {
      let found = false;
      this.turrets.forEach((t, p) => {
        if (`turret:${t}` === id) {
          out.copy(p);
          found = true;
        }
      });
      return found;
    }
    const e = this.enemies.getEnemies().find((x) => x.id === id && x.state !== 'dead');
    if (!e) return false;
    out.copy(e.position).setY(e.position.y + e.hitHeight * 0.6);
    return true;
  }

  /** The creature that the shot of `by` meets. */
  meets(p: THREE.Vector3, by: string): string | null {
    for (const e of this.enemies.getEnemies()) {
      if (e.state === 'dead' || e.id === by || !e.root.visible) continue;
      if (Math.hypot(e.position.x - p.x, e.position.z - p.z) < e.hitRadius + 0.05 && p.y > e.position.y && p.y < e.position.y + e.hitHeight) return e.id;
    }
    const flyer = this.flyers.at(p, by);
    return flyer && `flyer:${flyer}`;
  }

  hurtTarget(id: string, amount: number, cls: string, dir: THREE.Vector3, by = 'player'): void {
    if (id === 'flyer:') this.flyers.damageAround(this.lastPoint(id), 1, amount);
    else if (id.startsWith('flyer:')) this.flyers.hurtOne(id.slice(6), amount, by);
    else if (id.startsWith('boss:')) this.flyers.boss?.hurt(id.slice(10), amount, id.startsWith('boss:head'));
    else if (id.startsWith('turret:')) this.turrets.hurt(id.slice(7), amount);
    else if (id.startsWith('thing:')) this.things.damageDestructible(id.slice(6), amount);
    else {
      this.enemies.applyDamage(id, amount, by, dir.x, dir.z, false, !!this.fields(cls)['Armor Piercing']);
      const effect = this.ref(this.fields(cls)['Damage Effect']);
      if (effect) this.afflict(id, effect);
    }
  }

  private lastPoint(id: string): THREE.Vector3 {
    this._q.copy(this._p);
    this.targetPlace(id, this._q);
    return this._q;
  }

  /** A blast or ring of Rynn's: every enemy between two distances, each once. */
  hurtBetween(at: THREE.Vector3, from: number, to: number, height: number, amount: number, cls: string, already: Set<string>, by = 'player'): void {
    const effect = this.ref(this.fields(cls)['Damage Effect']);
    for (const e of this.enemies.getEnemies()) {
      if (e.state === 'dead' || already.has(e.id)) continue;
      const d = Math.hypot(e.position.x - at.x, e.position.z - at.z);
      if (d + e.hitRadius < from || d - e.hitRadius > to || at.y > e.position.y + e.hitHeight + height || at.y < e.position.y - height) continue;
      already.add(e.id);
      this.enemies.applyDamage(e.id, amount, by, e.position.x - at.x, e.position.z - at.z, false, !!this.fields(cls)['Armor Piercing']);
      if (effect) this.afflict(e.id, effect);
    }
    for (const b of this.things.getDestructibles()) {
      const d = b.position.distanceTo(at);
      if (!b.alive || already.has(b.id) || d + b.hitRadius < from || d - b.hitRadius > to) continue;
      already.add(b.id);
      this.things.damageDestructible(b.id, amount);
    }
    if (from <= 0) {
      this.flyers.damageAround(at, to, amount, by);
      this.turrets.damageAround(at, to, amount);
    }
  }

  /**
   * An explosion (0x1008ee80): its damage falls evenly from the middle to nothing at `radius`, measured to the surface of the ball round a body.
   * The one that fired it gets a quarter, or nothing with `spares`, and never its fire or ice.
   */
  blast(at: THREE.Vector3, radius: number, amount: number, cls: string, by: string, spares: boolean): void {
    const f = this.fields(cls);
    const effect = this.ref(f['Damage Effect']);
    const share = (off: number, id: string): number => Math.trunc(amount * (id !== by ? 1 : spares ? 0 : 0.25) * (1 - Math.max(0, off) / radius));
    for (const e of this.enemies.getEnemies()) {
      if (e.state === 'dead') continue;
      const half = e.hitHeight / 2;
      const hit = share(Math.hypot(e.position.x - at.x, e.position.y + half - at.y, e.position.z - at.z) - Math.max(half, e.hitRadius), e.id);
      if (hit <= 0) continue;
      this.enemies.applyDamage(e.id, hit, by, e.position.x - at.x, e.position.z - at.z, false, !!f['Armor Piercing']);
      if (effect && e.id !== by) this.afflict(e.id, effect);
    }
    for (const b of this.things.getDestructibles()) {
      const hit = b.alive ? share(b.position.distanceTo(at) - b.hitRadius, b.id) : 0;
      if (hit <= 0) continue;
      this.things.damageDestructible(b.id, hit);
      if (effect && this.classes[effect]?.rfl === BURN) this.afflict(b.id, effect);
    }
    this.flyers.damageAround(at, radius, amount, by, share);
    this.turrets.damageAround(at, radius, amount, share);
  }

  /** The original's damage effects: Burn (0x05), Freeze (0x20), gas (0x45). */
  afflict(id: string, effect: string): void {
    const f = this.fields(effect);
    switch (this.classes[effect]?.rfl) {
      case BURN:
        this.hooks.burn(id, this.num(f, 'Maximum Burning Time', 3), this.num(f, 'Damage / sec', 5), this.sound(f['Burning Sound']));
        break;
      case GAS:
        this.hooks.burn(id, this.num(f, 'Effect Life Time', 2.5), this.num(f, 'Damage / sec', 5), null);
        break;
      case FREEZE: {
        if (this.enemies.isFrozen(id)) break;
        this.enemies.freeze(id, this.num(f, 'Freezing Time', 1), this.num(f, 'Time Frozen', 3), this.num(f, 'Thawing Time', 1), effect);
        const s = this.sound(f['Freezing Sound']);
        if (s) this.hooks.play(s);
        break;
      }
      default:
        break;
    }
  }

  // --- the bow ---

  /**
   * "Archer Medium" begins at full draw: the arrow goes at once, then she takes the next one from her back and draws. The
   * clip runs at the bow's Rate of Fire, so that is also the reload (1.93 s / 1.75 = 1.1 s for the Long Bow).
   */
  private shoot(): void {
    if (this.reload > 0 || !this.onFoot.readyToShoot() || this.cast) return;
    const bowId = this.inventory.getEquippedWeapon().id;
    const bow = this.fields(bowId);
    const charges = this.num(bow, 'Number of Energy Charges');
    const pack = charges > 0 ? this.ref(bow['Ammo Object']) : this.inventory.getSelected(true)?.id ?? null;
    const arrow = this.ref(this.fields(pack)['My Ammo Object']);
    if (!arrow || (charges > 0 && this.inventory.getChargesUsed(bowId) >= charges)) {
      if (this.time - this.complained > NO_ARROWS_EVERY_S && this.noArrows) {
        this.complained = this.time;
        this.hooks.play(this.noArrows);
      }
      return;
    }
    this.onFoot.faceCameraForward();
    const from = this.onFoot.getBowPosition(new THREE.Vector3());
    const range = this.num(bow, 'Maximum Range (wu)', 16000) * WU;
    const aim = this.aim(from, range, this.num(bow, 'Cone of AutoAim (degrees)', 25));
    this.effects.shoot(arrow, from, aim.dir, true, aim.target);
    if (charges > 0) this.inventory.useCharge(bowId);
    else if (pack) this.inventory.takeItem(pack);
    this.reloadAll = this.reload = (this.animation.getClipDuration('player', 'bow') ?? 1.93) / Math.max(0.2, this.num(bow, 'Rate of Fire (1.0 = normal)', 1));
    this.animation.playUpperBody('player', 'bow', this.reload);
    this.onFoot.holdArrow(null);
    this.inventory.wearEquipped(1);
  }

  /** Along the camera; an enemy inside the bow's auto-aim cone is aimed at instead. */
  private aim(from: THREE.Vector3, range: number, coneDeg: number): { dir: THREE.Vector3; target: string | null } {
    const eye = this.hooks.camera();
    const sight = eye.getWorldDirection(new THREE.Vector3());
    const origin = eye.getWorldPosition(new THREE.Vector3());
    let best = Math.cos(THREE.MathUtils.degToRad(coneDeg / 2));
    let target: string | null = null;
    const goal = new THREE.Vector3();
    const consider = (id: string, p: THREE.Vector3): void => {
      const dist = p.distanceTo(from);
      if (dist > range) return;
      const match = this._d.copy(p).sub(origin).normalize().dot(sight);
      if (match <= best) return;
      this._hit.hit = false;
      this.collision.raycast(from, this._d.copy(p).sub(from).normalize(), Math.max(0, dist - 0.8), this._hit);
      if (this._hit.hit) return;
      best = match;
      target = id;
      goal.copy(p);
    };
    for (const e of this.enemies.getEnemies()) {
      if (e.state !== 'dead') consider(e.id, this._q.copy(e.position).setY(e.position.y + e.hitHeight * 0.6).clone());
    }
    this.flyers.forEachTarget((p) => consider('flyer:', p.clone()));
    this.turrets.forEach((id, p, radius) => consider(`turret:${id}`, p.clone().addScaledVector(this._q.copy(from).sub(p).normalize(), radius * 0.8)));
    if (!target) {
      this._hit.hit = false;
      const skip = from.distanceTo(origin);
      this.collision.raycast(origin.clone().addScaledVector(sight, skip), sight, range, this._hit);
      goal.copy(origin).addScaledVector(sight, skip + (this._hit.hit ? Math.max(2, this._hit.distance) : range));
    }
    return { dir: goal.sub(from).normalize(), target };
  }

  /** She walks into an arrow she shot: it goes back into its quiver, or breaks ("Breakage Percent when picking up", 0x100b2030). */
  private takeBack(): void {
    const feet = this._p;
    this.onFoot.getFeetPosition(feet);
    const taken = this.effects.takeStuck(feet, TAKE_REACH, TAKE_HEIGHT);
    if (!taken) return;
    const cls = taken.cls;
    const f = this.fields(cls);
    const pack = Object.keys(this.classes).find((id) => this.classes[id].kind === 'arrows' && this.ref(this.fields(id)['My Ammo Object']) === cls);
    if (!pack || Math.random() * 100 < this.num(f, 'Breakage Percent when picking up (0.0 - 100.0)')) {
      const snap = this.sound(f['Break Sound']);
      if (snap) this.hooks.play(snap);
      const piece = this.ref(f['Broken Piece']);
      if (piece) this.effects.shatter(taken.root, piece, 0.25, 0.5); // 0x100b2030
      return;
    }
    this.inventory.addItem(pack, 'arrows', this.classes[pack].name ?? pack, 1);
    const up = this.sound(this.fields(pack)['Picked Up Sound']);
    if (up) this.hooks.play(up);
  }

  private updateArrow(dt: number): void {
    if (this.reload > 0) this.reload = Math.max(0, this.reload - dt);
    const weapon = this.inventory.getEquippedWeapon().id;
    const bow = this.fields(weapon);
    let show: string | null = null;
    if (this.inventory.isBow(weapon) && this.onFoot.readyToShoot() && 1 - this.reload / this.reloadAll > NEXT_ARROW_SHARE && this.reload > 0) {
      const charges = this.num(bow, 'Number of Energy Charges');
      show = this.ref(this.fields(charges > 0 ? this.ref(bow['Ammo Object']) : this.inventory.getSelected(true)?.id ?? null)['My Ammo Object']);
    }
    if (!show) {
      this.onFoot.holdArrow(null);
      return;
    }
    if (!this.models.has(show)) {
      const id = show;
      this.models.set(id, null);
      void this.hooks.model(id).then((m) => this.models.set(id, m));
    }
    this.onFoot.holdArrow(this.models.get(show) ?? null);
  }

  // --- crystals, potions, magic blades ---

  selectNext(arrows: boolean): void {
    const s = this.inventory.selectNext(arrows);
    this.hooks.toast(s ? `${s.label} (${s.count})` : arrows ? 'No arrows' : 'No crystals or magic potions');
  }

  /** Uses the chosen crystal or potion. A lightning crystal gathers its charge while the key is held. */
  useSelected(): void {
    const item = this.inventory.getSelected(false);
    if (!item || this.cast || this.charge || this.combat.isDead() || this.onFoot.isSwimming()) return;
    const f = this.fields(item.id);
    if (item.kind === 'crystal') {
      const effect = this.ref(f.Effect);
      if (!effect || this.onFoot.isHandBusy()) return;
      const s = this.sound(f['Activate Sound']);
      if (s) this.hooks.play(s);
      this.startCast(effect, 'cast');
    } else {
      const s = this.sound(f['Activate Sound']);
      if (s) this.hooks.play(s);
      const seconds = this.num(f, 'Duration (sec)', 30);
      const off = this.sound(f['Deactivate Sound']);
      if (this.num(f, 'FX Type') === 1) {
        this.invulnerable = seconds;
        this.invulnerableOff = off;
      } else {
        this.invisible = seconds;
        this.invisibleOff = off;
      }
    }
    this.inventory.takeItem(item.id);
  }

  /** Flame Sword, Ice Sword, Lightning Axe: the class's Secondary Attack Object, "# of Secondary Charges" times. */
  /** Her blade has a power with charges left. */
  hasBladePower(): boolean {
    const id = this.inventory.getEquippedWeapon().id;
    const f = this.fields(id);
    return !!this.ref(f['Secondary Attack Object']) && this.inventory.getChargesUsed(id) < this.num(f, '# of Secondary Charges');
  }

  useBladePower(): void {
    const id = this.inventory.getEquippedWeapon().id;
    const f = this.fields(id);
    const effect = this.ref(f['Secondary Attack Object']);
    const charges = this.num(f, '# of Secondary Charges');
    if (!effect || this.cast || this.charge || this.combat.isDead() || this.onFoot.isSwimming() || this.onFoot.isHandBusy()) return;
    if (this.inventory.getChargesUsed(id) >= charges) return;
    this.inventory.useCharge(id);
    this.startCast(effect, 'sa_cast');
  }

  private startCast(effect: string, clip: string): void {
    this.effects.prepare(effect);
    const seconds = this.animation.getClipDuration('player', clip) ?? 1.9;
    this.animation.playUpperBody('player', clip, seconds);
    this.cast = { left: seconds * (clip === 'cast' ? CRYSTAL_LEAVES_AT : this.classes[effect]?.rfl === FIRE_RING ? RING_LEAVES_AT : BLADE_LEAVES_AT), effect };
    for (const key of ['Ground Lightning Object', 'Special Effect (lensflare)', 'Discharge Effect']) {
      const next = this.ref(this.fields(effect)[key]);
      if (next) this.effects.prepare(next);
    }
  }

  private release(effect: string): void {
    const f = this.fields(effect);
    this.onFoot.getFeetPosition(this._p);
    switch (this.classes[effect]?.rfl) {
      case FIRE_RING:
        this.effects.spawn(effect, this._p.clone(), new THREE.Vector3(), new THREE.Quaternion(), RYNNS_OWN);
        break;
      case ICE_SHIELD:
        this.shield = { left: this.num(f, 'Effect Timer', 15), cls: effect, owed: 0 };
        break;
      case LIGHTNING_POWER: {
        const s = this.sound(f['Loop Sound']);
        this.charge = { cls: effect, share: 0, age: 0, stop: s ? this.hooks.loop(s) : null };
        break;
      }
      default:
        break;
    }
  }

  private updateCharge(dt: number): void {
    const c = this.charge;
    if (!c) return;
    const f = this.fields(c.cls);
    c.age += dt;
    c.share = Math.min(1, c.share + dt / Math.max(0.1, this.num(f, 'Charge Time (s)', 3)));
    const held = this.input.isKeyDown('KeyF') || this.input.isKeyDown('KeyG');
    const bolt = this.ref(f['Ground Lightning Object']);
    this.onFoot.getFeetPosition(this._p);
    if (bolt && Math.random() < dt * 12) {
      // While it gathers, small bolts run from her hands to the ground around her.
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + c.share * 1.4;
      this.effects.bolt(bolt, this.onFoot.getBowPosition(new THREE.Vector3()), new THREE.Vector3(this._p.x + Math.cos(a) * r, this._p.y + 0.05, this._p.z + Math.sin(a) * r));
    }
    if (held && c.age < this.num(f, 'Self Destruct Time (s)', 10)) return;
    this.charge = null;
    c.stop?.();
    const s = this.sound(f['Discharge Sound']);
    if (s) this.hooks.play(s);
    const from = this.onFoot.getBowPosition(new THREE.Vector3());
    const flash = this.ref(f['Discharge Effect']);
    if (flash) this.effects.spawn(flash, from, new THREE.Vector3(), new THREE.Quaternion(), RYNNS_OWN);
    if (!bolt) return;
    const b = this.fields(bolt);
    const reach = this.num(b, 'Max Length (lu)', 10) * LU;
    const damage = Math.round(this.num(f, 'Max Damage (hp)', 100) * c.share);
    const near: Array<{ id: string; d: number; p: THREE.Vector3 }> = [];
    const consider = (id: string, p: THREE.Vector3): void => {
      const d = p.distanceTo(from);
      if (d > reach) return;
      this._hit.hit = false;
      this.collision.raycast(from, this._d.copy(p).sub(from).normalize(), Math.max(0, d - 0.6), this._hit);
      if (!this._hit.hit) near.push({ id, d, p: p.clone() });
    };
    for (const e of this.enemies.getEnemies()) {
      if (e.state !== 'dead') consider(e.id, this._q.copy(e.position).setY(e.position.y + e.hitHeight * 0.6).clone());
    }
    this.turrets.forEach((id, p) => consider(`turret:${id}`, p));
    near.sort((x, y) => x.d - y.d);
    for (const t of near.slice(0, Math.max(1, this.num(b, 'Max Attractors', 4)))) {
      for (let i = 0; i < 3; i += 1) this.effects.bolt(bolt, from, t.p);
      this.hurtTarget(t.id, Math.max(1, damage), c.cls, t.p.sub(from).normalize());
    }
  }

  private updateShield(dt: number): void {
    const s = this.shield;
    if (!s) return;
    const f = this.fields(s.cls);
    s.left -= dt;
    if (s.left <= 0) {
      this.shield = null;
      return;
    }
    const radius = this.num(f, 'Sphere Radius', 500) * WU;
    const size = this.num(f, 'Particle Size', 8) * WU * 2;
    this.onFoot.getFeetPosition(this._p);
    this._p.y += 0.9;
    // "Number of Ice Particles" round her; each lives a quarter of a second here.
    s.owed += this.num(f, 'Number of Ice Particles', 400) * 0.5 * dt * 4;
    for (; s.owed >= 1; s.owed -= 1) {
      const y = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y) * radius;
      this.effects.spark(this._p.x + Math.cos(a) * r, this._p.y + y * radius, this._p.z + Math.sin(a) * r, size, 0.25, this.ice);
    }
    const effect = this.ref(f['Damage Effect']);
    for (const e of this.enemies.getEnemies()) {
      if (e.state === 'dead' || Math.abs(e.position.y - this._p.y + 0.9) > 2) continue;
      if (Math.hypot(e.position.x - this._p.x, e.position.z - this._p.z) > radius + e.hitRadius) continue;
      const owed = (this.shieldHurt.get(e.id) ?? 0) + this.num(f, 'Damage per second', 5) * dt;
      this.shieldHurt.set(e.id, owed % 1);
      if (owed >= 1) this.enemies.applyDamage(e.id, Math.floor(owed), 'player', 0, 0);
      if (effect) this.afflict(e.id, effect);
    }
  }
  private readonly shieldHurt = new Map<string, number>();

  // --- each step ---

  isInvisible(): boolean {
    return this.invisible > 0;
  }

  fixedUpdate(dt: number, onFoot: boolean): void {
    this.time += dt;
    if (this.invisible > 0) {
      this.invisible = Math.max(0, this.invisible - dt);
      if (this.invisible === 0 && this.invisibleOff) this.hooks.play(this.invisibleOff);
    }
    if (this.invulnerable > 0) {
      this.invulnerable = Math.max(0, this.invulnerable - dt);
      if (this.invulnerable === 0 && this.invulnerableOff) this.hooks.play(this.invulnerableOff);
    }
    this.combat.shielded = this.invulnerable > 0;
    this.updateLook();
    if (this.combat.isDead()) {
      this.stopAll();
      return;
    }
    if (!onFoot) return;
    this.updateArrow(dt);
    this.takeBack();
    if (this.cast) {
      this.cast.left -= dt;
      if (this.cast.left <= 0) {
        const effect = this.cast.effect;
        this.cast = null;
        this.release(effect);
      }
    }
    this.updateCharge(dt);
    this.updateShield(dt);
  }

  /** Invisible: she is seen through. Invulnerable: a chrome shine (the original lays its chrome picture over her). */
  private updateLook(): void {
    const look = `${this.invisible > 0 ? 'i' : ''}${this.invulnerable > 0 ? 'c' : ''}`;
    if (look === this.look) return;
    this.look = look;
    this.onFoot.forEachMaterial((m) => {
      const keep = (m.userData.beforePower ??= { transparent: m.transparent, opacity: m.opacity, emissive: (m as THREE.MeshStandardMaterial).emissive?.getHex() ?? null }) as {
        transparent: boolean; opacity: number; emissive: number | null;
      };
      m.transparent = this.invisible > 0 || keep.transparent;
      m.opacity = this.invisible > 0 ? 0.25 : keep.opacity;
      const e = (m as THREE.MeshStandardMaterial).emissive;
      if (e && keep.emissive !== null) e.setHex(this.invulnerable > 0 ? 0x6f7a88 : keep.emissive);
      m.needsUpdate = true;
    });
  }

  /** Her armour changed: the new body gets the potion's look too. */
  bodyChanged(): void {
    this.look = '';
  }

  private stopAll(): void {
    this.charge?.stop?.();
    this.charge = null;
    this.cast = null;
    this.shield = null;
    this.reload = 0;
  }

  /** A new game or a new level: nothing keeps running, the potions only over a level change. */
  reset(keepPotions: boolean): void {
    this.stopAll();
    this.shieldHurt.clear();
    if (!keepPotions) this.invisible = this.invulnerable = 0;
  }

  getState(): Record<string, number> {
    return { invisible: this.invisible, invulnerable: this.invulnerable, shield: this.shield?.left ?? 0 };
  }

  applyState(state: Record<string, number> | undefined): void {
    this.stopAll();
    this.invisible = state?.invisible ?? 0;
    this.invulnerable = state?.invulnerable ?? 0;
    this.invisibleOff = this.sound(this.fields('invisibility_potion')['Deactivate Sound']);
    this.invulnerableOff = this.sound(this.fields('invulnerability_potion_chrome')['Deactivate Sound']);
    if ((state?.shield ?? 0) > 0) this.shield = { left: state!.shield, cls: 'ice_shield_fx', owed: 0 };
  }
}
