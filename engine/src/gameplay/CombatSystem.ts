import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type { PlayerBalance } from '../core/types';
import type { OnFootMode } from '../modes/onfoot/OnFootMode';
import type { ActionAnimState, AnimationSystem } from '../render/AnimationSystem';
import type { EnemyActor, EnemyManager } from './EnemyAI';
import type { InteractableSystem } from './InteractableSystem';
import { UNARMED_WEAPON_STATS, type Inventory } from './Inventory';

const DEG_TO_RAD = Math.PI / 180;
/** Share of swings with a grunt: an estimate, the original picks per attack animation. */
const GRUNT_CHANCE = 0.6;
const COMBO_ANIMS: readonly ActionAnimState[] = ['attack_1', 'attack_2', 'attack_3'];
/** The original's upper-body swings (Rynn's "OneHand UB1-3", "Strafe Attack L/R UB"), for swings from a run or strafe. */
const UB_SWINGS: readonly string[] = ['ub_swing_1', 'ub_swing_2', 'ub_swing_3'];
const UB_SIDE_SWINGS = { left: 'ub_side_swing_l', right: 'ub_side_swing_r' } as const;
const COMBO_MULT: readonly number[] = [1.0, 1.1, 1.35];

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
  private hp = 100;
  private dead = false;
  private blocking = false;
  private blockDamageReduction = 0.65;
  private fallDamageSpeed = 12.4;
  private fallDeathSpeed = 19.0;

  private comboStep = 0;
  private swingTimer = 0;
  private swingDuration = 0.36;
  private hitActiveStart = 0.08;
  private hitActiveEnd = 0.24;
  private attackCooldownTimer = 0;
  private comboWindowTimer = 0;
  private drownTickTimer = 0;

  private readonly swingHitIds = new Set<string>();
  private readonly slashGeo: THREE.RingGeometry;
  private readonly slashMat: THREE.MeshBasicMaterial;
  private readonly slashMesh: THREE.Mesh;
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
    this.eventBus = eventBus;

    this.slashGeo = new THREE.RingGeometry(0.85, 1.85, 16, 1, -Math.PI * 0.38, Math.PI * 0.76);
    this.slashGeo.rotateX(-Math.PI * 0.5);
    this.slashGeo.rotateY(Math.PI * 0.5);
    this.slashMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.slashMesh = new THREE.Mesh(this.slashGeo, this.slashMat);
    this.slashMesh.position.set(0, 1.02, 0);
    this.slashMesh.visible = false;
    this.onFootMode.getAvatarGroup().add(this.slashMesh);

    this.resolveEnemyAttackBound = this.resolveEnemyAttack.bind(this);
    this.setBalance(playerBalance);
    this.reset();
  }

  /** Rynn's "Attack Grunts" and each weapon's "Swoosh Sounds", from classes.json. */
  private originalSounds: { grunts: string[]; swooshes: Record<string, string[]> } = { grunts: [], swooshes: {} };

  setOriginalSounds(grunts: string[], swooshes: Record<string, string[]>): void {
    this.originalSounds = { grunts, swooshes };
  }

  setBalance(playerBalance: PlayerBalance): void {
    this.maxHp = Math.max(1, playerBalance.maxHp.value);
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
    this.slashMesh.visible = false;
    this.slashMat.opacity = 0;
    this.onFootMode.consumeFallImpactSpeed();
    this.onFootMode.setBlocking(false);
    this.onFootMode.setDead(false);
    this.animationSystem.setGuarding('player', false);
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    if (this.dead) {
      this.onFootMode.consumeFallImpactSpeed();
      this.slashMesh.visible = false;
      return;
    }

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
        this.audioManager.play('potion', 0.85);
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

    const canCombat = !this.onFootMode.isSwimming() && !this.onFootMode.isDodging();

    // Right-click block.
    const wantBlock = canCombat && this.swingTimer <= 0 && this.input.isMouseDown(2);
    // Also when on-foot mode dropped it by itself (a dodge): held RMB raises the guard again at once.
    if (wantBlock !== this.blocking || wantBlock !== this.onFootMode.isBlocking()) {
      this.blocking = wantBlock;
      if (wantBlock) this.animationSystem.stopUpperBody('player', 0.1);
      this.onFootMode.setBlocking(this.blocking);
      this.animationSystem.setGuarding('player', this.blocking);
    }

    // Left-click melee swing with 3-hit combo window.
    if (canCombat && this.attackCooldownTimer <= 0 && this.input.wasMousePressed(0)) {
      this.blocking = false;
      this.onFootMode.setBlocking(false);
      this.animationSystem.setGuarding('player', false);

      this.onFootMode.faceCameraForward();
      this.onFootMode.getForward(playerForward);
      this.aimAtNearestEnemy(playerPos, playerForward);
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
      const ubClip = motion === 'forward' ? UB_SWINGS[this.comboStep] : motion === 'planted' ? null : UB_SIDE_SWINGS[motion];
      const ubLength = ubClip ? this.animationSystem.getClipDuration('player', ubClip) : null;
      const upperBody = !!ubClip && !!ubLength && ubLength > 0.1;
      const clipLength = upperBody ? ubLength : this.animationSystem.getClipDuration('player', COMBO_ANIMS[this.comboStep]);
      this.swingDuration = clipLength && clipLength > 0.1 ? clipLength : Math.min(0.42, Math.max(0.24, weapon.attackCooldown * 0.85));
      this.swingTimer = this.swingDuration;
      this.hitActiveStart = this.swingDuration * 0.2; // hit window inside the swing: estimate
      this.hitActiveEnd = this.swingDuration * 0.68;
      this.attackCooldownTimer = clipLength && clipLength > 0.1 ? this.swingDuration : weapon.attackCooldown;
      this.comboWindowTimer = this.attackCooldownTimer + 0.55;
      this.swingHitIds.clear();
      this.enemyManager.onPlayerSwing(playerPos, playerForward); // Wartoks that see it coming may duck

      if (upperBody && ubClip) {
        this.animationSystem.playUpperBody('player', ubClip, this.swingDuration);
      } else {
        this.animationSystem.playAction('player', COMBO_ANIMS[this.comboStep], this.swingDuration);
      }
      this.onFootMode.startAttack(this.swingDuration);
      // Empty hands: no blade, so no swoosh and no slash arc (the swing still hits, with the unarmed numbers).
      const armed = weapon.id !== UNARMED_WEAPON_STATS.id;
      const swooshes = this.originalSounds.swooshes[weapon.id];
      if (!armed) {
        // nothing: a punch makes no blade sound
      } else if (swooshes?.length) {
        this.audioManager.playFile(swooshes[Math.floor(Math.random() * swooshes.length)], 0.75, 0.95 + Math.random() * 0.1);
      } else {
        this.audioManager.play('sword_swing', 0.85, 0.08);
      }
      const grunts = this.originalSounds.grunts;
      if (grunts.length && Math.random() < GRUNT_CHANCE) {
        this.audioManager.playFile(grunts[Math.floor(Math.random() * grunts.length)], 0.8);
      }

      const scaleFactor = weapon.range / 2.2;
      this.slashMesh.scale.set(scaleFactor, 1, scaleFactor);
      this.slashMesh.rotation.z = this.comboStep === 0 ? -0.18 : this.comboStep === 1 ? 0.22 : 0.78;
      this.slashMesh.visible = armed;
    }

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const elapsed = this.swingDuration - this.swingTimer;

      if (elapsed >= this.hitActiveStart && elapsed <= this.hitActiveEnd) {
        const u = (elapsed - this.hitActiveStart) / Math.max(0.01, this.hitActiveEnd - this.hitActiveStart);
        this.slashMat.opacity = Math.sin(u * Math.PI) * (this.comboStep === 2 ? 0.52 : 0.36);
        this.evaluatePlayerSwingHits(playerPos, playerForward);
      } else {
        this.slashMat.opacity = 0;
      }

      if (this.swingTimer <= 0) {
        this.slashMesh.visible = false;
        this.slashMat.opacity = 0;
      }
    }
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

  isBlocking(): boolean {
    return this.blocking;
  }

  dispose(): void {
    this.onFootMode.getAvatarGroup().remove(this.slashMesh);
    this.slashGeo.dispose();
    this.slashMat.dispose();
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
    const damage = Math.round(weapon.damage * COMBO_MULT[this.comboStep]);
    const halfArcRad = weapon.arcDeg * 0.5 * DEG_TO_RAD;
    const cosHalfArc = Math.cos(halfArcRad);

    const swingOriginY = playerPos.y + 1.0;
    const minReachY = swingOriginY - weapon.verticalReachLow;
    const maxReachY = swingOriginY + 1.15;

    const hitsBefore = this.swingHitIds.size;

    // 1. Check enemies (using verticalReachLow so low spiders on the floor are hit reliably).
    const enemies = this.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.state === 'dead' || this.swingHitIds.has(enemy.id)) {
        continue;
      }

      const targetBottomY = enemy.position.y;
      const targetTopY = enemy.position.y + enemy.hitHeight;
      if (targetTopY < minReachY || targetBottomY > maxReachY) {
        continue;
      }

      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxDist = weapon.range + enemy.hitRadius;
      if (dist > maxDist) {
        continue;
      }

      if (dist > 0.35) {
        const dot = (dx * playerForward.x + dz * playerForward.z) / dist;
        if (dot < cosHalfArc - 0.15) {
          continue;
        }
      }

      if (this.enemyManager.isDucking(enemy.id)) {
        continue; // ducked under it (it ducks only for a swing from in front)
      }

      this.swingHitIds.add(enemy.id);
      this.enemyManager.applyDamage(enemy.id, damage, 'player', dx, dz);
      this.audioManager.play('hit', 0.9);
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
      if (dist > maxDist) {
        continue;
      }

      if (dist > 0.35) {
        const dot = (dx * playerForward.x + dz * playerForward.z) / dist;
        if (dot < cosHalfArc - 0.18) {
          continue;
        }
      }

      this.swingHitIds.add(prop.id);
      this.interactables.damageDestructible(prop.id, damage);
      this.audioManager.play('hit', 0.72);
    }

    // F4: the first thing a swing strikes wears the weapon by one point (once per swing, however many it hits).
    if (hitsBefore === 0 && this.swingHitIds.size > 0) {
      this.inventory.wearEquipped(1);
    }
  }

  private resolveEnemyAttack(attacker: EnemyActor): void {
    const fwdX = -Math.sin(attacker.facingYaw);
    const fwdZ = -Math.cos(attacker.facingYaw);
    const cosHalfArc = Math.cos(attacker.attackArcDeg * 0.5 * DEG_TO_RAD);

    // 1. Check hit against player in simulation space.
    if (!this.dead) {
      this.onFootMode.getFeetPosition(this._enemyTargetPos);
      const dx = this._enemyTargetPos.x - attacker.position.x;
      const dy = this._enemyTargetPos.y - attacker.position.y;
      const dz = this._enemyTargetPos.z - attacker.position.z;
      const dist = Math.hypot(dx, dz);
      const maxDist = attacker.attackRange + 0.35;

      if (dist <= maxDist && Math.abs(dy) <= 1.8) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (dot >= cosHalfArc - 0.1) {
          if (!this.onFootMode.isInvulnerable()) {
            const armorMult = this.inventory.getArmorDamageMultiplier();
            const raw = attacker.damage * armorMult;
            const amount = this.blocking
              ? Math.max(1, Math.round(raw * (1 - this.blockDamageReduction)))
              : Math.max(1, Math.round(raw));
            // F3: a blocked hit does not push Rynn. No class field gives such a push and her block clip has no step,
            // so the old 2.2 m/s made her slide with her feet still (owner: "she slides backwards while blocking").
            const knockScale = dist > 0.05 && !this.blocking ? 4.2 / dist : 0;
            this.applyDirectDamage(amount, attacker.id, this.blocking, dx * knockScale, dz * knockScale);
          }
        }
      }
    }

    // 2. Friendly fire (e.g. Wartoks accidentally hitting nearby enemies or smashing barrels).
    if (!attacker.friendlyFire) {
      return;
    }

    const ffDamage = Math.max(1, Math.round(attacker.damage * 0.85));
    const enemies = this.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i += 1) {
      const other = enemies[i];
      if (other.id === attacker.id || other.state === 'dead') {
        continue;
      }
      const dx = other.position.x - attacker.position.x;
      const dy = other.position.y - attacker.position.y;
      const dz = other.position.z - attacker.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= attacker.attackRange + other.hitRadius && Math.abs(dy) <= 1.8) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (dot >= cosHalfArc - 0.12) {
          this.enemyManager.applyDamage(other.id, ffDamage, attacker.id, dx, dz);
          this.audioManager.play('hit', 0.8);
        }
      }
    }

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
      if (dist <= attacker.attackRange + prop.hitRadius && Math.abs(dy) <= 1.8) {
        const dot = dist > 0.25 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        if (dot >= cosHalfArc - 0.12) {
          this.interactables.damageDestructible(prop.id, ffDamage);
        }
      }
    }
  }

  /** Damage from things that are not a melee enemy, such as fireballs. */
  hurt(amount: number, sourceId: string): void {
    if (!this.dead && !this.onFootMode.isInvulnerable()) {
      const scaled = amount * this.inventory.getArmorDamageMultiplier();
      this.applyDirectDamage(Math.max(1, Math.round(scaled)), sourceId, false, 0, 0);
    }
  }

  /** Dev cheat (dev/Cheats.ts): no damage. */
  invulnerable = false;

  private applyDirectDamage(
    amount: number,
    sourceId: string,
    blocked: boolean,
    knockVx: number,
    knockVz: number,
  ): void {
    if (this.invulnerable) {
      return; // dev cheat: god mode
    }
    this.hp = Math.max(0, this.hp - amount);

    if (blocked) {
      this.audioManager.play('block', 0.85);
    } else {
      this.audioManager.play('player_hurt', 0.9);
      if (this.hp > 0) {
        // The original flinch at its recorded speed: whole body when she stands, upper body while she moves on
        // (the legs keep walking, no slide).
        const flinch = this.animationSystem.getClipDuration('player', 'hit') ?? 0.22;
        if (this.onFootMode.isMovingOnGround()) this.animationSystem.playUpperBody('player', 'hit', flinch);
        else this.animationSystem.playAction('player', 'hit', flinch);
      }
    }

    if (knockVx !== 0 || knockVz !== 0) {
      this.onFootMode.applyKnockback(knockVx, knockVz);
    }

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
      this.slashMesh.visible = false;
      this.onFootMode.setDead(true);
      this.animationSystem.setGuarding('player', false);
      const deathDur = this.animationSystem.getClipDuration('player', 'death') ?? 1.2;
      this.animationSystem.playAction('player', 'death', deathDur);
      this.audioManager.play('death', 0.95);
      this.eventBus.emit('player:died', { sourceId });
    }
  }
}
