import * as THREE from 'three';
import type { Throwing } from './Throwing';
import type { AnimationSystem } from '../render/AnimationSystem';
import type { EffectSystem } from '../world/EffectSystem';
import type { CollisionWorld } from '../world/CollisionWorld';

type Fields = Record<string, unknown>;
type Classes = Record<string, { rfl?: number; fields?: Fields }>;

const LU = 4;
const WU = LU / 2048;
const GOBLIN = 0x58;
const KNIGHT = 0x44;
const MAGE = 0x52;
const GIANT = 0x3b;
const ORC = 0x31;
const CRAWLER = 0x28;

/** dragon.rfl 0x100fcbe0..0x100fd3a0: the gun comes up in this time (state 0x24) before the shot. */
const HOP_PAUSE_S = 0.18;
const GUN_UP_S = 0.3;
/** 0x101022d0 / 0x101024f0: the spear leaves the hand 0.5 s into "Throw". */
const SPEAR_LEAVES_S = 0.5;
/** 0x101016c0: the spear grows in the hand for this long. */
const SPEAR_GROWS_S = 0.5;
/** State 0x25: the ring starts 1.3 s into the fire spell's clip, 250 wu in front of the knight. */
const SPELL_AT_S = 1.3;
const SPELL_AHEAD = 250 * WU;
/** 0x100ead80: the first spell leaves 0.3 s into its clip, the second after its class's "Launch Time". */
const QUICK_SPELL_AT_S = 0.3;
/** 0x100e8500 / 0x100ea4b0: seconds between two of a mage's castings. */
const MAGE_PAUSE_S = 6;
/** 0x100eab90: a mage casts between a quarter and three quarters of its detect radius (0.0625 and 0.5625 of its square). */
const CAST_NEAR = 0.25;
const CAST_FAR = 0.75;
/** 0x100f7050: a giant's blow shakes the ground (and knocks Rynn down) from 0.6 s into its clip; the shaking reaches this far. */
const BLOW_AT_S = 0.6;
const SHAKE_REACH = 36864 * WU;
/** 0x100facf0: chance that a giant that can grab does so instead of striking. */
const GRAB_CHANCE = 0.2;
/** 0x100f7050: each foot a giant sets down shakes the ground this long, dying away with the square of the time left. */
const TREMOR_S = 0.5;
/** 0x100f88d0: its hand closes between 0.5 and 0.8 s into "Pickup"; 0x100f9550: it lets go after 0.4 of "Throw". */
const GRAB_FROM_S = 0.5;
const GRAB_TO_S = 0.8;
const THROW_AT_SHARE = 0.4;
/** 0x100f8510, 0x100f85c0: 5 s to get there, 1024 wu from it, within 75 degrees ahead. */
const LIFT_WALK_S = 5;
const LIFT_REACH = 1024 * WU;
const LIFT_CONE = (75 * Math.PI) / 180;
/** From this angle it bends sideways; how fast it turns to the thing (rad/s); how broad a giant is for its height: ours. */
const LIFT_SIDE = 0.4;
const LIFT_TURN = 3;
const GIANT_WIDE = 0.45;
/** 0x10118c30: an attack is heard in 45 of 100 swings. */
const ATTACK_SOUND_CHANCE = 0.45;
/** 0x101148e0: hits of up to 3 points are not cried out at. */
const SILENT_HIT = 3;
/** 0x10118640: it taunts only from at least 2048 wu away. */
const TAUNT_FROM = 2048 * WU;

/** `#`: the place in the list from 1; `*`: nothing for the first, _2 for the second. */
const OWN_CLIPS: Readonly<Record<string, string>> = {
  'Base Idle': 'idle', 'Into Idle': 'settle', 'Out Of Idle': 'rise_up', 'Into Sleep': 'doze_in', Sleep: 'doze', 'Out Of Sleep': 'doze_out',
  'Spontaneous Idle Anims': 'extra_#', 'Taunt Animation': 'taunt*', 'Victory Dance': 'cheer*', 'Idle Death': 'slump_still*',
};

export interface EnemyKind {
  cls: string;
  rfl: number;
  fields: Fields;
  /** What one of its blows does: its weapon's "Damage Maximum", without a weapon its own "Damage To Inflict". */
  damage: number;
  attackSpeed: number;
  attackSpeedJitter: number;
  hitReactionCutoff: number;
  backStab: number;
  runningReach: number;
  upperJoint: string | null;
  hasMelee: boolean;
  /** "Chance Of Causing Heavy Hit (%)" of the weapon it holds (0x100dee50). */
  heavyHitPct: number;
  /** Its weapon ignores armour ("Armor Piercing"). */
  pierces: boolean;
}

export interface PowerActor {
  readonly id: string;
  /** Another creature that it fights now; null: Rynn. */
  readonly foe?: { readonly id: string } | null;
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  facingYaw: number;
  readonly hitHeight: number;
  readonly attackRange: number;
  readonly walkSpeed: number | null;
  readonly moveSpeed: number;
  readonly root: THREE.Group;
  kind: EnemyKind | null;
  act: Act | null;
  /** Seconds until it may use its power again. */
  powerWait: number;
  /** What it carries through its life besides its act (EnemyPowers.tick). */
  body: Body | null;
  /** Its weapon has fallen out of its hand. */
  disarmed: boolean;
}

interface Body {
  /** 0: the blades are gone, 1: they are in its hands (knights, "Summon Weapon"). */
  blades: number;
  hands: THREE.Object3D[];
  /** Seconds since it began to phase out, or -1. */
  phase: number;
  /** Seconds the ground still trembles under its last footfall. */
  tremor: number;
  feet: Array<{ joint: THREE.Object3D; lowest: number; up: boolean }>;
  /** The knock-down is asked for 30 times a second, until it hits once in a blow. */
  asked: number;
  struck: boolean;
}

