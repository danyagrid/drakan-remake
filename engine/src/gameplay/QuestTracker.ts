import type { QuestState } from './SaveSystem';
import type { EventBus } from '../core/EventBus';
import type { LevelData, ObjectiveItem } from '../core/types';

export class QuestTracker {
  private readonly eventBus: EventBus;
  private readonly objectives: ObjectiveItem[] = [];
  private readonly unsubs: Array<() => void> = [];

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
    this.unsubs.push(
      this.eventBus.on('pickup:collected', (payload) => {
        if (payload.type === 'pickup_weapon') {
          this.completeObjective('equip_weapon');
        } else if (payload.type === 'pickup_key') {
          this.completeObjective('find_key');
        }
      }),
      this.eventBus.on('destructible:broken', () => {
        this.completeObjective('break_destructible');
      }),
      this.eventBus.on('door:opened', () => {
        this.completeObjective('open_gate');
      }),
      this.eventBus.on('enemy:killed', () => {
        this.incrementObjective('defeat_enemies', 1);
      }),
      this.eventBus.on('water:entered', () => {
        this.completeObjective('explore_water');
      }),
      this.eventBus.on('trigger:entered', (payload) => {
        this.completeObjective(`trigger_${payload.triggerId}`);
      }),
    );
  }

  /**
   * generic: also the made-up goals of the mock arena (equip, break a barrel, defeat all enemies, explore water). The
   * real export passes false: then only the level's own labelled goals are listed.
   */
  initFromLevel(level: LevelData, generic = true): void {
    this.objectives.length = 0;

    let hasWeapon = false;
    let hasDestructible = false;
    let hasKey = false;
    let hasDoor = false;
    let hasLever = false;
    let enemyCount = 0;
    const triggerObjectives: ObjectiveItem[] = [];

    for (let i = 0; i < level.entities.length; i += 1) {
      const entity = level.entities[i];
      if (entity.type === 'pickup_weapon') {
        hasWeapon = true;
      } else if (entity.type === 'prop_destructible') {
        hasDestructible = true;
      } else if (entity.type === 'pickup_key') {
        hasKey = true;
      } else if (entity.type === 'door') {
        hasDoor = true;
      } else if (entity.type === 'lever') {
        hasLever = true;
      } else if (
        entity.type === 'enemy_spider' ||
        entity.type === 'enemy_scavenger' ||
        entity.type === 'enemy_wartok'
      ) {
        enemyCount += entity.params.dormant === true || entity.params.startDead === true ? 0 : 1;
      } else if (entity.type === 'trigger' && typeof entity.params.event === 'string') {
        // Triggers without a label are internal level logic, not goals for the player.
        const label = typeof entity.params.label === 'string' ? entity.params.label.trim() : '';
        if (label.length === 0) {
          continue;
        }
        triggerObjectives.push({
          id: `trigger_${entity.id}`,
          label,
          completed: false,
        });
      }
    }

    if (!generic) {
      hasWeapon = hasDestructible = hasKey = hasDoor = hasLever = false;
      enemyCount = 0;
    }
    if (hasWeapon) {
      this.objectives.push({ id: 'equip_weapon', label: 'Equip a weapon', completed: false });
    }
    if (hasDestructible) {
      this.objectives.push({ id: 'break_destructible', label: 'Break a barrel or crate', completed: false });
    }
    if (hasKey) {
      this.objectives.push({ id: 'find_key', label: 'Find a key', completed: false });
    }
    if (hasDoor) {
      this.objectives.push({
        id: 'open_gate',
        label: hasLever ? 'Pull lever to open the gate' : 'Open the gate',
        completed: false,
      });
    }
    if (enemyCount > 0) {
      this.objectives.push({
        id: 'defeat_enemies',
        label: 'Defeat enemies',
        completed: false,
        current: 0,
        target: enemyCount,
      });
    }
    if (generic && level.waterVolumes.length > 0) {
      this.objectives.push({
        id: 'explore_water',
        label: 'Explore the flooded passage',
        completed: false,
      });
    }

    for (let i = 0; i < triggerObjectives.length; i += 1) {
      this.objectives.push(triggerObjectives[i]);
    }

    this.emitUpdated();
  }

  getState(): QuestState {
    return { objectives: this.objectives.map((o) => ({ id: o.id, completed: o.completed, current: o.current })) };
  }

  applyState(state: QuestState): void {
    for (const saved of state.objectives) {
      const obj = this.objectives.find((o) => o.id === saved.id);
      if (obj) {
        obj.completed = saved.completed;
        if (saved.current !== undefined) {
          obj.current = saved.current;
        }
      }
    }
    this.emitUpdated();
  }

  getObjectives(): readonly ObjectiveItem[] {
    return this.objectives;
  }

  dispose(): void {
    for (let i = 0; i < this.unsubs.length; i += 1) {
      this.unsubs[i]();
    }
    this.unsubs.length = 0;
    this.objectives.length = 0;
  }

  private completeObjective(id: string): void {
    for (let i = 0; i < this.objectives.length; i += 1) {
      const obj = this.objectives[i];
      if (obj.id === id && !obj.completed) {
        obj.completed = true;
        if (obj.target !== undefined) {
          obj.current = obj.target;
        }
        this.emitUpdated();
        return;
      }
    }
  }

  private incrementObjective(id: string, delta: number): void {
    for (let i = 0; i < this.objectives.length; i += 1) {
      const obj = this.objectives[i];
      if (obj.id === id && !obj.completed && obj.target !== undefined) {
        obj.current = Math.min(obj.target, (obj.current ?? 0) + delta);
        if (obj.current >= obj.target) {
          obj.completed = true;
        }
        this.emitUpdated();
        return;
      }
    }
  }

  private emitUpdated(): void {
    let completedCount = 0;
    for (let i = 0; i < this.objectives.length; i += 1) {
      if (this.objectives[i].completed) {
        completedCount += 1;
      }
    }
    this.eventBus.emit('quest:updated', {
      completedCount,
      totalCount: this.objectives.length,
    });
  }
}
