import * as THREE from 'three';
import { LayeredAssetProvider } from '../assets/LayeredAssetProvider';
import { CutscenePlayer } from '../cutscene/CutscenePlayer';
import { ControlModeManager } from '../modes/ControlModeManager';
import { FlightMode } from '../modes/flight/FlightMode';
import { OnFootMode } from '../modes/onfoot/OnFootMode';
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
  },
  flight: {
    cruiseSpeed: { value: 22.0, verified: false },
    boostSpeed: { value: 36.0, verified: false },
    turnRateDeg: { value: 75.0, verified: false },
    hoverClimbSpeed: { value: 9.0, verified: false },
    breathDamage: { value: 35, verified: false },
    breathCooldown: { value: 1.2, verified: false },
  },
  weapons: {},
  enemies: {},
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
  private readonly collisionWorld: CollisionWorld;
  private readonly worldManager: WorldManager;
  private readonly controlModes: ControlModeManager;
  private readonly onFootMode: OnFootMode;
  private readonly flightMode: FlightMode;
  private readonly cutscenePlayer: CutscenePlayer;
  private readonly hud: HudManager;
  private readonly loop: FixedLoop;

  private elapsedSec = 0;
  private disposed = false;

  // Pooled structs for zero-allocation telemetry inside render loop.
  private readonly _renderStats: RenderStats = { drawCalls: 0, triangles: 0, dpr: 1 };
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
    this.collisionWorld = new CollisionWorld();
    this.worldManager = new WorldManager(
      this.rendererManager.scene,
      this.assetProvider,
      this.collisionWorld,
    );

    this.controlModes = new ControlModeManager(this.eventBus, new THREE.Vector3());
    this.onFootMode = new OnFootMode(
      this.rendererManager.scene,
      this.input,
      this.collisionWorld,
      this.worldManager,
      this.rendererManager,
      DEFAULT_BALANCE.player,
    );
    this.flightMode = new FlightMode(DEFAULT_BALANCE.flight);
    this.controlModes.registerMode(this.onFootMode);
    this.controlModes.registerMode(this.flightMode);

    this.cutscenePlayer = new CutscenePlayer(
      elements.cutsceneRoot,
      this.rendererManager.camera,
      this.assetProvider,
      this.eventBus,
    );
    this.hud = new HudManager(elements.hudRoot);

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
    const source = this.assetProvider.getSourceInfo();

    const manifest = await this.assetProvider.loadJson<ManifestData>('manifest.json');
    if (!manifest || !manifest.defaultLevel) {
      throw new Error('Could not load manifest.json with a valid defaultLevel.');
    }

    const balance = (await this.assetProvider.loadJson<BalanceData>('balance.json')) ?? DEFAULT_BALANCE;
    this.onFootMode.setBalance(balance.player);
    this.flightMode.setBalance(balance.flight);

    const world = await this.worldManager.loadLevel(manifest.defaultLevel);
    this.rendererManager.applyLevelLighting(world.level.lighting);
    this.rendererManager.registerTorches(world.torches);
    this.rendererManager.applyQuality(this.qualityManager.getConfig());

    this.controlModes.setAllowedModes(world.level.modesAllowed);
    this.onFootMode.placeAtSpawn(world.level.spawns.player);

    const initialMode: ControlModeId = world.level.modesAllowed.includes('on_foot')
      ? 'on_foot'
      : world.level.modesAllowed[0] ?? 'on_foot';
    this.controlModes.setMode(initialMode);
    this.controlModes.setEnabled(false);
    this.input.setPointerLockEnabled(false);

    this.hud.setSourceInfo(source, world.level.displayName);
    this.eventBus.emit('world:loaded', {
      level: world.level,
      usedProceduralFallback: world.usedProceduralFallback,
    });
    this.eventBus.emit('engine:ready', { levelId: world.level.id, source });

    this.loop.start();

    const fallbackStrategy = manifest.fallbacks?.cutscenes ?? 'camera_json';
    await this.cutscenePlayer.playIntro(
      world.level.intro,
      world.level.spawns.player,
      fallbackStrategy,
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
  }

  setQuality(preset: QualityPreset): void {
    const config = this.qualityManager.setPreset(preset);
    this.rendererManager.applyQuality(config);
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
    this.cutscenePlayer.dispose();
    this.controlModes.dispose();
    this.worldManager.dispose();
    this.collisionWorld.clear();
    this.rendererManager.dispose();
    this.assetProvider.dispose();
    this.input.dispose();
    this.hud.dispose();
    this.eventBus.clear();
  }

  private fixedUpdate(dt: number): void {
    this.elapsedSec += dt;
    this.worldManager.update(this.elapsedSec);
    this.rendererManager.updateTorches(this.elapsedSec);
    this.controlModes.fixedUpdate(dt);
  }

  private render(alpha: number, frameDt: number): void {
    if (this.cutscenePlayer.isPlaying()) {
      this.cutscenePlayer.update(frameDt);
    } else {
      this.controlModes.updateCamera(this.rendererManager.camera, alpha, frameDt);
    }

    this.rendererManager.render();
    this.rendererManager.getStats(this._renderStats);
    this.controlModes.getDebugInfo(this._modeDebug);

    const showPrompt = !this.cutscenePlayer.isPlaying() && !this.input.isPointerLocked();
    this.hud.update(
      frameDt,
      this.loop.fps,
      this.loop.frameTimeMs,
      this._renderStats,
      this.qualityManager.getPreset(),
      this._modeDebug,
      showPrompt,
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
      case 'F3':
        e.preventDefault();
        this.hud.toggleDebug();
        break;
      default:
        break;
    }
  }
}