interface Act {
  name: 'gun' | 'hop' | 'sidestep' | 'blades' | 'spear' | 'spell' | 'cast' | 'teleport' | 'grab' | 'taunt' | 'cringe' | 'cheer' | 'riposte' | 'lift';
  step: number;
  t: number;
  length: number;
  done: boolean;
  cls: string;
  at: number;
  goal: THREE.Vector3 | null;
  /** A hop's top speed (m/s). */
  cap: number;
}

export interface EnemyPowerHooks {
  playAt(file: string, position: THREE.Vector3): void;
  shake(metres: number): void;
  /** The original's heavy blow: Rynn's heavy hit reaction. */
  knockDown(from: THREE.Vector3): void;
  /** Rynn hangs in a giant's hand here (null: nobody holds her any more). */
  hold(at: THREE.Vector3 | null): void;
  throwRynn(velocity: THREE.Vector3): void;
  /** On her own feet, neither held nor riding. */
  onFoot(): boolean;
  gravity(): number;
  /** Arokh flies with her: giants always throw at him (0x100f7a20). */
  flying(): boolean;
  /** Copies the speed (m/s) of whom they hunt into `out`. */
  huntedVelocity(out: THREE.Vector3): THREE.Vector3;
  /** Copies her velocity (m/s) into `out`. */
  rynnVelocity(out: THREE.Vector3): THREE.Vector3;
}

/**
 * What the walking enemies do besides walking up and striking: goblins' guns, knights' spears and fire spell, mages' magic
 * and teleporting, giants' blows, grabbing and throwing, taunts, sounds. The rules are those of their classes in
 * dragon.rfl, the numbers their class fields (pipeline/ORIGINAL_SCRIPTS_REFERENCE.md, "Enemies on the ground").
 */
export class EnemyPowers {
  private classes: Classes = {};
  private readonly placed = new Map<string, { cls: string; fields: Fields }>();
  private readonly _p = new THREE.Vector3();
  private readonly _d = new THREE.Vector3();
  private readonly _aim = new THREE.Vector3();
  private readonly _hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private holder: string | null = null;
  /** What giants lift and throw. */
  throwing: Throwing | null = null;

  constructor(
    private readonly effects: EffectSystem,
    private readonly collision: CollisionWorld,
    private readonly animation: AnimationSystem,
    private readonly hooks: EnemyPowerHooks,
  ) {}

  setClasses(classes: Classes): void {
    this.classes = classes;
  }

  /** The placed enemies' classes, with the fields that the level changes for each. */
  load(nodes: ReadonlyArray<{ class: string; entity?: string; fields?: Fields }>): void {
    this.placed.clear();
    this.letGo();
    for (const n of nodes) if (n.entity) this.placed.set(n.entity, { cls: n.class, fields: n.fields ?? {} });
  }

  /** Clips that the level gives this one creature: our name -> the original's (fields 0x5c to 0x5f and the like). */
  ownClips(entityId: string): Record<string, string> {
    const out: Record<string, string> = {};
    const fields = this.placed.get(entityId)?.fields ?? {};
    for (const [field, name] of Object.entries(OWN_CLIPS)) {
      const value = fields[field];
      (Array.isArray(value) ? value : [value]).forEach((v, i) => {
        const clip = (v as { clip?: string } | null | undefined)?.clip;
        if (clip) out[name.replace('#', String(i + 1)).replace(/\*/, i ? `_${i + 1}` : '')] = clip;
      });
    }
    return out;
  }

  /** A placed creature's class fields with what the level changes, or null when the bundle has none. */
  fieldsFor(entityId: string): Record<string, unknown> | null {
    const p = this.placed.get(entityId);
    const c = p && this.classes[p.cls];
    return p && c?.fields ? { ...c.fields, ...p.fields } : null;
  }

  kindOf(entityId: string, root: THREE.Object3D): EnemyKind | null {
    const p = this.placed.get(entityId);
    const c = p && this.classes[p.cls];
    if (!p || !c?.fields) return null;
    const fields = { ...c.fields, ...p.fields };
    const weapon = this.ref(fields['Weapon Object']);
    const blade = weapon ? this.num(this.classes[weapon]?.fields ?? {}, 'Damage Maximum') : 0;
    const channel = this.num(fields, 'Upper Body Channel', -1);
    let joint: string | null = null;
    if (channel >= 0) {
      const prefix = `j_${String(channel).padStart(2, '0')}_`;
      root.traverse((o) => { if (!joint && o.name.startsWith(prefix)) joint = o.name; });
    }
    for (const cls of [this.projectile(fields), this.ref(fields['Spear Object']), this.ref(fields.Missile), this.ref(fields['Missile 1']), this.ref(fields.Effect)]) {
      if (cls) this.effects.prepare(cls);
    }
    return {
      cls: p.cls, rfl: c.rfl ?? 0, fields,
      damage: blade > 0 ? blade : this.num(fields, 'Damage To Inflict'),
      attackSpeed: this.num(fields, 'Attack Speed', 1) || 1,
      attackSpeedJitter: Math.abs(this.num(fields, 'Attack Speed Perturbation')),
      hitReactionCutoff: this.num(fields, 'Hit Reaction Cutoff'),
      backStab: this.num(fields, 'Back Stab %') / 100,
      runningReach: this.num(fields, 'Running Attack Radius (lu)') * LU,
      upperJoint: joint,
      pierces: !!(weapon && this.classes[weapon]?.fields?.['Armor Piercing']),
      heavyHitPct: weapon ? this.num(this.classes[weapon]?.fields ?? {}, 'Chance Of Causing Heavy Hit (%)') : 0,
      hasMelee: Array.isArray(fields['Attack Animations']) && fields['Attack Animations'].length > 0,
    };
  }

