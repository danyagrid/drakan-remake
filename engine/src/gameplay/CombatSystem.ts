import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type { PlayerBalance } from '../core/types';
import type { OnFootMode } from '../modes/onfoot/OnFootMode';
import type { ActionAnimState, AnimationSystem } from '../render/AnimationSystem';
import type { EnemyActor, EnemyManager } from './EnemyAI';
import type { InteractableSystem } from './InteractableSystem';
import { HitSounds } from './HitSounds';
import { UNARMED_WEAPON_STATS, type Inventory } from './Inventory';

/** A dead body on the ground reaches this high (m). */
const BODY_TOP = 0.5;
const DEG_TO_RAD = Math.PI / 180;
/** 0x1005f6f0: 50 of 101 swings come with a grunt, up to 0.1 s after the blade goes live. */
const GRUNT_CHANCE = 50 / 101;
const GRUNT_LATER_S = 0.1;
/**
 * When each of her swings strikes, in seconds of its clip (the original's own table, filled at 0x100691f0). Only then the blade hurts, and as it
 * goes live it swooshes (0x100e04d0). The turn of 180 degrees strikes three times, the leap twice.
 */
const STRIKES: Record<string, readonly (readonly [number, number])[]> = {
  attack_1: [[0.15, 0.4]], attack_2: [[0.3, 0.4]], attack_3: [[0.15, 0.35]],
  ub_swing_1: [[0.15, 0.4]], ub_swing_2: [[0.15, 0.4]], ub_swing_3: [[0.15, 0.4]],
  th_rm: [[0.15, 0.35]], th_ub: [[0.15, 0.35]], th_rl: [[0.25, 0.5]], th_rh: [[0.3, 0.5]],
  ub_side_swing_l: [[0.2, 0.4]], ub_side_swing_r: [[0.1, 0.3]],
  tumble_l_strike: [[0.8, 1]], tumble_r_strike: [[0.7, 1]],
  sa_thrust: [[0.25, 0.6]], sa_left: [[0.45, 0.7]], sa_right: [[0.45, 0.8]], sa_spin: [[0.3, 0.6]],
  sa_half: [[0.15, 0.4], [0.55, 0.8], [0.9, 1.2]], sa_leap: [[0.35, 0.5], [1, 1.2]],
};
const COMBO_ANIMS: readonly ActionAnimState[] = ['attack_1', 'attack_2', 'attack_3'];
/**
 * The clips of the three standing swings. Never "RL" (attack_3): that one is recorded on one knee, and as the third
 * swing it made her drop to the ground in the middle of a fight. "RH" ends as "RM" begins.
 */
const ONE_HAND_SWINGS: readonly string[] = ['attack_1', 'attack_2', 'attack_1'];
/** The same for weapons of "Weapon Type" 1, which the original swings with both hands. */
const TWO_HAND_SWINGS: readonly string[] = ['th_rm', 'th_rh', 'th_rm'];
const TWO_HAND_UB = 'th_ub';
/** The original's upper-body swings (Rynn's "OneHand UB1-3", "Strafe Attack L/R UB"), for swings from a run or strafe. */
const UB_SWINGS: readonly string[] = ['ub_swing_1', 'ub_swing_2', 'ub_swing_3'];
const UB_SIDE_SWINGS = { left: 'ub_side_swing_l', right: 'ub_side_swing_r' } as const;

/** Half the width of a blade, and what a body's round outline leaves out (m). */
const BLADE_THICK = 0.12;
/** The same trap makes her cry out again after this long (ours). */
const HURT_AGAIN_S = 0.6;
/** Flesh around a creature's bone, m (ours: the original tests the model itself). */
const LIMB_THICK = 0.2;

/** Her six flinches: struck across (H), from above (O) or by a thrust (F), light (L) or heavy (H). */
export const REACTIONS = ['HSL', 'HSH', 'OSL', 'OSH', 'FSL', 'FSH'] as const;
const REACTION_CLIPS = ['reel_h', 'reel_big_h', 'reel_o', 'reel_big_o', 'hit', 'reel_big'] as const;

/** What a guard with empty hands takes off a blow. Ours (owner: "only small amount of damage"); with a weapon it is the original's 75 %. */
const BARE_BLOCK = 0.25;

export class CombatSystem {
  private readonly input: InputManager;
  private readonly onFootMode: OnFootMode;
  private readonly inventory: Inventory;
  private readonly enemyManager: EnemyManager;
  private readonly interactables: InteractableSystem;
  private readonly animationSystem: AnimationSystem;
  private readonly audioManager: AudioManager;
  private readonly eventBus: EventBus;

  private maxHp = 100;
  private fullHp = 100; // on Normal
  private healthScale = 1;
  private bareGuard = false;
  private hp = 100;
  private dead = false;
  private blocking = false;
  private blockDamageReduction = 0.65;
  private fallDamageSpeed = 12.4;
  private fallDeathSpeed = 19.0;

  private comboStep = 0;
  private swingTimer = 0;
  private guardLow = false;
  /** Damage factor of the special attack she is in (Rynn's "SA ... Damage Multiplier"), or 0 for a usual swing. */
  private specialFactor = 0;
  /** Pressed late in a roll: the cut follows as she comes out of it. */
  private swingAfterRoll = false;
  private specialDamage: Record<string, number> = {};

  setSpecialDamage(factors: Record<string, number>): void {
    this.specialDamage = factors;
  }
  private swingDuration = 0.36;
  /** The strikes of the swing she makes (s from its start), which of them has begun, and when she grunts. */
  private strikes: [number, number][] = [];
  private strikeAt = -1;
  private gruntAt = Infinity;
  private metWall = false;
  private attackCooldownTimer = 0;
  private comboWindowTimer = 0;
  private drownTickTimer = 0;
  /** Rynn's cries, in the order of REACTIONS. */
  reactionSounds: string[][] = [];
  private healthSteal: Record<string, number> = {};
  /** Seconds left of her flinch; during it no other begins. */
  private reacting = 0;

