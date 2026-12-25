import type { InventoryState } from './SaveSystem';
import type { EventBus } from '../core/EventBus';
import type {
  InventorySlot,
  InventorySnapshot,
  ItemKind,
  ItemStack,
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

/** Weapons and bows by the name the original shows ("DisplayName"): Mithril Axe, where its class is called Magic Axe. */
const weaponNames = new Map<string, string>();

export function setWeaponNames(classes: Record<string, { kind?: string; fields?: Record<string, unknown> }>): void {
  weaponNames.clear();
  for (const [id, cls] of Object.entries(classes)) {
    const raw = cls.kind === 'weapon' || cls.kind === 'bow' ? cls.fields?.DisplayName : null;
    // The number in front is the entry of the original's text table.
    const name = typeof raw === 'string' ? raw.replace(/^<0x[0-9a-f]+>/i, '').trim() : '';
    if (name) weaponNames.set(id, name);
  }
}

export function formatItemName(rawId: string): string {
  const own = weaponNames.get(rawId);
  if (own) return own;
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

/** "Total Durability Points" of all five armours. */
const ARMOR_POINTS = 100;

export class Inventory {
  private readonly eventBus: EventBus;
  private weaponsBalance: Record<string, WeaponBalance>;

  private readonly ownedWeapons: string[] = [];
  private equippedWeaponId: string | null = null;
  private redPotions = 0;
  private bluePotions = 0;
  private armorValue = 0;
  /** Durability points her armour has lost. */
  private armorWear = 0;
  private readonly keys: KeyItem[] = [];
  /** Damage of the copy she picked up, when the level set it apart from the class ("Damage Maximum" per object). */
  private weaponDamage: Record<string, number> = {};
  /** Durability points left (F4); a weapon not listed is as new, one whose class has none never wears out. */
  private weaponWear: Record<string, number> = {};

  private readonly items: ItemStack[] = [];
  private selectedArrows: string | null = null;
  private selectedItem: string | null = null;
  private chargesUsed: Record<string, number> = {};
  /** Bows (class 0x4F) and their durability: they never replace a blade by themselves. */
  private bows = new Map<string, number>();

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
    this.armorWear = 0;
    this.keys.length = 0;
    this.weaponDamage = {};
    this.weaponWear = {};
    this.items.length = 0;
    this.selectedArrows = this.selectedItem = null;
    this.chargesUsed = {};
    this.emitChanged();
  }

  setBows(bows: Map<string, number>): void {
    this.bows = bows;
  }

  isBow(weaponId: string): boolean {
    return this.bows.has(weaponId);
  }

  addItem(id: string, kind: ItemKind, label: string, count: number): void {
    const had = this.items.find((s) => s.id === id);
    if (had) had.count += count;
    else this.items.push({ id, kind, label, count });
    if (kind === 'arrows') this.selectedArrows ??= id;
    else this.selectedItem ??= id;
    this.emitChanged();
  }

  itemCount(id: string): number {
    return this.items.find((s) => s.id === id)?.count ?? 0;
  }

  /** Takes one away; the next kind is chosen when it was the last. */
  takeItem(id: string): boolean {
    const i = this.items.findIndex((s) => s.id === id);
    if (i < 0) return false;
    const stack = this.items[i];
    stack.count -= 1;
    if (stack.count <= 0) {
      this.items.splice(i, 1);
      if (this.selectedArrows === id) this.selectedArrows = this.items.find((s) => s.kind === 'arrows')?.id ?? null;
      if (this.selectedItem === id) this.selectedItem = this.items.find((s) => s.kind !== 'arrows')?.id ?? null;
    }
    this.emitChanged();
    return true;
  }

  getSelected(arrows: boolean): ItemStack | null {
    const id = arrows ? this.selectedArrows : this.selectedItem;
    return this.items.find((s) => s.id === id) ?? null;
  }

  selectNext(arrows: boolean): ItemStack | null {
    const list = this.items.filter((s) => (s.kind === 'arrows') === arrows);
    if (!list.length) return null;
    const next = list[(list.findIndex((s) => s.id === (arrows ? this.selectedArrows : this.selectedItem)) + 1) % list.length];
    if (arrows) this.selectedArrows = next.id;
    else this.selectedItem = next.id;
    this.emitChanged();
    return next;
  }

  getChargesUsed(weaponId: string): number {
    return this.chargesUsed[weaponId] ?? 0;
  }

  useCharge(weaponId: string): void {
    this.chargesUsed[weaponId] = this.getChargesUsed(weaponId) + 1;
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
    } else {
      delete this.chargesUsed[normalized];
      delete this.weaponWear[normalized]; // a fresh copy of a worn weapon: one slot per kind, the better copy counts
    }

    let autoEquipped = false;
    if (this.equippedWeaponId === null) {
      this.equippedWeaponId = normalized;
      autoEquipped = true;
    } else if (this.equippedWeaponId !== normalized && !this.isBow(normalized) && !this.isBow(this.equippedWeaponId)) {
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

  /** True when she carries this item (a key, crystal or other quest item, or a weapon) by its original class. */
  carries(classKey: string): boolean {
    const id = classKey.toLowerCase();
    return this.keys.some((k) => k.id === id || k.id === `key_${id}` || k.id.split('#')[0] === id) || this.ownedWeapons.includes(id) || this.itemCount(id) > 0;
  }

  /** Everything carried, for a saved game. */
  getState(): InventoryState {
    return {
      ownedWeapons: [...this.ownedWeapons],
      equippedWeaponId: this.equippedWeaponId,
      redPotions: this.redPotions,
      bluePotions: this.bluePotions,
      armorValue: this.armorValue,
      armorWear: this.armorWear,
      keys: this.keys.map((k) => ({ id: k.id, label: k.label })),
      weaponDamage: { ...this.weaponDamage },
      weaponWear: { ...this.weaponWear },
      items: this.items.map((s) => ({ ...s })),
      selectedArrows: this.selectedArrows,
      selectedItem: this.selectedItem,
      chargesUsed: { ...this.chargesUsed },
    };
  }

  applyState(state: InventoryState): void {
    this.ownedWeapons.length = 0;
    this.ownedWeapons.push(...state.ownedWeapons);
    this.equippedWeaponId = state.equippedWeaponId;
    this.redPotions = state.redPotions;
    this.bluePotions = state.bluePotions;
    this.armorValue = state.armorValue;
    this.armorWear = state.armorWear ?? 0;
    this.keys.length = 0;
    this.items.length = 0;
    this.items.push(...(state.items ?? []).map((s) => ({ ...s })));
    // Saves from before the crystals had their power kept them among the keys.
    const crystal = (id: string): boolean => /^(fire|ice|lightning)_crystal$/.test(id);
    for (const k of state.keys) {
      if (!crystal(k.id)) this.keys.push(k);
      else if (!this.items.some((s) => s.id === k.id)) this.items.push({ id: k.id, kind: 'crystal', label: k.label, count: 5 });
    }
    this.selectedArrows = state.selectedArrows ?? this.items.find((s) => s.kind === 'arrows')?.id ?? null;
    this.selectedItem = state.selectedItem ?? this.items.find((s) => s.kind !== 'arrows')?.id ?? null;
    this.chargesUsed = { ...(state.chargesUsed ?? {}) };
    this.weaponDamage = { ...(state.weaponDamage ?? {}) };
    this.weaponWear = { ...(state.weaponWear ?? {}) };
    this.emitChanged();
  }

  /** The weapon in this place of what she carries (0 = the first); false when there is none. */
  equipPlace(place: number): boolean {
    const id = this.ownedWeapons[place];
    if (!id) return false;
    if (id !== this.equippedWeaponId) {
      this.equippedWeaponId = id;
      this.emitChanged();
    }
    return true;
  }

  hasBow(): boolean {
    return this.ownedWeapons.some((id) => this.isBow(id));
  }

  private bladeBefore: string | null = null;

  /** The phone's bow button: the bow out, and back to the weapon she had before. */
  toggleBow(): boolean {
    const held = this.equippedWeaponId;
    const bow = this.ownedWeapons.find((id) => this.isBow(id));
    if (!bow) return false;
    if (held && this.isBow(held)) {
      this.equippedWeaponId = this.bladeBefore && this.ownedWeapons.includes(this.bladeBefore) ? this.bladeBefore : null;
    } else {
      this.bladeBefore = held;
      this.equippedWeaponId = bow;
    }
    this.emitChanged();
    return true;
  }

  /** Goes through the weapons from this place on (the fourth key: those behind the first three). */
  cycleFrom(place: number): boolean {
    const rest = this.ownedWeapons.slice(place);
    if (!rest.length) return false;
    this.equippedWeaponId = rest[(rest.indexOf(this.equippedWeaponId ?? '') + 1) % rest.length];
    this.emitChanged();
    return true;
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

  /**
   * Everything a swing hits wears the weapon in hand by one durability point (0x100dee50). At 0 it breaks: it leaves the
   * inventory and the strongest weapon left is taken up. Returns the broken weapon's id, or null.
   */
  wearEquipped(points = 1): string | null {
    const id = this.equippedWeaponId;
    const start = id ? this.weaponsBalance[id]?.durability?.value ?? this.bows.get(id) : undefined;
    if (!id || typeof start !== 'number' || start <= 0) {
      return null;
    }
    const left = (this.weaponWear[id] ?? start) - points;
    if (left > 0) {
      this.weaponWear[id] = left;
      return null;
    }
    delete this.weaponWear[id];
    delete this.weaponDamage[id];
    this.ownedWeapons.splice(this.ownedWeapons.indexOf(id), 1);
    let best: string | null = null;
    for (const other of this.ownedWeapons) {
      if (this.isBow(other)) continue;
      if (best === null || this.resolveWeapon(other).damage > this.resolveWeapon(best).damage) best = other;
    }
    this.equippedWeaponId = best;
    // First gone from her hand, then the next one is drawn: nobody sheathes a broken weapon.
    this.eventBus.emit('weapon:broken', { weaponId: id, label: formatItemName(id) });
    this.emitChanged();
    return id;
  }

  /** Durability points left of a weapon, or null when it never wears out. */
  getWeaponWear(weaponId: string): number | null {
    const start = this.weaponsBalance[weaponId]?.durability?.value ?? this.bows.get(weaponId);
    return typeof start === 'number' && start > 0 ? this.weaponWear[weaponId] ?? start : null;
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
      if (this.keys[i].id === normalized || this.keys[i].id.split('#')[0] === normalized) {
        return true;
      }
    }
    return false;
  }

  /** Every blow she takes wears her armour by one point (0x1006b330); at none left it is gone. */
  wearArmor(): void {
    if (this.armorValue <= 0) return;
    this.armorWear += 1;
    if (this.armorWear < ARMOR_POINTS) return;
    this.armorValue = 0;
    this.armorWear = 0;
    this.eventBus.emit('armor:broken', {});
    this.emitChanged();
  }

  addArmor(armorValue: number): { armorValue: number; upgraded: boolean } {
    const clamped = Math.min(100, Math.max(0, Math.round(armorValue)));
    const upgraded = clamped > this.armorValue;
    if (clamped >= this.armorValue) this.armorWear = 0; // as new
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

    for (const s of this.items) slots.push({ kind: s.kind, id: s.id, label: s.label, count: s.count, equipped: s.id === this.selectedArrows || s.id === this.selectedItem });
    const arrows = this.equippedWeaponId && this.isBow(this.equippedWeaponId) ? this.getSelected(true) : null;

    return {
      equippedWeaponId: this.equippedWeaponId,
      equippedWeaponLabel: arrows ? `${equipped.displayName} · ${arrows.label} ${arrows.count}` : equipped.displayName,
      ownedWeapons: this.ownedWeapons.slice(),
      redPotions: this.redPotions,
      bluePotions: this.bluePotions,
      armorValue: this.armorValue,
      keys: this.keys.slice(),
      items: this.items.map((s) => ({ ...s })),
      selectedArrows: this.selectedArrows,
      selectedItem: this.selectedItem,
      slots,
    };
  }
}