  /** The blur or fire of the weapon in its hand. */
  dressWeapon(enemy: PowerActor, there: () => boolean, strikes: () => boolean): void {
    const weapon = enemy.kind && this.ref(enemy.kind.fields['Weapon Object']);
    if (!weapon) return;
    enemy.root.traverse((o) => {
      if (o.name === 'held_weapon') this.effects.wear(weapon, o, there, strikes);
    });
  }

  /** How long one of its attack clips takes this time (0x10118640: "Attack Speed", changed by up to its perturbation). */
  attackSeconds(kind: EnemyKind, clipSeconds: number): number {
    return clipSeconds / Math.max(0.2, kind.attackSpeed + (Math.random() * 2 - 1) * kind.attackSpeedJitter);
  }

  /**
   * 0x100fff20: its courage from its own health and Rynn's. Below a third it strikes from as far away as it can, up to two
   * thirds it takes any of its attacks (the last one seldom), above that the stronger ones. The exports say nothing about
   * each clip's reach and strength, so the first and last groups take any clip that fits.
   */
  pickAttack(kind: EnemyKind, count: number, ownHealth: number, rynnHealth: number): number {
    const f = kind.fields;
    const courage = this.num(f, 'Aggression') - (1 - ownHealth) * this.num(f, 'Caution') + (1 - ownHealth) * this.num(f, 'Berserk')
      + (ownHealth - rynnHealth) * this.num(f, 'Advantage');
    if (courage >= 1 / 3 && courage < 2 / 3) return Math.floor((Math.floor(Math.random() * 32768) % (count * 10 - 9)) / 10);
    return Math.floor(Math.random() * count);
  }

  /** 0x1011a160: the flinch for a hit of this strength, or null: too weak, or it is just striking. */
  flinchClip(kind: EnemyKind, damage: number): 'flinch_lo' | 'hit' | 'flinch_hi' | null {
    if (damage < kind.hitReactionCutoff) return null;
    return damage < 8 ? 'flinch_lo' : damage < 16 ? 'hit' : 'flinch_hi';
  }

  /** A crawler that sees the hit coming curls up now and then ("Defend Percentage", "Defend Damage Reduction"). */
  curlUp(kind: EnemyKind): number {
    if (kind.rfl !== CRAWLER || Math.random() * 100 >= this.num(kind.fields, 'Defend Percentage (0-100)')) return 1;
    return 1 - Math.min(1, this.num(kind.fields, 'Defend Damage Reduction (0-1)'));
  }

  /** Orcs and trolls run from Arokh (0x1010f070) and cower when they have got away (0x1010f8c0). */
  fearsArokh(kind: EnemyKind | null): boolean {
    return kind?.rfl === ORC;
  }

  fleeSeconds(kind: EnemyKind): number {
    return this.num(kind.fields, 'Flee Time Limit', 5);
  }

  sound(enemy: { kind: EnemyKind | null; position: THREE.Vector3 }, field: string, chance = 1): void {
    if (!enemy.kind || Math.random() >= chance) return;
    const raw = enemy.kind.fields[field];
    const files = (Array.isArray(raw) ? raw : [raw]).map((s) => (s as { sound?: string } | null)?.sound).filter((s): s is string => !!s);
    if (files.length) this.hooks.playAt(files[Math.floor(Math.random() * files.length)], enemy.position);
  }

  attackSound(enemy: PowerActor): void {
    this.sound(enemy, 'Attack Sounds', ATTACK_SOUND_CHANCE);
  }

  hurtSound(enemy: PowerActor, damage: number): void {
    if (damage > SILENT_HIT) this.sound(enemy, 'Damage Reaction Sounds');
  }

  /** The class has a taunt and feels like it: after an attack, from 4 m on. */
  wantsTaunt(enemy: PowerActor, dist: number): boolean {
    const k = enemy.kind;
    return !!k && dist >= TAUNT_FROM && Math.random() * 100 < this.num(k.fields, 'Taunt %(0-100)') && this.has(enemy, 'taunt');
  }

  begin(enemy: PowerActor, name: 'taunt' | 'cringe' | 'cheer'): boolean {
    const clip = name === 'taunt' && this.has(enemy, 'taunt_2') && Math.random() < 0.5 ? 'taunt_2' : name;
    if (!this.has(enemy, clip)) return false;
    this.start(enemy, name, clip);
    if (enemy.act && name === 'cringe') enemy.act.length = this.num(enemy.kind?.fields ?? {}, 'Cower Time Limit', 2);
    this.sound(enemy, name === 'taunt' ? 'Taunts' : name === 'cheer' ? 'Victory Sound' : 'Crouch (cower) Sound');
    return true;
  }

  /** Its strike lands: a giant's shakes the ground and knocks Rynn off her feet. */
  blow(enemy: PowerActor, clipSeconds: number, rynn: THREE.Vector3): void {
    const k = enemy.kind;
    if (!k || k.rfl !== GIANT || clipSeconds < BLOW_AT_S) return;
    if (enemy.body) {
      enemy.body.tremor = TREMOR_S;
      enemy.body.struck = false;
      enemy.body.asked = 0;
    }
    void rynn;
  }

