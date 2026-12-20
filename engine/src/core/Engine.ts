import * as THREE from 'three';
import { LayeredAssetProvider } from '../assets/LayeredAssetProvider';
import { AudioManager } from '../audio/AudioManager';
import { CutscenePlayer } from '../cutscene/CutscenePlayer';
import { CombatSystem } from '../gameplay/CombatSystem';
import { EnemyManager } from '../gameplay/EnemyAI';
import { InteractableSystem } from '../gameplay/InteractableSystem';
import { formatItemName, Inventory } from '../gameplay/Inventory';
import { QuestTracker } from '../gameplay/QuestTracker';
import { ControlModeManager } from '../modes/ControlModeManager';
import { FlightMode } from '../modes/flight/FlightMode';
import { OnFootMode } from '../modes/onfoot/OnFootMode';
import { AnimationSystem } from '../render/AnimationSystem';
import { QualityManager } from '../render/QualityManager';
import { RendererManager, type RenderStats } from '../render/RendererManager';
import { HudManager } from '../ui/HudManager';
import { CollisionWorld } from '../world/CollisionWorld';
import { WorldManager } from '../world/WorldManager';
import { EventBus } from './EventBus';
import { FixedLoop } from './FixedLoop';
import { InputManager } from './InputManager';
import type {
  BalanceData,
  ControlModeId,
  ManifestData,
  ModeDebugInfo,
  QualityPreset,
} from './types';

const DEFAULT_BALANCE: BalanceData = {
  player: {
    maxHp: { value: 100, verified: false },
    walkSpeed: { value: 4.2, verified: false },
    runSpeed: { value: 6.8, verified: false },
    swimSpeed: { value: 3.4, verified: false },
    oxygenSeconds: { value: 30.0, verified: false },
    dodgeSpeed: { value: 11.5, verified: false },
    dodgeCooldown: { value: 0.65, verified: false },
    jumpVelocity: { value: 7.5, verified: false },
    gravity: { value: 20.0, verified: false },
    blockDamageReduction: { value: 0.65, verified: false },
  },
  flight: {
    cruiseSpeed: { value: 22.0, verified: false },
    boostSpeed: { value: 36.0, verified: false },
    turnRateDeg: { value: 75.0, verified: false },
    hoverClimbSpeed: { value: 9.0, verified: false },
    breathDamage: { value: 35, verified: false },
    breathCooldown: { value: 1.2, verified: false },
  },
  weapons: {
    shortsword: {
      damage: { value: 18, verified: false },
      range: { value: 2.4, verified: false },
      attackCooldown: { value: 0.48, verified: false },
      arcDeg: { value: 95, verified: false },
      verticalReachLow: { value: 1.2, verified: false },
    },
    broadsword: {
      damage: { value: 30, verified: false },
      range: { value: 2.8, verified: false },
      attackCooldown: { value: 0.68, verified: false },
      arcDeg: { value: 110, verified: false },
      verticalReachLow: { value: 1.25, verified: false },
    },
  },
  enemies: {
    enemy_spider: {
      maxHp: { value: 25, verified: false },
      damage: { value: 7, verified: false },
      moveSpeed: { value: 3.8, verified: false },
      attackRange: { value: 1.4, verified: false },
      attackCooldown: { value: 1.1, verified: false },
      aggroRadius: { value: 12.0, verified: false },
      friendlyFire: false,
    },
    enemy_scavenger: {
      maxHp: { value: 45, verified: false },
      damage: { value: 12, verified: false },
      moveSpeed: { value: 3.2, verified: false },
      attackRange: { value: 2.0, verified: false },
      attackCooldown: { value: 1.35, verified: false },
      aggroRadius: { value: 14.0, verified: false },
      friendlyFire: false,
    },
    enemy_wartok: {
      maxHp: { value: 95, verified: false },
      damage: { value: 22, verified: false },
      moveSpeed: { value: 3.5, verified: false },
      attackRange: { value: 2.6, verified: false },
      attackCooldown: { value: 1.6, verified: false },
      aggroRadius: { value: 16.0, verified: false },
      friendlyFire: true,
    },
  },
  notes: [],
};