  /** "Health given to wielder (% damage inflicted)" by weapon. */
  /** Weapon and missile classes with "Armor Piercing". */
  piercing: ReadonlySet<string> = new Set();

  setHealthSteal(byWeapon: Record<string, number>): void {
    this.healthSteal = byWeapon;
  }

  /** Rynn's "Drown Sound" (class field 55), as a sound file. */
  drownSound: string | null = null;
  /** Rynn's "Hard Landing Sound": every fall that hurts (0x1005ce40), in place of a blow's cry. */
  landingSound: string | null = null;
  /** Creatures can hear her: her voice (an alarm), or her landing after a hard fall. */
  onHeard: ((file: string, voice: boolean) => void) | null = null;
  private cry(file: string, voice = true): void {
    this.audioManager.playVoice(file);
    this.onHeard?.(file, voice);
  }

  private readonly swingHitIds = new Set<string>();
  private readonly _enemyTargetPos = new THREE.Vector3();

  public readonly resolveEnemyAttackBound: (attacker: EnemyActor) => void;

  constructor(
    input: InputManager,
    onFootMode: OnFootMode,
    inventory: Inventory,
    enemyManager: EnemyManager,
    interactables: InteractableSystem,
    animationSystem: AnimationSystem,
    audioManager: AudioManager,
    eventBus: EventBus,
    playerBalance: PlayerBalance,
  ) {
    this.input = input;
    this.onFootMode = onFootMode;
    this.inventory = inventory;
    this.enemyManager = enemyManager;
    this.interactables = interactables;
    this.animationSystem = animationSystem;
    this.audioManager = audioManager;
    this.hitSounds = new HitSounds(audioManager);
    this.eventBus = eventBus;

    this.resolveEnemyAttackBound = this.resolveEnemyAttack.bind(this);
    this.setBalance(playerBalance);
    this.reset();
  }

  /** Rynn's "Attack Grunts" and each weapon's "Swoosh Sounds", from classes.json. */
  private originalSounds: { grunts: string[]; swooshes: Record<string, string[]> } = { grunts: [], swooshes: {} };

  private twoHanded: ReadonlySet<string> = new Set();

  setOriginalSounds(grunts: string[], swooshes: Record<string, string[]>): void {
    this.originalSounds = { grunts, swooshes };
  }

  /** Weapons that the original swings with both hands ("Weapon Type" 1). */
  setTwoHanded(ids: ReadonlySet<string>): void {
    this.twoHanded = ids;
  }

  setBalance(playerBalance: PlayerBalance): void {
    this.fullHp = Math.max(1, playerBalance.maxHp.value);
    this.maxHp = Math.max(1, Math.trunc(this.fullHp / this.healthScale));
    this.blockDamageReduction = Math.max(
      0,
      Math.min(0.95, playerBalance.blockDamageReduction?.value ?? 0.65),
    );
    this.fallDamageSpeed = Math.max(1, playerBalance.fallDamageSpeed?.value ?? 12.4);
    this.fallDeathSpeed = Math.max(
      this.fallDamageSpeed + 0.5,
      playerBalance.fallDeathSpeed?.value ?? 19.0,
    );
    if (this.hp > this.maxHp) {
      this.hp = this.maxHp;
    }
  }

  /** Difficulty: her health is divided by the scale (GameSettings.ts). Changed in mid-game she keeps her share of it. */
  setHealthScale(scale: number): void {
    if (scale === this.healthScale) return;
    const share = this.hp / this.maxHp;
    this.healthScale = scale;
    this.maxHp = Math.max(1, Math.trunc(this.fullHp / scale));
    if (!this.dead) this.hp = Math.max(1, Math.round(this.maxHp * share));
  }

  healToFull(source: string): number {
    if (this.dead || this.hp >= this.maxHp) {
      return 0;
    }
    const before = this.hp;
    this.hp = this.maxHp;
    const healed = Math.round(this.hp - before);
    if (healed > 0) {
      this.eventBus.emit('player:healed', {
        amount: healed,
        hp: this.hp,
        maxHp: this.maxHp,
        source,
      });
    }
    return healed;
  }

  reset(): void {
    this.hp = this.maxHp;
    this.dead = false;
    this.blocking = false;
    this.comboStep = 0;
    this.swingTimer = 0;
    this.attackCooldownTimer = 0;
    this.comboWindowTimer = 0;
    this.drownTickTimer = 0;
    this.swingHitIds.clear();
    this.bondPain = 0;
    this.onFootMode.consumeFallImpactSpeed();
    this.onFootMode.setBlocking(false);
    this.onFootMode.setDead(false);
    this.animationSystem.setGuarding('player', false);
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    if (this.dead) {
      this.onFootMode.consumeFallImpactSpeed();
      this.onFootMode.lookAlong(null);
      return;
    }

    this.stepBond(dt);
    if (this.dead) return;

    // Fall impact, the original's rule (dragon.rfl 0x1005d016-0x1005d094): above the start speed she loses
    // round(max HP x t), t = (speed - start) / (death - start); at the death speed that is all of it. A t of 10 or
    // more is ignored there (no damage). Water landings are excluded before this.
    const fallImpact = this.onFootMode.consumeFallImpactSpeed();
    if (fallImpact > this.fallDamageSpeed) {
      const t = (fallImpact - this.fallDamageSpeed) / Math.max(0.01, this.fallDeathSpeed - this.fallDamageSpeed);
      const fallDmg = t < 10 ? Math.round(this.maxHp * t) : 0;
      if (fallDmg > 0) {
        this.applyDirectDamage(fallDmg, 'fall', false, 0, 0);
        if (this.dead) {
          return;
        }
      }
    }

    // Drink health potion via Q or H.
    if (this.input.wasKeyPressed('KeyQ') || this.input.wasKeyPressed('KeyH')) {
      const consumed = this.inventory.drinkBestPotion(this.hp, this.maxHp);
      if (consumed) {
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + consumed.healAmount);
        this.audioManager.play('potion');
        this.eventBus.emit('player:healed', {
          amount: this.hp - before,
          hp: this.hp,
          maxHp: this.maxHp,
          source: consumed.label,
        });
      }
    }