  /** What goes on whatever it does: blades growing, phasing out, the ground trembling under giants. */
  tick(enemy: PowerActor, dt: number, rynn: THREE.Vector3, striking: boolean): void {
    const k = enemy.kind;
    if (!k || (k.rfl !== KNIGHT && k.rfl !== GIANT)) return;
    const body = (enemy.body ??= this.bodyOf(enemy, k));
    if (k.rfl === KNIGHT) {
      if (enemy.act?.name === 'blades') body.blades = Math.min(1, enemy.act.t / enemy.act.length);
      else if (enemy.act?.name === 'spear' && body.blades > 0) body.blades = Math.max(0, body.blades - dt / SPEAR_GROWS_S);
      const size = Math.max(0.001, body.blades); // 0x10102df0
      for (const hand of body.hands) for (const held of hand.children) held.scale.setScalar(size * (Number(held.userData.fullSize) || 1));
      if (body.phase >= 0) this.stepPhase(enemy, body, dt);
      return;
    }
    for (const foot of body.feet) {
      const h = foot.joint.getWorldPosition(this._p).y - enemy.position.y;
      foot.lowest = Math.min(foot.lowest, h);
      if (h > foot.lowest + 0.3) foot.up = true;
      else if (foot.up && h < foot.lowest + 0.12) {
        foot.up = false;
        body.tremor = TREMOR_S;
      }
    }
    if (body.tremor <= 0) return;
    const near = Math.max(0, 1 - enemy.position.distanceTo(rynn) / SHAKE_REACH) ** 2;
    this.hooks.shake(near * this.num(k.fields, 'Camera Shake (wu)') * WU * (body.tremor / TREMOR_S) ** 2);
    if (striking && !body.struck && near > 1 - this.num(k.fields, 'Knock Down Range (0-1)')) {
      body.asked += dt * 30;
      for (; body.asked >= 1 && !body.struck; body.asked -= 1) {
        if (Math.random() * 100 >= this.num(k.fields, 'Knock Down %(1-100)') || !this.hooks.onFoot()) continue;
        body.struck = true;
        this.hooks.knockDown(enemy.position);
      }
    }
    body.tremor -= dt;
  }

  private bodyOf(enemy: PowerActor, k: EnemyKind): Body {
    const hands: THREE.Object3D[] = [];
    const feet: Body['feet'] = [];
    enemy.root.traverse((o) => {
      if (o.name === 'weapon_r' || o.name === 'weapon_l') hands.push(o);
      if (k.rfl === GIANT && /^j_\d+_([lr]foot|[lr]toe)$/.test(o.name)) feet.push({ joint: o, lowest: Infinity, up: false });
    });
    for (const hand of hands) for (const held of hand.children) held.userData.fullSize = held.scale.x;
    return { blades: this.num(k.fields, 'Weapons Start Summoned') ? 1 : 0, hands, phase: -1, tremor: 0, feet, asked: 0, struck: true };
  }

  /**
   * 0x10103880: a knight with "Phase Out Type" 1 does not duck a blow but fades away under it. Seconds it is out of reach, or
   * null for everybody else.
   */
  phaseOut(enemy: PowerActor): number | null {
    const k = enemy.kind;
    if (!k || k.rfl !== KNIGHT || this.num(k.fields, 'Phase Out Type') !== 1) return null;
    (enemy.body ??= this.bodyOf(enemy, k)).phase = 0;
    this.sound(enemy, 'Sound to play while phasing');
    return 2 * this.num(k.fields, 'Time to Phase(s)', 0.5) + this.num(k.fields, 'Total Phase out Time', 0.5);
  }

  private stepPhase(enemy: PowerActor, body: Body, dt: number): void {
    const f = enemy.kind?.fields ?? {};
    const each = Math.max(0.05, this.num(f, 'Time to Phase(s)', 0.5));
    const gone = this.num(f, 'Total Phase out Time', 0.5);
    body.phase += dt;
    const t = body.phase;
    const alpha = t < each ? 1 - t / each : t < each + gone ? 0 : Math.min(1, (t - each - gone) / each);
    this.fade(enemy, alpha);
    if (alpha >= 1) body.phase = -1;
  }

  /**
   * It hunts Rynn and could do something else than walk up to her: true when it has begun to. `sees`: the way to her is clear;
   * `ground`: nothing deep lies ahead.
   */
  consider(enemy: PowerActor, rynn: THREE.Vector3, dist: number, detect: number, sees: () => boolean, ground: () => boolean): boolean {
    const k = enemy.kind;
    if (!k || enemy.powerWait > 0) return false;
    const f = k.fields;
    if (k.rfl === GOBLIN) {
      const shot = this.projectile(f);
      if (dist > this.num(f, 'Fire Range (lu)') * LU && dist > enemy.attackRange && this.has(enemy, 'hop_off') && this.has(enemy, 'hop_down')) {
        // 0x100fc920: too far to shoot, it comes nearer in hops.
        if (!ground()) return false;
        this.start(enemy, 'hop', 'hop_off');
        return true;
      }
      if (!shot || enemy.disarmed || dist <= enemy.attackRange || dist > this.num(f, 'Fire Range (lu)') * LU || !this.has(enemy, 'shoot') || !sees()) return false;
      this.start(enemy, 'gun', null, GUN_UP_S, shot);
      return true;
    }
    if (k.rfl === KNIGHT) {
      const spear = this.ref(f['Spear Object']);
      const reach = this.num(f, 'Throw Range (lu)') * LU;
      if (spear && dist > reach && dist <= detect && this.has(enemy, 'hurl') && sees()) {
        this.start(enemy, 'spear', 'spear_call', SPEAR_GROWS_S, spear);
        this.sound(enemy, 'Summon Spear Snd');
        return true;
      }
      if (dist <= reach && (enemy.body?.blades ?? 1) < 1 && this.has(enemy, 'blades_call')) {
        this.start(enemy, 'blades', 'blades_call'); // 0x10101bf0: no blow without its blades
        this.sound(enemy, 'Summon Weapon Snd');
        return true;
      }
      const spell = this.ref(f.Effect);
      // Asked once per attack (0x101020e0), so the pause is as long as one of its swings.
      if (spell && dist <= reach && this.has(enemy, 'spell')) {
        enemy.powerWait = (this.animation.getClipDuration(enemy.id, 'attack_1') ?? 2) / k.attackSpeed;
        if (Math.random() * 100 > this.num(f, 'Percentage (0-100)')) return false;
        this.start(enemy, 'spell', 'spell', undefined, spell);
        this.sound(enemy, 'Sound');
        return true;
      }
      return false;
    }
    if (k.rfl === MAGE) {
      if (dist < detect * CAST_NEAR || dist > detect * CAST_FAR || !sees()) return false;
      const quick = this.ref(f['Missile 1']);
      const second = Math.random() * 100 < this.num(f, 'Percentage (0-100)') || !quick || !this.has(enemy, 'spell_1');
      const missile = second ? this.ref(f.Missile) : quick;
      if (!missile || !this.has(enemy, second ? 'spell_2' : 'spell_1')) return false;
      this.start(enemy, 'cast', second ? 'spell_2' : 'spell_1', undefined, missile);
      if (enemy.act) enemy.act.at = second ? this.num(f, 'Launch Time', 1) : QUICK_SPELL_AT_S;
      this.sound(enemy, second ? 'Summon Snd' : 'Summon Snd 1');
      return true;
    }
    if (k.rfl === GIANT) {
      const channels = f['Solve To Channels'];
      if (dist > enemy.attackRange) return this.wantsToThrow(enemy, f, dist);
      if ( !Array.isArray(channels) || !channels.length || !this.has(enemy, 'grab') || this.holder) return false;
      enemy.powerWait = 1.5; // the next question comes with its next attack
      if (!this.hooks.onFoot() || rynn.y - enemy.position.y > enemy.hitHeight * 0.5 || Math.random() > GRAB_CHANCE) return false;
      this.start(enemy, 'grab', 'grab');
      return true;
    }
    return false;
  }

