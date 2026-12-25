import type {
  AssetSourceInfo,
  ControlModeId,
  EntityType,
  InventorySnapshot,
  LevelData,
  QualityPreset,
  Vec3Tuple,
} from './types';

export interface EngineEventMap {
  'engine:ready': { levelId: string; source: AssetSourceInfo };
  'engine:paused': { paused: boolean };
  'quality:changed': { preset: QualityPreset };
  'mode:changed': { mode: ControlModeId; previous: ControlModeId | null };
  'cutscene:start': { kind: 'video' | 'camera' };
  'cutscene:end': { skipped: boolean };
  'world:loaded': { level: LevelData; usedProceduralFallback: boolean };
  'player:damaged': { amount: number; hp: number; maxHp: number; blocked: boolean; sourceId: string };
  'player:healed': { amount: number; hp: number; maxHp: number; source: string };
  'player:died': { sourceId: string };
  'player:respawned': { levelId: string };
  'inventory:changed': { snapshot: InventorySnapshot };
  'armor:broken': Record<string, never>;
  'weapon:broken': { weaponId: string; label: string };
  'pickup:collected': { entityId: string; type: EntityType; itemId: string; label: string };
  'lever:toggled': { leverId: string; targetId: string | null; active: boolean };
  'door:opened': { doorId: string };
  'door:closed': { doorId: string };
  'door:locked': { doorId: string; requiresKey: string | null };
  'destructible:broken': { entityId: string; position: Vec3Tuple };
  'enemy:killed': { entityId: string; enemyType: EntityType; killerId: string };
  'trigger:entered': { triggerId: string; event: string; side?: number };
  'water:entered': { volumeId: string };
  'audio:muted': { muted: boolean };
  'quest:updated': { completedCount: number; totalCount: number };
}

type EventHandler<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<keyof EngineEventMap, Array<EventHandler<unknown>>>();

  on<K extends keyof EngineEventMap>(event: K, handler: EventHandler<EngineEventMap[K]>): () => void {
    let list = this.listeners.get(event);
    if (!list) {
      list = [];
      this.listeners.set(event, list);
    }
    const typedHandler = handler as EventHandler<unknown>;
    if (!list.includes(typedHandler)) {
      list.push(typedHandler);
    }
    return () => {
      this.off(event, handler);
    };
  }

  off<K extends keyof EngineEventMap>(event: K, handler: EventHandler<EngineEventMap[K]>): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    const idx = list.indexOf(handler as EventHandler<unknown>);
    if (idx >= 0) {
      list.splice(idx, 1);
    }
  }

  emit<K extends keyof EngineEventMap>(event: K, payload: EngineEventMap[K]): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    const count = list.length;
    for (let i = 0; i < count; i += 1) {
      const fn = list[i];
      if (fn) {
        fn(payload);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
