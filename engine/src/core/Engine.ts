import * as THREE from 'three';
import { LayeredAssetProvider } from '../assets/LayeredAssetProvider';
import { SAVE_VERSION, SaveSystem, type SaveGame, type SaveSlotId } from '../gameplay/SaveSystem';
import type { MenuChoice } from '../ui/MainMenu';
import { applyRetroHud } from '../ui/RetroHud';
import { AudioManager } from '../audio/AudioManager';
import { CutscenePlayer } from '../cutscene/CutscenePlayer';
import { CombatSystem } from '../gameplay/CombatSystem';
import { EnemyManager, type EnemyActor } from '../gameplay/EnemyAI';
import { EnemyDragons } from '../gameplay/EnemyDragons';
import { InteractableSystem } from '../gameplay/InteractableSystem';
import { formatItemName, Inventory } from '../gameplay/Inventory';
import { QuestTracker } from '../gameplay/QuestTracker';
import { ControlModeManager } from '../modes/ControlModeManager';
import { Fireballs, type FireballOwner } from '../modes/flight/Fireballs';
import type { FlameBreath } from '../modes/flight/FlightMode';
import { FlightMode } from '../modes/flight/FlightMode';
import { OnFootMode } from '../modes/onfoot/OnFootMode';
import { AnimationSystem } from '../render/AnimationSystem';
import { QualityManager } from '../render/QualityManager';
import { RendererManager, type RenderStats } from '../render/RendererManager';
import { HudManager } from '../ui/HudManager';
import { LoadingScreen } from '../ui/LoadingScreen';
import { MainMenu } from '../ui/MainMenu';
import { TouchControls } from '../ui/TouchControls';
import { CollisionWorld } from '../world/CollisionWorld';
import { WorldManager } from '../world/WorldManager';
import { LevelLoadError, LevelRepository } from '../level/LevelRepository';
import { ScenePlayer, type SceneData } from '../cutscene/ScenePlayer';
import { ScreenFader } from '../cutscene/ScreenFader';
import { KeyLegendOverlay } from '../ui/KeyLegend';
import { parseLadders } from '../gameplay/Ladders';
import { CHEAT_KEYS, Cheats, cheatsAllowed } from '../dev/Cheats';
import { loadSkinChoice, nextSkin, saveSkinChoice, SKINS, type SkinTarget } from '../render/Skins';
import type { EntityDef, LevelData, RaycastHit, SpawnTransform } from './types';
import { EventBus } from './EventBus';
import { LevelLogicSystem, type LogicState } from '../world/LevelLogicSystem';
import { FixedLoop } from './FixedLoop';
import { createAtmospherePlayer, type AtmospherePlayerHandle } from '../audio/AtmospherePlayer';
import { createMusicPlayer, type MusicPlayerHandle } from '../audio/MusicPlayer';
import { InputManager } from './InputManager';
import type {
  BalanceData,
  ControlModeId,
  InteractPromptState,
  ManifestData,
  ModeDebugInfo,
  QualityPreset,
} from './types';

/** The scene in which Arokh wakes up and joins Rynn (Ruined Village); after it she can call him. */
const AROKH_AWAKENING_SCENE = '201_arokh_awakening';
/** Seconds between two damage steps of Arokh's flame breath (the damage per second is the original's). */
const FLAME_TICK = 0.25;

