import * as THREE from 'three';
import type { LevelData, RaycastHit } from '../core/types';
import type { InteractableSystem } from '../gameplay/InteractableSystem';
import { createGeraltBunny, type GeraltBunnyController } from '../render/GeraltBunny';
import type { CollisionWorld } from './CollisionWorld';
import type { WorldManager } from './WorldManager';

export interface EasterEggHooks {
  showToast(message: string, durationSec?: number): void;
  playChime(): void;
  healPlayerFull(source: string): number;
}

interface GeraltBunnyConfig {
  readonly kind: 'geralt_bunny';
  readonly id: string;
  readonly promptText: string;
  readonly scale: number;
  readonly interactRadius: number;
  /** Candidate horizontal offsets (right, forward) relative to player spawn facing. */
  readonly spawnOffsets: readonly (readonly [number, number])[];
  readonly lines: readonly string[];
}

type LevelEasterEggDef = GeraltBunnyConfig;

/** Level-keyed Easter egg placement table (keeps level-specific content out of core systems). */
const LEVEL_EASTER_EGGS: Readonly<Record<string, readonly LevelEasterEggDef[]>> = {
  ruined_village: [
    {
      kind: 'geralt_bunny',
      id: 'geralt_bunny',
      promptText: 'Pet Geralt',
      scale: 1.0,
      interactRadius: 2.6,
      spawnOffsets: [
        [2.3, 2.7],
        [2.6, 0.8],
        [3.2, 2.2],
        [1.8, -1.8],
        [2.0, 3.6],
        [1.6, 1.6],
        [-1.8, -2.0],
      ],
      lines: [
        'Geralt: "Hmm... winds howling."',
        'Geralt: "Got any carrots?"',
        'Geralt: "Medallion\'s humming. Place of power, gotta be."',
        'Geralt: "How do you like that silver?"',
      ],
    },
  ],
};

interface ActiveBunny {
  controller: GeraltBunnyController;
  position: THREE.Vector3;
  petCursor: number;
  healedThisLevel: boolean;
}

const MIN_GROUND_NORMAL_Y = 0.72;
const PROBE_HEIGHT = 2.8;
const PROBE_MAX_DIST = 8.0;
const CLEARANCE_HEIGHT = 0.8;
const TORCH_CLEARANCE_SQ = 2.2 * 2.2;
const ENEMY_CLEARANCE_SQ = 1.8 * 1.8;

/**
 * Manages optional procedural Easter eggs per level.
 * Eggs are placed outside CollisionWorld, EnemyManager, and destructibles so they
 * remain completely invulnerable and excluded from melee/fireball hitboxes.
 */
export class EasterEggManager {
  private readonly bunnies: ActiveBunny[] = [];