  /**
   * 0x100f7a20, 0x100f7be0: whom it hunts is out of its reach, or flies: it throws. Either its own axe ("Throw Object") or the nearest
   * thing it can lift that is nearer than the hunted one.
   */
  private wantsToThrow(enemy: PowerActor, f: Fields, dist: number): boolean {
    if (!this.has(enemy, 'hurl')) return false;
    const own = this.ref(f['Throw Object']);
    if (own) {
      this.start(enemy, 'lift', 'hurl', undefined, own);
      if (enemy.act) {
        enemy.act.step = 2;
        enemy.act.at = enemy.act.length * THROW_AT_SHARE;
      }
      return true;
    }
    if (!this.throwing || !this.has(enemy, 'grab') || (enemy.walkSpeed === null && !this.hooks.flying())) return false;
    const wide = enemy.hitHeight * GIANT_WIDE;
    const thing = this.throwing.nearest(enemy.position, enemy.hitHeight * wide * wide, dist);
    if (!thing || Math.abs(thing.center.y - enemy.position.y) > enemy.hitHeight * 0.6) {
      enemy.powerWait = 1;
      return false;
    }
    this.start(enemy, 'lift', null, LIFT_WALK_S, thing.id);
    return true;
  }

  /** Walks to it (step 0, 5 s at most), bends for it (1), throws it (2). */
  private stepLift(enemy: PowerActor, act: Act, f: Fields, rynn: THREE.Vector3, turn: (rate: number) => void): number | null {
    const T = this.throwing;
    const hand = this.jointPlace(enemy, this.num(f, 'Throw Channel', -1));
    const own = act.step === 2 && this.ref(f['Throw Object']) !== null;
    if (act.step === 0) {
      const thing = T?.find(act.cls);
      const near = Math.hypot(rynn.x - enemy.position.x, rynn.z - enemy.position.z) <= enemy.attackRange && !this.hooks.flying();
      if (!thing || near || act.t >= act.length) {
        this.end(enemy);
        enemy.powerWait = near ? 0 : 2;
        return null;
      }
      this._d.subVectors(thing.center, enemy.position).setY(0);
      const far = this._d.length();
      const yaw = Math.atan2(-this._d.x, -this._d.z);
      let off = yaw - enemy.facingYaw;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      const reach = LIFT_REACH + thing.radius;
      if (far <= reach && Math.abs(off) <= LIFT_CONE) {
        // To the side it bends with the other clips (0x100f90d0).
        const side = off > LIFT_SIDE && this.has(enemy, 'grab_l') ? 'grab_l' : off < -LIFT_SIDE && this.has(enemy, 'grab_r') ? 'grab_r' : 'grab';
        this.next(enemy, side);
        return 0;
      }
      enemy.facingYaw += Math.max(-LIFT_TURN / 60, Math.min(LIFT_TURN / 60, off));
      if (far <= reach) return 0;
      const pace = enemy.moveSpeed * Math.max(0, Math.cos(off));
      this._d.divideScalar(Math.max(1e-4, far));
      enemy.velocity.x = this._d.x * pace;
      enemy.velocity.z = this._d.z * pace;
      return pace;
    }
    if (act.step === 1) {
      if (act.t >= GRAB_TO_S) {
        if (!T?.carry(act.cls, hand)) {
          this.end(enemy);
          return null;
        }
        act.done = true;
      }
      if (act.t < act.length) return 0;
      this.next(enemy, 'hurl');
      act.at = act.length * THROW_AT_SHARE;
      T?.carry(act.cls, hand);
      return 0;
    }
    if (!act.done) {
      turn(6);
      if (!own && !T?.carry(act.cls, hand)) {
        this.end(enemy);
        return null;
      }
      if (act.t >= act.at) {
        act.done = true;
        this._aim.copy(rynn);
        if (!this.hooks.flying()) this._aim.y += 1;
        if (own) this.fire(enemy, act.cls, rynn, hand);
        else T?.hurl(act.cls, hand, this._aim, this.hooks.huntedVelocity(this._p), this.num(f, 'Throw Speed (lu/s)', 9) * LU, 0.5);
        this.sound(enemy, 'Thrown Object Sound');
      }
    }
    if (act.t < act.length) return 0;
    this.end(enemy);
    return null;
  }