export interface EngineElements {
  canvas: HTMLCanvasElement;
  hudRoot: HTMLElement;
  cutsceneRoot: HTMLElement;
}

export class Engine {
  private readonly eventBus = new EventBus();
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputManager;
  private readonly assetProvider: LayeredAssetProvider;
  private readonly qualityManager: QualityManager;
  private readonly rendererManager: RendererManager;
  private readonly animationSystem: AnimationSystem;
  private readonly audioManager: AudioManager;
  private readonly collisionWorld: CollisionWorld;
  private readonly worldManager: WorldManager;
  private readonly inventory: Inventory;
  private readonly enemyManager: EnemyManager;
  private readonly interactableSystem: InteractableSystem;
  private readonly controlModes: ControlModeManager;
  private readonly onFootMode: OnFootMode;
  private readonly flightMode: FlightMode;
  private readonly combatSystem: CombatSystem;
  private readonly questTracker: QuestTracker;
  private readonly cutscenePlayer: CutscenePlayer;
  private readonly hud: HudManager;
  private readonly loop: FixedLoop;

  private activeBalance: BalanceData = DEFAULT_BALANCE;
  private activeLevelId = '';
  private fallbackCutsceneStrategy = 'camera_json';
  private elapsedSec = 0;
  private disposed = false;
  private restarting = false;
  private readonly eventUnsubs: Array<() => void> = [];

  // Pooled structs & vectors for zero-allocation hot paths.
  private readonly _renderStats: RenderStats = { drawCalls: 0, triangles: 0, dpr: 1 };
  private readonly _playerPos = new THREE.Vector3();
  private readonly _playerForward = new THREE.Vector3();
  private readonly _modeDebug: ModeDebugInfo = {
    modeId: 'on_foot',
    locomotionState: 'ground',
    grounded: false,
    inWater: false,
    submerged: false,
    x: 0,
    y: 0,
    z: 0,
    oxygen: 30,
    maxOxygen: 30,
    speed: 0,
  };

  private readonly onResizeBound: () => void;
  private readonly onHotkeyBound: (e: KeyboardEvent) => void;

