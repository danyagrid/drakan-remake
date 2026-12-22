import type { InventoryState } from './SaveSystem';
import type { EventBus } from '../core/EventBus';
import type {
  InventorySlot,
  InventorySnapshot,
  KeyItem,
  PotionKind,
  WeaponBalance,
} from '../core/types';

export const RED_POTION_HEAL = 25;
export const BLUE_POTION_HEAL = 100;

export interface ResolvedWeaponStats {
  id: string;
  displayName: string;
  damage: number;
  range: number;
  attackCooldown: number;
  arcDeg: number;
  verticalReachLow: number;
}

export const UNARMED_WEAPON_STATS: ResolvedWeaponStats = {
  id: 'unarmed',
  displayName: 'Unarmed',
  damage: 3, // no bare-hand value in the original (Rynn has no unarmed attack): an estimate below the weakest blade (5)
  range: 1.7,
  attackCooldown: 0.45,
  arcDeg: 85,
  verticalReachLow: 1.15,
};

export function formatItemName(rawId: string): string {
  const cleaned = rawId
    .replace(/^(weapon|pickup|key|item|prop)_/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!cleaned) {
    return rawId;
  }
  return cleaned
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export class Inventory {
  private readonly eventBus: EventBus;
  private weaponsBalance: Record<string, WeaponBalance>;

  private readonly ownedWeapons: string[] = [];
  private equippedWeaponId: string | null = null;
  private redPotions = 0;
  private bluePotions = 0;
  private armorValue = 0;
  private readonly keys: KeyItem[] = [];
  /** Damage of the copy she picked up, when the level set it apart from the class ("Damage Maximum" per object). */
  private weaponDamage: Record<string, number> = {};

  private snapshot: InventorySnapshot;

  constructor(eventBus: EventBus, weaponsBalance: Record<string, WeaponBalance>) {
    this.eventBus = eventBus;
    this.weaponsBalance = weaponsBalance;
    this.snapshot = this.buildSnapshot();
  }

  setWeaponsBalance(weaponsBalance: Record<string, WeaponBalance>): void {
    this.weaponsBalance = weaponsBalance;
    this.emitChanged();
  }

  reset(): void {
    this.ownedWeapons.length = 0;
    this.equippedWeaponId = null;
    this.redPotions = 0;
    this.bluePotions = 0;
    this.armorValue = 0;
    this.keys.length = 0;
    this.weaponDamage = {};
    this.emitChanged();
  }

  addWeapon(weaponId: string, placedDamage?: number): { label: string; autoEquipped: boolean } {
    const normalized = weaponId.trim().toLowerCase();
    const label = formatItemName(normalized);
    // A placed copy can carry its own damage. One slot per weapon kind here: the stronger copy counts.
    const classDamage = this.weaponsBalance[normalized]?.damage.value;
    if (typeof placedDamage === 'number' && placedDamage > 0 && placedDamage !== classDamage) {
      const owned = this.ownedWeapons.includes(normalized) ? this.resolveWeapon(normalized).damage : 0;
      if (placedDamage > owned || !this.ownedWeapons.includes(normalized)) this.weaponDamage[normalized] = placedDamage;
    } else if (this.weaponDamage[normalized] !== undefined && typeof classDamage === 'number' && classDamage > this.weaponDamage[normalized]) {
      delete this.weaponDamage[normalized];
    }
    if (!this.ownedWeapons.includes(normalized)) {
      this.ownedWeapons.push(normalized);
    }

    let autoEquipped = false;
    if (this.equippedWeaponId === null) {
      this.equippedWeaponId = normalized;
      autoEquipped = true;
    } else if (this.equippedWeaponId !== normalized) {
      const currentDmg = this.resolveWeapon(this.equippedWeaponId).damage;
      const incomingDmg = this.resolveWeapon(normalized).damage;
      if (incomingDmg > currentDmg) {
        this.equippedWeaponId = normalized;
        autoEquipped = true;
      }
    }

    this.emitChanged();
    return { label, autoEquipped };
  }

  /** Everything carried, for a saved game. */
  getState(): InventoryState {
    return {
      ownedWeapons: [...this.ownedWeapons],
      equippedWeaponId: this.equippedWeaponId,
      redPotions: this.redPotions,
      bluePotions: this.bluePotions,
      armorValue: this.armorValue,
      keys: this.keys.map((k) => ({ id: k.id, label: k.label })),
      weaponDamage: { ...this.weaponDamage },
    };
  }

  applyState(state: InventoryState): void {
    this.ownedWeapons.length = 0;
    this.ownedWeapons.push(...state.ownedWeapons);
    this.equippedWeaponId = state.equippedWeaponId;
    this.redPotions = state.redPotions;
    this.bluePotions = state.bluePotions;
    this.armorValue = state.armorValue;
    this.keys.length = 0;
    this.keys.push(...state.keys);
    this.weaponDamage = { ...(state.weaponDamage ?? {}) };
    this.emitChanged();
  }

  /** Next owned weapon, then empty hands (no weapon), then the first weapon again. Null when she owns none. */
  /** Next (step 1) or previous (-1) weapon, empty hands last. */
  cycleWeapon(step = 1): ResolvedWeaponStats | null {
    if (this.ownedWeapons.length === 0) {
      return null;
    }
    const slots: Array<string | null> = [...this.ownedWeapons, null];
    const currentIdx = Math.max(0, slots.indexOf(this.equippedWeaponId));
    this.equippedWeaponId = slots[(currentIdx + (step < 0 ? slots.length - 1 : 1)) % slots.length];
    this.emitChanged();
    return this.getEquippedWeapon();
  }

  getEquippedWeapon(): ResolvedWeaponStats {
    if (!this.equippedWeaponId) {
      return UNARMED_WEAPON_STATS;
    }
    return this.resolveWeapon(this.equippedWeaponId);
  }

  addPotion(kind: PotionKind, count = 1): void {
    const safeCount = Math.max(0, Math.floor(count));
    if (safeCount === 0) {
      return;
    }
    if (kind === 'blue') {
      this.bluePotions += safeCount;
    } else {
      this.redPotions += safeCount;
    }
    this.emitChanged();
  }

  addPotionByHealAmount(healAmount: number): { kind: PotionKind; label: string; healAmount: number } {
    if (healAmount >= 75) {
      this.addPotion('blue', 1);
      return { kind: 'blue', label: 'Blue Potion (+100 HP)', healAmount: BLUE_POTION_HEAL };
    }
    this.addPotion('red', 1);
    return { kind: 'red', label: 'Red Potion (+25 HP)', healAmount: RED_POTION_HEAL };
  }

  drinkBestPotion(
    currentHp: number,
    maxHp: number,
  ): { kind: PotionKind; healAmount: number; label: string } | null {
    if (currentHp >= maxHp) {
      return null;
    }
    const missing = maxHp - currentHp;

    if (missing >= 60 && this.bluePotions > 0) {
      this.bluePotions -= 1;
      this.emitChanged();
      return { kind: 'blue', healAmount: BLUE_POTION_HEAL, label: 'Blue Potion' };
    }
    if (this.redPotions > 0) {
      this.redPotions -= 1;
      this.emitChanged();
      return { kind: 'red', healAmount: RED_POTION_HEAL, label: 'Red Potion' };
    }
    if (this.bluePotions > 0) {
      this.bluePotions -= 1;
      this.emitChanged();
      return { kind: 'blue', healAmount: BLUE_POTION_HEAL, label: 'Blue Potion' };
    }

    return null;
  }

  addKey(keyId: string, customLabel?: string): { id: string; label: string; added: boolean } {
    const normalized = keyId.trim().toLowerCase();
    const existing = this.keys.find((k) => k.id === normalized);
    if (existing) {
      return { id: existing.id, label: existing.label, added: false };
    }
    const label = customLabel && customLabel.trim().length > 0 ? customLabel.trim() : formatItemName(normalized);
    this.keys.push({ id: normalized, label });
    this.emitChanged();
    return { id: normalized, label, added: true };
  }

  hasKey(keyId: string): boolean {
    const normalized = keyId.trim().toLowerCase();
    for (let i = 0; i < this.keys.length; i += 1) {
      if (this.keys[i].id === normalized) {
        return true;
      }
    }
    return false;
  }

  addArmor(armorValue: number): { armorValue: number; upgraded: boolean } {
    const clamped = Math.min(100, Math.max(0, Math.round(armorValue)));
    const upgraded = clamped > this.armorValue;
    this.armorValue = Math.min(100, Math.max(this.armorValue, clamped));
    this.emitChanged();
    return { armorValue: this.armorValue, upgraded };
  }

  getArmorValue(): number {
    return this.armorValue;
  }

  getArmorDamageMultiplier(): number {
    const mitigation = Math.min(0.9, Math.max(0, this.armorValue / 100));
    return 1 - mitigation;
  }

  getSnapshot(): InventorySnapshot {
    return this.snapshot;
  }

  private resolveWeapon(weaponId: string): ResolvedWeaponStats {
    const stats = this.weaponsBalance[weaponId];
    if (!stats) {
      return {
        id: weaponId,
        displayName: formatItemName(weaponId),
        damage: 18,
        range: 2.35,
        attackCooldown: 0.5,
        arcDeg: 95,
        verticalReachLow: 1.2,
      };
    }
    return {
      id: weaponId,
      displayName: formatItemName(weaponId),
      damage: this.weaponDamage[weaponId] ?? stats.damage.value,
      range: stats.range.value,
      attackCooldown: stats.attackCooldown.value,
      arcDeg: stats.arcDeg.value,
      verticalReachLow: stats.verticalReachLow.value,
    };
  }

  private emitChanged(): void {
    this.snapshot = this.buildSnapshot();
    this.eventBus.emit('inventory:changed', { snapshot: this.snapshot });
  }

  private buildSnapshot(): InventorySnapshot {
    const equipped = this.getEquippedWeapon();
    const slots: InventorySlot[] = [];

    for (let i = 0; i < this.ownedWeapons.length; i += 1) {
      const id = this.ownedWeapons[i];
      slots.push({
        kind: 'weapon',
        id,
        label: formatItemName(id),
        count: 1,
        equipped: id === this.equippedWeaponId,
      });
    }

    if (this.redPotions > 0) {
      slots.push({
        kind: 'potion',
        id: 'potion_red',
        label: 'Red Potion',
        count: this.redPotions,
        equipped: false,
      });
    }

    if (this.bluePotions > 0) {
      slots.push({
        kind: 'potion',
        id: 'potion_blue',
        label: 'Blue Potion',
        count: this.bluePotions,
        equipped: false,
      });
    }

    if (this.armorValue > 0) {
      slots.push({
        kind: 'armor',
        id: 'armor',
        label: `Armor (${this.armorValue})`,
        count: this.armorValue,
        equipped: true,
      });
    }

    for (let i = 0; i < this.keys.length; i += 1) {
      const key = this.keys[i];
      slots.push({
        kind: 'key',
        id: key.id,
        label: key.label,
        count: 1,
        equipped: false,
      });
    }

    return {
      equippedWeaponId: this.equippedWeaponId,
      equippedWeaponLabel: equipped.displayName,
      ownedWeapons: this.ownedWeapons.slice(),
      redPotions: this.redPotions,
      bluePotions: this.bluePotions,
      armorValue: this.armorValue,
      keys: this.keys.slice(),
      slots,
    };
  }
}