  /** One step of what it is doing; the speed it walks at meanwhile (m/s), or null when it is over. */
  step(enemy: PowerActor, dt: number, rynn: THREE.Vector3, turn: (rate: number) => void): number | null {
    const act = enemy.act;
    const k = enemy.kind;
    if (!act || !k) return null;
    act.t += dt;
    enemy.velocity.x *= 0.7;
    enemy.velocity.z *= 0.7;
    const f = k.fields;
    switch (act.name) {
      case 'gun':
        if (act.step === 0) {
          turn(10);
          if (act.t >= act.length) {
            this.next(enemy, 'shoot');
            this.fire(enemy, act.cls, rynn, this.gunMouth(enemy, f));
          }
          return 0;
        }
        break;
      case 'hop': {
        // 0x100fca30, 0x100fcfb0, 0x100fca90: it crouches, flies (only now it moves; the height is in the clip), lands, waits.
        if (act.step !== 1) turn(8);
        else {
          act.at = Math.min(act.cap, act.at + this.num(f, 'Acceleration (lu/s^2)', 3.5) * LU * dt);
          enemy.velocity.x = -Math.sin(enemy.facingYaw) * act.at;
          enemy.velocity.z = -Math.cos(enemy.facingYaw) * act.at;
        }
        if (act.t < act.length || act.step === 3) break;
        if (act.step === 0) {
          this.next(enemy, 'run');
          act.at = 0;
          act.cap = enemy.moveSpeed * (0.9 + Math.random() * 0.2);
        } else {
          enemy.velocity.x = enemy.velocity.z = 0;
          if (act.step === 1) this.next(enemy, 'hop_down');
          else this.next(enemy, null, this.num(f, 'Jump Pause', HOP_PAUSE_S));
        }
        return 0;
      }
      case 'sidestep': {
        if (!act.goal || act.t >= act.length) break;
        turn(8);
        this._d.subVectors(act.goal, enemy.position).setY(0);
        if (this._d.lengthSq() < 0.04) break;
        this._d.normalize();
        enemy.velocity.x = this._d.x * act.at;
        enemy.velocity.z = this._d.z * act.at;
        return act.at;
      }
      case 'spear': {
        if (act.step === 0) {
          turn(8);
          if (act.t >= act.length) {
            this.next(enemy, null, 1.5);
            if (k.upperJoint) this.animation.playUpperBody(enemy.id, 'spear_aim', act.length, k.upperJoint);
          }
          return 0;
        }
        if (act.step === 1) {
          // 0x10102050: it walks on with the spear raised until it faces her.
          turn(6);
          this._d.set(rynn.x - enemy.position.x, 0, rynn.z - enemy.position.z).normalize();
          const facing = -Math.sin(enemy.facingYaw) * this._d.x - Math.cos(enemy.facingYaw) * this._d.z;
          if ((facing > 0.98 && act.t > 0.4) || act.t >= act.length) {
            this.next(enemy, 'hurl');
            act.at = SPEAR_LEAVES_S;
            return 0;
          }
          const speed = enemy.walkSpeed ?? enemy.moveSpeed * 0.4;
          enemy.velocity.x = this._d.x * speed;
          enemy.velocity.z = this._d.z * speed;
          return speed;
        }
        if (!act.done && act.t >= act.at) {
          act.done = true;
          this.fire(enemy, act.cls, rynn, this.hand(enemy, 'weapon_r'));
        }
        break;
      }
      case 'spell':
        turn(4);
        if (!act.done && act.t >= SPELL_AT_S) {
          act.done = true;
          this._p.set(enemy.position.x - Math.sin(enemy.facingYaw) * SPELL_AHEAD, enemy.position.y, enemy.position.z - Math.cos(enemy.facingYaw) * SPELL_AHEAD);
          this.effects.spawn(act.cls, this._p.clone(), new THREE.Vector3(), new THREE.Quaternion());
        }
        break;
      case 'cast':
        turn(6);
        if (!act.done && act.t >= act.at) {
          act.done = true;
          const channels = f['Dmg Inflicting Chans'];
          this.fire(enemy, act.cls, rynn, this.jointPlace(enemy, Array.isArray(channels) ? Number(channels[0]) : -1));
        }
        if (act.t >= act.length && this.num(f, 'Teleport?')) {
          this.vanish(enemy, rynn);
          return 0;
        }
        break;
      case 'teleport':
        return this.stepTeleport(enemy, act, f, rynn, turn);
      case 'grab':
        return this.stepGrab(enemy, act, f, rynn, turn);
      case 'lift':
        return this.stepLift(enemy, act, f, rynn, turn);
      case 'cringe':
        break;
      default:
        turn(4);
        break;
    }
    if (act.t < act.length) return 0;
    if (act.name === 'gun') {
      this.sidestep(enemy);
      return 0;
    }
    this.end(enemy);
    return null;
  }

  /** 0x100fcbe0: after a shot it goes 0.5 to 2.5 lu to one side (or stays), the long ways also up to 1.5 lu back. */
  private sidestep(enemy: PowerActor): void {
    const far = (Math.random() * 2 + 0.5) * LU;
    const side = Math.floor(Math.random() * 3) - 1;
    const back = far > 1.25 * LU ? (1.5 - Math.random()) * LU : 0;
    const s = Math.sin(enemy.facingYaw);
    const c = Math.cos(enemy.facingYaw);
    const speed = (back > 0 ? enemy.moveSpeed : enemy.walkSpeed ?? enemy.moveSpeed * 0.4) || 1;
    const goal = enemy.position.clone();
    goal.x += c * side * far + s * back;
    goal.z += -s * side * far + c * back;
    enemy.act = { name: 'sidestep', step: 0, t: 0, length: enemy.position.distanceTo(goal) / speed, done: false, cls: '', at: speed, goal, cap: 0 };
  }