  constructor(elements: EngineElements) {
    this.canvas = elements.canvas;
    this.input = new InputManager(this.canvas);
    this.assetProvider = new LayeredAssetProvider();
    this.qualityManager = new QualityManager(this.eventBus, 'medium');
    this.rendererManager = new RendererManager(this.canvas, this.qualityManager.getConfig());
    this.animationSystem = new AnimationSystem();
    this.audioManager = new AudioManager(this.assetProvider, this.eventBus);
    this.collisionWorld = new CollisionWorld();
    this.worldManager = new WorldManager(
      this.rendererManager.scene,
      this.assetProvider,
      this.collisionWorld,
    );

    this.inventory = new Inventory(this.eventBus, DEFAULT_BALANCE.weapons);
    this.enemyManager = new EnemyManager(
      this.collisionWorld,
      this.worldManager,
      this.animationSystem,
      this.eventBus,
    );
    this.enemyManager.setQualityPreset(this.qualityManager.getPreset());

    this.interactableSystem = new InteractableSystem(
      this.worldManager,
      this.collisionWorld,
      this.inventory,
      this.audioManager,
      this.eventBus,
    );

    this.controlModes = new ControlModeManager(this.eventBus, new THREE.Vector3());
    this.onFootMode = new OnFootMode(
      this.rendererManager.scene,
      this.input,
      this.collisionWorld,
      this.worldManager,
      this.rendererManager,
      this.animationSystem,
      this.audioManager,
      this.eventBus,
      DEFAULT_BALANCE.player,
    );
    this.flightMode = new FlightMode(DEFAULT_BALANCE.flight);
    this.controlModes.registerMode(this.onFootMode);
    this.controlModes.registerMode(this.flightMode);

    this.combatSystem = new CombatSystem(
      this.input,
      this.onFootMode,
      this.inventory,
      this.enemyManager,
      this.interactableSystem,
      this.animationSystem,
      this.audioManager,
      this.eventBus,
      DEFAULT_BALANCE.player,
    );

    this.questTracker = new QuestTracker(this.eventBus);

    this.cutscenePlayer = new CutscenePlayer(
      elements.cutsceneRoot,
      this.rendererManager.camera,
      this.assetProvider,
      this.eventBus,
    );
    this.hud = new HudManager(elements.hudRoot);
    this.hud.setRestartHandler(() => {
      void this.restartLevel();
    });

    this.wireEvents();

    this.loop = new FixedLoop({
      onFixedUpdate: (dt) => this.fixedUpdate(dt),
      onRender: (alpha, frameDt) => this.render(alpha, frameDt),
    });

    this.onResizeBound = this.handleResize.bind(this);
    this.onHotkeyBound = this.handleHotkey.bind(this);
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onHotkeyBound);
  }

  async boot(): Promise<void> {
    await this.assetProvider.init();
    const manifest = await this.assetProvider.loadJson<ManifestData>('manifest.json');
    if (!manifest || !manifest.defaultLevel) {
      throw new Error('Could not load manifest.json with a valid defaultLevel.');
    }

    const loadedBalance = await this.assetProvider.loadJson<BalanceData>('balance.json');
    this.activeBalance = loadedBalance
      ? {
          player: { ...DEFAULT_BALANCE.player, ...loadedBalance.player },
          flight: { ...DEFAULT_BALANCE.flight, ...loadedBalance.flight },
          weapons:
            Object.keys(loadedBalance.weapons ?? {}).length > 0
              ? loadedBalance.weapons
              : DEFAULT_BALANCE.weapons,
          enemies:
            Object.keys(loadedBalance.enemies ?? {}).length > 0
              ? loadedBalance.enemies
              : DEFAULT_BALANCE.enemies,
          notes: loadedBalance.notes ?? [],
        }
      : DEFAULT_BALANCE;

    this.onFootMode.setBalance(this.activeBalance.player);
    this.flightMode.setBalance(this.activeBalance.flight);
    this.inventory.setWeaponsBalance(this.activeBalance.weapons);
    this.combatSystem.setBalance(this.activeBalance.player);
    this.fallbackCutsceneStrategy = manifest.fallbacks?.cutscenes ?? 'camera_json';

    await this.loadActiveLevel(manifest.defaultLevel, true);
    this.loop.start();
  }

  async restartLevel(): Promise<void> {
    if (this.restarting || this.disposed || !this.activeLevelId) {
      return;
    }
    this.restarting = true;
    try {
      await this.loadActiveLevel(this.activeLevelId, false);
      this.eventBus.emit('player:respawned', { levelId: this.activeLevelId });
      this.hud.showToast('Level restarted');
    } finally {
      this.restarting = false;
    }
  }

  setQuality(preset: QualityPreset): void {
    const config = this.qualityManager.setPreset(preset);
    this.rendererManager.applyQuality(config);
    this.enemyManager.setQualityPreset(preset);
    this.hud.showToast(`Quality: ${preset.toUpperCase()}`);
  }

  setPaused(paused: boolean): void {
    this.loop.setPaused(paused);
    this.eventBus.emit('engine:paused', { paused });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.loop.stop();
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onHotkeyBound);
    for (let i = 0; i < this.eventUnsubs.length; i += 1) {
      this.eventUnsubs[i]();
    }
    this.eventUnsubs.length = 0;

    this.cutscenePlayer.dispose();
    this.questTracker.dispose();
    this.combatSystem.dispose();
    this.interactableSystem.dispose();
    this.enemyManager.dispose();
    this.controlModes.dispose();
    this.worldManager.dispose();
    this.animationSystem.dispose();
    this.audioManager.dispose();
    this.collisionWorld.clear();
    this.rendererManager.dispose();
    this.assetProvider.dispose();
    this.input.dispose();
    this.hud.dispose();
    this.eventBus.clear();
  }

  private wireEvents(): void {
    this.eventUnsubs.push(
      this.eventBus.on('inventory:changed', ({ snapshot }) => {
        this.hud.setInventory(snapshot);
        this.onFootMode.setEquippedWeaponVisual(snapshot.equippedWeaponId);
      }),
      this.eventBus.on('pickup:collected', ({ label }) => {
        this.hud.showToast(`Picked up ${label}`);
      }),
      this.eventBus.on('player:damaged', ({ blocked }) => {
        this.hud.flashDamage(blocked);
      }),
      this.eventBus.on('player:healed', ({ amount, source }) => {
        if (amount > 0) {
          this.hud.showToast(`${source}: +${Math.round(amount)} HP`);
        }
      }),
      this.eventBus.on('player:died', () => {
        this.hud.setDead(true);
        this.input.setPointerLockEnabled(false);
      }),
      this.eventBus.on('door:locked', ({ requiresKey }) => {
        if (requiresKey) {
          this.hud.showToast(`Locked — requires ${formatItemName(requiresKey)}`, 2.0);
        } else {
          this.hud.showToast('Locked — find a lever to open', 2.0);
        }
      }),
      this.eventBus.on('door:opened', () => {
        this.hud.showToast('Gate opened');
      }),
      this.eventBus.on('lever:toggled', ({ active }) => {
        this.hud.showToast(active ? 'Lever activated' : 'Lever reset');
      }),
      this.eventBus.on('audio:muted', ({ muted }) => {
        this.hud.setMuted(muted);
        this.hud.showToast(muted ? 'Audio muted' : 'Audio unmuted');
      }),
      this.eventBus.on('quest:updated', () => {
        this.hud.setObjectives(this.questTracker.getObjectives());
      }),
      this.eventBus.on('enemy:killed', ({ killerId }) => {
        if (killerId !== 'player') {
          this.hud.showToast('Friendly fire kill!');
        }
      }),
    );
  }

  private async loadActiveLevel(levelId: string, playIntro: boolean): Promise<void> {
    this.activeLevelId = levelId;
    this.interactableSystem.clear();
    this.enemyManager.clear();
    this.animationSystem.clear();
    this.inventory.reset();
    this.combatSystem.reset();
    this.hud.setDead(false);

    const world = await this.worldManager.loadLevel(levelId);
    this.rendererManager.applyLevelLighting(world.level.lighting);
    this.rendererManager.registerTorches(world.torches);
    this.rendererManager.applyQuality(this.qualityManager.getConfig());

    this.interactableSystem.registerFromEntities(world.spawnedEntities);
    this.enemyManager.spawnFromEntities(world.spawnedEntities, this.activeBalance.enemies);
    this.questTracker.initFromLevel(world.level);
    this.hud.setObjectives(this.questTracker.getObjectives());
    this.hud.setInventory(this.inventory.getSnapshot());
    this.hud.setMuted(this.audioManager.isMuted());

    this.controlModes.setAllowedModes(world.level.modesAllowed);
    this.onFootMode.placeAtSpawn(world.level.spawns.player);
    this.onFootMode.setEquippedWeaponVisual(this.inventory.getSnapshot().equippedWeaponId);

    const initialMode: ControlModeId = world.level.modesAllowed.includes('on_foot')
      ? 'on_foot'
      : world.level.modesAllowed[0] ?? 'on_foot';
    this.controlModes.setMode(initialMode);

    const source = this.assetProvider.getSourceInfo();
    this.hud.setSourceInfo(source, world.level.displayName);
    this.eventBus.emit('world:loaded', {
      level: world.level,
      usedProceduralFallback: world.usedProceduralFallback,
    });
    this.eventBus.emit('engine:ready', { levelId: world.level.id, source });

    if (playIntro) {
      this.controlModes.setEnabled(false);
      this.input.setPointerLockEnabled(false);
      await this.cutscenePlayer.playIntro(
        world.level.intro,
        world.level.spawns.player,
        this.fallbackCutsceneStrategy,
        (finalPos, finalQuat) => {
          if (this.disposed) {
            return;
          }
          if (initialMode === 'on_foot') {
            this.onFootMode.blendFromCamera(finalPos, finalQuat, 0.7);
          }
          this.input.consumeStepEdges();
          this.controlModes.setEnabled(true);
          this.input.setPointerLockEnabled(true);
        },
      );
    } else {
      this.input.consumeStepEdges();
      this.controlModes.setEnabled(true);
      this.input.setPointerLockEnabled(true);
    }
  }

  private fixedUpdate(dt: number): void {
    this.elapsedSec += dt;
    this.worldManager.update(this.elapsedSec);
    this.rendererManager.updateTorches(this.elapsedSec);

    if (this.controlModes.isEnabled()) {
      this.controlModes.fixedUpdate(dt);

      const isOnFoot = this.controlModes.getActiveModeId() === 'on_foot';
      if (isOnFoot) {
        this.onFootMode.getFeetPosition(this._playerPos);
        this.onFootMode.getForward(this._playerForward);

        if (!this.combatSystem.isDead()) {
          this.combatSystem.fixedUpdate(dt, this._playerPos, this._playerForward);
          this.interactableSystem.fixedUpdate(dt, this._playerPos, this._playerForward, this.input);
          this.enemyManager.fixedUpdate(
            dt,
            this._playerPos,
            true,
            this.combatSystem.resolveEnemyAttackBound,
          );
        } else {
          this.interactableSystem.fixedUpdateVisualsOnly(dt);
          this.enemyManager.fixedUpdate(
            dt,
            this._playerPos,
            false,
            this.combatSystem.resolveEnemyAttackBound,
          );
        }
      }
    }

    this.input.consumeStepEdges();
  }

  private render(alpha: number, frameDt: number): void {
    if (!this.loop.isPaused()) {
      this.animationSystem.update(frameDt);
    }

    if (this.cutscenePlayer.isPlaying()) {
      this.cutscenePlayer.update(frameDt);
    } else {
      this.controlModes.updateCamera(this.rendererManager.camera, alpha, frameDt);
    }

    this.rendererManager.render();
    this.rendererManager.getStats(this._renderStats);
    this.controlModes.getDebugInfo(this._modeDebug);

    const showPrompt =
      !this.cutscenePlayer.isPlaying() &&
      !this.combatSystem.isDead() &&
      !this.input.isPointerLocked();

    this.hud.update(
      frameDt,
      this.loop.fps,
      this.loop.frameTimeMs,
      this._renderStats,
      this.qualityManager.getPreset(),
      this._modeDebug,
      showPrompt,
      this.combatSystem.getHp(),
      this.combatSystem.getMaxHp(),
      this.interactableSystem.getPromptState(),
      this.combatSystem.isBlocking(),
      this.enemyManager.getAliveCount(),
      this.enemyManager.getTotalCount(),
    );
  }

  private handleResize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.rendererManager.resize(width, height);
  }

  private handleHotkey(e: KeyboardEvent): void {
    if (e.repeat) {
      return;
    }

    if (this.cutscenePlayer.isPlaying() && (e.code === 'Escape' || e.code === 'Space')) {
      e.preventDefault();
      this.cutscenePlayer.skip();
      return;
    }

    switch (e.code) {
      case 'Digit1':
        this.setQuality('low');
        break;
      case 'Digit2':
        this.setQuality('medium');
        break;
      case 'Digit3':
        this.setQuality('high');
        break;
      case 'KeyM':
        this.audioManager.toggleMute();
        break;
      case 'Tab':
      case 'KeyJ':
        e.preventDefault();
        this.hud.toggleObjectives();
        break;
      case 'KeyV': {
        const cycled = this.inventory.cycleWeapon();
        if (cycled) {
          this.hud.showToast(`Equipped ${cycled.displayName}`);
        }
        break;
      }
      case 'KeyR':
        if (this.combatSystem.isDead()) {
          void this.restartLevel();
        }
        break;
      case 'F3':
        e.preventDefault();
        this.hud.toggleDebug();
        break;
      default:
        break;
    }
  }
}