const DEFAULT_BALANCE: BalanceData = {
  player: {
    maxHp: { value: 100, verified: false },
    walkSpeed: { value: 4.2, verified: false },
    runSpeed: { value: 6.8, verified: false },
    swimSpeed: { value: 3.4, verified: false },
    oxygenSeconds: { value: 30.0, verified: false },
    dodgeSpeed: { value: 11.5, verified: false },
    dodgeCooldown: { value: 0.65, verified: false },
    jumpVelocity: { value: 5.4688, verified: true }, // 2800 wu/s, Rynn's class code
    gravity: { value: 11.7188, verified: true }, // 6000 wu/s^2, Level Properties of most levels
    blockDamageReduction: { value: 0.65, verified: false },
    fallDamageSpeed: { value: 12.4, verified: true },
    fallDeathSpeed: { value: 19.0, verified: true },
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

/** Where an exit's `targetSpawn` puts her in the new stage. */
interface SpawnArrival {
  /** 'player' or a name in the new stage's spawns.points. */
  spawn: string;
  /** With `keepVelocity`: her velocity as she passed the exit, relative to the way she faced. */
  velocity: THREE.Vector3 | null;
}

/** Where and how she passed an exit, in the exit's own frame. */
interface PortalArrival {
  offset: THREE.Vector3;
  yaw: number;
  riding: boolean;
  /** On foot: her velocity and the camera's pitch, so she runs or falls on through the level change. */
  velocity: THREE.Vector3;
  cameraPitch: number;
}

export interface EngineElements {
  canvas: HTMLCanvasElement;
  hudRoot: HTMLElement;
  cutsceneRoot: HTMLElement;
}

export interface EngineOptions {
  touch?: boolean;
  assetBase?: string;
  /** Play public/bundles/<name>/ alone, with saved games of its own. */
  bundle?: string;
}

export class Engine {
  private readonly eventBus = new EventBus();
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputManager;
  private readonly assetProvider: LayeredAssetProvider;
  private readonly levels: LevelRepository;
  private readonly saves: SaveSystem;
  /** The level's own sound: placed 3D sounds, ambient transitions, music zones (atmosphere.json) and the songs. */
  private readonly music: MusicPlayerHandle;
  private readonly atmosphere: AtmospherePlayerHandle;
  private readonly _listenerFwd = new THREE.Vector3();
  private readonly _zonePos = new THREE.Vector3();
  private atmosphereWarned = false;
  /** Stops the under-water loop (Water Properties "Under-water looped sound") while the camera is under water. */
  private stopUnderwaterLoop: (() => void) | null = null;
  private readonly qualityManager: QualityManager;
  private readonly rendererManager: RendererManager;
  private readonly animationSystem: AnimationSystem;
  private readonly audioManager: AudioManager;
  private readonly collisionWorld: CollisionWorld;
  private readonly worldManager: WorldManager;
  private readonly inventory: Inventory;
  private readonly enemyManager: EnemyManager;
  private readonly interactableSystem: InteractableSystem;
  /** The level's own scripting (logic.json): movers, timers, counters, plates, locks, collapsing floors. */
  private readonly levelLogic: LevelLogicSystem;
  /** The original's Fader objects: scenes end in black and open from it (1.1 -> 1.2a). */
  private readonly screenFader: ScreenFader;
  /** Lock Code of each key class (classes.json), so a lock knows its key. */
  private keyLockCodes = new Map<string, number>();
  /** A level Rynn left for a short visit (Ruined Village -> the book) and comes back to as she left it. */
  private readonly levelStash = new Map<string, SaveGame>();
  private readonly controlModes: ControlModeManager;
  private readonly onFootMode: OnFootMode;
  private readonly flightMode: FlightMode;
  private readonly fireballs: Fireballs;
  private readonly enemyDragons: EnemyDragons;
  private readonly combatSystem: CombatSystem;
  private readonly questTracker: QuestTracker;
  private readonly cutscenePlayer: CutscenePlayer;
  private readonly keyLegend: KeyLegendOverlay;
  /** Dev cheats (dev builds or ?cheats only). */
  private readonly cheats: Cheats | null;
  private skipAllScenes = false;
  /** Looks of Rynn and Arokh (render/Skins.ts), kept between visits. */
  private readonly skins = loadSkinChoice();

  private setSkin(target: SkinTarget, skin: string): void {
    this.skins[target] = skin;
    saveSkinChoice(this.skins);
    if (target === 'rynn') {
      this.onFootMode.setSkin(skin);
    } else {
      this.flightMode.setSkin(skin);
    }
    const label = SKINS[target].find((s) => s.id === skin)?.label ?? skin;
    this.hud.showToast(`${target === 'rynn' ? 'Rynn' : 'Arokh'}: ${label}`, 1.6);
  }
  private readonly hud: HudManager;
  private readonly loadingScreen: LoadingScreen;
  private readonly menu: MainMenu;
  private touch: TouchControls | null = null;
  private readonly loop: FixedLoop;

  private activeBalance: BalanceData = DEFAULT_BALANCE;
  private activeLevelId = '';
  /** In-level scenes already shown in this level (each plays once, like the original's detectors). */
  private readonly scenesSeen = new Set<string>();
  /** People left in the level by its scenes (Julian after the opening of Ruined Village). */
  private readonly sceneNpcs = new THREE.Group();
  private deathOverlayTimer = -1;
  private fallbackCutsceneStrategy = 'camera_json';
  private elapsedSec = 0;
  private disposed = false;
  private restarting = false;
  private readonly eventUnsubs: Array<() => void> = [];

  // Pooled structs & vectors for zero-allocation hot paths.
  private readonly _renderStats: RenderStats = { drawCalls: 0, triangles: 0, dpr: 1 };
  private readonly _pushDir = new THREE.Vector3();
  private readonly _playerPos = new THREE.Vector3();
  private readonly _playerForward = new THREE.Vector3();
  private readonly _blast = new THREE.Vector3();
  private readonly mountPrompt: InteractPromptState = { visible: true, key: 'E', text: 'Ride Arokh', targetId: 'arokh' };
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

  constructor(elements: EngineElements, options: EngineOptions = {}) {
    this.canvas = elements.canvas;
    this.input = new InputManager(this.canvas);
    this.assetProvider = new LayeredAssetProvider(options.assetBase, options.bundle ?? null);
    this.levels = new LevelRepository(this.assetProvider);
    this.saves = new SaveSystem(options.bundle);
    this.qualityManager = new QualityManager(this.eventBus, options.touch ? 'low' : 'medium');
    this.rendererManager = new RendererManager(this.canvas, this.qualityManager.getConfig());
    this.animationSystem = new AnimationSystem();
    this.audioManager = new AudioManager(this.assetProvider, this.eventBus);
    this.music = createMusicPlayer(this.assetProvider, { getContext: () => this.audioManager.getContext(), muted: this.audioManager.isMuted() });
    this.atmosphere = createAtmospherePlayer(this.assetProvider, {
      getContext: () => this.audioManager.getContext(), musicPlayer: this.music, muted: this.audioManager.isMuted(),
    });
    this.collisionWorld = new CollisionWorld();
    this.worldManager = new WorldManager(
      this.rendererManager.scene,
      this.assetProvider,
      this.collisionWorld,
    );
    this.rendererManager.registerCullableRoot(this.worldManager.decorativePropsGroup);
    this.rendererManager.registerCullableRoot(this.worldManager.torchVisualsGroup);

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
    this.screenFader = new ScreenFader(elements.hudRoot.parentElement ?? document.body);
    this.levelLogic = new LevelLogicSystem(this.collisionWorld, {
      playScene: (id) => void this.playScene(id),
      setDoorOpen: (id, open) => this.interactableSystem.setDoorOpenById(id, open),
      hurtPlayer: (amount, source) => this.combatSystem.hurt(amount, source),
      carryPlayer: (delta) => this.onFootMode.carry(delta),
      hasKeyForLock: (code) => {
        const key = this.inventory.getState().keys.find((k) => this.keyLockCodes.get(k.id) === code);
        return key ? key.label : null;
      },
      toast: (message) => this.hud.showToast(message, 2.5),
      playSound: (file) => this.audioManager.playVoice(file, 0.8),
      // Script-triggered sound objects: Rynn's spoken hints, rock slides, rope creaks. At the object: fades with distance
      // (our estimate: full to 3 m, silent past 32 m; the original's 3D falloff is not traced).
      setTorchLit: (id, lit) => this.rendererManager.setTorchEnabled(id, lit),
      playSoundObject: (file, distance) => {
        const v = distance === null ? 1 : distance <= 3 ? 0.9 : distance >= 32 ? 0 : 0.9 * (3 / distance);
        if (v > 0.02) this.audioManager.playFile(file, v);
      },
      enemyMessage: (id, msg) => this.enemyManager.receiveMessage(id, msg),
      fade: (spec) => (spec === 'release' ? this.screenFader.release() : this.screenFader.start(spec)),
    });
    this.interactableSystem.setTriggerGate((id) => this.levelLogic.isTriggerEnabled(id));
    this.interactableSystem.setSwitchHandler((id, on) => this.levelLogic.onSwitch(id, on));
    // Scripted waypoints (a Wartok waving others over, pounding a boulder loose) send their messages into the logic.
    this.enemyManager.setWaypointEventHandler((targets, msg) => this.levelLogic.deliver(targets, msg));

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
    this.onFootMode.setCurrentSampler((p, out) => this.atmosphere.sampleCurrentAt(p, out));
    this.fireballs = new Fireballs(this.rendererManager.scene, this.collisionWorld, {
      touches: (point, owner) => this.fireballTouches(point, owner),
      explode: (point, owner, damage) => this.fireballExplodes(point, owner, damage),
    });
    this.enemyDragons = new EnemyDragons(this.collisionWorld, this.eventBus);
    this.flightMode = new FlightMode(
      DEFAULT_BALANCE.flight,
      this.input,
      this.collisionWorld,
      this.rendererManager,
      this.audioManager,
      {
        toast: (text) => this.hud.showToast(text, 2.4),
        rider: () => this.onFootMode.getRider(),
        shoot: (from, dir, speed, life, damage) => this.fireballs.launch(from, dir, speed, life, damage, 'player'),
        aimHelp: (origin, sight, from, speed) => this.aimHelp(origin, sight, from, speed),
        dismounted: () => this.controlModes.setMode('on_foot'),
        crashed: () => {
          this.controlModes.setMode('on_foot');
          this.flightMode.heal();
          this.hud.showToast('Arokh was shot down. He needs a moment.', 3);
        },
        waterSurfaceAt: (x, z, belowY) => this.worldManager.waterSurfaceAt(x, z, belowY),
        flame: (from, dir, dt, breath) => this.flameBreath(from, dir, dt, breath),
      },
      elements.hudRoot,
    );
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
    const camHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    this.cutscenePlayer.setWallProbe((from, dir, max) => {
      this.collisionWorld.raycast(from, dir, max, camHit);
      return camHit.hit ? camHit.distance : Infinity;
    });
    this.hud = new HudManager(elements.hudRoot);
    this.keyLegend = new KeyLegendOverlay(
      elements.hudRoot,
      cheatsAllowed() ? [{ title: 'Dev cheats', keys: CHEAT_KEYS }] : [],
    );
    this.cheats = cheatsAllowed() ? new Cheats({
      setGodMode: (on) => { this.combatSystem.invulnerable = on; },
      setNoClip: (on) => { this.onFootMode.noClip = on; },
      setSkipScenes: (on) => { this.skipAllScenes = on; },
      notify: (text) => this.hud.showToast(text, 1.4),
      testPoints: () => [
        ...this.onFootMode.getLadders().map((l, i) => ({
          label: `Ladder ${i + 1}`,
          position: [l.bottom[0] + l.normal[0] * 1.2, l.bottom[1] + 0.05, l.bottom[2] + l.normal[2] * 1.2] as [number, number, number],
        })),
        ...this.interactableSystem.doorPositions().map((d) => ({
          label: `Door ${d.id}`,
          position: [d.position[0] + d.normal[0] * 1.8, d.position[1] + 0.1, d.position[2] + d.normal[1] * 1.8] as [number, number, number],
        })),
      ],
      teleport: (p) => this.onFootMode.placeAtSpawn({ position: p, rotationY: 0 }),
    }) : null;
    this.sceneNpcs.name = 'scene-npcs';
    this.rendererManager.scene.add(this.sceneNpcs);
    this.loadingScreen = new LoadingScreen(this.assetProvider);
    this.menu = new MainMenu(this.assetProvider, this.audioManager, this.saves);
    this.menu.onSkin = (target, skin) => this.setSkin(target, skin);
    this.onFootMode.setSkin(this.skins.rynn);
    this.flightMode.setSkin(this.skins.arokh);
    this.input.onPointerLockLost = () => void this.openMenu();
    if (options.touch) {
      this.enableTouch();
    }
    this.hud.setRestartHandler(() => {
      void this.restartLevel();
    });
    this.hud.setContinueHandler(() => this.continueFromCheckpoint());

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
    this.loadingScreen.show('', 'Loading');
    this.loadingScreen.setProgress(10, 'Initializing assets...');
    await this.assetProvider.init();
    this.loadingScreen.setProgress(25, 'Loading manifest & audio...');
    void this.fireballs.load(this.assetProvider, this.rendererManager.camera, (path, volume, rate) =>
      this.audioManager.playFile(path, volume, rate),
    );
    void this.loadOriginalSounds();
    void applyRetroHud(this.assetProvider);
    const manifest = await this.assetProvider.loadJson<ManifestData>('manifest.json');
    if (!manifest || !manifest.defaultLevel) {
      this.loadingScreen.hide();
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

    const wanted = new URLSearchParams(window.location.search).get('level');
    let first = wanted && /^[a-z0-9_]+$/.test(wanted) ? wanted : null;
    this.levelIds = manifest.levels ?? [manifest.defaultLevel];
    this.levels.setLevelIds(this.levelIds);
    const hasMenu = await this.menu.load(this.levelIds);
    let choice: MenuChoice = null;
    if (!first && hasMenu) {
      this.loadingScreen.hide();
      choice = await this.menu.open(null);
    }
    if (choice && 'load' in choice && (await this.loadGame(choice.load))) {
      this.loop.start();
      return;
    }
    if (choice && 'level' in choice) {
      first = choice.level;
      this.freshStart = true; // New Game: the opening plays even if an earlier game finished the level
      this.arokhAwakened = false;
    }
    await this.loadActiveLevel(first ?? manifest.defaultLevel, true);
    this.loop.start();
  }

  /** Footsteps per surface, attack grunts and weapon swooshes of the retail game, when the bundle has them. */
  private async loadOriginalSounds(): Promise<void> {
    type Sounds = Array<{ sound?: string } | null> | { sound?: string } | undefined;
    const files = (v: Sounds): string[] =>
      (Array.isArray(v) ? v : [v]).map((x) => x?.sound).filter((x): x is string => typeof x === 'string');
    const fx = await this.assetProvider.loadJson<{ surfaces?: Record<string, { rynnFootsteps?: string[] }> }>('fx/fx.json');
    const steps: Record<string, string[]> = {};
    for (const [name, surface] of Object.entries(fx?.surfaces ?? {})) {
      if (surface.rynnFootsteps?.length) {
        steps[name] = surface.rynnFootsteps;
      }
    }
    // Each sound's own volume from the sound record (hundredths of a dB below full: "Dirt Step1" -1795 = -17.95 dB),
    // as the original plays it; the steps had played at a made-up 0.45 with a made-up random pitch.
    const table = await this.assetProvider.loadJson<{ sounds?: Record<string, { volume?: number }> }>('audio/original.json');
    const gains: Record<string, number> = {};
    for (const [file, info] of Object.entries(table?.sounds ?? {})) {
      if (typeof info?.volume === 'number') gains[file] = Math.pow(10, info.volume / 2000);
    }
    this.onFootMode.setFootstepSounds(steps, gains);
    const doc = await this.assetProvider.loadJson<{ classes: Record<string, { fields: Record<string, Sounds> }> }>('classes.json');
    const classes = doc?.classes ?? {};
    const swooshes: Record<string, string[]> = {};
    for (const [id, cls] of Object.entries(classes)) {
      const list = files(cls.fields['Swoosh Sounds']);
      if (list.length) {
        swooshes[id] = list;
      }
    }
    this.combatSystem.setOriginalSounds(files(classes.rynn?.fields['Attack Grunts']), swooshes);
    this.levelLogic.setClasses(classes as Record<string, { fields?: Record<string, unknown> }>);
    for (const [id, cls] of Object.entries(classes)) {
      const code = (cls.fields as Record<string, unknown>)['Lock Code'];
      if (typeof code === 'number') {
        this.keyLockCodes.set(id, code);
      }
    }
  }

  private readonly checkpoint = { valid: false, position: [0, 0, 0] as [number, number, number], rotationY: 0 };
  /** The last place Rynn stood on firm ground, every step: what a save made in mid-air or on Arokh falls back to. */
  private readonly _lastGround = { valid: false, position: [0, 0, 0] as [number, number, number], rotationY: 0 };
  private checkpointTimer = 0;

  /** Remember a place to continue from: on solid ground, with no living enemy close by. */
  private updateCheckpoint(dt: number): void {
    this.checkpointTimer += dt;
    if (this.checkpointTimer < 2) {
      return;
    }
    this.checkpointTimer = 0;
    if (!this.onFootMode.isSafeGround()) {
      return;
    }
    const p = this._playerPos;
    for (const enemy of this.enemyManager.getEnemies()) {
      if (enemy.state !== 'dead' && enemy.position.distanceToSquared(p) < 14 * 14) {
        return;
      }
    }
    this.checkpoint.valid = true;
    this.checkpoint.position[0] = p.x;
    this.checkpoint.position[1] = p.y + 0.05;
    this.checkpoint.position[2] = p.z;
    this.checkpoint.rotationY = this.onFootMode.getFacingYaw();
  }

  /** After death: go on at the last checkpoint and keep weapons, keys, open doors and defeated enemies. */
  continueFromCheckpoint(): void {
    if (!this.combatSystem.isDead() || this.restarting) {
      return;
    }
    if (!this.checkpoint.valid) {
      void this.restartLevel();
      return;
    }
    this.combatSystem.reset();
    this.onFootMode.placeAtSpawn(this.checkpoint);
    this.deathOverlayTimer = -1;
    this.hud.setDead(false);
    this.input.consumeStepEdges();
    this.input.setPointerLockEnabled(true);
    this.hud.showToast('Continued from checkpoint');
  }

  /** Leave the running level through one of its exits, or by choosing another one in the menu. */
  /**
   * New Game: a fresh game from the first level, as in the original. Nothing of the running game is carried over (no
   * autosave, no level visited earlier, no scene already seen), and the level's opening plays again. Saved slots stay.
   */
  private async startNewGame(levelId: string): Promise<void> {
    if (this.restarting || this.disposed) {
      return;
    }
    this.levelStash.clear();
    this.faderStash.clear();
    this.scenesSeen.clear();
    this.freshStart = true;
    this.arokhAwakened = false;
    this.restarting = true;
    try {
      await this.loadActiveLevel(levelId, true, false);
    } finally {
      this.restarting = false;
    }
  }

  /** Set by New Game: the next level load plays its opening even if an earlier game finished that level. */
  private freshStart = false;

  /** False when the stage could not be loaded: the running one then simply goes on. `via`: the exit she takes. */
  async switchLevel(levelId: string, keepInventory: boolean, via?: { portal: EntityDef; from: string }): Promise<boolean> {
    if (this.restarting || this.disposed) {
      return false;
    }
    this.restarting = true;
    try {
      return await this.loadActiveLevel(levelId, false, keepInventory, null, via);
    } finally {
      this.restarting = false;
    }
  }

  private levelIds: readonly string[] = [];
  /** The stage being played; null until the first one stands, and while one is replaced by the next. */
  private runningLevel: LevelData | null = null;
  /** The level Rynn just left through an exit (for the exit she comes back through: its "Entrance Sequence"). */
  private arrivingFrom: string | null = null;
  /** Rynn (or Arokh, riding) relative to the exit she took, for the original's "Maintain Player Position". */
  private keepArrival: PortalArrival | null = null;
  /** Without keepPosition: the arrival point the exit names. */
  private spawnArrival: SpawnArrival | null = null;
  /** The game as this level was entered (inventory, health): what Restart Level goes back to. */
  private levelEntry: SaveGame | null = null;
  /** Screen fader state of a level left for a short visit, restored with the level. */
  private readonly faderStash = new Map<string, ReturnType<ScreenFader['snapshot']>>();
  /** The level now loading is one Rynn left for a short visit, restored as she left it. */
  private levelRestored = false;
  /** Scenes playing now (a chain counts once); input stays off while it is above 0. */
  private sceneDepth = 0;

  /** Play levels/<level>/cutscenes/<id>.json with its actors and voices (meeting Tuiri, the slaves...). */
  /** A scene started by a trigger in the level (meeting Tuiri, Arokh's awakening...): each plays once per level. */
  private async playScene(id: string): Promise<void> {
    if (this.scenesSeen.has(id) || this.cutscenePlayer.isPlaying() || this.sceneDepth > 0 || !this.activeLevelId) {
      return;
    }
    this.sceneArokhEnd = null;
    const rynn = await this.playSceneChain(`levels/${this.activeLevelId}/cutscenes/${id}.json`);
    // The scene's Rynn is Rynn herself (original: one object): a scene that moves her leaves her where it ends
    // (Ruined Village: "Book 1B" lowers her with the seal to the foot of the temple stairs, 9 m down).
    if (rynn && !this.disposed && !this.flightMode.isActive()) {
      this.onFootMode.placeAtSpawn(rynn);
      // Where a scene leaves her is firm ground (a save or death right after goes on from there, not from before it).
      this._lastGround.valid = true;
      this._lastGround.position = [rynn.position[0], rynn.position[1], rynn.position[2]];
      this._lastGround.rotationY = rynn.rotationY;
    }
    const end = this.sceneArokhEnd as { position: [number, number, number]; rotation: [number, number, number, number] } | null;
    if (id === AROKH_AWAKENING_SCENE && !this.disposed) {
      this.arokhAwakened = true;
      this.flightMode.reveal();
    }
    if (id === AROKH_AWAKENING_SCENE && end && this.flightMode.hasArokh() && !this.disposed) {
      // The original ends the awakening with Rynn on Arokh, flown to the level's exit (his last key is on the exit
      // detector): carry on from there in the saddle, so the exit takes them to Wartok Canyons.
      const yaw = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...end.rotation), 'YXZ').y;
      const a = this.flightMode.getSaveState();
      this.flightMode.applySaveState({ position: end.position, yaw, known: true, hp: a?.hp ?? 200, energy: a?.energy ?? 100, riding: 'air' });
      this.controlModes.setMode('flight');
    }
  }

  /** Arokh's last place in the scene that just played (null: he is not in it). */
  private sceneArokhEnd: unknown = null;
  /**
   * Game-wide story state: Arokh exists for Rynn only from the end of Ruined Village's awakening scene on (original:
   * he is placed hidden in that level, and nothing before it calls or mentions him). Kept across levels and in saves.
   */
  private arokhAwakened = false;

  /**
   * Play a scene and every scene it starts ("next"), like the opening of Ruined Village: 1_1 -> 1_2a -> 1_3.
   * Friendly people seen at the end of the last scene stay in the level. -> where Rynn stands at the end, if she is in it.
   */
  private async playSceneChain(first: string): Promise<SpawnTransform | null> {
    let path: string | null = first;
    let rynn: SpawnTransform | null = null;
    // No walking, attacking, grunting or calling Arokh while a scene plays: the game waits, as in the original.
    const controlsWereOn = this.controlModes.isEnabled();
    this.controlModes.setEnabled(false);
    this.input.setPointerLockEnabled(false);
    this.sceneDepth += 1;
    this.onFootMode.setHidden(true);
    this.flightMode.setHidden(true);
    document.body.classList.add('in-scene');
    try {
      while (path && !this.disposed) {
        this.scenesSeen.add(path.split('/').pop()?.replace(/\.json$/, '') ?? path);
        const data: SceneData | null = await this.assetProvider.loadJson<SceneData>(path);
        if (!data || !Array.isArray(data.keyframes) || data.keyframes.length < 2) {
          // A scene without a camera of its own is not shown yet, but what it does to the level still happens
          // (Ruined Village's "Entrance Stomp", 0 s: starts the timer whose fader brings the picture back).
          if (data && Array.isArray(data.actors)) {
            for (const m of ScenePlayer.pendingMessages(data)) this.levelLogic.sceneMessage(m.object, m.message);
          }
          break;
        }
        const last = !data.next;
        // A scene actor is the level object itself in the original: Rynn with no keys (1052 "Book 1A") stays where the
        // player stands. Her placement is the level's start spot; her object origin lies (placement - spawn) above the feet.
        const spawn = this.worldManager.getLevel()?.spawns?.player;
        for (const a of data.actors) {
          if (/^rynn$/i.test(a.class ?? '') && !(a.keys && a.keys.length) && a.place && spawn) {
            const f = new THREE.Vector3();
            this.onFootMode.getFeetPosition(f);
            const up = a.place.position[1] - spawn.position[1];
            const turn = a.place.rotation[1] - spawn.rotationY;
            a.place = { position: [f.x, f.y + up, f.z], rotation: [0, this.onFootMode.getFacingYaw() + turn, 0] };
          }
        }
        const groundHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
        const groundFrom = new THREE.Vector3();
        const DOWN = new THREE.Vector3(0, -1, 0);
        const actors = new ScenePlayer(
          this.rendererManager.scene,
          this.cutscenePlayer.caption,
          (file, volume) => this.audioManager.playVoice(file, volume),
          last ? this.sceneNpcs : null,
          (x, y, z) => {
            groundFrom.set(x, y, z);
            this.collisionWorld.raycast(groundFrom, DOWN, 15, groundHit);
            return groundHit.hit ? groundHit.point.y : null;
          },
          (objectId, msg) => this.levelLogic.sceneMessage(objectId, msg),
          // The scene's own music action (1.1 starts song 6 at 11.5 s, 1.3 fades the music out at 4.6 s).
          (song, fadeIn, fadeOut) => {
            if (song > 0) void this.music.playSong(song, fadeIn, fadeOut);
            else this.music.stop(fadeOut);
          },
        );
        await actors.load(this.assetProvider, data);
        // A scene actor is the level object itself in the original (its door, its club, the Scavenger): the level's
        // copy is hidden while the scene shows it, so it is never there twice, and comes back when the scene ends.
        const linked = new Set(data.actors.map((a) => a.entity).filter((id): id is string => typeof id === 'string'));
        const hidden = this.worldManager.getSpawnedEntities().filter((ent) => linked.has(ent.def.id) && ent.root.visible);
        for (const ent of hidden) ent.root.visible = false;
        try {
          await new Promise<void>((resolve) =>
            this.cutscenePlayer.playScene(data, actors, (_p, _q, skipped) => {
              if (skipped) this.screenFader.settle();
              resolve();
            }),
          );
        } finally {
          for (const ent of hidden) ent.root.visible = true;
        }
        this.sceneArokhEnd = ScenePlayer.finalPose(data, 'dragon');
        const pose = ScenePlayer.finalPose(data, 'rynn');
        if (pose) {
          const q = new THREE.Quaternion(...pose.rotation);
          rynn = { position: pose.position, rotationY: new THREE.Euler().setFromQuaternion(q, 'YXZ').y };
        }
        path = data.next ? `levels/${this.activeLevelId}/cutscenes/${data.next}.json` : null;
      }
    } finally {
      this.sceneDepth -= 1;
      // Riding Arokh (a level that starts in the saddle), Rynn on foot stays hidden: she is on his back.
      this.onFootMode.setHidden(this.controlModes.getActiveModeId() !== 'on_foot');
      this.flightMode.setHidden(false);
      document.body.classList.remove('in-scene');
      if (controlsWereOn && !this.disposed) {
        this.input.consumeStepEdges(); // clicks and keys pressed during the scene do nothing afterwards
        this.controlModes.setEnabled(true);
        this.input.setPointerLockEnabled(true);
      }
    }
    return rynn;
  }

  /** Next or previous weapon (V, ] and [, the mouse wheel on foot), empty hands included. */
  private cycleWeapon(step: number): void {
    const cycled = this.inventory.cycleWeapon(step);
    if (cycled && this.controlModes.getActiveModeId() === 'on_foot') {
      // Rynn's own "sheathe" clip (one of her original animations) plays on the upper body at its recorded speed; the
      // weapon box on the HUD shows the new weapon (the original shows no text for it).
      const len = this.animationSystem.getClipDuration('player', 'sheathe');
      if (len && len > 0.05) this.animationSystem.playUpperBody('player', 'sheathe', len);
    }
  }

  private wheelSum = 0;

  private async openMenu(): Promise<void> {
    if (this.menu.isOpen() || this.restarting || this.cutscenePlayer.isPlaying()) {
      return;
    }
    this.setPaused(true);
    this.input.setPointerLockEnabled(false);
    const choice = await this.menu.open((slot) => this.saveGame(slot));
    if (choice && 'level' in choice) {
      await this.startNewGame(choice.level);
    } else if (choice && 'load' in choice) {
      if (!(await this.loadGame(choice.load))) {
        this.hud.showToast('That save could not be loaded', 3);
        this.input.setPointerLockEnabled(true);
      }
    } else {
      this.input.setPointerLockEnabled(true);
    }
    this.setPaused(false);
  }

  // -- saved games ------------------------------------------------------------

  /** Armour body Rynn wears, so a loaded game shows it again. */
  private bodyModel: string | null = null;
  private levelStartedAt = 0;

  /** Writes the running game into a slot; false when there is nothing to save or the browser refused. */
  saveGame(slot: SaveSlotId): boolean {
    if (!this.activeLevelId || this.combatSystem.isDead() || this.restarting || this.cutscenePlayer.isPlaying() || this.sceneDepth > 0) {
      return false;
    }
    const game = this.withEntry(this.snapshotGame());
    return game ? this.saves.write(slot, game) : false;
  }

  /** A save also holds how its level was entered, so Restart Level still knows it after a load. */
  private withEntry(game: SaveGame | null): SaveGame | null {
    if (game && this.levelEntry?.levelId === game.levelId) game.entry = this.levelEntry;
    return game;
  }

  /** The game as it is now, as a save (also kept in memory when Rynn visits another level and comes back). */
  private snapshotGame(): SaveGame | null {
    if (!this.activeLevelId) {
      return null;
    }
    // Rynn's own place: where she stands now, or, while she jumps, falls or rides Arokh, the last ground she stood on
    // (updated every step, not the slower death checkpoint, which can be far behind). A flight is resumed from Arokh.
    const flying = this.flightMode.isActive();
    const feet = this._lastGround;
    const standing = !flying && this.onFootMode.isSafeGround();
    if (!flying) {
      this.onFootMode.getFeetPosition(this._playerPos);
    }
    const position: [number, number, number] =
      standing || !feet.valid
        ? [this._playerPos.x, this._playerPos.y + 0.05, this._playerPos.z]
        : [...feet.position];
    const arokh = this.flightMode.getSaveState();
    const game: SaveGame = {
      version: SAVE_VERSION,
      levelId: this.activeLevelId,
      savedAt: new Date().toISOString(),
      playSeconds: Math.round(this.elapsedSec - this.levelStartedAt),
      player: {
        position,
        rotationY: standing || !feet.valid ? this.onFootMode.getFacingYaw() : feet.rotationY,
        hp: this.combatSystem.getHp(),
        bodyModel: this.bodyModel,
        mode: flying && arokh?.riding ? 'flight' : 'on_foot',
      },
      ...(arokh ? { arokh } : {}),
      story: { arokhAwakened: this.arokhAwakened },
      inventory: this.inventory.getState(),
      world: {
        ...this.interactableSystem.getState(),
        defeatedEnemies: this.enemyManager.getDefeatedIds(),
        wokenEnemies: this.enemyManager.getWokenByMessage(),
        scenesSeen: [...this.scenesSeen],
        logic: this.levelLogic.getState(),
      },
      quests: this.questTracker.getState(),
    };
    return game;
  }

  /** Loads the level of a save and puts it into the saved state; false when the slot is empty or unknown. */
  async loadGame(slot: SaveSlotId): Promise<boolean> {
    const game = this.saves.read(slot);
    if (!game || !this.levelIds.includes(game.levelId) || this.restarting || this.disposed) {
      return false;
    }
    this.restarting = true;
    try {
      if (slot === 'auto') this.levelEntry = game;
      if (!(await this.loadActiveLevel(game.levelId, false, false, game))) return false;
    } finally {
      this.restarting = false;
    }
    this.hud.showToast(`Loaded ${slot === 'quick' ? 'quick save' : slot === 'auto' ? 'autosave' : slot.replace('_', ' ')}`, 2.4);
    return true;
  }

  private applySave(game: SaveGame): void {
    this.inventory.applyState(game.inventory);
    this.interactableSystem.applyState(game.world);
    this.enemyManager.applyState(game.world.firedTriggers, game.world.defeatedEnemies, game.world.wokenEnemies ?? []);
    this.questTracker.applyState(game.quests);
    this.levelLogic.applyState(game.world.logic as Partial<LogicState> | undefined);
    this.hud.setObjectives(this.questTracker.getObjectives());
    this.hud.setInventory(this.inventory.getSnapshot());
    this.combatSystem.setHp(game.player.hp);
    for (const id of Array.isArray(game.world.scenesSeen) ? game.world.scenesSeen : []) {
      if (typeof id === 'string') {
        this.scenesSeen.add(id);
      }
    }
    this.onFootMode.placeAtSpawn({
      position: game.player.position,
      rotationY: Number.isFinite(game.player.rotationY) ? game.player.rotationY : 0,
    });
    this._lastGround.valid = false;
    // The loaded place is where a death goes on from until a newer checkpoint is taken (it was none: dying in the
    // first seconds after a load restarted the level and lost what the save restored). Saves hold firm ground.
    this.checkpoint.valid = true;
    this.checkpoint.position[0] = game.player.position[0];
    this.checkpoint.position[1] = game.player.position[1] + 0.05;
    this.checkpoint.position[2] = game.player.position[2];
    this.checkpoint.rotationY = Number.isFinite(game.player.rotationY) ? game.player.rotationY : 0;
    this.checkpointTimer = 0;
    this.arokhAwakened = game.story?.arokhAwakened === true;
    if (game.arokh && this.flightMode.hasArokh()) {
      this.flightMode.applySaveState(game.arokh);
    }
    if (this.arokhAwakened) this.flightMode.reveal();
    this.onFootMode.setEquippedWeaponVisual(this.inventory.getSnapshot().equippedWeaponId);
    this.bodyModel = game.player.bodyModel;
    if (game.player.bodyModel) {
      void this.assetProvider.loadGltf(game.player.bodyModel).then((gltf) => gltf && this.onFootMode.wearBody(gltf));
    }
  }

  private quickSave(): void {
    if (this.menu.isOpen()) {
      return;
    }
    this.hud.showToast(this.saveGame('quick') ? 'Quick saved (F9 loads)' : 'Cannot save right now', 2);
  }

  async restartLevel(): Promise<void> {
    if (this.restarting || this.disposed || !this.activeLevelId) {
      return;
    }
    this.restarting = true;
    try {
      // Back to how she entered this level: what she brought from the level before is hers (it was lost).
      const entry = this.levelEntry?.levelId === this.activeLevelId ? this.levelEntry : null;
      await this.loadActiveLevel(this.activeLevelId, false, false, entry);
      this.eventBus.emit('player:respawned', { levelId: this.activeLevelId });
      this.hud.showToast('Level restarted');
    } finally {
      this.restarting = false;
    }
  }

  /** Show the on-screen controls; also called on the first finger tap on mouse-first devices. */
  enableTouch(): void {
    if (this.touch || this.disposed) {
      return;
    }
    this.touch = new TouchControls(document.body, this.input);
    this.hud.toggleObjectives(); // start collapsed on small screens
  }

  setQuality(preset: QualityPreset): void {
    const config = this.qualityManager.setPreset(preset);
    this.rendererManager.applyQuality(config);
    this.enemyManager.setQualityPreset(preset);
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

    this.deathOverlayTimer = -1;
    this.cutscenePlayer.dispose();
    this.screenFader.dispose();
    this.keyLegend.dispose();
    this.questTracker.dispose();
    this.combatSystem.dispose();
    this.interactableSystem.dispose();
    this.enemyManager.dispose();
    this.controlModes.dispose();
    this.enemyDragons.clear();
    this.fireballs.dispose();
    this.worldManager.dispose();
    this.animationSystem.dispose();
    this.audioManager.dispose();
    this.collisionWorld.clear();
    this.rendererManager.dispose();
    this.assetProvider.dispose();
    this.input.dispose();
    this.hud.dispose();
    this.loadingScreen.dispose();
    this.menu.dispose();
    this.touch?.dispose();
    this.eventBus.clear();
  }

  private wireEvents(): void {
    this.eventUnsubs.push(
      this.eventBus.on('inventory:changed', ({ snapshot }) => {
        this.hud.setInventory(snapshot);
        this.onFootMode.setEquippedWeaponVisual(snapshot.equippedWeaponId);
      }),
      this.eventBus.on('pickup:collected', ({ label, entityId, type }) => {
        this.hud.showToast(label);
        this.levelLogic.onPickup(entityId);
        if (type === 'pickup_armor') {
          void this.wearArmor(entityId);
        }
      }),
      this.eventBus.on('player:damaged', ({ blocked }) => {
        this.hud.flashDamage(blocked);
      }),
      this.eventBus.on('weapon:broken', ({ label }) => {
        this.hud.showToast(`${label} broke`);
      }),
      this.eventBus.on('trigger:entered', ({ triggerId }) => {
        this.levelLogic.onTriggerEntered(triggerId);
        const trigger = this.worldManager.getSpawnedEntities().find(({ def }) => def.id === triggerId)?.def;
        const scenes = trigger?.params.cutscenes;
        if (Array.isArray(scenes) && scenes.length) {
          void this.playScene(String(scenes[0]));
        }
        for (const { def } of this.worldManager.getSpawnedEntities()) {
          const { targetLevel, triggeredBy } = def.params;
          if (def.type === 'zone_portal' && Array.isArray(triggeredBy) && triggeredBy.includes(triggerId)) {
            if (!this.levelIds.includes(String(targetLevel))) {
              this.hud.showToast(`${formatItemName(String(targetLevel))} is not part of this build`, 3);
              return;
            }
            // The exit's own scene first (original field "ExitSequence": Ruined Village's altar plays "Book 1B"), then
            // the new level; after this simulation step: the level must not change while its entities are being updated.
            const exitScene = typeof def.params.exitScene === 'string' ? def.params.exitScene : '';
            const from = this.activeLevelId;
            setTimeout(() => void (async () => {
              const twoFrames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
              if (exitScene) {
                await this.playScene(exitScene);
                await twoFrames(); // so she stands where the scene left her
              }
              if (this.disposed || this.activeLevelId !== from) return;
              // Read before anything is waited for: she runs on while the next stage is looked up.
              this.keepArrival = def.params.keepPosition === true ? this.relativeToPortal(def) : null;
              this.spawnArrival = {
                spawn: typeof def.params.targetSpawn === 'string' ? def.params.targetSpawn : 'player',
                velocity: def.params.keepVelocity === true && this.controlModes.getActiveModeId() === 'on_foot'
                  ? this.onFootMode.getVelocity(new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.onFootMode.getFacingYaw())
                  : null,
              };
              const back = !!from && (def.params.keepState === true || (await this.levels.isShortVisit(String(targetLevel), from)));
              if (this.disposed || this.activeLevelId !== from) return;
              // A short visit, said by the exit (`keepState`) or by a target that only plays a scene and leads back
              // here (Ruined Village's book): the level is kept as she leaves it, after the exit's scene (which
              // moves her: original "Maintain Player Position" is where "Book 1B" ends), its fader too (held black).
              if (from && back) {
                // Two frames so she stands where the scene left her (the save takes her last firm ground).
                await twoFrames();
                if (this.disposed || this.activeLevelId !== from) return;
                const game = this.withEntry(this.snapshotGame());
                if (game) this.levelStash.set(from, game);
                this.faderStash.set(from, this.screenFader.snapshot());
              }
              this.arrivingFrom = from;
              // Original "Maintain Player Position": she arrives at the same place relative to the matching transition
              // of the new level as she left this one (Ruined Village -> Wartok Canyons: out of the cave).
              const arrived = await this.switchLevel(String(targetLevel), true, from ? { portal: def, from } : undefined);
              if (!arrived && from) {
                this.levelStash.delete(from);
                this.faderStash.delete(from);
              } else if (from && !back) {
                this.saves.markFinished(from);
              }
            })(), 0);
            return;
          }
        }
      }),
      this.eventBus.on('player:healed', ({ amount, source }) => {
        void amount; void source; // the original shows no text for healing: the health orb shows it
      }),
      this.eventBus.on('player:died', () => {
        const clipDur = this.animationSystem.getClipDuration('player', 'death');
        this.deathOverlayTimer =
          clipDur !== null && clipDur > 0.2 ? Math.min(3.0, Math.max(1.2, clipDur)) : 1.5;
      }),
      // The original shows no text for doors and levers (no such string in any original file): a locked door has
      // Rynn say her "It's locked" line where its class gives one (Door field "Rynn's 'It's Locked Sound'").
      this.eventBus.on('door:locked', ({ doorId }) => {
        const def = this.worldManager.getSpawnedEntities().find((s) => s.def.id === doorId)?.def;
        const lines = def?.params.lockedSounds;
        if (Array.isArray(lines) && lines.length) {
          this.audioManager.playVoice(String(lines[Math.floor(Math.random() * lines.length)]), 1);
        }
      }),
      this.eventBus.on('audio:muted', ({ muted }) => {
        this.hud.setMuted(muted);
        this.atmosphere.setMuted(muted);
        this.music.setMuted(muted);
      }),
      this.eventBus.on('quest:updated', () => {
        this.hud.setObjectives(this.questTracker.getObjectives());
      }),
      this.eventBus.on('enemy:killed', ({ entityId }) => {
        const loot = this.enemyManager.takeDrops(entityId);
        if (loot) {
          this.interactableSystem.spawnEnemyDrops(entityId, loot.position, loot.drops);
        }
      }),
    );
  }

  private playerModelLoaded = false;

  private async wearArmor(entityId: string): Promise<void> {
    const params = this.worldManager.getEntityParams(entityId);
    const body = typeof params?.bodyModel === 'string' ? params.bodyModel : null;
    this.bodyModel = body ?? this.bodyModel;
    const gltf = body ? await this.assetProvider.loadGltf(body) : null;
    if (gltf) {
      this.onFootMode.wearBody(gltf);
    }
  }

  /**
   * Loads and checks a stage, takes the running one down and starts it. When the check fails the running stage goes on
   * (false); with none running there is nothing to go back to, and the LevelLoadError is thrown.
   */
  private async loadActiveLevel(
    levelId: string,
    playIntro: boolean,
    keepInventory = false,
    save: SaveGame | null = null,
    via?: { portal: EntityDef; from: string },
  ): Promise<boolean> {
    const controlsWereOn = this.controlModes.isEnabled();
    this.controlModes.setEnabled(false);
    this.loadingScreen.show(levelId);
    this.loadingScreen.setProgress(5, 'Checking stage...');
    let level: LevelData;
    try {
      level = await this.levels.prepare(levelId, via);
    } catch (err) {
      this.loadingScreen.hide();
      this.arrivingFrom = null;
      this.keepArrival = null;
      this.spawnArrival = null;
      if (!(err instanceof LevelLoadError) || !this.runningLevel) throw err;
      this.controlModes.setEnabled(controlsWereOn);
      this.hud.showToast(err.message, 6);
      return false;
    }
    if (this.disposed) return false;
    this.loadingScreen.setProgress(15, 'Loading world chunks...');
    const leaving = this.runningLevel;
    this.runningLevel = null;
    this.activeLevelId = levelId;
    this.music.unloadLevel();
    void this.atmosphere.loadLevel(levelId).then(() => {
      const w = this.atmosphere.water;
      if (w) this.rendererManager.setUnderwaterFilter(w.filterColor, w.filterAlpha);
    });
    this.scenesSeen.clear();
    this.sceneNpcs.clear();
    this.checkpoint.valid = false;
    this._lastGround.valid = false;
    this.deathOverlayTimer = -1;
    this.interactableSystem.clear();
    this.levelLogic.clear();
    this.enemyManager.clear();
    this.animationSystem.clear();
    if (this.controlModes.getActiveModeId() === 'flight') {
      this.controlModes.setMode('on_foot');
    }
    this.flightMode.detach();
    this.enemyDragons.clear();
    this.fireballs.clear();
    this.burning.clear();
    if (!keepInventory) {
      this.inventory.reset();
      this.bodyModel = null;
    }
    // Through an exit she keeps the health she has (reset() fills it up): a level change is no healing.
    const carriedHp = keepInventory && !this.combatSystem.isDead() ? this.combatSystem.getHp() : null;
    this.combatSystem.reset();
    if (carriedHp !== null) this.combatSystem.setHp(carriedHp);
    this.hud.setDead(false);

    let world: Awaited<ReturnType<WorldManager['loadLevel']>>;
    let initialMode: ControlModeId;
    try {
      world = await this.worldManager.loadLevel(level);
      if (leaving) {
        // The old stage is off the screen: free its geometry, unless this stage shows the same file.
        const kept = new Set(level.chunks.map((c) => c.mesh));
        for (const { mesh } of leaving.chunks) if (!kept.has(mesh)) void this.assetProvider.releaseGltf(mesh);
        console.info(`[Level] ${leaving.id} unloaded`);
      }
      this.loadingScreen.setTitle(world.level.displayName);
      this.loadingScreen.setProgress(60, 'Spawning entities & lighting...');
      this.rendererManager.applyLevelLighting(world.level.lighting);
      this.rendererManager.registerTorches(world.torches);
      this.rendererManager.applyQuality(this.qualityManager.getConfig());
      this.rendererManager.invalidateCullIndex();
      this.rendererManager.updateDistanceCulling(this.rendererManager.camera.position);

      this.interactableSystem.registerFromEntities(world.spawnedEntities);
      this.onFootMode.setLevelGravity(world.level.physics?.gravity?.value ?? null);
      this.levelLogic.load(
        await this.assetProvider.loadJson<{ nodes?: [] }>(`levels/${levelId}/logic.json`),
        world.spawnedEntities,
      );
      this.screenFader.clear();
      this.levelRestored = keepInventory && !save && this.levelStash.has(levelId);
      if (keepInventory && !save && this.faderStash.has(levelId)) {
        this.screenFader.restore(this.faderStash.get(levelId) ?? null);
      }
      this.faderStash.delete(levelId);
      // Back from a short visit (the book): the level as Rynn left it, with what she carries now.
      const stashed = keepInventory && !save ? this.levelStash.get(levelId) : undefined;
      if (stashed) {
        this.levelStash.delete(levelId);
        save = { ...stashed, inventory: this.inventory.getState(), player: { ...stashed.player, hp: this.combatSystem.getHp() } };
      }
      this.enemyManager.spawnFromEntities(world.spawnedEntities, this.activeBalance.enemies);
      this.questTracker.initFromLevel(world.level, this.assetProvider.getSourceInfo().mode !== 'REAL EXPORT');
      this.hud.setObjectives(this.questTracker.getObjectives());
      this.hud.setInventory(this.inventory.getSnapshot());
      this.hud.setMuted(this.audioManager.isMuted());
      this.loadingScreen.setProgress(78, 'Preparing characters & audio...');

      if (!this.playerModelLoaded) {
        this.playerModelLoaded = true;
        const rynn = await this.assetProvider.loadGltf('models/rynn.glb');
        if (rynn && rynn.animations.length > 0) {
          this.onFootMode.useCharacterModel(rynn, async (id) => {
            const gltf = await this.assetProvider.loadGltf(`models/${id}.glb`);
            return gltf ? gltf.scene.clone() : null;
          });
        }
      }

      const startBody = await this.assetProvider.loadGltf('models/rynn.glb');
      if (startBody && !keepInventory) {
        this.onFootMode.wearBody(startBody);
      }
      this.onFootMode.setSkin(this.skins.rynn); // also on the model useCharacterModel put in
      const box = new THREE.Box3();
      for (const chunk of world.level.chunks) {
        box.expandByPoint(this._blast.fromArray(chunk.bounds[0])).expandByPoint(this._blast.fromArray(chunk.bounds[1]));
      }
      await this.flightMode.attachLevel(world.spawnedEntities, box, this.assetProvider);
      if (this.arokhAwakened) this.flightMode.reveal();
      this.enemyDragons.spawn(world.spawnedEntities, this.activeBalance.enemies);
      this.controlModes.setAllowedModes(
        this.flightMode.hasArokh() ? world.level.modesAllowed : world.level.modesAllowed.filter((m) => m !== 'flight'),
      );
      const arrival = save ? null : this.spawnArrival;
      this.spawnArrival = null;
      const spawn = (arrival && world.level.spawns.points?.[arrival.spawn]) || world.level.spawns.player;
      this.onFootMode.placeAtSpawn(spawn);
      this.loadingScreen.setProgress(95, 'Finalizing scene...');
      this.onFootMode.setLadders(parseLadders(world.level.extras?.ladders));
      this.onFootMode.setEquippedWeaponVisual(this.inventory.getSnapshot().equippedWeaponId);
      this.levelStartedAt = this.elapsedSec;
      this.saves.markReached(levelId);
      if (save) {
        // A chapter save (the autosave) is itself the entry; a restart passes the entry it already has.
        const entry = save.entry ?? (save === this.levelEntry ? save : null);
        this.levelEntry = entry?.levelId === levelId ? entry : null;
        this.applySave(save);
        playIntro = false;
      }

      initialMode = world.level.modesAllowed.includes('on_foot')
        ? 'on_foot'
        : world.level.modesAllowed[0] ?? 'on_foot';
      if (!save && this.flightMode.hasArokh() && this.flightMode.startsInSaddle()) {
        // Original: Arokh's Initial Mode 2 starts the level with Rynn riding him (Wartok Canyons).
        this.flightMode.startInSaddle();
        initialMode = 'flight';
      }
      const keep = save ? null : this.keepArrival;
      this.keepArrival = null;
      if (keep && initialMode === 'flight') this.placeAtMatchingPortal(world.level.entities, levelId, keep, true);
      this.controlModes.setMode(initialMode);
      if (initialMode !== 'on_foot') this.onFootMode.setHidden(true); // no on-foot mode was left, so hide her here
      if (arrival?.velocity && initialMode === 'on_foot') {
        this.onFootMode.resumeMotion(
          arrival.velocity.applyAxisAngle(new THREE.Vector3(0, 1, 0), spawn.rotationY), this.onFootMode.getCameraPitch(),
        );
      }
      if (keep && initialMode === 'on_foot') this.placeAtMatchingPortal(world.level.entities, levelId, keep, false);
      if (save?.player.mode === 'flight' && save.arokh?.riding && this.flightMode.hasArokh()) {
        this.controlModes.setMode('flight'); // back in the saddle where the game was saved
      }

      const source = this.assetProvider.getSourceInfo();
      this.hud.setSourceInfo(source, world.level.displayName);
      this.eventBus.emit('world:loaded', {
        level: world.level,
        usedProceduralFallback: world.usedProceduralFallback,
      });
      this.eventBus.emit('engine:ready', { levelId: world.level.id, source });
      this.runningLevel = world.level;
      console.info(
        `[Level] ${levelId} loaded: ${world.level.chunks.length} chunks, ${world.level.entities.length} entities${via ? `, from ${via.from}` : ''}`,
      );
      this.loadingScreen.setProgress(100, 'Ready');
      this.menu.close();
      if (!save && world.level.spawns.player) {
        // The start of every level, as a chapter save. Not through saveGame(): that refuses while a level change runs,
        // which is exactly now, so only the very first level of a session was ever saved. Restart Level uses it too.
        this.levelEntry = this.snapshotGame();
        if (this.levelEntry) this.saves.write('auto', this.levelEntry);
      }
    } finally {
      this.loadingScreen.hide();
    }
    // Start Mode 0 faders: the level opens from black as it is first seen (not again when it is restored as she left it).
    if (!this.levelRestored) this.levelLogic.startLevelFaders();

    // Back through an exit: the exit here that leads to the level she left plays its "Entrance Sequence" (Ruined
    // Village's altar: "Entrance Stomp" on the way back from the book).
    const cameFrom = this.arrivingFrom;
    this.arrivingFrom = null;
    const entrance = cameFrom
      ? world.level.entities.find((e) => e.type === 'zone_portal' && e.params.targetLevel === cameFrom && typeof e.params.entranceScene === 'string')
      : undefined;
    if (entrance) void this.playScene(String(entrance.params.entranceScene));

    // The story opening plays once: not again when coming back to a finished level.
    // A level that is only its opening and an exit back (the book) always plays it: it is the only way out.
    const onlyStory = world.level.entities.some((e) => e.type === 'zone_portal' && e.params.afterIntro === true);
    const fresh = this.freshStart;
    this.freshStart = false;
    const story = this.saves.getProgress().finished.includes(levelId) && !onlyStory && !fresh ? undefined : world.level.intro?.scene;
    if ((playIntro || onlyStory) && story) {
      // The original opening of the level (Ruined Village: Rynn and Delon, the Wartok attack, Julian and the book).
      this.controlModes.setEnabled(false);
      this.input.setPointerLockEnabled(false);
      // Not awaited: the level counts as loaded now, and the scenes run in the frame loop like the old intro.
      void this.playSceneChain(story).then((rynn) => {
        if (this.disposed || this.activeLevelId !== levelId) {
          return;
        }
        // A level that is only its opening scene leaves through its exit when the scene ends (the book: the backstory,
        // then back to Ruined Village).
        const exit = world.level.entities.find((e) => e.type === 'zone_portal' && e.params.afterIntro === true);
        const target = exit ? String(exit.params.targetLevel) : '';
        if (exit && this.levelIds.includes(target)) {
          this.saves.markFinished(levelId);
          this.arrivingFrom = levelId;
          setTimeout(() => void this.switchLevel(target, true), 0);
          return;
        }
        if (rynn && initialMode === 'on_foot') {
          this.onFootMode.placeAtSpawn(rynn);
        }
        this.input.consumeStepEdges();
        this.controlModes.setEnabled(true);
        this.input.setPointerLockEnabled(true);
      });
    } else if (playIntro && !world.level.intro?.scene && world.level.intro?.cutscene) {
      // An older bundle's camera flight (made up by the exporter, not from the original). New bundles have none: a
      // level without an opening of its own starts straight in play, as in the original (Wartok Canyons).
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
    return true;
  }

  private static portalYaw(def: { rotation?: readonly number[] }): number {
    const r = def.rotation ?? [0, 0, 0];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, 'XYZ'));
    return new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  }

  private relativeToPortal(def: { position: readonly number[]; rotation?: readonly number[] }): PortalArrival {
    const riding = this.controlModes.getActiveModeId() === 'flight' && this.flightMode.isActive();
    const pos = new THREE.Vector3();
    let yaw: number;
    const arokh = riding ? this.flightMode.getSaveState() : null;
    if (arokh) {
      pos.set(arokh.position[0], arokh.position[1], arokh.position[2]);
      yaw = arokh.yaw;
    } else {
      this.onFootMode.getFeetPosition(pos);
      yaw = this.onFootMode.getFacingYaw();
    }
    const portalYaw = Engine.portalYaw(def);
    const offset = pos.sub(new THREE.Vector3(def.position[0], def.position[1], def.position[2]))
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), -portalYaw);
    const velocity = this.onFootMode.getVelocity(new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), -portalYaw);
    return { offset, yaw: yaw - portalYaw, riding: !!arokh, velocity, cameraPitch: this.onFootMode.getCameraPitch() };
  }

  /** The new level's transition back to the level she left: she (or Arokh with her) is placed relative to it. */
  private placeAtMatchingPortal(
    entities: readonly { type: string; position: readonly number[]; rotation?: readonly number[]; params: Record<string, unknown> }[],
    levelId: string,
    keep: PortalArrival,
    arokh: boolean,
  ): void {
    const from = this.arrivingFrom;
    const portal = entities.find((e) => e.type === 'zone_portal' && e.params.targetLevel === from && e.params.keepPosition === true);
    if (!portal || !from || from === levelId) return;
    const portalYaw = Engine.portalYaw(portal);
    const at = keep.offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), portalYaw)
      .add(new THREE.Vector3(portal.position[0], portal.position[1], portal.position[2]));
    const yaw = keep.yaw + portalYaw;
    if (arokh) {
      // Before flight mode starts: he is placed there and the next enter() seats her at once, on the ground.
      const st = this.flightMode.getSaveState();
      if (st) this.flightMode.applySaveState({ ...st, position: [at.x, at.y, at.z], yaw, riding: 'ground' });
    } else {
      this.onFootMode.placeAtSpawn({ position: [at.x, at.y, at.z], rotationY: yaw });
      if (!keep.riding) {
        this.onFootMode.resumeMotion(keep.velocity.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), portalYaw), keep.cameraPitch);
      }
    }
  }

  private fixedUpdate(dt: number): void {
    if (this.skipAllScenes && this.cutscenePlayer.isPlaying()) {
      this.cutscenePlayer.skip(); // dev cheat
    }
    this.elapsedSec += dt;
    {
      // Level machinery runs during scenes too (the temple floor opens while the book scene plays).
      const onFoot = this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot' && !this.combatSystem.isDead();
      if (onFoot) {
        this.onFootMode.getFeetPosition(this._playerPos);
      }
      this.levelLogic.fixedUpdate(dt, onFoot ? this._playerPos : null, onFoot && this.onFootMode.isGrounded(),
        onFoot ? this.onFootMode.getMoveInput(this._pushDir) : null, onFoot ? this.onFootMode.getWantedSpeed() : 0);
    }
    this.worldManager.update(this.elapsedSec);
    this.rendererManager.updateTorches(this.elapsedSec);

    if (this.controlModes.isEnabled()) {
      this.controlModes.fixedUpdate(dt);

      const isOnFoot = this.controlModes.getActiveModeId() === 'on_foot';
      this.fireballs.fixedUpdate(dt);
      this.updateBurning(dt);
      if (!isOnFoot) {
        this.flightMode.getPosition(this._playerPos);
        this.interactableSystem.fixedUpdateVisualsOnly(dt);
        this.interactableSystem.evaluateTriggers(this._playerPos);
        this.enemyManager.fixedUpdate(dt, this._playerPos, true, this.hitArokhBound);
      }
      if (isOnFoot) {
        this.onFootMode.getFeetPosition(this._playerPos);
        this.onFootMode.getForward(this._playerForward);

        if (!this.combatSystem.isDead()) {
          // One weapon per wheel notch (a mouse notch is about 100; touchpads send many small steps).
          this.wheelSum += this.input.consumeWheelDelta();
          if (Math.abs(this.wheelSum) >= 90) {
            this.cycleWeapon(this.wheelSum > 0 ? 1 : -1);
            this.wheelSum = 0;
          }
          if (this.onFootMode.isSafeGround()) {
            const g = this._lastGround;
            g.valid = true;
            g.position[0] = this._playerPos.x;
            g.position[1] = this._playerPos.y + 0.05;
            g.position[2] = this._playerPos.z;
            g.rotationY = this.onFootMode.getFacingYaw();
          }
          this.updateCheckpoint(dt);
          this.combatSystem.fixedUpdate(dt, this._playerPos, this._playerForward);
          this.interactableSystem.fixedUpdate(dt, this._playerPos, this._playerForward, this.input);
          if (
            !this.interactableSystem.getPromptState().visible &&
            this.input.wasKeyPressed('KeyE') &&
            this.flightMode.canMount(this._playerPos)
          ) {
            this.controlModes.setMode('flight');
          }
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
      this.enemyDragons.fixedUpdate(dt, this._playerPos, !this.combatSystem.isDead(), this.enemyShotBound);
    }

    this.input.consumeStepEdges();
  }

  /**
   * Rynn can call Arokh once the story has given him to her: in a level that starts with him in sight, after his
   * awakening scene (Ruined Village), in a level she has finished, or always with the dev cheats.
   */
  private canCallArokh(): boolean {
    return this.cheats !== null || this.arokhAwakened || this.flightMode.isKnown();
  }

  private readonly hitArokhBound = (attacker: EnemyActor): void => this.flightMode.damage(attacker.damage);

  private readonly enemyShotBound = (from: THREE.Vector3, direction: THREE.Vector3, damage: number): void => {
    this.fireballs.launch(from, direction, 32, 4, damage, 'enemy');
  };

  private readonly _aim = new THREE.Vector3();
  private readonly _aimBest = new THREE.Vector3();
  private readonly _still = new THREE.Vector3();

  private aimHelp(origin: THREE.Vector3, sight: THREE.Vector3, from: THREE.Vector3, speed: number): THREE.Vector3 | null {
    let best = Math.cos(THREE.MathUtils.degToRad(9));
    let found = false;
    const consider = (position: THREE.Vector3, velocity: THREE.Vector3): void => {
      const dist = this._aim.copy(position).sub(origin).length();
      if (dist > 110 || dist < 3) {
        return;
      }
      const match = this._aim.dot(sight) / dist;
      if (match > best) {
        best = match;
        found = true;
        this._aimBest.copy(position).addScaledVector(velocity, position.distanceTo(from) / speed);
      }
    };
    this.enemyDragons.forEachTarget(consider);
    for (const e of this.enemyManager.getEnemies()) {
      if (e.state !== 'dead') {
        consider(this._blast.copy(e.position).setY(e.position.y + e.hitHeight * 0.5), this._still);
      }
    }
    return found ? this._aimBest : null;
  }

  /** Enemies set on fire by Arokh's breath: seconds left, seconds to the next damage, damage per second. */
  private readonly burning = new Map<string, { left: number; tick: number; dps: number; flame: number }>();
  private flameDamageTimer = 0;
  private readonly _flameEnd = new THREE.Vector3();

  /**
   * Arokh's flame breath: draws the stream and, every FLAME_TICK seconds, burns what is inside it (a cone that widens
   * to about 3 m at its end) with the original's link damage per link time, and sets enemies on fire.
   */
  private flameBreath(from: THREE.Vector3, dir: THREE.Vector3, dt: number, breath: FlameBreath): void {
    const reach = this.fireballs.stream(from, dir, dt, breath.speed, breath.length);
    this.flameDamageTimer -= dt;
    if (this.flameDamageTimer > 0) {
      return;
    }
    this.flameDamageTimer += FLAME_TICK;
    const damage = Math.max(1, Math.round((breath.linkDamage * FLAME_TICK) / breath.linkEvery));
    const burn = this.fireballs.getBurn();
    for (const e of this.enemyManager.getEnemies()) {
      if (e.state === 'dead') {
        continue;
      }
      // Closest point of the stream to the enemy's middle.
      this._flame.set(e.position.x, e.position.y + e.hitHeight * 0.5, e.position.z).sub(from);
      const along = THREE.MathUtils.clamp(this._flame.dot(dir), 0, reach);
      this._flameEnd.copy(from).addScaledVector(dir, along);
      const width = 0.4 + along * 0.075 + e.hitRadius;
      if (this._flameEnd.distanceTo(this._flame.add(from)) > width) {
        continue;
      }
      this.enemyManager.applyDamage(e.id, damage, 'player', dir.x * 0.3, dir.z * 0.3);
      if (burn && e.hp > 0 && !this.burning.has(e.id)) {
        this.burning.set(e.id, { left: burn.seconds, tick: 1, dps: burn.damagePerSecond, flame: 0 });
        if (burn.sound) {
          this.audioManager.playFile(burn.sound, 0.35);
        }
      }
    }
    const burnt = new Set<string>();
    for (let d = 2; d <= reach; d += 4) {
      this._flameEnd.copy(from).addScaledVector(dir, d);
      this.enemyDragons.damageAround(this._flameEnd, 0.4 + d * 0.075, damage);
      for (const box of this.interactableSystem.getDestructibles()) {
        if (box.alive && !burnt.has(box.id) && box.position.distanceTo(this._flameEnd) < 0.8 + d * 0.075) {
          burnt.add(box.id);
          this.interactableSystem.damageDestructible(box.id, damage);
        }
      }
    }
  }
  private readonly _flame = new THREE.Vector3();

  private updateBurning(dt: number): void {
    for (const [id, b] of this.burning) {
      const e = this.enemyManager.getEnemies().find((x) => x.id === id);
      if (!e || e.state === 'dead' || b.left <= 0) {
        this.burning.delete(id);
        continue;
      }
      b.left -= dt;
      b.tick -= dt;
      b.flame -= dt;
      if (b.tick <= 0) {
        b.tick += 1;
        this.enemyManager.applyDamage(id, b.dps, 'player', 0, 0);
      }
      if (b.flame <= 0) {
        b.flame = 0.12;
        this._flame.set(
          e.position.x + (Math.random() - 0.5) * e.hitRadius * 2,
          e.position.y + Math.random() * e.hitHeight,
          e.position.z + (Math.random() - 0.5) * e.hitRadius * 2,
        );
        this.fireballs.smallFire(this._flame);
      }
    }
  }

  private fireballTouches(point: THREE.Vector3, owner: FireballOwner): boolean {
    if (owner === 'enemy') {
      const reach = this.flightMode.isActive() ? 2.6 : 1.3;
      return this._blast.copy(this._playerPos).setY(this._playerPos.y + (this.flightMode.isActive() ? 0 : 0.9)).distanceTo(point) < reach;
    }
    if (this.enemyDragons.touches(point)) {
      return true;
    }
    return this.enemyManager.getEnemies().some(
      (e) =>
        e.state !== 'dead' &&
        Math.hypot(e.position.x - point.x, e.position.z - point.z) < e.hitRadius + 0.6 &&
        point.y > e.position.y - 0.4 &&
        point.y < e.position.y + e.hitHeight + 0.6,
    );
  }

  private fireballExplodes(point: THREE.Vector3, owner: FireballOwner, damage: number): void {
    const far = this.rendererManager.camera.position.distanceTo(point);
    this.audioManager.playFile('audio/original/fire_ball_explosion.wav', Math.max(0.1, 0.9 - far / 120));
    if (owner === 'enemy') {
      if (this.fireballTouches(point, owner)) {
        if (this.flightMode.isActive()) {
          this.flightMode.damage(damage);
        } else {
          this.combatSystem.hurt(damage, 'enemy_dragon');
        }
      }
      return;
    }
    const blast = 2.6;
    this.enemyDragons.damageAround(point, 1.0, damage);
    const burn = this.fireballs.getBurn();
    for (const e of this.enemyManager.getEnemies()) {
      const dx = e.position.x - point.x;
      const dz = e.position.z - point.z;
      if (Math.hypot(dx, e.position.y + e.hitHeight * 0.5 - point.y, dz) < blast + e.hitRadius) {
        this.enemyManager.applyDamage(e.id, damage, 'player', dx, dz);
        // The retail breath sets what it hits on fire ("Small Fire Effect").
        if (burn && e.state !== 'dead') {
          this.burning.set(e.id, { left: burn.seconds, tick: 1, dps: burn.damagePerSecond, flame: 0 });
          if (burn.sound) {
            this.audioManager.playFile(burn.sound, 0.35);
          }
        }
      }
    }
    for (const d of this.interactableSystem.getDestructibles()) {
      if (d.alive && d.position.distanceTo(point) < blast) {
        this.interactableSystem.damageDestructible(d.id, damage);
      }
    }
  }

  private render(alpha: number, frameDt: number): void {
    if (!this.loop.isPaused()) {
      this.flightMode.updateAlways(frameDt);
      this.screenFader.update(frameDt);
      this.animationSystem.update(frameDt);
      if (this.deathOverlayTimer > 0) {
        this.deathOverlayTimer -= frameDt;
        if (this.deathOverlayTimer <= 0) {
          this.deathOverlayTimer = -1;
          if (this.combatSystem.isDead()) {
            this.hud.setDead(true);
            this.input.setPointerLockEnabled(false);
          }
        }
      }
    }

    if (this.cutscenePlayer.isPlaying()) {
      this.cutscenePlayer.update(frameDt);
    } else {
      this.controlModes.updateCamera(this.rendererManager.camera, alpha, frameDt);
    }

    const cam = this.rendererManager.camera;
    cam.getWorldDirection(this._listenerFwd);
    // Zones test Rynn's body centre (feet + half her 1.65 m capsule), the listener is the camera.
    this._zonePos.copy(this._playerPos).y += 0.825;
    // Sound never stops the frame: a bad position (NaN) or a browser audio error only skips this update.
    if (Number.isFinite(cam.position.x + cam.position.y + cam.position.z + this._zonePos.x + this._zonePos.y + this._zonePos.z)) {
      try {
        this.atmosphere.update(frameDt, cam.position, this._listenerFwd, cam.up, this._zonePos);
        this.music.update(frameDt);
      } catch (err) {
        if (!this.atmosphereWarned) {
          this.atmosphereWarned = true;
          console.warn('[Atmosphere] update failed', err);
        }
      }
    }
    const under = this.rendererManager.isUnderwaterEffect();
    if (under && !this.stopUnderwaterLoop) {
      const loop = this.atmosphere.water?.loopSound;
      this.stopUnderwaterLoop = loop ? this.audioManager.playLoop(loop, 0.8) : () => undefined;
    } else if (!under && this.stopUnderwaterLoop) {
      this.stopUnderwaterLoop();
      this.stopUnderwaterLoop = null;
    }
    this.rendererManager.render();
    this.rendererManager.getStats(this._renderStats);
    this.controlModes.getDebugInfo(this._modeDebug);

    const flying = this.flightMode.isActive();
    const itemPrompt = this.interactableSystem.getPromptState();
    const prompt =
      !flying && !itemPrompt.visible && this.flightMode.canMount(this._playerPos)
        ? this.mountPrompt
        : flying && itemPrompt.visible
          ? { ...itemPrompt, visible: false }
          : itemPrompt;

    this.hud.setArokhKnown(this.flightMode.hasArokh() && this.canCallArokh());
    this.touch?.update({
      canInteract: prompt.visible || flying,
      flight: flying ? 'riding' : this.flightMode.hasArokh() && this.canCallArokh() ? 'callable' : 'none',
      swimming: this._modeDebug.locomotionState.startsWith('swim'),
      cutscene: this.cutscenePlayer.isPlaying(),
      dead: this.combatSystem.isDead(),
    });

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
      prompt,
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

    if (this.keyLegend.isOpen() && e.code === 'Escape') {
      this.keyLegend.hide();
      return;
    }

    if (this.cheats && this.cheats.handleKey(e.code)) {
      e.preventDefault();
      return;
    }

    switch (e.code) {
      case 'F7': {
        e.preventDefault();
        const target: SkinTarget = e.shiftKey ? 'arokh' : 'rynn';
        this.setSkin(target, nextSkin(target, this.skins[target]));
        break;
      }
      case 'F1':
        e.preventDefault();
        this.keyLegend.toggle();
        break;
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
      case 'KeyV':
      case 'BracketRight':
        this.cycleWeapon(1);
        break;
      case 'BracketLeft':
        this.cycleWeapon(-1);
        break;
      case 'KeyL':
      case 'Escape':
        void this.openMenu();
        break;
      case 'F5':
        e.preventDefault();
        this.quickSave();
        break;
      case 'F9':
        e.preventDefault();
        if (!this.menu.isOpen()) {
          void this.loadGame('quick').then((ok) => ok || this.hud.showToast('No quick save yet', 2));
        }
        break;
      case 'KeyT':
        if (this.controlModes.isEnabled() && !this.combatSystem.isDead() && this.flightMode.hasArokh()) {
          // Before the story has shown him the key does nothing (the original neither calls nor mentions him).
          if (this.canCallArokh()) {
            this.flightMode.call(this._playerPos, this.onFootMode.getFacingYaw());
          }
        }
        break;
      case 'KeyR':
        if (this.combatSystem.isDead()) {
          this.continueFromCheckpoint();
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