  /** It is hit hard, frozen or dead: whatever it was doing ends. */
  end(enemy: PowerActor): void {
    if (enemy.kind?.rfl === MAGE && enemy.act) enemy.powerWait = MAGE_PAUSE_S;
    if (this.holder === enemy.id) this.letGo();
    if (enemy.act?.name === 'lift' && !(enemy.act.step === 2 && enemy.act.done)) this.throwing?.drop(enemy.act.cls);
    if (enemy.act?.name === 'teleport') this.fade(enemy, 1);
    if (enemy.act?.name === 'blades' && enemy.body) enemy.body.blades = 1;
    if (enemy.body && enemy.body.phase >= 0) {
      enemy.body.phase = -1;
      this.fade(enemy, 1);
    }
    enemy.act = null;
  }

  clear(): void {
    this.letGo();
  }

  // --- the single acts ---

  /** 0x100e9d00: it turns into a shimmer, flies to a place near Rynn and takes shape again. */
  private vanish(enemy: PowerActor, rynn: THREE.Vector3): void {
    const f = enemy.kind?.fields ?? {};
    const range = this.num(f, 'Teleport Range (lu)') * LU;
    let goal: THREE.Vector3 | null = null;
    // 0x100ea030: any place in the square round her that has a floor (it asks until it finds one; here at most 24 times).
    for (let i = 0; i < 24 && !goal; i += 1) {
      this._p.set(rynn.x + (Math.random() * 2 - 1) * range, rynn.y + 3, rynn.z + (Math.random() * 2 - 1) * range);
      this._hit.hit = false;
      this.collision.raycast(this._p, this._d.set(0, -1, 0), 8, this._hit);
      if (this._hit.hit && this._hit.normal.y > 0.6) goal = this._hit.point.clone();
    }
    this.start(enemy, 'teleport', null, this.num(f, 'Time to Transfrom (s)', 1));
    if (enemy.act) enemy.act.goal = goal;
    this.sound(enemy, 'Teleportation sound');
  }

  private stepTeleport(enemy: PowerActor, act: Act, f: Fields, rynn: THREE.Vector3, turn: (rate: number) => void): number | null {
    const faint = this.num(f, 'Maximum Alpha (0-1)', 0.2);
    if (act.step === 0) {
      const u = Math.min(1, act.t / act.length);
      this.fade(enemy, 1 - (1 - faint) * u);
      enemy.root.userData.spin = act.t * this.num(f, 'Rotations per second (1/s)') * Math.PI * 2;
      if (u >= 1) {
        act.at = act.goal ? act.goal.distanceTo(enemy.position) / Math.max(1, this.num(f, 'Teleportation Speed (lu/s)', 6) * LU) : 0;
        this.next(enemy, null, act.at);
        act.done = false;
        this._aim.copy(enemy.position);
        enemy.root.userData.from = enemy.position.clone();
      }
      return 0;
    }
    if (act.step === 1) {
      const from = enemy.root.userData.from as THREE.Vector3;
      const u = act.length > 0 ? Math.min(1, act.t / act.length) : 1;
      if (act.goal) enemy.position.lerpVectors(from, act.goal, u);
      enemy.velocity.set(0, 0, 0);
      if (u >= 1) this.next(enemy, null, Math.max(0.05, this.num(f, 'Pause when done teleporting (s)', 1)));
      return 0;
    }
    turn(8);
    enemy.root.userData.spin = 0;
    this.fade(enemy, faint + (1 - faint) * Math.min(1, act.t / act.length));
    if (act.t < act.length) return 0;
    this.fade(enemy, 1);
    this.end(enemy);
    void rynn;
    return null;
  }

  private stepGrab(enemy: PowerActor, act: Act, f: Fields, rynn: THREE.Vector3, turn: (rate: number) => void): number | null {
    const hand = this.jointPlace(enemy, this.num(f, 'Throw Channel', -1));
    if (act.step === 0) {
      if (act.t < GRAB_FROM_S) turn(6);
      if (!act.done && act.t >= GRAB_FROM_S && act.t <= GRAB_TO_S && this.hooks.onFoot()
        && Math.hypot(rynn.x - enemy.position.x, rynn.z - enemy.position.z) <= enemy.attackRange + 0.35) {
        act.done = true;
        this.holder = enemy.id;
      }
      if (act.done) this.hooks.hold(hand);
      if (act.t < act.length) return 0;
      if (!act.done) {
        this.end(enemy);
        return null;
      }
      this.next(enemy, 'hurl');
      act.at = act.length * THROW_AT_SHARE;
      return 0;
    }
    if (this.holder === enemy.id) {
      this.hooks.hold(hand);
      if (act.t >= act.at) {
        this.letGo();
        const speed = this.num(f, 'Throw Speed (lu/s)') * LU;
        const far = this.num(f, 'Throw Distance (lu)') * LU;
        const angle = 0.5 * Math.asin(Math.min(1, (this.hooks.gravity() * far) / Math.max(1, speed * speed)));
        const flat = Math.cos(angle) * speed;
        this.hooks.throwRynn(new THREE.Vector3(-Math.sin(enemy.facingYaw) * flat, Math.sin(angle) * speed, -Math.cos(enemy.facingYaw) * flat));
        this.sound(enemy, 'Thrown Object Sound');
      }
    }
    if (act.t < act.length) return 0;
    this.end(enemy);
    return null;
  }