    // Underwater drowning damage once oxygen runs dry.
    if (this.onFootMode.isSubmerged() && this.onFootMode.getOxygen() <= 0) {
      this.drownTickTimer += dt;
      if (this.drownTickTimer >= 1.0) {
        this.drownTickTimer -= 1.0;
        this.applyDirectDamage(12, 'drowning', false, 0, 0);
        if (this.dead) {
          return;
        }
      }
    } else {
      this.drownTickTimer = 0;
    }

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.comboWindowTimer > 0) {
      this.comboWindowTimer = Math.max(0, this.comboWindowTimer - dt);
    }

    if (this.onFootMode.consumeBreakOff()) {
      this.swingTimer = 0;
      this.attackCooldownTimer = 0;
    }
    const canCombat = !this.onFootMode.isSwimming() && !this.onFootMode.isDodging() && !this.onFootMode.isAcrobatic();
    const pressed = this.input.wasMousePressed(0);
    if (pressed && this.onFootMode.isDodging() && !this.onFootMode.canRollStrike()) this.swingAfterRoll = true;
    const wantSwing = pressed || (this.swingAfterRoll && canCombat);
    if (canCombat || this.onFootMode.isSwimming()) this.swingAfterRoll = false;

    // Right-click block.
    const bow = this.inventory.isBow(this.inventory.getEquippedWeapon().id);
    const wantBlock = !bow && canCombat && this.swingTimer <= 0 && !this.onFootMode.isInAir() && this.input.isMouseDown(2);
    const low = this.onFootMode.isCrouched();
    const bare = this.inventory.getEquippedWeapon().id === UNARMED_WEAPON_STATS.id;
    // Also when on-foot mode dropped it by itself (a dodge): held RMB raises the guard again at once.
    if (wantBlock !== this.blocking || wantBlock !== this.onFootMode.isBlocking() || (wantBlock && (low !== this.guardLow || bare !== this.bareGuard))) {
      this.bareGuard = bare;
      this.guardLow = low;
      this.blocking = wantBlock;
      if (wantBlock) this.animationSystem.stopUpperBody('player', 0.1);
      this.onFootMode.setBlocking(this.blocking);
      this.animationSystem.setGuarding('player', this.blocking, low ? 'low' : this.bareGuard ? 'bare' : 'blade');
    }

    // A bow in her hand: the button shoots (ItemPowers), no swing.
    if (bow && canCombat && !this.blocking && this.input.isMouseDown(0)) this.shootBow?.();
    // The second button with a bow (0x1005d990): she looks along it, nearer; pressed again: back.
    if (!bow || !canCombat) this.onFootMode.lookAlong(null);
    else if (this.input.wasMousePressed(2)) this.onFootMode.lookAlong(this.onFootMode.isLookingAlong() ? null : this.bowView());

    // Left-click melee swing with 3-hit combo window.
    if (!bow && (canCombat || this.onFootMode.canRollStrike()) && this.attackCooldownTimer <= 0 && wantSwing) {
      this.blocking = false;
      this.onFootMode.setBlocking(false);
      this.animationSystem.setGuarding('player', false);

      this.onFootMode.faceCameraForward();
      this.onFootMode.getForward(playerForward);
      if (this.onFootMode.swingMotion() === 'planted') this.aimAtNearestEnemy(playerPos, playerForward); // on the run she goes where the mouse points
      this.onFootMode.getForward(playerForward);

      if (this.comboWindowTimer > 0) {
        this.comboStep = (this.comboStep + 1) % 3;
      } else {
        this.comboStep = 0;
      }

      const weapon = this.inventory.getEquippedWeapon();
      // The original times a swing by its attack clip (Rynn's 0.87-0.93 s, measured from the game files): it plays at
      // its own length and the next swing starts when it ends. Older bundles without the clip keep the estimate.
      // From a run or strafe the original swings with the arms only while the legs keep running (upper-body clips);
      // from standing, the full-body swing. Bundles without the upper-body clips keep the full-body one.
      const motion = this.onFootMode.swingMotion();
      const bothHands = this.twoHanded.has(weapon.id) && this.animationSystem.getClipDuration('player', TWO_HAND_UB) !== null;
      const swing = (bothHands ? TWO_HAND_SWINGS : ONE_HAND_SWINGS)[this.comboStep];
      const special = this.onFootMode.attackMove(bothHands);
      const move = special && (special.field === null || weapon.id !== UNARMED_WEAPON_STATS.id) &&
        this.animationSystem.getClipDuration('player', special.clip) !== null ? special : null;
      this.specialFactor = move?.field ? this.specialDamage[move.field] ?? 1 : 0;
      const ubClip = move ? (move.upper ? move.clip : null) : motion === 'forward' ? (bothHands ? TWO_HAND_UB : UB_SWINGS[this.comboStep]) : motion === 'planted' ? null : UB_SIDE_SWINGS[motion];
      const ubLength = ubClip ? this.animationSystem.getClipDuration('player', ubClip) : null;
      const upperBody = !!ubClip && !!ubLength && ubLength > 0.1;
      const clipLength = upperBody ? ubLength : this.animationSystem.getClipDuration('player', move?.clip ?? swing);
      // Each weapon has its own speed ("Weapon Speed", 0x100e12d0): a hammer 0.8, a long sword 0.9, a scimitar 1.2.
      const rate = weapon.id === UNARMED_WEAPON_STATS.id ? 1 : this.weaponSpeeds[weapon.id] || 1;
      this.swingDuration = clipLength && clipLength > 0.1 ? clipLength / rate : Math.min(0.42, Math.max(0.24, weapon.attackCooldown * 0.85));
      this.swingTimer = this.swingDuration;
      const played = upperBody && ubClip ? ubClip : move?.clip ?? swing;
      this.strikes = clipLength && STRIKES[played] ? STRIKES[played].map(([from, to]) => [from / rate, Math.min(to / rate, this.swingDuration)])
        : [[this.swingDuration * 0.2, this.swingDuration * 0.68]]; // (older bundles without the clip)
      this.strikeAt = -1;
      this.gruntAt = Infinity;
      this.attackCooldownTimer = clipLength && clipLength > 0.1 ? this.swingDuration : weapon.attackCooldown;
      this.comboWindowTimer = this.attackCooldownTimer + 0.55;
      this.swingHitIds.clear();
      this.enemyManager.onPlayerSwing(playerPos); // Wartoks that see it coming may duck

      if (upperBody && ubClip) {
        this.animationSystem.playUpperBody('player', ubClip, this.swingDuration, undefined, true);
      } else {
        this.animationSystem.playAction('player', COMBO_ANIMS[this.comboStep], this.swingDuration, move?.clip ?? swing, true);
      }
      this.onFootMode.startAttack(this.swingDuration);
      if (move && !move.upper) this.onFootMode.carryAttack(move.clip, rate);
    }

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const elapsed = this.swingDuration - this.swingTimer;

      for (let n = 0; n < this.strikes.length; n += 1) {
        // (a strike shorter than a slow picture still comes once)
        if (elapsed < this.strikes[n][0] || (elapsed > this.strikes[n][1] && this.strikeAt >= n)) continue;
        if (this.strikeAt < n) this.beginStrike(n);
        this.evaluatePlayerSwingHits(playerPos, playerForward);
      }
      if (elapsed >= this.gruntAt) {
        this.gruntAt = Infinity;
        const grunts = this.originalSounds.grunts;
        if (grunts.length && Math.random() < GRUNT_CHANCE) this.cry(grunts[Math.floor(Math.random() * grunts.length)], true);
      }
    }
  }

  /** The blade goes live: it swooshes, and can hurt everybody once more. */
  private beginStrike(n: number): void {
    this.strikeAt = n;
    this.swingHitIds.clear();
    this.metWall = false;
    this.bladeWas.known = false;
    this.gruntAt = this.strikes[n][0] + Math.random() * GRUNT_LATER_S;
    const weapon = this.inventory.getEquippedWeapon();
    if (weapon.id === UNARMED_WEAPON_STATS.id) return; // a punch makes no blade sound
    const swooshes = this.originalSounds.swooshes[weapon.id];
    if (swooshes?.length) this.audioManager.playFile(swooshes[Math.floor(Math.random() * swooshes.length)]);
    else this.audioManager.play('sword_swing');
  }

  private weaponSpeeds: Record<string, number> = {};
  setWeaponSpeeds(speeds: Record<string, number>): void {
    this.weaponSpeeds = speeds;
  }

  readonly hitSounds: HitSounds;
  /** Set by the engine: the model of a dragon or another thing that is no creature on foot; what the blade meets on its way through the level. */
  modelOf: ((id: string) => THREE.Object3D | null) | null = null;
  bladeMeets: ((from: THREE.Vector3, to: THREE.Vector3) => { point: THREE.Vector3; surface?: string } | null) | null = null;
  private readonly _grip = new THREE.Vector3();
  private readonly _tip = new THREE.Vector3();

  /**
   * Whom her blade touches. In the original the weapon is a thing of its own that meets the others' bodies while it is live (0x100deac0,
   * 0x100dee50); until 26 Dec 2026 everybody in a wedge of up to 3.2 m was struck, while the axe's blade reaches 1.2 to 1.5 m.
   * `sweep`: points of the blade now and half a step ago, from the grip to the tip; empty without a weapon in her hand (then the wedge).
   */
  private readonly sweep: THREE.Vector3[] = [];
  private readonly bladeWas = { grip: new THREE.Vector3(), tip: new THREE.Vector3(), known: false };

  private traceBlade(feet: THREE.Vector3): void {
    this.sweep.length = 0;
    const was = this.bladeWas;
    if (!this.onFootMode.bladeNow(this._grip, this._tip, feet)) {
      was.known = false;
      return;
    }
    for (let k = 1; k <= 4; k += 1) this.sweep.push(new THREE.Vector3().lerpVectors(this._grip, this._tip, k / 4));
    if (was.known) for (let k = 1; k <= 4; k += 1) this.sweep.push(new THREE.Vector3().lerpVectors(was.grip, was.tip, k / 4).lerp(this.sweep[k - 1], 0.5));
    was.grip.copy(this._grip);
    was.tip.copy(this._tip);
    was.known = true;
  }

  /** Seen from above only: the height is judged by the callers, so that a spider on the floor can still be struck standing (ours). */
  private bladeTouches(at: THREE.Vector3, radius: number): boolean {
    return this.sweep.some((p) => Math.hypot(p.x - at.x, p.z - at.z) <= radius + BLADE_THICK);
  }

  private readonly bonesOf = new WeakMap<THREE.Object3D, THREE.Object3D[]>();
  private readonly _bone = new THREE.Vector3();

  /**
   * 0x100deac0 lets the weapon meet the creature's own body, not a circle round its middle: a scavenger's head is 1 m ahead of it
   * (circle 0.5 m), and she fought one to her death without a hit. Seen from above, like `bladeTouches`.
   */
  private bladeMeetsLimb(root: THREE.Object3D, height = false): boolean {
    let bones = this.bonesOf.get(root);
    if (!bones) {
      const found: THREE.Object3D[] = [];
      root.traverse((o) => {
        if ((o as THREE.Bone).isBone) found.push(o);
      });
      if (found.length) this.bonesOf.set(root, found); // (none yet: its model is still loading)
      bones = found;
    }
    root.updateWorldMatrix(true, true);
    return bones.some((b) => {
      this._bone.setFromMatrixPosition(b.matrixWorld);
      return height ? this.sweep.some((p) => p.distanceTo(this._bone) <= LIMB_THICK + BLADE_THICK) : this.bladeTouches(this._bone, LIMB_THICK);
    });
  }

  /** What she strikes sounds by what it is made of, where the blade is. */
  private bladeSound(root: THREE.Object3D | null, near: THREE.Vector3, height: number): void {
    if (this.onFootMode.bladeLine(this._grip, this._tip)) this._grip.lerp(this._tip, 0.6);
    else this._grip.copy(near).setY(near.y + height * 0.6);
    this.hitSounds.strike(root, this._grip);
  }

  /** For a loaded game. */
  setHp(hp: number): void {
    this.hp = Math.max(1, Math.min(this.maxHp, Math.round(hp)));
  }

  getHp(): number {
    return this.hp;
  }

  getMaxHp(): number {
    return this.maxHp;
  }

  isDead(): boolean {
    return this.dead;
  }

  /** Set by the engine: Rynn's bow; what her blade does besides the cut (Flame Sword, Ice Sword). */
  shootBow: (() => void) | null = null;
  /** "Zoomed FOV" of the bow in her hand. */
  bowView: () => number = () => 40;
  bladeHit: ((enemyId: string) => void) | null = null;
  /** The invulnerability potion works. */
  shielded = false;

  /** Set by the engine: hits flying enemies and returns how many. */
  flyerStrike: ((at: THREE.Vector3, forward: THREE.Vector3, range: number, cosArc: number, minY: number, maxY: number, damage: number, struck: Set<string>) => number) | null = null;

  isSwinging(): boolean {
    return this.swingTimer > 0;
  }

  isBlocking(): boolean {
    return this.blocking;
  }

  /** Turn to the closest living enemy in front of the camera and just outside weapon range. */
  private aimAtNearestEnemy(playerPos: THREE.Vector3, forward: THREE.Vector3): void {
    const reach = this.inventory.getEquippedWeapon().range + 1.6;
    const enemies = this.enemyManager.getEnemies();
    let best = Infinity;
    let bestX = 0;
    let bestZ = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.state === 'dead' || Math.abs(enemy.position.y - playerPos.y) > 2) {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const inFront = dx * forward.x + dz * forward.z > dist * 0.2;
      if (dist > 0.2 && dist < best && dist <= reach + enemy.hitRadius && inFront) {
        best = dist;
        bestX = dx;
        bestZ = dz;
      }
    }
    if (best < Infinity) {
      this.onFootMode.faceTowards(bestX, bestZ);
    }
  }

  private evaluatePlayerSwingHits(playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    const weapon = this.inventory.getEquippedWeapon();
    // 0x100dee50: a blow does the weapon's "Damage Maximum" times the special attack's factor, rounded down. No chance in it, and
    // the third of a row does no more than the first (ours did 35 % more; owner: "Battle Axe one shots everyone").
    const damage = Math.floor(weapon.damage * (this.specialFactor || 1) + 1e-6);
    const halfArcRad = weapon.arcDeg * 0.5 * DEG_TO_RAD;
    const cosHalfArc = Math.cos(halfArcRad);

    const swingOriginY = playerPos.y + 1.0;
    const minReachY = swingOriginY - weapon.verticalReachLow;
    const maxReachY = swingOriginY + 1.15;

    this.traceBlade(playerPos);
    const bladed = this.sweep.length > 0;
    const hitsBefore = this.swingHitIds.size;
    // The blade goes into the ground, a wall or a post: it sounds like that, once a strike (0x100dfb70).
    if (!this.metWall && this.bladeMeets && this.onFootMode.bladeLine(this._grip, this._tip)) {
      const met = this.bladeMeets(this._grip, this._tip);
      if (met) {
        this.metWall = true;
        this.hitSounds.play(met.surface || 'dirt', met.point);
      }
    }

    // 1. Check enemies (using verticalReachLow so low spiders on the floor are hit reliably).
    const enemies = this.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      const body = enemy.state === 'dead';
      if ((body && !this.enemyManager.isBody(enemy.id)) || this.swingHitIds.has(enemy.id)) {
        continue;
      }

      const targetBottomY = enemy.position.y;
      const targetTopY = enemy.position.y + (body ? BODY_TOP : enemy.hitHeight);
      if (targetTopY < minReachY || targetBottomY > maxReachY) {
        continue;
      }

      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxDist = weapon.range + enemy.hitRadius;
      if (dist > maxDist || (bladed && !body && !this.bladeTouches(enemy.position, enemy.hitRadius) && !this.bladeMeetsLimb(enemy.root))) {
        continue;
      }

      if (dist > 0.35 && (!bladed || body)) {
        const dot = (dx * playerForward.x + dz * playerForward.z) / dist;
        if (dot < cosHalfArc - 0.15) {
          continue;
        }
      }

      if (this.walled(playerPos, 1.0, enemy.position, body ? BODY_TOP : enemy.hitHeight * 0.6, enemy.hitRadius)) {
        continue; // a wall between them
      }
      if (body) {
        this.swingHitIds.add(enemy.id);
        this.enemyManager.strikeBody(enemy.id, damage, dx, dz, weapon.id !== UNARMED_WEAPON_STATS.id);
        this.bladeSound(enemy.root, enemy.position, BODY_TOP);
        continue;
      }
      if (this.enemyManager.isDucking(enemy.id)) {
        // Down there only a blade that comes as low meets it, a stab or a blow from above (0x100deac0: the weapon against the body as it is).
        if (!bladed || !this.bladeMeetsLimb(enemy.root, true)) continue;
      }

      this.swingHitIds.add(enemy.id);
      this.enemyManager.applyDamage(enemy.id, damage, 'player', dx, dz, weapon.id !== UNARMED_WEAPON_STATS.id, this.piercing.has(weapon.id));
      this.bladeHit?.(enemy.id);
      this.bladeSound(enemy.root, enemy.position, enemy.hitHeight);
      const share = this.healthSteal[weapon.id] ?? 0;
      if (share > 0 && !this.dead && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + (damage * share) / 100);
    }

    // Flying enemies that come within reach of the blade.
    const before = new Set(this.swingHitIds);
    const flyerHits = this.flyerStrike?.(playerPos, playerForward, weapon.range, cosHalfArc - 0.15, minReachY, maxReachY, damage, this.swingHitIds) ?? 0;
    if (flyerHits > 0) {
      const id = [...this.swingHitIds].find((x) => !before.has(x));
      this.bladeSound((id !== undefined && this.modelOf?.(id)) || null, playerPos, 1.6);
    }

    // 2. Check destructible props (barrels/crates).
    const destructibles = this.interactables.getDestructibles();
    for (let i = 0; i < destructibles.length; i += 1) {
      const prop = destructibles[i];
      if (!prop.alive || this.swingHitIds.has(prop.id)) {
        continue;
      }

      const targetBottomY = prop.position.y;
      const targetTopY = prop.position.y + prop.height;
      if (targetTopY < minReachY || targetBottomY > maxReachY) {
        continue;
      }

      const dx = prop.position.x - playerPos.x;
      const dz = prop.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxDist = weapon.range + prop.hitRadius;
      if (dist > maxDist || (bladed && !this.bladeTouches(prop.position, prop.hitRadius))) {
        continue;
      }

      if (dist > 0.35 && !bladed) {
        const dot = (dx * playerForward.x + dz * playerForward.z) / dist;
        if (dot < cosHalfArc - 0.18) {
          continue;
        }
      }

      if (this.walled(playerPos, 1.0, prop.position, prop.height * 0.6, prop.hitRadius)) continue;
      this.swingHitIds.add(prop.id);
      this.bladeSound((prop as { root?: THREE.Object3D }).root ?? null, prop.position, prop.height);
      this.interactables.damageDestructible(prop.id, damage);
    }

    if (bladed) this.cutPieces?.((at, radius) => this.bladeTouches(at, radius), damage, this.swingHitIds);

    if (this.swingHitIds.size > hitsBefore) this.inventory.wearEquipped(this.swingHitIds.size - hitsBefore);
  }

  /** Loose pieces and severed limbs in the blade's way. */
  cutPieces: ((touches: (at: THREE.Vector3, radius: number) => boolean, damage: number, already: Set<string>) => void) | null = null;

  private resolveEnemyAttack(attacker: EnemyActor): void {
    const fwdX = -Math.sin(attacker.facingYaw);
    const fwdZ = -Math.cos(attacker.facingYaw);
    const cosHalfArc = Math.cos(attacker.attackArcDeg * 0.5 * DEG_TO_RAD);

    // 1. Check hit against player in simulation space (a weapon: once it touches her).
    if (!this.dead && attacker.contact !== 'swing' && !(attacker.byTouch && attacker.foe)) { // claws at another creature do not touch her
      this.onFootMode.getFeetPosition(this._enemyTargetPos);
      const dx = this._enemyTargetPos.x - attacker.position.x;
      const dy = this._enemyTargetPos.y - attacker.position.y;
      const dz = this._enemyTargetPos.z - attacker.position.z;
      const dist = Math.hypot(dx, dz);
      const maxDist = attacker.attackRange + 0.35;

      const touched = attacker.byTouch || attacker.contact === 'touched';
      if (touched || (dist <= maxDist && Math.abs(dy) <= 1.8 && !this.walled(attacker.position, attacker.hitHeight * 0.7, this._enemyTargetPos, 1.0, 0.35))) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (touched || dot >= cosHalfArc - 0.1) {
          if (!this.onFootMode.isInvulnerable()) {
            // A piercing weapon goes through Rynn's armour too (0x10082db0).
            const armorMult = attacker.kind?.pierces ? 1 : this.inventory.getArmorDamageMultiplier();
            const raw = (attacker.partDamage ?? attacker.damage) * armorMult;
            const amount = this.blocking
              ? Math.max(1, Math.round(raw * (1 - (this.bareGuard ? BARE_BLOCK : this.blockDamageReduction))))
              : Math.max(1, Math.round(raw));
            // F3: a blocked hit does not push Rynn. No class field gives such a push and her block clip has no step,
            // so the old 2.2 m/s made her slide with her feet still (owner: "she slides backwards while blocking").
            const knockScale = dist > 0.05 && !this.blocking ? 4.2 / dist : 0;
            const swing = this.animationSystem.clipSwing(attacker.id, attacker.runningStrike ? 'ub_strike' : attacker.moveClip);
            const heavy = Math.floor(Math.random() * 100) + 1 <= (attacker.kind?.heavyHitPct ?? 0);
            const bladed = attacker.contact === 'touched' && !attacker.byTouch && attacker.partDamage == null;
            if (bladed && !(this.blocking && !this.bareGuard)) {
              // Its weapon on her: flesh, or the mail she wears (0x100df770 is the same for every weapon).
              this._grip.copy(this._enemyTargetPos).lerp(attacker.position, 0.2).setY(this._enemyTargetPos.y + 1.1);
              this.hitSounds.strike(this.animationSystem.rootOf('player'), this._grip);
            }
            this.applyDirectDamage(amount, attacker.id, this.blocking, dx * knockScale, dz * knockScale, swing, heavy);
          }
        }
      }
    }

    if (attacker.contact === 'touched' && !(attacker.byTouch && (attacker.foe || attacker.friendlyFire))) return; // the others were asked at the height of the swing

    // 2. Friendly fire (e.g. Wartoks accidentally hitting nearby enemies or smashing barrels).
    const foe = attacker.foe?.id ?? null; // one that struck it: it means to hit it
    if (!attacker.friendlyFire && !foe) {
      return;
    }

    const ffDamage = Math.max(1, Math.round(attacker.damage)); // 0x100dee50: a blow does the same to everybody
    const enemies = this.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i += 1) {
      const other = enemies[i];
      if (other.id === attacker.id || other.state === 'dead' || (!attacker.friendlyFire && other.id !== foe)) {
        continue;
      }
      const dx = other.position.x - attacker.position.x;
      const dy = other.position.y - attacker.position.y;
      const dz = other.position.z - attacker.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= attacker.attackRange + other.hitRadius && Math.abs(dy) <= 1.8 && !this.walled(attacker.position, attacker.hitHeight * 0.7, other.position, other.hitHeight * 0.6, other.hitRadius)) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (dot >= cosHalfArc - 0.12) {
          this.enemyManager.applyDamage(other.id, ffDamage, attacker.id, dx, dz);
          this._grip.copy(other.position).setY(other.position.y + other.hitHeight * 0.6);
          this.hitSounds.strike(other.root, this._grip);
        }
      }
    }
    const flyer = foe === null ? null : this.enemyManager.flyers?.find(foe) ?? null;
    if (flyer && !flyer.dead) {
      const p = flyer.root.position, dx = p.x - attacker.position.x, dz = p.z - attacker.position.z, dist = Math.hypot(dx, dz);
      const low = p.y - flyer.radius - attacker.position.y;
      if (dist <= attacker.attackRange + flyer.radius && low <= attacker.hitHeight + 0.5 && (dist < 0.25 || (dx * fwdX + dz * fwdZ) / dist >= cosHalfArc - 0.12)) this.enemyManager.flyers?.hurt(foe as string, ffDamage, attacker.id);
    }
    if (!attacker.friendlyFire) return;

    const destructibles = this.interactables.getDestructibles();
    for (let i = 0; i < destructibles.length; i += 1) {
      const prop = destructibles[i];
      if (!prop.alive) {
        continue;
      }
      const dx = prop.position.x - attacker.position.x;
      const dy = prop.position.y - attacker.position.y;
      const dz = prop.position.z - attacker.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= attacker.attackRange + prop.hitRadius && Math.abs(dy) <= 1.8 && !this.walled(attacker.position, attacker.hitHeight * 0.7, prop.position, prop.height * 0.6, prop.hitRadius)) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (dot >= cosHalfArc - 0.12) {
          this.interactables.damageDestructible(prop.id, ffDamage);
        }
      }
    }
  }

  /** Set by the engine: does a ray from one point to another meet a wall, a closed door or a prop? */
  wallBetween: ((from: THREE.Vector3, to: THREE.Vector3) => boolean) | null = null;
  /** Set by the engine: Rynn bleeds; true: nothing is left of her. */
  bleeds: ((healthLeft: number, dirX: number, dirZ: number) => boolean) | null = null;

  private readonly _wallFrom = new THREE.Vector3();
  private readonly _wallTo = new THREE.Vector3();

  /** A wall stands between a striker and what it strikes at. Two lines, level and high: a low ledge does not shield. */
  private walled(from: THREE.Vector3, fromUp: number, to: THREE.Vector3, toUp: number, radius: number): boolean {
    if (!this.wallBetween) return false;
    const dx = to.x - from.x, dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    const free = dist - radius;
    if (free <= 0.05) return false;
    const share = free / dist;
    for (const lift of [0, 0.45]) {
      this._wallFrom.set(from.x, from.y + fromUp + lift, from.z);
      const y = to.y + toUp;
      this._wallTo.set(from.x + dx * share, this._wallFrom.y + (y - this._wallFrom.y) * share, from.z + dz * share);
      if (!this.wallBetween(this._wallFrom, this._wallTo)) return false;
    }
    return true;
  }

  /** Damage from things that are not a melee enemy, such as fireballs. */
  hurt(amount: number, sourceId: string): void {
    if (amount > 0 && !this.dead && !this.onFootMode.isInvulnerable()) {
      const scaled = amount * (this.piercing.has(sourceId) ? 1 : this.inventory.getArmorDamageMultiplier());
      // A trap hurts in every picture: she cries out once for it, not thirty times a second.
      const now = this.clock;
      this.hushed = sourceId === this.lastHurtBy && now - this.lastHurtAt < HURT_AGAIN_S;
      if (!this.hushed) this.lastHurtAt = now;
      this.lastHurtBy = sourceId;
      this.applyDirectDamage(Math.max(1, Math.round(scaled)), sourceId, false, 0, 0);
      this.hushed = false;
    }
  }

  private clock = 0;
  private hushed = false;
  private lastHurtBy = '';
  private lastHurtAt = -1;

  /** A giant can pick her up: not while a cheat, a potion or a roll protects her. */
  canBeGrabbed(): boolean {
    return !this.invulnerable && !this.shielded && !this.onFootMode.isInvulnerable();
  }

  /** The original's heavy blow (a giant's strike near her): her heavy flinch, whatever she was doing. */
  heavyHit(): void {
    if (this.dead || this.invulnerable || this.shielded || this.onFootMode.isInvulnerable()) return;
    this.reel(5);
  }

  /** A heavy flinch (REACTIONS 1, 3, 5): it breaks off her swing, and she is not her own master until it ends. */
  private reel(which: number): void {
    const own = REACTION_CLIPS[which];
    const clip = this.animationSystem.getClipDuration('player', own) ? own : 'hit';
    const seconds = this.animationSystem.getClipDuration('player', clip) ?? 0.8;
    this.swingTimer = 0;
    this.reacting = seconds;
    this.onFootMode.reel(clip, seconds);
    this.animationSystem.playAction('player', 'hit', seconds, clip);
  }

  /** 0x1006b790: the flinch that fits the swing which hit her. */
  private flinch(swing: number, heavy: boolean, fell = false): void {
    // None in the water, in the air, in a roll or during another one; crouching never a heavy one.
    const free = this.reacting <= 0 && this.onFootMode.canFlinch();
    const which = 2 * swing + (heavy && free && !this.onFootMode.isCrouched() ? 1 : 0);
    const cries = this.reactionSounds[which];
    if (fell && this.landingSound) this.cry(this.landingSound, false);
    else if (cries?.length) this.cry(cries[Math.floor(Math.random() * cries.length)]);
    else this.audioManager.play('player_hurt');
    if (!free) return;
    if (which % 2) {
      this.reel(which);
      return;
    }
    const own = REACTION_CLIPS[which];
    const clip = this.animationSystem.getClipDuration('player', own) ? own : 'hit';
    const seconds = this.animationSystem.getClipDuration('player', clip) ?? 0.22;
    this.reacting = seconds;
    this.animationSystem.playUpperBody('player', clip, seconds); // her legs go on
  }

  /** Dev cheat (dev/Cheats.ts): no damage. */
  invulnerable = false;
  /** While she rises after her death (SoulReturn) nothing hurts her. */
  rising = false;

  /** Arokh was shot down: the bond kills her with him, whatever protects her. */
  dieWithArokh(): void {
    if (this.dead || this.invulnerable || this.rising) return;
    this.shielded = false;
    // She feels his death first: the heavy flinch, bleeding, and then hers.
    this.heavyHit();
    this.audioManager.play('player_hurt');
    this.bleeds?.(1, 0, 0);
    this.bondPain = this.animationSystem.getClipDuration('player', 'reel_big') ?? 0.9;
  }

  /** Seconds left of what she feels when Arokh dies; at its end she dies. */
  private bondPain = 0;

  private stepBond(dt: number): void {
    this.clock += dt;
    this.reacting = Math.max(0, this.reacting - dt);
    if (this.bondPain <= 0) return;
    this.bondPain -= dt;
    if (this.bondPain > 0) return;
    this.bleeds?.(1, 0, 0);
    this.applyDirectDamage(this.hp, 'bond', false, 0, 0);
  }

  private applyDirectDamage(
    amount: number,
    sourceId: string,
    blocked: boolean,
    knockVx: number,
    knockVz: number,
    swing = 0,
    heavy = false,
  ): void {
    if (this.invulnerable || this.rising || (this.shielded && sourceId !== 'drowning')) {
      return; // dev cheat: god mode, or the invulnerability potion
    }
    const healthLeft = this.hp - amount;
    this.hp = Math.max(0, healthLeft);
    const parried = blocked && !this.bareGuard; // bare arms stop no blade: it wounds her, only less
    const wound = !parried && sourceId !== 'fall' && sourceId !== 'drowning' && sourceId !== 'bond';
    const torn = wound && this.bleeds?.(healthLeft, knockVx, knockVz) === true;

    if (parried) {
      this.onFootMode.getFeetPosition(this._grip);
      this.hitSounds.play('sword', this._grip.setY(this._grip.y + 1.2)); // blade on blade: all five of the original's, not always "sword01"
    } else if (blocked && this.hp > 0) {
      this.audioManager.play('player_hurt'); // she keeps her guard up
    } else if (this.hushed && this.hp > 0) {
      // the same trap as a moment ago
    } else if (this.hp > 0 && amount > 1) {
      this.flinch(swing, heavy, sourceId === 'fall');
    } else if (sourceId === 'fall' && this.landingSound) {
      this.cry(this.landingSound, false);
    } else {
      this.audioManager.play('player_hurt');
    }
    if (wound) this.inventory.wearArmor();

    // (No push: the original's hit code, 0x1006b330 to 0x10079cb0, never touches her speed; a heavy flinch steps back by itself.)

    this.eventBus.emit('player:damaged', {
      amount,
      hp: this.hp,
      maxHp: this.maxHp,
      blocked,
      sourceId,
    });

    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      this.blocking = false;
      this.swingTimer = 0;
      this.onFootMode.setDead(true);
      this.animationSystem.setGuarding('player', false);
      // Under water the original has its own clip and sound: "Drown" and "Drown Sound" (class fields 54, 55).
      const drown = sourceId === 'drowning' ? this.animationSystem.getClipDuration('player', 'drown') : null;
      const deathDur = drown ?? this.animationSystem.getClipDuration('player', 'death') ?? 1.2;
      this.animationSystem.playAction('player', 'death', deathDur, drown !== null ? 'drown' : undefined);
      if (drown !== null && this.drownSound) this.audioManager.playVoice(this.drownSound);
      else this.audioManager.play('death');
      if (torn) this.onFootMode.hideBody();
      this.eventBus.emit('player:died', { sourceId });
    }
  }
}
