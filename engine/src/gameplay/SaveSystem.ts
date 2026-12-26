/**
 * Saved games and campaign progress, kept in the browser's localStorage.
 *
 * Slots: "auto" (written when a level is entered), "quick" (F5 / F9) and six named slots from the menu.
 * Progress: levels reached and levels finished through one of their exits. Nothing leaves the device.
 */

import type { ArokhSave } from '../modes/flight/FlightMode';

export const SAVE_VERSION = 1; // new fields are optional, so version 1 saves stay readable
const SAVES_KEY = 'drakan-remake.saves.v1';
const PROGRESS_KEY = 'drakan-remake.progress.v1';

export const MANUAL_SLOTS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5', 'slot_6'] as const;
export type SaveSlotId = 'auto' | 'quick' | (typeof MANUAL_SLOTS)[number];

export interface InventoryState {
  ownedWeapons: string[];
  equippedWeaponId: string | null;
  redPotions: number;
  bluePotions: number;
  armorValue: number;
  armorWear?: number;
  keys: Array<{ id: string; label: string }>;
  /** Damage of a weapon whose placed copy differs from its class (Ruined Village's Battle Hammer: 15, class 30). */
  weaponDamage?: Record<string, number>;
  /** Durability points left per weapon (F4); a weapon missing here is as new. */
  weaponWear?: Record<string, number>;
  /** Arrows, magic potions and crystals. */
  items?: Array<{ id: string; kind: 'arrows' | 'magic_potion' | 'crystal'; label: string; count: number }>;
  selectedArrows?: string | null;
  selectedItem?: string | null;
  /** Charges used of energy bows and of the magic blades' powers. */
  chargesUsed?: Record<string, number>;
}

export interface LooseThing {
  id: string;
  type: string;
  position: [number, number, number];
  model: string | null;
  params: Record<string, unknown>;
}

export interface WorldState {
  collected: string[];
  broken: string[];
  /** Turrets shot to pieces. */
  turrets?: string[];
  /** Potion and shield seconds left. */
  powers?: Record<string, number>;
  openDoors: string[];
  unlockedDoors: string[];
  activeLevers: string[];
  firedTriggers: string[];
  defeatedEnemies: string[];
  /** Things that fell out of barrels, bodies and hands and still lie there. Optional. */
  loose?: LooseThing[];
  /** Enemies woken by a level message rather than a detector (the flamebook, timers). Optional. */
  wokenEnemies?: string[];
  /** Optional: flying enemies a scene took away. */
  goneEnemies?: string[];
  /** Where the bodies of the defeated lie: [id, x, y, z, yaw]. */
  bodies?: unknown;
  /** Scenes already shown in this level (not shown again; Arokh's awakening lets Rynn call him). Optional. */
  scenesSeen?: string[];
  /** Optional, newer saves: scenes without a camera under way (id, seconds), and those whose people are in the level. */
  liveScenes?: Array<[string, number]>;
  livePeople?: string[];
  /** The level's scripting (LevelLogicSystem.getState): movers, counters, switched detectors. Optional. */
  logic?: unknown;
  /** Generators, weather, moved terrain (EffectSystem.getState). Optional. */
  effects?: unknown;
  /** Ships under way (world/AmbientSystem.ts). */
  ships?: unknown;
}

export interface QuestState {
  objectives: Array<{ id: string; completed: boolean; current?: number }>;
}

export interface SaveGame {
  version: number;
  levelId: string;
  savedAt: string;
  /** Seconds played in this level when saved. */
  playSeconds: number;
  player: {
    position: [number, number, number];
    rotationY: number;
    hp: number;
    bodyModel: string | null;
    /** Earlier safe places, oldest first: used when the ground at `position` has gone. Absent in older saves. */
    places?: Array<{ position: [number, number, number]; rotationY: number }>;
    /** 'flight' when saved on Arokh. Optional: older saves load on foot. */
    mode?: 'on_foot' | 'flight';
  };
  /** Arokh's place and state, when the level has him. Optional. */
  arokh?: ArokhSave;
  /** Story state that holds for the whole game, not one level (optional: older saves have none). */
  story?: { arokhAwakened?: boolean; beenIn?: string[] };
  inventory: InventoryState;
  world: WorldState;
  quests: QuestState;
  /** The song that played (0: none). Optional: older saves start with the level's first song. */
  song?: number;
  /** The background noise in each slot. Optional: a save without it is from before 26 Dec 2026, and its "no song" is not to be trusted. */
  ambience?: Record<string, string>;
  /** The level's sound objects a message has started. Optional: with an older save all loops that wait for one play. */
  sounds?: number[];
}