  private readonly _probeOrigin = new THREE.Vector3();
  private readonly _probeDown = new THREE.Vector3(0, -1, 0);
  private readonly _probeUp = new THREE.Vector3(0, 1, 0);
  private readonly _losOrigin = new THREE.Vector3();
  private readonly _losDir = new THREE.Vector3();
  private readonly _hit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _losHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };

  spawnForLevel(
    level: LevelData,
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    worldManager: WorldManager,
    interactables: InteractableSystem,
    hooks: EasterEggHooks,
  ): void {
    this.clear();

    const defs = LEVEL_EASTER_EGGS[level.id];
    if (!defs || defs.length === 0) {
      return;
    }

    const spawn = level.spawns.player;
    const spawnX = spawn.position[0];
    const spawnY = spawn.position[1];
    const spawnZ = spawn.position[2];
    const fwdX = -Math.sin(spawn.rotationY);
    const fwdZ = -Math.cos(spawn.rotationY);
    const rightX = Math.cos(spawn.rotationY);
    const rightZ = -Math.sin(spawn.rotationY);

    for (let i = 0; i < defs.length; i += 1) {
      const def = defs[i];
      if (def.kind !== 'geralt_bunny') {
        continue;
      }

      const placed = this.findSafeSpot(
        spawnX,
        spawnY,
        spawnZ,
        fwdX,
        fwdZ,
        rightX,
        rightZ,
        def.spawnOffsets,
        level.entities,
        collisionWorld,
        worldManager,
      );
      const px = placed ? placed[0] : spawnX + rightX * 1.8 + fwdX * 1.8;
      const py = placed ? placed[1] : spawnY;
      const pz = placed ? placed[2] : spawnZ + rightZ * 1.8 + fwdZ * 1.8;
      // Geralt's procedural front faces local -Z; orient him toward the spawn courtyard.
      const facingYaw = Math.atan2(-(spawnX - px), -(spawnZ - pz));

      const controller = createGeraltBunny({
        position: [px, py, pz],
        rotationY: facingYaw,
        scale: def.scale,
      });
      scene.add(controller.root);

      const entry: ActiveBunny = {
        controller,
        position: new THREE.Vector3(px, py + 0.25, pz),
        petCursor: 0,
        healedThisLevel: false,
      };
      this.bunnies.push(entry);

      interactables.registerCustomInteractable({
        id: def.id,
        position: entry.position,
        promptText: def.promptText,
        radius: def.interactRadius,
        onInteract: () => {
          entry.controller.pet();
          hooks.playChime();
          const line = def.lines[entry.petCursor % def.lines.length];
          entry.petCursor += 1;
          let healed = 0;
          if (!entry.healedThisLevel) {
            healed = hooks.healPlayerFull('Geralt');
            if (healed > 0) {
              entry.healedThisLevel = true;
            }
          }
          // Emit witty toast after healPlayerFull so it replaces the generic heal toast cleanly.
          hooks.showToast(healed > 0 ? `${line} (+${healed} HP — Full Health!)` : line, 3.0);
        },
      });
    }
  }

  /** Advance active Easter egg animations (strictly zero allocations). */
  update(dt: number): void {
    for (let i = 0; i < this.bunnies.length; i += 1) {
      this.bunnies[i].controller.update(dt);
    }
  }

  clear(): void {
    for (let i = 0; i < this.bunnies.length; i += 1) {
      this.bunnies[i].controller.dispose();
    }
    this.bunnies.length = 0;
  }

  dispose(): void {
    this.clear();
  }

  private findSafeSpot(
    spawnX: number,
    spawnY: number,
    spawnZ: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    offsets: readonly (readonly [number, number])[],
    entities: LevelData['entities'],
    collisionWorld: CollisionWorld,
    worldManager: WorldManager,
  ): [number, number, number] | null {
    let fallback: [number, number, number] | null = null;
    this._losOrigin.set(spawnX, spawnY + 0.85, spawnZ);

    for (let i = 0; i < offsets.length; i += 1) {
      const [rightOff, fwdOff] = offsets[i];
      const cx = spawnX + rightX * rightOff + fwdX * fwdOff;
      const cz = spawnZ + rightZ * rightOff + fwdZ * fwdOff;

      let blockedByEntity = false;
      for (let j = 0; j < entities.length; j += 1) {
        const ent = entities[j];
        const isTorch = ent.type === 'light_torch';
        const isEnemy = ent.type.startsWith('enemy_');
        if (!isTorch && !isEnemy) {
          continue;
        }
        const ex = cx - ent.position[0];
        const ez = cz - ent.position[2];
        const distSq = ex * ex + ez * ez;
        if ((isTorch && distSq < TORCH_CLEARANCE_SQ) || (isEnemy && distSq < ENEMY_CLEARANCE_SQ)) {
          blockedByEntity = true;
          break;
        }
      }
      if (blockedByEntity) {
        continue;
      }

      this._probeOrigin.set(cx, spawnY + PROBE_HEIGHT, cz);
      collisionWorld.raycast(this._probeOrigin, this._probeDown, PROBE_MAX_DIST, this._hit);
      if (!this._hit.hit || this._hit.normal.y < MIN_GROUND_NORMAL_Y) {
        continue;
      }

      const groundY = this._hit.point.y;
      if (worldManager.isPointUnderwater(cx, groundY + 0.15, cz)) {
        continue;
      }

      // Check headroom so Geralt never spawns inside a low bench or under floorboards.
      this._probeOrigin.set(cx, groundY + 0.08, cz);
      collisionWorld.raycast(this._probeOrigin, this._probeUp, CLEARANCE_HEIGHT, this._hit);
      if (this._hit.hit && this._hit.distance < 0.68) {
        continue;
      }

      if (!fallback) {
        fallback = [cx, groundY, cz];
      }

      // Prefer a candidate with direct line of sight from the player spawn.
      const dx = cx - spawnX;
      const dy = groundY + 0.4 - this._losOrigin.y;
      const dz = cz - spawnZ;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.1) {
        this._losDir.set(dx / dist, dy / dist, dz / dist);
        collisionWorld.raycast(this._losOrigin, this._losDir, dist - 0.15, this._losHit);
        if (!this._losHit.hit) {
          return [cx, groundY, cz];
        }
      }
    }

    return fallback;
  }
}