  private letGo(): void {
    if (!this.holder) return;
    this.holder = null;
    this.hooks.hold(null);
  }

  // --- small helpers ---

  private start(enemy: PowerActor, name: Act['name'], clip: string | null, length?: number, cls = ''): void {
    const whole = clip ? this.animation.getClipDuration(enemy.id, clip) ?? 0 : 0;
    enemy.act = { name, step: 0, t: 0, length: Math.max(length ?? 0, whole) || 0.05, done: false, cls, at: 0, goal: null, cap: 0 };
    if (clip) this.animation.playAction(enemy.id, 'attack_1', whole, clip);
  }

  private next(enemy: PowerActor, clip: string | null, length?: number): void {
    const act = enemy.act;
    if (!act) return;
    const whole = clip ? this.animation.getClipDuration(enemy.id, clip) ?? 0 : 0;
    act.step += 1;
    act.t = 0;
    act.done = false;
    act.length = length ?? Math.max(0.05, whole);
    if (clip) this.animation.playAction(enemy.id, 'attack_1', act.length, clip);
  }

  /** The missile flies at Rynn's middle. */
  private fire(enemy: PowerActor, cls: string, rynn: THREE.Vector3, from: THREE.Vector3): void {
    this._aim.set(rynn.x, rynn.y + 0.9, rynn.z).sub(from);
    if (this._aim.lengthSq() < 1e-4) this._aim.set(-Math.sin(enemy.facingYaw), 0, -Math.cos(enemy.facingYaw));
    if (enemy.kind?.rfl === GOBLIN) this.goblinAim(enemy, cls);
    this.effects.shoot(cls, from.clone(), this._aim.normalize().clone(), false, enemy.foe ? enemy.foe.id : 'rynn', enemy.id);
  }

  /**
   * 0x100fd780 with 0x100274f0: it aims ahead of her by 1.5 times the missile's flight and, for one that falls, higher by
   * its drop, reckoning with "Top Speed". Without an answer it aims level. (A grenade never gets that fast: 10 lu/s^2 for
   * 0.2 s make 2 lu/s, so far throws fall short, as in the original.)
   */
  private goblinAim(enemy: PowerActor, cls: string): void {
    const f = this.classes[cls]?.fields ?? {};
    const speed = Math.max(1, this.num(f, 'Top Speed (lu/s)', 10) * LU);
    (enemy.foe ? this._d.set(0, 0, 0) : this.hooks.rynnVelocity(this._d)).sub(enemy.velocity);
    this._aim.addScaledVector(this._d, (this._aim.length() / speed) * 1.5);
    const g = this.hooks.gravity() * this.num(f, 'Gravity Factor (0-1)');
    if (g <= 0) return;
    const flat = this._aim.x * this._aim.x + this._aim.z * this._aim.z;
    const k = (g * 0.5) / (speed * speed);
    const under = 1 - 4 * k * (k * flat - this._aim.y); // y + k (y^2 + flat) = height
    if (under >= 0) this._aim.y = (Math.sqrt(under) - 1) / (2 * k);
  }

  /** "Missile Y / Z Offset (wu)" of the gun, from the hand that holds it. */
  private gunMouth(enemy: PowerActor, f: Fields): THREE.Vector3 {
    const gun = this.classes[this.ref(f.Gun) ?? '']?.fields ?? {};
    const at = this.hand(enemy, 'weapon_r');
    const ahead = this.num(gun, 'Missile Z Offset (wu)') * WU;
    at.x -= Math.sin(enemy.facingYaw) * ahead;
    at.z -= Math.cos(enemy.facingYaw) * ahead;
    at.y += this.num(gun, 'Missile Y Offset (wu)') * WU;
    return at;
  }

  private hand(enemy: PowerActor, name: string): THREE.Vector3 {
    const node = enemy.root.getObjectByName(name);
    if (node) return node.getWorldPosition(new THREE.Vector3());
    return new THREE.Vector3(enemy.position.x, enemy.position.y + enemy.hitHeight * 0.7, enemy.position.z);
  }

  private jointPlace(enemy: PowerActor, channel: number): THREE.Vector3 {
    const prefix = `j_${String(channel).padStart(2, '0')}_`;
    let joint: THREE.Object3D | null = null;
    if (channel >= 0) enemy.root.traverse((o) => { if (!joint && o.name.startsWith(prefix)) joint = o; });
    return joint ? (joint as THREE.Object3D).getWorldPosition(new THREE.Vector3()) : this.hand(enemy, 'weapon_r');
  }

  private fade(enemy: PowerActor, alpha: number): void {
    enemy.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const own = mesh.userData.ownMaterial as THREE.Material | THREE.Material[] | undefined;
      if (!own) {
        if (alpha >= 1) return;
        mesh.userData.ownMaterial = mesh.material;
        const ghost = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          c.transparent = true;
          return c;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(ghost) : ghost(mesh.material);
      } else if (alpha >= 1) {
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
        mesh.material = own;
        delete mesh.userData.ownMaterial;
        return;
      }
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.opacity = alpha;
    });
  }

  private has(enemy: PowerActor, clip: string): boolean {
    return (this.animation.getClipDuration(enemy.id, clip) ?? 0) > 0.05;
  }

  private projectile(f: Fields): string | null {
    const gun = this.ref(f.Gun);
    return gun ? this.ref(this.classes[gun]?.fields?.['Dart Projectile']) : null;
  }

  private ref(v: unknown): string | null {
    const c = (v as { class?: unknown } | null | undefined)?.class;
    return typeof c === 'string' ? c : null;
  }

  private num(f: Fields, key: string, fallback = 0): number {
    const v = f[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }
}