export interface Progress {
  reached: string[];
  finished: string[];
  lastLevel: string | null;
}

export interface SlotSummary {
  slot: SaveSlotId;
  levelId: string;
  savedAt: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const text = window.localStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

function keepUnreadableText(key: string): void {
  try {
    const text = window.localStorage.getItem(key);
    if (text === null) {
      return;
    }
    try {
      JSON.parse(text);
    } catch {
      const backup = `${key}.damaged`;
      if (window.localStorage.getItem(backup) === null) {
        window.localStorage.setItem(backup, text);
      }
    }
  } catch {
    // storage not available: nothing is read or written then
  }
}

function isSaveGame(value: unknown): value is SaveGame {
  const g = value as SaveGame | null | undefined;
  const list = (v: unknown): boolean => Array.isArray(v);
  return (
    !!g &&
    g.version === SAVE_VERSION &&
    typeof g.levelId === 'string' &&
    typeof g.savedAt === 'string' &&
    !!g.player &&
    list(g.player.position) &&
    g.player.position.length === 3 &&
    g.player.position.every(Number.isFinite) &&
    Number.isFinite(g.player.hp) &&
    !!g.world &&
    ['collected', 'broken', 'openDoors', 'unlockedDoors', 'activeLevers', 'firedTriggers', 'defeatedEnemies'].every((k) =>
      list((g.world as unknown as Record<string, unknown>)[k]),
    ) &&
    g.inventory !== undefined
  );
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // private mode or storage full
  }
}

export class SaveSystem {
  private saves: Partial<Record<SaveSlotId, SaveGame>>;
  private progress: Progress;

  constructor() {
    // Everything stored is kept as it is, also saves this version cannot read (another version, damaged): they are
    // skipped by read() and list(), but writing a slot never drops them. Text that is not JSON at all is copied
    // to a backup entry once, before anything could overwrite it.
    keepUnreadableText(SAVES_KEY);
    const saves = readJson<unknown>(SAVES_KEY, {});
    this.saves = saves && typeof saves === 'object' && !Array.isArray(saves) ? (saves as Partial<Record<SaveSlotId, SaveGame>>) : {};
    keepUnreadableText(PROGRESS_KEY);
    const p = readJson<Partial<Progress>>(PROGRESS_KEY, {});
    this.progress = {
      reached: Array.isArray(p.reached) ? p.reached : [],
      finished: Array.isArray(p.finished) ? p.finished : [],
      lastLevel: typeof p.lastLevel === 'string' ? p.lastLevel : null,
    };
  }

  list(): SlotSummary[] {
    const order: SaveSlotId[] = ['quick', 'auto', ...MANUAL_SLOTS];
    return order
      .map((slot) => ({ slot, game: this.read(slot) }))
      .filter((s): s is { slot: SaveSlotId; game: SaveGame } => s.game !== null)
      .map(({ slot, game }) => ({ slot, levelId: game.levelId, savedAt: game.savedAt }));
  }

  /** The newest save, for "Continue". */
  latest(): SlotSummary | null {
    const all = this.list();
    all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    return all[0] ?? null;
  }

  /** True when the slot holds anything, also a save this version cannot read. */
  isUsed(slot: SaveSlotId): boolean {
    return this.saves[slot] !== undefined && this.saves[slot] !== null;
  }

  /** A save that is damaged or from another version is ignored (shown as empty), never half applied. */
  read(slot: SaveSlotId): SaveGame | null {
    const game = this.saves[slot];
    return isSaveGame(game) ? game : null;
  }

  write(slot: SaveSlotId, game: SaveGame): boolean {
    this.saves[slot] = game;
    return writeJson(SAVES_KEY, this.saves);
  }

  getProgress(): Readonly<Progress> {
    return this.progress;
  }

  markReached(levelId: string): void {
    if (!this.progress.reached.includes(levelId)) {
      this.progress.reached.push(levelId);
    }
    this.progress.lastLevel = levelId;
    writeJson(PROGRESS_KEY, this.progress);
  }

  markFinished(levelId: string): void {
    if (!this.progress.finished.includes(levelId)) {
      this.progress.finished.push(levelId);
      writeJson(PROGRESS_KEY, this.progress);
    }
  }
}
