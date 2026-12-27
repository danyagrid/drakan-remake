import type { SurfaceSounds } from '../gameplay/HitSounds';
import { REACTIONS } from '../gameplay/CombatSystem';
import { PlaceLight } from '../world/PlaceLight';
import { setPlaceTable } from '../render/SurfaceLight';
import { changeSettings, DIFFICULTIES, getSettings, onSettings } from './GameSettings';
import { Gore } from '../gameplay/Gore';
import * as THREE from 'three';
import { LayeredAssetProvider } from '../assets/LayeredAssetProvider';
import { SAVE_VERSION, SaveSystem, type SaveGame, type SaveSlotId } from '../gameplay/SaveSystem';
import type { MenuChoice } from '../ui/MainMenu';
import { applyRetroHud } from '../ui/RetroHud';
import { AudioManager } from '../audio/AudioManager';
import { CutscenePlayer } from '../cutscene/CutscenePlayer';
import { CombatSystem } from '../gameplay/CombatSystem';
import { EnemyManager, type EnemyActor } from '../gameplay/EnemyAI';
import { CeilingCrawlers } from '../gameplay/CeilingCrawlers';
import { EnemyPowers } from '../gameplay/EnemyPowers';
import { HeadTurn } from '../gameplay/HeadTurn';
import { Scorch } from '../gameplay/Scorch';
import { Throwing } from '../gameplay/Throwing';
import { EnemyRoutes } from '../gameplay/EnemyRoutes';
import { Noises } from '../gameplay/Noises';
import { EnemyDragons } from '../gameplay/EnemyDragons';
import { InteractableSystem } from '../gameplay/InteractableSystem';
import { formatItemName, Inventory, setWeaponNames } from '../gameplay/Inventory';
import { QuestTracker } from '../gameplay/QuestTracker';
import { ControlModeManager } from '../modes/ControlModeManager';
import { AmbientSystem, type ShipState } from '../world/AmbientSystem';
import { ItemPowers } from '../gameplay/ItemPowers';
import { CreatureVoices, type Voice } from '../gameplay/CreatureVoices';
import { Navaros } from '../gameplay/Navaros';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Quickening } from '../world/Quickening';
import { Turrets } from '../gameplay/Turrets';
import { Fireballs, type FireballOwner } from '../modes/flight/Fireballs';
import type { FlameBreath } from '../modes/flight/FlightMode';
import { FlightMode } from '../modes/flight/FlightMode';
import { OnFootMode } from '../modes/onfoot/OnFootMode';
import { AnimationSystem, freeSkeletons } from '../render/AnimationSystem';
import { initialQualityPreset, QualityManager, rememberQualityPreset } from '../render/QualityManager';
import { RendererManager, type RenderStats } from '../render/RendererManager';
import { HudManager } from '../ui/HudManager';
import { LoadingScreen } from '../ui/LoadingScreen';
import { MainMenu } from '../ui/MainMenu';
import { TouchControls } from '../ui/TouchControls';
import { CollisionWorld } from '../world/CollisionWorld';
import { WorldManager } from '../world/WorldManager';
import type { WaterQueryResult } from './types';
import { ScenePlayer, type SceneArokhEnd, type SceneData } from '../cutscene/ScenePlayer';
import { createMapOverlay, type MapOverlayHandle } from '../ui/MapOverlay';
import { SkySystem } from '../world/SkySystem';
import { EffectSystem, type EffectNode, type EffectState } from '../world/EffectSystem';
import { LiveScenes } from '../cutscene/LiveScenes';
import { ScreenFader } from '../cutscene/ScreenFader';
import { actionKeyName, onKeysChanged, standardCode } from './KeyBindings';
import { createRespawnOverlay } from '../ui/RespawnOverlay';
import { SoulReturn } from '../gameplay/SoulReturn';
import { askForSound, OPENING_SOUNDS, playOpeningLogos, showTitleWords } from '../ui/OpeningLogos';
import { createArmedRabbit, createTitleRabbit, type TitleGuest } from '../render/TitleGuest';
import { KeyLegendOverlay } from '../ui/KeyLegend';
import { parseLadders } from '../gameplay/Ladders';
import { CHEAT_KEYS, Cheats, cheatsAllowed } from '../dev/Cheats';
import { loadSkinChoice, nextSkin, saveSkinChoice, SKINS, type SkinTarget } from '../render/Skins';
import type { EntityDef, RaycastHit, SpawnTransform } from './types';
import { EventBus } from './EventBus';
import { LevelLogicSystem, type LogicState } from '../world/LevelLogicSystem';
import { FixedLoop } from './FixedLoop';
import { loudness, sceneLoudness, type SoundRecord } from '../audio/loudness';
import { StepSmoother } from './StepSmoother';
import { createAtmospherePlayer, type AtmospherePlayerHandle } from '../audio/AtmospherePlayer';
import { createMusicPlayer, type MusicPlayerHandle } from '../audio/MusicPlayer';
import { InputManager } from './InputManager';
import type {
  BalanceData,
  ControlModeId,
  InteractPromptState,
  LevelData,
  ManifestData,
  ModeDebugInfo,
  QualityPreset,
} from './types';

/** A place she can come back to, and how many are kept. */
interface SafePlace {
  position: [number, number, number];
  rotationY: number;
}
const SAFE_PLACES = 16;
/** Where the owl's feet hold the branch in the title scene, and the way it faces. */
const RABBIT_SEAT: readonly [number, number, number] = [445.6, 403.8, 378.42];
/** The owl is one and a half metres tall there, so is he. */
const RABBIT_SCALE = 2.6;
const RABBIT_YAW = Math.PI;
/** The scene in which Arokh wakes up and joins Rynn (Ruined Village); after it she can call him. */
const AROKH_AWAKENING_SCENE = '201_arokh_awakening';
/** Arokh arrives at least this far from what is in his way, m. */
const ARRIVAL_CLEAR_M = 5;
const AROKH_AWAKENING_LEVEL = 'ruined_village';
/** Arokh's body for touching power-ups, m around his middle (estimate from his model's chest and shoulders). */
const AROKH_TOUCH_RADIUS = 2.5;
/** Seconds between two damage steps of Arokh's flame breath (the damage per second is the original's). */
const FLAME_TICK = 0.25;

const DEFAULT_BALANCE: BalanceData = {
  player: {
    maxHp: { value: 100, verified: false },
    walkSpeed: { value: 4.2, verified: false },
    runSpeed: { value: 6.8, verified: false },
    swimSpeed: { value: 8, verified: true },
    swimBackSpeed: { value: 4, verified: true },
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

export interface EngineElements {
  canvas: HTMLCanvasElement;
  hudRoot: HTMLElement;
  cutsceneRoot: HTMLElement;
}

export interface EngineOptions {
  touch?: boolean;
  assetBase?: string;
}

/** Full sound volume keeps the mix there was; full music is louder: the default 60 of 100 is the level there was (0.55). */
const ATMOSPHERE_FULL = 1; // as loud as every other sound (drakan.exe 0x00430060); 0.7 until 26 Dec 2026
const MUSIC_FULL = 0.55 / 0.6;

/** The original's burning (what a "Damage Effect" sets going). */
const FIRE_CLASS = 5;

export class Engine {
  private readonly eventBus = new EventBus();
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputManager;
  private readonly assetProvider: LayeredAssetProvider;
  /** The level's own sound: placed 3D sounds, ambient transitions, music zones (atmosphere.json) and the songs. */
  private readonly music: MusicPlayerHandle;
  private readonly atmosphere: AtmospherePlayerHandle;
  private readonly _listenerRight = new THREE.Vector3();
  private readonly _zonePos = new THREE.Vector3();
  private atmosphereWarned = false;
  /** Stops the under-water loop (Water Properties "Under-water looped sound") while the camera is under water. */
  private stopUnderwaterLoop: (() => void) | null = null;
  private readonly qualityManager: QualityManager;
  private readonly rendererManager: RendererManager;
  private readonly animationSystem: AnimationSystem;
  private readonly menuAudio: AudioManager;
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
  /** Short flashes of blasts, apart from the script's faders. */
  private readonly flashFader: ScreenFader;
  private readonly effects: EffectSystem;
  private readonly sky: SkySystem;
  private readonly map: MapOverlayHandle;
  private mapPicture: HTMLImageElement | null = null;
  private mapPictureLeft = 0;
  private readonly hudRoot: HTMLElement;
  private cameraShake = 0;
  private readonly _bladeTip = new THREE.Vector3();
  private readonly _bladeWay = new THREE.Vector3();
  private readonly _bladeOn: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  /** The ground shaking under giants' blows (m), dying away. */
  private enemyShake = 0;
  private enemyPowers!: EnemyPowers;
  private throwing!: Throwing;
  private enemyRoutes!: EnemyRoutes;
  /** What creatures can hear. */
  private noises!: Noises;
  private readonly _heardAt = new THREE.Vector3();
  /** classes.json is read (effects need their class fields as a level loads). */
  private classesReady: Promise<void> = Promise.resolve();
  private effectClasses: Record<string, { rfl?: number; fields?: Record<string, unknown> }> = {};
  private readonly _shakeFrom = new THREE.Vector3();
  /** Lock Code of each key class (classes.json), so a lock knows its key. */
  private keyLockCodes = new Map<string, number>();
  /** A level Rynn left for a short visit (Ruined Village -> the book) and comes back to as she left it. */
  private readonly levelStash = new Map<string, SaveGame>();
  private readonly controlModes: ControlModeManager;
  private readonly onFootMode: OnFootMode;
  private readonly flightMode: FlightMode;
  private readonly fireballs: Fireballs;
  private readonly quickening: Quickening;
  private readonly turrets: Turrets;
  private readonly navaros: Navaros;
  private readonly voices: CreatureVoices;
  private readonly voiceList: Voice[] = [];
  private fireballPierces = false;
  private readonly ambient: AmbientSystem;
  private readonly powers: ItemPowers;
  /** Weapons whose model file has another name (several bows share one). */
  private itemModels: Record<string, string> = {};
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
  private readonly stepSmoother = new StepSmoother();
  private readonly pieceSmoother = new StepSmoother();

  private activeBalance: BalanceData = DEFAULT_BALANCE;
  private activeLevelId = '';
  /** In-level scenes already shown in this level (each plays once, like the original's detectors). */
  private readonly scenesSeen = new Set<string>();
  /** People left in the level by its scenes (Julian after the opening of Ruined Village). */
  private readonly sceneNpcs = new THREE.Group();
  private deathOverlayTimer = -1;
  private readonly soulReturn: SoulReturn;
  private fallbackCutsceneStrategy = 'camera_json';
  private elapsedSec = 0;
  private disposed = false;
  private restarting = false;
  private readonly eventUnsubs: Array<() => void> = [];

  // Pooled structs & vectors for zero-allocation hot paths.
  private readonly _renderStats: RenderStats = { drawCalls: 0, triangles: 0, dpr: 1 };
  private readonly _pushDir = new THREE.Vector3();
  private readonly _bodies: THREE.Vector3[] = [];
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
    this.assetProvider = new LayeredAssetProvider(options.assetBase);
    this.qualityManager = new QualityManager(this.eventBus, initialQualityPreset(options.touch ? 'low' : 'medium'));
    this.rendererManager = new RendererManager(this.canvas, this.qualityManager.getConfig());
    this.animationSystem = new AnimationSystem();
    this.audioManager = new AudioManager(this.assetProvider, this.eventBus);
    // The menu and the music have a sound output of their own: the game's is held while the menu is open.
    this.menuAudio = new AudioManager(this.assetProvider, this.eventBus);
    this.music = createMusicPlayer(this.assetProvider, { getContext: () => this.menuAudio.getContext(), muted: this.audioManager.isMuted() });
    this.atmosphere = createAtmospherePlayer(this.assetProvider, {
      play: (path, at, loop, ended) => this.audioManager.playPlaced(path, at, loop, ended),
      range: (path) => this.audioManager.range(path),
      recordLevel: (path) => loudness(this.audioManager.record(path)),
      getContext: () => this.audioManager.getContext(), isHeld: () => this.audioManager.isHeld(), musicPlayer: this.music, muted: this.audioManager.isMuted(),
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
      enemies: () => this.enemyManager.getEnemies(),
      hurtEnemy: (id, amount) => void this.enemyManager.applyDamage(id, amount, 'trap', 0, 0),
      carryPlayer: (delta) => this.onFootMode.carry(delta),
      hasKeyForLock: (code) => {
        // Keys, and what else opens a lock: the Bell Hammer of Alwarren (code 20) is carried among the items.
        const has = this.inventory.getState();
        const key = [...has.keys, ...(has.items ?? [])].find((k) => (this.keyLockCodes.get(k.id) ?? Number(k.id.split('#')[1] ?? NaN)) === code);
        return key ? key.label : null;
      },
      toast: (message) => this.hud.showToast(message, 2.5),
      playSound: (file, at) => this.audioManager.playFile(file, at ?? null),
      // Script-triggered sound objects: Rynn's spoken hints, rock slides, rope creaks.
      setTorchLit: (id, lit) => this.rendererManager.setTorchEnabled(id, lit),
      moveTorch: (id, to) => this.rendererManager.moveTorch(id, to),
      playSoundObject: (file, at) => this.audioManager.playFile(file, at),
      soundMessage: (id, on) => this.atmosphere.soundMessage(id, on),
      heard: (at) => this.noises.make(at, 'rustle'),
      enemyMessage: (id, msg) =>
        this.enemyDragons.has(id) ? this.enemyDragons.receiveMessage(id, msg) : this.enemyManager.receiveMessage(id, msg),
      showEnemy: (id, visible) => {
        if (visible && !this.enemyManager.appear(id)) this.enemyDragons.appear(id);
      },
      setDoorLocked: (id, locked) => this.interactableSystem.setDoorLockedById(id, locked),
      breakObject: (id) => this.interactableSystem.breakById(id),
      resetSwitch: (id) => this.interactableSystem.resetLeverById(id),
      enableSwitch: (id) => this.interactableSystem.enableLeverById(id),
      leaveLevel: (id) => {
        const def = this.entityDef(id);
        if (def) this.leaveThrough(def);
      },
      carries: (cls) => this.inventory.carries(cls),
      dragonPowerUp: (cls, health) => this.flightMode.powerUp(cls, health),
      moveDragon: (position, yaw, takesOff) => this.flightMode.moveTo(position, yaw, takesOff ? this._playerPos : undefined),
      arokhCave: (cave) => this.flightMode.cave(cave, this._playerPos),
      arokh: () => this.flightMode.body(),
      hurtArokh: (amount) => this.flightMode.damage(amount),
      setNoFly: (on) => { this.flightMode.noFly = on; },
      placeSwitch: (id, position, quaternion) => this.interactableSystem.placeLever(id, position, quaternion),
      loopSound: (file, at) => this.audioManager.playLoop(file, at),
      showMessage: (text) => this.hud.showToast(text, 6),
      launchScreen: (which) => {
        if (which === 1) this.map.toggle();
        else void this.launchMenu(which === 2);
      },
      mapUpdated: (sound) => {
        if (sound) this.audioManager.playFile(sound);
        void this.blinkMapPicture();
        if (this.map.isOpen()) this.refreshMap();
      },
      effectMessage: (id, msg) => { this.effects.receive(id, msg); this.ambient.receive(id, msg); },
      burst: (cls, at, turn) => this.effects.spawn(cls, at, new THREE.Vector3(), turn),
      showEffect: (id, visible) => { this.effects.show(id, visible); this.ambient.show(id, visible); },
      moveEffect: (id, at, turn) => this.effects.move(id, at, turn),
      propMoved: (id) => this.interactableSystem.propMoved(id),
      fade: (spec) => (spec === 'release' ? this.screenFader.release() : this.screenFader.start(spec)),
    });
    this.flashFader = new ScreenFader(elements.hudRoot.parentElement ?? document.body);
    this.hudRoot = elements.hudRoot;
    this.map = createMapOverlay(elements.hudRoot, this.assetProvider);
    this.sky = new SkySystem(this.rendererManager.scene, (color) => this.rendererManager.setFogTint(color));
    this.effects = new EffectSystem(this.rendererManager.scene, this.collisionWorld, {
      hurtPlayer: (amount, source) => {
        this.combatSystem.hurt(amount, source);
        this.burnRynn(source);
      },
      playAt: (file, at, rate?: number) => this.audioManager.playFile(file, at, rate),
      alarm: (file, at) => this.noises.make(at, 'alarm', file),
      loopSound: (file, at) => this.audioManager.playLoop(file, at),
      flash: (color, alpha, seconds) => {
        const c = new THREE.Color(color).getStyle().replace('rgb(', 'rgba(').replace(')', `,${alpha.toFixed(3)})`);
        this.flashFader.start({ color: c, fadeIn: 0, hold: 0, fadeOut: seconds });
      },
      shake: (metres) => { this.cameraShake = metres; },
      send: (id, msg) => this.levelLogic.sendFrom(id, msg),
      objectOf: (id) => this.levelLogic.objectOf(id),
      strike: (from, dir, cls) => this.powers.strike(from, dir, cls),
      targetAt: (p) => this.powers.targetAt(p) ?? this.boulderAt(p, 0.1),
      thingAt: (p, radius) => {
        const id = this.interactableSystem.shotAt(p, radius);
        return id && `thing:${id}`;
      },
      targetPlace: (id, out) => {
        if (id !== 'rynn') return this.powers.targetPlace(id, out);
        out.copy(this.bodyCentre());
        return true;
      },
      meets: (p, by) => this.powers.meets(p, by),
      hurtTarget: (id, amount, cls, dir, by) => {
        if (this.boulderIds.has(id)) this.levelLogic.hurtBoulder(id, amount);
        else this.powers.hurtTarget(id, amount, cls, dir, by);
      },
      hurtBetween: (...a) => this.powers.hurtBetween(...a),
      blast: (...a) => {
        this.powers.blast(...a);
        this.levelLogic.blow(a[0], a[1], a[2]);
      },
      flame: (at, size) => this.fireballs.smallFire(at, size),
      riderDistance: (p) => {
        if (!this.flightMode.isActive()) return Infinity;
        this.flightMode.getPosition(this._rider);
        return Math.max(0, this._rider.distanceTo(p) - 2); // his body: about 2 m round his middle
      },
      hurtRider: (amount) => this.flightMode.damage(amount),
    });
    this.effects.setFlowing = (root) => this.worldManager.setFlowing(root);
    this.interactableSystem.setBurst((cls, at, turn) => {
      if (!this.effects.has(cls)) return false;
      this.effects.spawn(cls, at, new THREE.Vector3(), turn);
      return true;
    });
    this.interactableSystem.setReach((height) => this.onFootMode.reachFor(height));
    this.interactableSystem.setApproach((x, z, done) => this.onFootMode.goUpTo(x, z, done));
    this.interactableSystem.setBodies(() => {
      this._bodies.length = 0;
      for (const e of this.enemyManager.getEnemies()) if (e.state !== 'dead') this._bodies.push(e.position);
      return this._bodies;
    });
    this.gore = new Gore(this.effects);
    const iceSound = (cls: string, field: string, at: THREE.Vector3): void => {
      const s = this.effectClasses[cls]?.fields?.[field] as { sound?: string } | undefined;
      if (s?.sound) this.audioManager.playFile(s.sound, at);
    };
    this.enemyManager.onThaw = (enemy, effect) => iceSound(effect, 'Thawing Sound', enemy.position);
    // 0x100ba5e0: its body falls into pieces of a tenth to a fifth of its faces each.
    this.enemyManager.onShatter = (enemy, effect) => {
      iceSound(effect, 'Shattering Sound', enemy.position);
      const shard = this.effectClasses[effect]?.fields?.['Shrapnel Type'] as { class?: string } | undefined;
      if (shard?.class) this.effects.shatter(enemy.root, shard.class, 0.1, 0.2, true);
    };
    this.enemyManager.bleeds = (enemy, healthLeft, dirX, dirZ, blade) => {
      const cls = this.enemyManager.classOf(enemy.id);
      return cls !== null && this.gore.hit(enemy, cls, healthLeft, dirX, dirZ, blade);
    };
    this.effects.setDensity(this.qualityManager.getPreset() === 'potato' ? 0.35 : 1);
    this.enemyPowers = new EnemyPowers(this.effects, this.collisionWorld, this.animationSystem, {
      playAt: (file, at, rate?: number) => this.audioManager.playFile(file, at, rate),
      shake: (metres) => { this.enemyShake = Math.max(this.enemyShake, metres); },
      knockDown: () => this.combatSystem.heavyHit(),
      hold: (at) => this.onFootMode.hold(at),
      throwRynn: (velocity) => this.onFootMode.fling(velocity),
      onFoot: () => !this.flightMode.isActive() && !this.combatSystem.isDead() && this.combatSystem.canBeGrabbed(),
      gravity: () => this.onFootMode.getGravity(),
      flying: () => this.flightMode.isActive(),
      huntedVelocity: (out) => this.flightMode.isActive() ? this.flightMode.velocityNow(out) : out.copy(this.onFootMode.getVelocity()),
      rynnVelocity: (out) => out.copy(this.onFootMode.getVelocity()),
    });
    this.throwing = new Throwing(this.collisionWorld, {
      each: (visit) => {
        this.levelLogic.forEachLoose((id, center, radius) => visit({ id, center, radius, volume: (2 * radius) ** 3 }));
        this.interactableSystem.forEachLiftable((id, box) => {
          box.getSize(this._foe);
          visit({ id, center: box.getCenter(new THREE.Vector3()), radius: Math.max(this._foe.x, this._foe.z) / 2, volume: this._foe.x * this._foe.y * this._foe.z });
        });
      },
      place: (id, center, turn) => this.levelLogic.holdBoulder(id, center, turn) || this.interactableSystem.carryDestructible(id, center, turn),
      land: (id, velocity) => {
        this.levelLogic.landBoulder(id, velocity);
        this.interactableSystem.damageDestructible(id, Infinity);
      },
      body: () => this.flightMode.isActive() ? this.flightMode.body() : this.combatSystem.isDead() ? null
        : { feet: this._playerPos, radius: 0.35, height: this.onFootMode.getBodyHeight() },
      gravity: () => this.onFootMode.getGravity(),
    });
    this.enemyPowers.throwing = this.throwing;
    this.enemyManager.setPowers(this.enemyPowers);
    this.enemyManager.flyers = {
      find: (id) => id === 'arokh' ? this.flightMode?.standsAlone() ?? null : this.enemyDragons?.find(id) ?? null,
      hurt: (id, amount, by) => { if (id === 'arokh') this.flightMode.hurtAlone(amount); else this.enemyDragons.hurtOne(id, amount, by); },
    };
    this.enemyManager.setCrawlers(new CeilingCrawlers(this.collisionWorld, this.animationSystem,
      async (path) => (await this.assetProvider.loadGltf(path))?.scene.clone() ?? null));
    this.gore.onLimbLost = (id) => {
      this.ownSound(id, 'Chopped off limb sound');
      this.enemyManager.loseLimb(id);
    };
    this.enemyManager.onDisarmed = (enemy, held) => {
      const weapon = (enemy.kind?.fields[held.name === 'held_shield' ? 'Shield Object' : 'Weapon Object'] as { class?: string } | null)?.class;
      const f = weapon ? this.effectClasses[weapon]?.fields : undefined;
      if (!weapon || !f) return;
      const sound = (f['Dropped Sound'] as { sound?: string } | null)?.sound ?? null;
      this.interactableSystem.dropWeapon(enemy.id, weapon, held, Number(f['Damage Maximum']) || 0, !!f['Player Weapon'], sound, this.onFootMode.getGravity());
    };
    this.noises = new Noises((file) => this.audioManager.record(file));
    this.enemyRoutes = new EnemyRoutes({
      clipFor: (id, source) => this.animationSystem.clipFrom(id, source),
      length: (id, clip) => this.animationSystem.getClipDuration(id, clip),
      play: (id, clip, loop) => { if (loop) this.animationSystem.loopMove(id, clip); else this.animationSystem.playMove(id, clip, undefined, false, 0.05, 0.25); },
      stop: (id) => this.animationSystem.endMove(id),
      sound: (file, at) => this.audioManager.playFile(file, at),
      own: (id, field) => { const e = this.enemyManager.getEnemies().find((x) => x.id === id); if (e) this.enemyPowers.sound(e, field); },
      send: (targets, message) => this.levelLogic.deliver(targets, message),
    });
    this.enemyManager.setSenses(this.enemyRoutes, this.noises);
    this.interactableSystem.onDoorHeard = (file, at) => this.noises.make(at, 'rustle', file);
    this.voices = new CreatureVoices({
      play: (file, at) => this.audioManager.playFile(file, at),
      loop: (file, at) => this.audioManager.playLoop(file, at),
      range: (file) => this.audioManager.range(file),
    });
    this.enemyManager.setRynnHealth(() => this.combatSystem.getHp() / Math.max(1, this.combatSystem.getMaxHp()));
    this.interactableSystem.setTriggerGate((id) => this.levelLogic.isTriggerEnabled(id));
    this.interactableSystem.setTriggerRule((id) => this.levelLogic.detectorRule(id));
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
    this.enemyDragons = new EnemyDragons(this.collisionWorld, this.eventBus, {
      fields: (id) => this.enemyPowers.fieldsFor(id),
      shoot: (cls, from, dir, by, at, carried) => this.effects.shoot(cls, from, dir, false, at, by, carried),
      other: (id) => {
        const e = this.enemyManager.getEnemies().find((o) => o.id === id);
        return e && e.state !== 'dead' && e.root.visible ? { at: this._foe.copy(e.position).setY(e.position.y + e.hitHeight * 0.5), radius: e.hitRadius } : null;
      },
      hurtOther: (id, amount, by, dir) => void this.enemyManager.applyDamage(id, amount, by, dir.x, dir.z),
      distance: (from) => (this.flightMode.isActive() ? Math.max(0, this.bodyCentre().distanceTo(from) - 2) : this.bodyCentre().distanceTo(from) - 0.5),
      hurt: (amount) => (this.flightMode.isActive() ? this.flightMode.damage(amount) : this.combatSystem.hurt(amount, 'enemy_dragon')),
      play: (file, at) => this.audioManager.playFile(file, at),
    });
    const wet: WaterQueryResult = { inWater: false, submerged: false, surfaceY: 0, bottomY: 0, volumeId: '' };
    this.enemyDragons.inWater = (x, y, z) => {
      this.worldManager.queryWater(x, y, y, z, wet);
      return wet.inWater;
    };
    this.enemyDragons.reloadOf = (cls) => {
      const v = this.effectClasses[cls]?.fields?.['Reloading Time (sec)'];
      return typeof v === 'number' ? v : 1;
    };
    this.flightMode = new FlightMode(
      DEFAULT_BALANCE.flight,
      this.input,
      this.collisionWorld,
      this.rendererManager,
      this.audioManager,
      {
        toast: (text) => this.hud.showToast(text, 2.4),
        rider: () => this.onFootMode.getRider(),
        shoot: (from, dir, speed, life, damage, carried) => this.fireballs.launch(from, dir, speed, life, damage, 'player', carried),
        aimHelp: (origin, sight, from, speed) => this.aimHelp(origin, sight, from, speed),
        dismounted: () => this.controlModes.setMode('on_foot'),
        // The bond: when Arokh dies, Rynn dies too (owner's rule after the game's lore, 24 Dec 2026).
        crashed: () => {
          this.controlModes.setMode('on_foot');
          this.combatSystem.dieWithArokh();
        },
        waterSurfaceAt: (x, z, belowY) => this.worldManager.waterSurfaceAt(x, z, belowY),
        breath: (cls, from, dir, carried) => this.effects.shoot(cls, from.clone(), dir.clone(), true, null, null, carried),
        flame: (from, dir, dt, breath) => this.flameBreath(from, dir, dt, breath),
        foes: (visit) => {
          for (const e of this.enemyManager.getEnemies()) {
            if (e.state !== 'dead') visit(this._foe.copy(e.position).setY(e.position.y + e.hitHeight * 0.5), e);
          }
          this.enemyDragons.forEachTarget((at) => visit(at, at));
        },
        bite: (key, damage, dir) => {
          const e = key as { id?: string };
          if (typeof e.id === 'string') this.enemyManager.applyDamage(e.id, damage, 'arokh', dir.x, dir.z);
          else this.enemyDragons.damageAround(key as THREE.Vector3, 0.01, damage);
          this.audioManager.play('hit');
        },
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
    this.ambient = new AmbientSystem(this.rendererManager.scene, this.collisionWorld, {
      playAt: (file, at, rate?: number) => this.audioManager.playFile(file, at, rate),
      loopSound: (file, at) => this.audioManager.playLoop(file, at),
      drop: (at) => this.effects.drop(at),
      send: (targets, message) => this.levelLogic.deliver(targets, message),
    });
    this.quickening = new Quickening(this.rendererManager.scene, {
      spark: (cls, at, size, life, color, velocity) => this.effects.glint(cls, at, size, life, color, velocity),
      bolt: (cls, at, direction) => this.effects.shootBolt(cls, at, direction),
      loadModel: async (path) => (await this.assetProvider.loadGltf(path))?.scene.clone() ?? null,
    });
    this.turrets = new Turrets(this.collisionWorld, this.effects, async (path) => (await this.assetProvider.loadGltf(path))?.scene.clone() ?? null);
    this.navaros = new Navaros(this.effects, this.eventBus, {
      distance: (p) => {
        if (this.flightMode.isActive()) return Math.max(0, this.bodyCentre().distanceTo(p) - 2); // as in riderDistance
        const c = this.bodyCentre();
        return Math.max(0, Math.hypot(p.x - c.x, Math.max(0, Math.abs(p.y - c.y) - 0.55), p.z - c.z) - 0.35);
      },
      hurt: (amount) => (this.flightMode.isActive() ? this.flightMode.damage(amount) : this.combatSystem.hurt(amount, 'enemy_boss')),
      play: (file, at) => this.audioManager.playFile(file, at),
      shots: (visit) => {
        this.fireballs.forEachOwn(visit);
        this.effects.forEachOwn(visit);
      },
      model: async (path) => {
        const gltf = await this.assetProvider.loadGltf(path);
        return gltf ? { scene: cloneSkinned(gltf.scene), animations: gltf.animations } : null;
      },
    });
    this.enemyDragons.boss = this.navaros;
    this.combatSystem.cutPieces = (...a) => this.effects.cutPieces(...a);
    this.powers = new ItemPowers(
      this.input, this.onFootMode, this.inventory, this.combatSystem, this.enemyManager, this.enemyDragons, this.turrets,
      this.interactableSystem, this.effects, this.collisionWorld, this.animationSystem,
      {
        play: (file) => this.audioManager.playFile(file),
        loop: (file) => this.audioManager.playLoop(file),
        toast: (text) => this.hud.showToast(text, 1.6),
        model: async (id) => (await this.assetProvider.loadGltf(this.itemModels[id] ?? `models/${id}.glb`))?.scene.clone() ?? null,
        burn: (id, seconds, dps, sound) => {
          this.setAlight(id, seconds, dps, sound, !!sound);
        },
        camera: () => this.rendererManager.camera,
      },
    );
    this.onFootMode.creatures = () => this.enemyManager.getSolid();
    this.onFootMode.dragonBody = (feet, radius, height) => this.flightMode.pushOut(feet, radius, height);
    this.enemyManager.arokhStands = () => this.flightMode.standingAt();
    this.onFootMode.onWeaponInHand = (id, model, held) => this.effects.wear(id, model, held, () => this.combatSystem.isSwinging());
    this.combatSystem.modelOf = (id) => (id === 'arokh' ? this.flightMode.getFigures().body : this.enemyDragons.rootOf(id));
    this.combatSystem.bladeMeets = (from, to) => {
      this._bladeWay.copy(to).sub(from);
      const long = this._bladeWay.length();
      if (long < 0.05) return null;
      this.collisionWorld.raycast(from, this._bladeWay.divideScalar(long), long, this._bladeOn);
      return this._bladeOn.hit ? this._bladeOn : null;
    };
    this.combatSystem.flyerStrike = (at, forward, range, cosArc, minY, maxY, damage, struck) => {
      let hits = this.enemyDragons.strike(at, forward, range, cosArc, minY, maxY, damage, struck);
      if (!struck.has('arokh') && this.flightMode.struckByRynn(at, forward, range, cosArc)) struck.add('arokh');
      const rocks: string[] = [];
      this.levelLogic.forEachBreakable((id, p, radius) => {
        const dx = p.x - at.x;
        const dz = p.z - at.z;
        const d = Math.hypot(dx, dz);
        if (struck.has(id) || p.y + radius < minY || p.y - radius > maxY || d > range + radius || (d > 0.35 && (dx * forward.x + dz * forward.z) / d < cosArc)) return;
        rocks.push(id);
      });
      for (const id of rocks) {
        struck.add(id);
        hits += 1;
        this.levelLogic.hurtBoulder(id, damage);
      }
      this.turrets.forEach((id, p, radius) => {
        const dx = p.x - at.x;
        const dz = p.z - at.z;
        const d = Math.hypot(dx, dz);
        if (struck.has(id) || p.y + radius < minY || p.y - radius > maxY || d > range + radius || (d > 0.35 && (dx * forward.x + dz * forward.z) / d < cosArc)) return;
        struck.add(id);
        hits += 1;
        this.turrets.hurt(id, damage);
      });
      // A neck of Navaros within the blade's reach.
      this._bladeTip.set(at.x + forward.x * range, THREE.MathUtils.clamp(at.y + 1, minY, maxY), at.z + forward.z * range);
      const neck = this.navaros.at(this._bladeTip);
      if (neck && !struck.has(neck.id)) {
        struck.add(neck.id);
        hits += 1;
        this.navaros.hurt(neck.id, damage, neck.head);
      }
      return hits;
    };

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
    this.eventUnsubs.push(onKeysChanged(() => this.hud.refreshKeyBar()));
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
    this.menu = new MainMenu(this.assetProvider, this.menuAudio, this.saves);
    this.menu.onMusic = (song) => {
      const before = this.music.currentSongId;
      this.menuSong = !this.menuSong && this.audioManager.isHeld();
      if (this.audioManager.isHeld()) this.music.setMuted(!this.menuSong || this.audioManager.isMuted());
      if (song > 0) void this.music.playSong(song, 0, 1);
      else this.music.stop(1);
      return before;
    };
    this.menu.onQuality = (preset) => this.setQuality(preset);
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
    const words = createRespawnOverlay(elements.hudRoot.parentElement ?? document.body);
    this.eventUnsubs.push(() => words.dispose());
    this.soulReturn = new SoulReturn({
      streak: (cls, at, width, length, life, color, velocity) => this.effects.streak(cls, at, width, length, life, color, velocity),
      sound: (file) => this.audioManager.playFile(file),
      feet: (out) => out.copy(this._playerPos),
      darken: (seconds, hold, clear) => this.flashFader.start({ color: '#000000', fadeIn: seconds, hold, fadeOut: clear }),
      words: (which, seconds) => {
        if (which === 'fallen') void words.playFallen(seconds * 1000);
        else if (which === 'rising') void words.playRise();
        else words.hide();
      },
      goBack: () => {
        if (this.checkpoint.valid) {
          this.continueFromCheckpoint();
          return true;
        }
        // No checkpoint yet: the level starts anew, and she gets up there (unless a scene opens it).
        void this.restartLevel().then(() => {
          if (this.controlModes.getActiveModeId() === 'on_foot' && !this.cutscenePlayer.isPlaying() && this.sceneDepth === 0) this.soulReturn.riseNow();
        });
        return false;
      },
      pose: (second) => {
        // (in the saddle she only sits up again)
        if (this.controlModes.getActiveModeId() === 'on_foot') {
          this.animationSystem.holdMove('player', 'death', second);
          this.animationSystem.swayHair('player', 'tread', this.elapsedSec);
        }
      },
      upright: (seconds) => {
        if (this.controlModes.getActiveModeId() === 'on_foot') this.animationSystem.playMove('player', 'idle', undefined, false, 0.05, seconds);
      },
      lookDown: (share) => { this.onFootMode.lookDown = share; },
      locked: (on) => {
        this.combatSystem.rising = on;
        // (her last pose of getting up held on for 1.3 s after the keys were hers again: she glided over the ground in it)
        if (!on) this.animationSystem.endMove('player');
        // (a scene that began meanwhile keeps the keys until it ends)
        if (on || !(this.cutscenePlayer.isPlaying() || this.sceneDepth > 0)) this.controlModes.setEnabled(!on);
      },
    });

    this.combatSystem.bleeds = (healthLeft, dirX, dirZ) => {
      const fields = this.effectClasses.rynn?.fields;
      if (!fields) return false;
      const rynn = { id: 'player', position: this._playerPos, hitRadius: 0.35, hitHeight: 1.65, root: this.onFootMode.getBody() };
      return this.gore.hit(rynn, fields, healthLeft, dirX, dirZ, false);
    };
    const wallHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    const wallDir = new THREE.Vector3();
    this.combatSystem.wallBetween = (from, to) => {
      const far = wallDir.copy(to).sub(from).length();
      if (far < 0.02) return false;
      this.collisionWorld.raycast(from, wallDir.divideScalar(far), far, wallHit);
      return wallHit.hit;
    };
    this.eventUnsubs.push(onSettings((s) => {
      this.audioManager.setVolume(s.sound / 100);
      this.menuAudio.setVolume(s.sound / 100);
      this.atmosphere.setVolume(ATMOSPHERE_FULL * (s.sound / 100));
      this.rendererManager.setGamma(s.gamma / 100);
      this.music.setVolume(MUSIC_FULL * (s.music / 100));
      this.gore.violence = s.violence;
      const { scale } = DIFFICULTIES[s.difficulty];
      for (const them of [this.combatSystem, this.flightMode, this.enemyManager, this.enemyDragons, this.turrets]) them.setHealthScale(scale);
    }));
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

  /** Ctrl+W in the middle of a fight: the browser asks before it closes the game. */
  keepsPageOpen(): boolean {
    return this.input.ctrlJustUsed() && !this.menu.isOpen();
  }

  async boot(): Promise<void> {
    this.loadingScreen.show('ruined_village', 'Drakan');
    this.loadingScreen.setProgress(10, 'Initializing assets...');
    await this.assetProvider.init();
    this.loadingScreen.setProgress(25, 'Loading manifest & audio...');
    void this.fireballs.load(this.assetProvider, this.rendererManager.camera, (path, at, rate) =>
      this.audioManager.playFile(path, at, rate),
    );
    this.classesReady = this.loadOriginalSounds();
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
    this.itemModels = manifest.extras?.itemModels ?? {};
    this.fallbackCutsceneStrategy = manifest.fallbacks?.cutscenes ?? 'camera_json';

    const wanted = new URLSearchParams(window.location.search).get('level');
    let first = wanted && /^[a-z0-9_]+$/.test(wanted) ? wanted : null;
    this.levelIds = manifest.levels ?? [manifest.defaultLevel];
    const hasMenu = await this.menu.load(this.levelIds);
    let choice: MenuChoice = null;
    if (!first && hasMenu) {
      this.loadingScreen.hide();
      document.body.classList.add('at-title'); // no health sphere behind the first menu
      if (!new URLSearchParams(window.location.search).has('nologo')) {
        this.restarting = true; // F9 during the opening would load a second level into the first
        try {
          await this.playOpening();
        } finally {
          this.restarting = false;
        }
      }
      // The original menu's own song ("Background Music ID", song 4); browsers let it sound after the first click or key.
      const menuData = await this.assetProvider.loadJson<{ music?: number }>('menu/menu.json');
      if (menuData?.music) void this.music.playSong(menuData.music, 0, 0);
      choice = await this.menu.open(null);
      this.music.stop(1);
    }
    if (choice && 'load' in choice && (await this.loadGame(choice.load))) {
      this.loop.start();
      return;
    }
    if (choice && 'level' in choice) {
      first = choice.level;
      this.freshStart = true; // New Game: the opening plays even if an earlier game finished the level
      this.arokhAwakened = false;
      this.flightMode.forgetPowers();
    }
    this.restarting = true;
    try {
      await this.loadActiveLevel(first ?? manifest.defaultLevel, true);
    } finally {
      this.restarting = false;
    }
    this.loop.start();
  }

  /**
   * How the original starts: its Intro Level plays the makers' logos ("Intro 1" and "Intro 2", ours are in OpeningLogos.ts), then "Intro 3", in which
   * Arokh smashes the title, and the menu opens over it. The level loads while the logos are on.
   */
  private async playOpening(): Promise<void> {
    const level = 'intro', title = `levels/${level}/cutscenes/452_intro_3.json`;
    const ready = this.levelIds.includes(level)
      ? this.loadActiveLevel(level, false).then(() => true, (error) => {
          console.warn('[Engine] The title scene could not be loaded', error);
          return false;
        })
      : Promise.resolve(false);
    const logos = getSettings().openingLogos;
    if (logos) for (const file of OPENING_SOUNDS) this.audioManager.prepare(file);
    const sounding = (): Promise<boolean> => this.audioManager.sounding();
    if (!this.audioManager.isMuted() && !(await sounding())) await askForSound(sounding);
    if (logos) await playOpeningLogos(undefined, (file) => this.audioManager.playVoice(file));
    if (!(await ready) || this.disposed) return;
    this.controlModes.setEnabled(false);
    this.loop.start();
    const words = showTitleWords(getSettings().titleWords);
    try {
      await this.playSceneChain(title);
    } finally {
      words();
    }
    this.controlModes.setEnabled(false);
    this.loop.stop();
  }

  /** Footsteps per surface, attack grunts and weapon swooshes of the retail game, when the bundle has them. */
  private async loadOriginalSounds(): Promise<void> {
    type Sounds = Array<{ sound?: string } | null> | { sound?: string } | undefined;
    const files = (v: Sounds): string[] =>
      (Array.isArray(v) ? v : [v]).map((x) => x?.sound).filter((x): x is string => typeof x === 'string');
    const fx = await this.assetProvider.loadJson<{ surfaces?: Record<string, { rynnFootsteps?: string[] } & SurfaceSounds> }>('fx/fx.json');
    this.combatSystem.hitSounds.setTable(fx?.surfaces ?? {});
    const steps: Record<string, string[]> = {};
    for (const [name, surface] of Object.entries(fx?.surfaces ?? {})) {
      if (surface.rynnFootsteps?.length) {
        steps[name] = surface.rynnFootsteps;
      }
    }
    // Each sound's own volume from the sound record (hundredths of a dB below full: "Dirt Step1" -1795 = -17.95 dB),
    // as the original plays it; the steps had played at a made-up 0.45 with a made-up random pitch.
    const table = await this.assetProvider.loadJson<{ sounds?: Record<string, SoundRecord> }>('audio/original.json');
    this.audioManager.setRecords(table?.sounds ?? {});
    this.onFootMode.setFootstepSounds(steps);
    this.onFootMode.onStep = (file, at) => this.noises.make(at, 'rustle', file);
    this.combatSystem.onHeard = (file, voice) => {
      this.onFootMode.getFeetPosition(this._heardAt);
      this.noises.make(this._heardAt, voice ? 'alarm' : 'rustle', file);
    };
    const doc = await this.assetProvider.loadJson<{ classes: Record<string, { fields: Record<string, Sounds> }> }>('classes.json');
    const classes = doc?.classes ?? {};
    setWeaponNames(classes as Record<string, { kind?: string; fields?: Record<string, unknown> }>);
    const swooshes: Record<string, string[]> = {};
    for (const [id, cls] of Object.entries(classes)) {
      const list = files(cls.fields['Swoosh Sounds']);
      if (list.length) {
        swooshes[id] = list;
      }
    }
    this.combatSystem.setWeaponSpeeds(Object.fromEntries(Object.entries(classes)
      .map(([id, cls]) => [id, Number((cls.fields as Record<string, unknown>)['Weapon Speed'] ?? 1)])));
    this.combatSystem.setTwoHanded(new Set(Object.entries(classes)
      .filter(([, cls]) => (cls.fields as Record<string, unknown>)['Weapon Type'] === 1).map(([id]) => id)));
    this.onFootMode.setSheatheSound(files(classes.rynn?.fields['Sheathe Sound'])[0] ?? null);
    this.combatSystem.setOriginalSounds(files(classes.rynn?.fields['Attack Grunts']), swooshes);
    const rynn = classes.rynn?.fields ?? {};
    this.combatSystem.setSpecialDamage(Object.fromEntries(['Thrust', 'Left', 'Right', 'Spin', 'Swing 180', 'Jump'].map((name) => {
      const factor = rynn[`SA ${name} Damage Multiplier`];
      return [name, typeof factor === 'number' ? factor : 1];
    })));
    this.combatSystem.reactionSounds = REACTIONS.map((r) => files(rynn[`HitRxn ${r}`]));
    this.combatSystem.piercing = new Set(Object.entries(classes).filter(([, cls]) => !!(cls.fields as Record<string, unknown>)['Armor Piercing']).map(([id]) => id));
    this.fireballPierces = !!classes.fire_ball?.fields['Armor Piercing'];
    this.combatSystem.setHealthSteal(Object.fromEntries(Object.entries(classes).map(([id, cls]) =>
      [id, Number((cls.fields as Record<string, unknown>)['Health given to wielder (% damage inflicted)']) || 0])));
    this.onFootMode.slideSound = files(rynn['Slide Sound (looped)'])[0] ?? null;
    const says = (list: string[]): (() => void) | null => (list.length ? () => { this.audioManager.playVoice(list[Math.floor(Math.random() * list.length)]); } : null);
    this.interactableSystem.onCannotUse = says(files(rynn["Can't Use Sound"]));
    this.interactableSystem.onCannotReach = says(files(rynn["Can't Reach Sound"]));
    this.levelLogic.onPush = says(files(rynn['Push Object Sounds']));
    this.combatSystem.drownSound = files(rynn['Drown Sound'])[0] ?? null;
    this.combatSystem.landingSound = files(rynn['Hard Landing Sound'])[0] ?? null;
    const share = (f: Record<string, unknown> | undefined): number => Number(f?.['Separated Sound Chance (0-100)']) || 0;
    this.flightMode.greetings = { rynn: files(rynn['Separated Sounds']), rynnPct: share(rynn), arokhPct: share(classes.dragon?.fields) };
    this.levelLogic.setClasses(classes as Record<string, { fields?: Record<string, unknown> }>);
    this.powers.setClasses(classes as Record<string, { rfl?: number; fields?: Record<string, unknown> }>);
    // No red flash when she is hurt (owner, 24 Dec 2026): neither ours nor the original's faint one.
    const hurt = classes.got_hit_rynn?.fields as Record<string, unknown> | undefined;
    if (Array.isArray(hurt?.['Spawn Object'])) {
      hurt['Spawn Object'] = (hurt['Spawn Object'] as Array<{ class?: string }>).filter((o) => o?.class !== 'rynn_got_hit_flash');
    }
    this.effects.setClasses(classes as Record<string, { rfl?: number; fields?: Record<string, unknown> }>);
    this.effectClasses = classes as Record<string, { rfl?: number; fields?: Record<string, unknown> }>;
    this.enemyPowers.setClasses(this.effectClasses);
    await this.effects.init(this.assetProvider);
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
  /** Where she stood safely before, oldest first: the ground of the newest can be gone by the time she needs it. */
  private readonly safePlaces: SafePlace[] = [];

  private rememberPlace(position: readonly number[], rotationY: number): void {
    const last = this.safePlaces[this.safePlaces.length - 1];
    if (last && Math.hypot(last.position[0] - position[0], last.position[1] - position[1], last.position[2] - position[2]) < 4) return;
    this.safePlaces.push({ position: [position[0], position[1], position[2]], rotationY });
    if (this.safePlaces.length > SAFE_PLACES) this.safePlaces.shift();
  }

  /** The wanted place if she can stand there now, else the newest earlier one, else the level's start. */
  private placeToStand(wanted: SafePlace): SafePlace {
    if (this.onFootMode.canStandAt(wanted.position)) return wanted;
    for (let i = this.safePlaces.length - 1; i >= 0; i -= 1) {
      if (this.onFootMode.canStandAt(this.safePlaces[i].position)) {
        console.info(`[place] no ground at ${wanted.position.map((v) => v.toFixed(1)).join(', ')}: ${this.safePlaces.length - i} place(s) back`);
        return this.safePlaces[i];
      }
    }
    const spawn = this.worldManager.getLevel()?.spawns.player;
    console.warn(`[place] no ground at ${wanted.position.map((v) => v.toFixed(1)).join(', ')} and no earlier place: the level's start`);
    return spawn ? { position: [spawn.position[0], spawn.position[1], spawn.position[2]], rotationY: spawn.rotationY } : wanted;
  }

  /**
   * Keys of one class can each open another lock: the level gives the single key its own "Lock Code" (Alwarren's six Barrier
   * Crystals, 691 to 696). Such a key is carried under "<class>#<code>", so taking one is not taking all.
   */
  private tellKeysApart(nodes: readonly EffectNode[], spawned: ReadonlyArray<{ def: { id: string; params: Record<string, unknown> } }>): void {
    for (const n of nodes) {
      const code = n.kind === 'key' ? n.fields?.['Lock Code'] : undefined;
      if (typeof code !== 'number' || !n.entity || this.keyLockCodes.get(n.class) === code) continue;
      const params = spawned.find((s) => s.def.id === n.entity)?.def.params;
      if (!params) continue;
      params.keyId = `${n.class}#${code}`;
      const name = n.fields?.DisplayName;
      if (typeof name === 'string') params.label = name.replace(/^<0x[0-9a-f]+>/i, '');
    }
  }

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
    this.rememberPlace(this.checkpoint.position, this.checkpoint.rotationY);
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
    const place = this.placeToStand(this.checkpoint);
    this.onFootMode.placeAtSpawn(place);
    if (this.flightMode.isFallen()) {
      // He died with her: he is well again too, and comes to where she goes on.
      this.flightMode.heal();
      this.flightMode.call(new THREE.Vector3(...place.position), place.rotationY);
    }
    this.deathOverlayTimer = -1;
    this.hud.setDead(false);
    this.input.consumeStepEdges();
    this.input.setPointerLockEnabled(true);
    if (!this.soulReturn.isRunning()) this.hud.showToast('Continued from checkpoint');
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
    this.beenIn.clear();
    this.scenesSeen.clear();
    this.freshStart = true;
    this.arokhAwakened = false;
    this.flightMode.forgetPowers();
    this.restarting = true;
    try {
      await this.loadActiveLevel(levelId, true, false);
    } finally {
      this.restarting = false;
    }
  }

  private readonly placeLight = new PlaceLight((v) => this.rendererManager.setPlaceLight(v.ambient, v.light, v.dir), setPlaceTable);

  /** The game at the start of the running level, or as it was loaded: what "Restart level" and a death without a checkpoint go back to. */
  private chapterStart: SaveGame | null = null;

  /** The levels whose files are kept in memory: this one and the one before. */
  private heldLevels: string[] = [];

  /** False while a level loads, until Rynn stands where she starts. */
  private levelPlaced = false;
  /** The loading screen is gone. Until then nothing of the level is heard (owner: "music plays while loading screen"). */
  private levelShown = false;

  /** Set by New Game: the next level load plays its opening even if an earlier game finished that level. */
  private freshStart = false;

  async switchLevel(levelId: string, keepInventory: boolean): Promise<void> {
    if (this.restarting || this.disposed) {
      return;
    }
    this.restarting = true;
    try {
      await this.loadActiveLevel(levelId, false, keepInventory);
    } finally {
      this.restarting = false;
    }
  }

  private levelIds: readonly string[] = [];
  /** The level Rynn just left through an exit (for the exit she comes back through: its "Entrance Sequence"). */
  private arrivingFrom: string | null = null;
  /** Rynn (or Arokh, riding) relative to the exit she took, for the original's "Maintain Player Position". */
  private keepArrival: { offset: THREE.Vector3; yaw: number; riding: boolean } | null = null;
  /** Screen fader state of a level left for a short visit, restored with the level. */
  private readonly faderStash = new Map<string, ReturnType<ScreenFader['snapshot']>>();
  /** The level now loading is one Rynn left for a short visit, restored as she left it. */
  private levelRestored = false;
  /** Every level of this game she has been in (saved). */
  private readonly beenIn = new Set<string>();
  /** Counts level loads: a scene chain of an earlier load must not go on in the new one. */
  private loadSerial = 0;
  /** Scenes without a camera of this level: they run while the game goes on (LiveScenes). */
  private readonly liveSceneIds = new Set<string>();
  /** How far Arokh's object (its middle, which scene keys move) is over his feet in this level. */
  private arokhMiddle = 0;
  private readonly livePeople = new Map<string, { player: ScenePlayer; t: number }>();
  private readonly liveScenes = new LiveScenes({
    lead: (entity, position, rotation) => this.levelLogic.leadObject(entity, position, rotation),
    leadArokh: (position, yaw, clip) => this.flightMode.lead(position, yaw, clip, this.arokhMiddle),
    message: (object, msg) => this.levelLogic.sceneMessage(object, msg),
    playSound: (file, volume, at) => this.audioManager.playFile(file, at, 1, sceneLoudness(volume)),
  });
  /** Scenes playing now (a chain counts once); input stays off while it is above 0. */
  private sceneDepth = 0;

  /** Play levels/<level>/cutscenes/<id>.json with its actors and voices (meeting Tuiri, the slaves...). */
  /** A scene without a camera: the game goes on while it moves things, and it may run again. */
  private async startLiveScene(id: string, from = 0, peopleOnly = false): Promise<void> {
    const load = this.loadSerial;
    const data = await this.assetProvider.loadJson<SceneData>(`levels/${this.activeLevelId}/cutscenes/${id}.json`);
    if (!data || load !== this.loadSerial || this.disposed) return;
    if (!peopleOnly) this.liveScenes.start(data, from);
    // Someone the level only shows through this scene (Mines 328 "positioning the hider"): there from now on.
    const actors = data.actors.filter((a) => !a.entity && a.keys?.length && a.model?.startsWith('models/cutscene/'));
    if (!actors.length || this.livePeople.has(id)) return;
    const player = new ScenePlayer(this.rendererManager.scene, this.cutscenePlayer.caption, () => () => {});
    this.livePeople.set(id, { player, t: 0 });
    await player.load(this.assetProvider, { ...data, actors: actors.map((a) => ({ ...a, sounds: [], events: [] })) });
    if (load !== this.loadSerial) player.dispose();
  }

  /** A loaded game: whom the scenes she has seen left standing (one after the other: a later scene takes its people over). */
  private async restoreScenePeople(seen: readonly string[]): Promise<void> {
    const load = this.loadSerial;
    for (const id of seen) {
      if (this.liveSceneIds.has(id) || this.activeLevelId === 'intro') continue;
      const data = await this.assetProvider.loadJson<SceneData>(`levels/${this.activeLevelId}/cutscenes/${id}.json`);
      if (load !== this.loadSerial || this.disposed) return;
      if (!data?.actors || data.next || !(data.keyframes?.length >= 2) || !ScenePlayer.leavesSomebody(data)) continue;
      const player = new ScenePlayer(this.rendererManager.scene, this.cutscenePlayer.caption, () => () => {}, this.sceneNpcs);
      await player.load(this.assetProvider, data);
      if (load !== this.loadSerial || this.disposed) {
        this.sceneNpcs.clear();
        return;
      }
      player.dispose();
    }
  }

  private clearLiveScenes(): void {
    this.liveScenes.clear();
    for (const { player } of this.livePeople.values()) player.dispose();
    this.livePeople.clear();
  }

  private setLiveScenes(level: LevelData, nodes: readonly EffectNode[]): void {
    this.liveSceneIds.clear();
    const scenes = level.extras?.cutscenes;
    for (const s of Array.isArray(scenes) ? (scenes as { id?: string; hasCamera?: boolean }[]) : []) {
      if (s.id && s.hasCamera === false) this.liveSceneIds.add(s.id);
    }
    const node = nodes.find((n) => n.kind === 'arokh');
    const ent = level.entities.find((e) => e.type === 'mount_arokh');
    const follow = node?.fields?.['Follow Human Distance (lu)'];
    this.flightMode.ownFollow = typeof follow === 'number' ? follow : null;
    this.arokhMiddle = node && ent ? node.position[1] - ent.position[1] : 0;
  }

  /** A scene started by a trigger in the level (meeting Tuiri, Arokh's awakening...): each plays once per level. */
  private async playScene(id: string): Promise<void> {
    if (this.liveSceneIds.has(id)) {
      await this.startLiveScene(id);
      return;
    }
    if (this.scenesSeen.has(id) || this.cutscenePlayer.isPlaying() || this.sceneDepth > 0 || !this.activeLevelId) {
      return;
    }
    const load = this.loadSerial;
    const rynn = await this.playSceneChain(`levels/${this.activeLevelId}/cutscenes/${id}.json`);
    if (load !== this.loadSerial) return;
    // The scene's Rynn is Rynn herself (original: one object): a scene that moves her leaves her where it ends
    // (Ruined Village: "Book 1B" lowers her with the seal to the foot of the temple stairs, 9 m down).
    if (rynn && !this.disposed && !this.flightMode.isActive()) {
      this.onFootMode.placeAtSpawn(rynn);
      // Where a scene leaves her is firm ground (a save or death right after goes on from there, not from before it).
      this._lastGround.valid = true;
      this._lastGround.position = [rynn.position[0], rynn.position[1], rynn.position[2]];
      this._lastGround.rotationY = rynn.rotationY;
    }
    if (id === AROKH_AWAKENING_SCENE && !this.disposed) {
      // The scene ends with Rynn on Arokh, flown to the level's exit (his last key is on the exit detector): settleArokh has put
      // them there, so the exit takes them to Wartok Canyons.
      this.arokhAwakened = true;
      this.flightMode.reveal();
    }
  }

  /**
   * Arokh is where the scene left him, as the scene left him (original: one object). Rynn on his back: they go on from there; set down,
   * she stands beside him; with his mind off he stays bound. Said nothing: she sits on him if she did before.
   */
  private settleArokh(end: SceneArokhEnd | null): void {
    const was = this.flightMode.getSaveState();
    if (!end || !was || !end.visible || this.activeLevelId === 'intro') return;
    const active = this.flightMode.isActive();
    const rides = end.ridden ?? active;
    const at: [number, number, number] = [end.position[0], end.position[1] - this.arokhMiddle, end.position[2]];
    const hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    const bound = end.mindOff && !rides;
    this.collisionWorld.raycast(new THREE.Vector3(at[0], at[1] + 1.5, at[2]), new THREE.Vector3(0, -1, 0), rides || bound ? 2.5 : 60, hit);
    if (hit.hit && !bound) at[1] = hit.point.y;
    const yaw = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...end.rotation), 'YXZ').y;
    if (active) this.controlModes.setMode('on_foot');
    this.flightMode.applySaveState({ ...was, position: at, yaw, known: true, bound, riding: rides ? (hit.hit ? 'ground' : 'air') : null });
    if (rides) this.controlModes.setMode('flight');
  }

  /** Arokh's last place in the scene that just played (null: he is not in it). */
  private sceneArokhEnd: SceneArokhEnd | null = null;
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
    this.sceneArokhEnd = null;
    let rynn: SpawnTransform | null = null;
    const load = this.loadSerial;
    // No walking, attacking, grunting or calling Arokh while a scene plays: the game waits, as in the original.
    const controlsWereOn = this.controlModes.isEnabled();
    this.controlModes.setEnabled(false);
    this.input.setPointerLockEnabled(false);
    this.sceneDepth += 1;
    this.onFootMode.setHidden(true);
    this.flightMode.setHidden(true);
    document.body.classList.add('in-scene');
    try {
      while (path && !this.disposed && load === this.loadSerial) {
        this.scenesSeen.add(path.split('/').pop()?.replace(/\.json$/, '') ?? path);
        const data: SceneData | null = await this.assetProvider.loadJson<SceneData>(path);
        if (!data || !Array.isArray(data.keyframes) || data.keyframes.length < 2) {
          // A scene without a camera of its own is not shown yet, but what it does to the level still happens
          // (Ruined Village's "Entrance Stomp", 0 s: starts the timer whose fader brings the picture back).
          if (data && Array.isArray(data.actors)) {
            for (const m of ScenePlayer.pendingMessages(data)) this.levelLogic.sceneMessage(m.object, m.message, m.model);
          }
          break;
        }
        const last = !data.next;
        // A scene actor is the level object itself in the original: Rynn with no keys (1052 "Book 1A") stays where the
        // player stands. Her placement is the level's start spot; her object origin lies (placement - spawn) above the feet.
        const spawn = this.worldManager.getLevel()?.spawns?.player;
        for (const a of data.actors) {
          if (a.visibleAtStart === false && this.shownByMind(a)) a.visibleAtStart = true;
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
          (file, volume, at) => this.audioManager.playVoice(file, at, sceneLoudness(volume)),
          last && this.activeLevelId !== 'intro' ? this.sceneNpcs : null,
          (x, y, z) => {
            groundFrom.set(x, y, z);
            this.collisionWorld.raycast(groundFrom, DOWN, 15, groundHit);
            return groundHit.hit ? groundHit.point.y : null;
          },
          (objectId, msg, model) => {
            if (this.quickening.has(objectId)) {
              if (this.cutscenePlayer.isPlaying()) this.quickening.start(objectId, actors.figureOf(/^dragon$/i), actors.figureOf(/^rynn$/i));
              return undefined;
            }
            return this.levelLogic.sceneMessage(objectId, msg, model);
          },
          // The scene's own music action (1.1 starts song 6 at 11.5 s, 1.3 fades the music out at 4.6 s).
          (song, fadeIn, fadeOut) => {
            if (song > 0) void this.music.playSong(song, fadeIn, fadeOut);
            else this.music.stop(fadeOut);
          },
        );
        await actors.load(this.assetProvider, data);
        if (load !== this.loadSerial) {
          actors.dispose();
          break;
        }
        const guest = this.activeLevelId === 'intro' && getSettings().titleGuest !== 'owl' ? this.seatRabbit(actors) : null;
        // A scene actor is the level object itself in the original (its door, its club, the Scavenger): the level's
        // copy is hidden while the scene shows it, so it is never there twice, and comes back when the scene ends.
        const linked = new Set(data.actors.map((a) => a.entity).filter((id): id is string => typeof id === 'string'));
        const hidden = this.worldManager.getSpawnedEntities().filter((ent) => linked.has(ent.def.id) && ent.root.visible);
        for (const ent of hidden) ent.root.visible = false;
        try {
          await new Promise<void>((resolve) =>
            this.cutscenePlayer.playScene(data, actors, (_p, _q, skipped) => {
              if (skipped) {
                this.screenFader.settle();
                this.quickening.stop();
              }
              resolve();
            }, resolve),
          );
        } finally {
          guest?.dispose();
          for (const ent of hidden) ent.root.visible = true;
        }
        if (load !== this.loadSerial) break;
        this.keepSceneCreatures(data);
        this.sceneArokhEnd = ScenePlayer.arokhEnd(data) ?? this.sceneArokhEnd;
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
      if (!this.disposed && load === this.loadSerial) this.settleArokh(this.sceneArokhEnd);
      const arokh = this.flightMode.getFigures();
      if (arokh.body?.visible) this.quickening.follow(arokh.body, arokh.rider);
      else this.quickening.stop();
      if (controlsWereOn && !this.disposed && load === this.loadSerial) {
        this.input.consumeStepEdges(); // clicks and keys pressed during the scene do nothing afterwards
        this.controlModes.setEnabled(true);
        this.input.setPointerLockEnabled(true);
      }
    }
    return rynn;
  }

  /** Geralt takes the owl's place on the branch (Options, "On the Branch"): where the owl's feet are, facing where the owl faces. */
  private seatRabbit(actors: ScenePlayer): TitleGuest | null {
    const owl = actors.figureOf(/^owl$/i);
    if (!owl) return null;
    owl.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).layers.disableAll(); });
    const clock = (): number => this.cutscenePlayer.getTime();
    const rabbit = getSettings().titleGuest === 'geralt_swords' ? createArmedRabbit(clock) : createTitleRabbit(clock);
    rabbit.root.position.set(...RABBIT_SEAT);
    rabbit.root.rotation.y = RABBIT_YAW;
    rabbit.root.scale.setScalar(RABBIT_SCALE);
    this.rendererManager.scene.add(rabbit.root);
    return rabbit;
  }

  /** True when the level `target` only plays its opening and leaves back to the level Rynn is in (the book). */
  private levelReturnsHere(target: string): boolean {
    return this.activeLevelId === 'ruined_village' && target === 'ruined_village_book';
  }

  /** Next or previous weapon (V, ] and [, the mouse wheel on foot), empty hands included. */
  private cycleWeapon(step: number): void {
    if (this.flightMode.isActive()) return; // in the saddle the same keys choose Arokh's breath (FlightMode)
    this.inventory.cycleWeapon(step); // she puts the old weapon away and draws the new one (inventory:changed)
  }

  private wheelSum = 0;
  private readonly gore: Gore;

  /** The level itself asks for the menu; with the credits the game is over: no way back into it. */
  private async launchMenu(ending: boolean): Promise<void> {
    while (this.cutscenePlayer.isPlaying() || this.sceneDepth > 0) {
      if (this.disposed) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await this.openMenu(ending);
  }

  /** The credits' song plays although the game's sounds are held. */
  private menuSong = false;

  /** Menu open: the game falls silent, its sounds go on where they stopped when it closes. */
  private holdSounds(on: boolean): void {
    this.menuSong = false;
    this.audioManager.hold(on);
    this.music.setMuted(on || this.audioManager.isMuted());
  }

  private async openMenu(ending = false): Promise<void> {
    if (this.menu.isOpen() || this.restarting || this.cutscenePlayer.isPlaying()) {
      return;
    }
    this.setPaused(true);
    this.holdSounds(!ending);
    this.input.setPointerLockEnabled(false);
    const choice = await this.menu.open(ending ? null : (slot) => this.saveGame(slot), ending);
    this.holdSounds(false);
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

  private readonly saves = new SaveSystem();
  /** Armour body Rynn wears, so a loaded game shows it again. */
  private bodyModel: string | null = null;
  private levelStartedAt = 0;

  /** Writes the running game into a slot; false when there is nothing to save or the browser refused. */
  saveGame(slot: SaveSlotId): boolean {
    if (!this.activeLevelId || this.combatSystem.isDead() || this.restarting || this.cutscenePlayer.isPlaying() || this.sceneDepth > 0) {
      return false;
    }
    const game = this.snapshotGame();
    return game ? this.saves.write(slot, game) : false;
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
        places: this.safePlaces.map((p) => ({ position: [...p.position], rotationY: p.rotationY })),
        mode: flying && arokh?.riding ? 'flight' : 'on_foot',
      },
      ...(arokh ? { arokh } : {}),
      story: { arokhAwakened: this.arokhAwakened, beenIn: [...this.beenIn] },
      inventory: this.inventory.getState(),
      world: {
        ...this.interactableSystem.getState(),
        defeatedEnemies: [...this.enemyManager.getDefeatedIds(), ...this.enemyDragons.getDefeatedIds()],
        wokenEnemies: [...this.enemyManager.getWokenByMessage(), ...this.enemyDragons.getWokenIds()],
        goneEnemies: this.enemyDragons.getGoneIds(),
        bodies: this.enemyManager.getBodies(),
        scenesSeen: [...this.scenesSeen],
        liveScenes: this.liveScenes.getState(),
        livePeople: [...this.livePeople.keys()],
        logic: this.levelLogic.getState(),
        effects: this.effects.getState(),
        ships: this.ambient.getState(),
        turrets: this.turrets.getDestroyed(),
        powers: this.powers.getState(),
      },
      quests: this.questTracker.getState(),
      // At the start of a level the save is written before its song begins: that song, not "none" (owner: "rift crystal i hear only fire").
      song: this.atmosphere.nextSong || this.music.currentSongId,
      ambience: this.atmosphere.ambience(),
      sounds: this.atmosphere.awakeSounds(),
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
      await this.loadActiveLevel(game.levelId, false, false, game);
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
    this.enemyManager.layBodies(game.world.bodies);
    this.interactableSystem.restoreLoose(game.world.loose, game.world.defeatedEnemies);
    this.enemyDragons.applyState(game.world.defeatedEnemies, game.world.wokenEnemies ?? [], game.world.goneEnemies ?? []);
    this.questTracker.applyState(game.quests);
    this.levelLogic.applyState(game.world.logic as Partial<LogicState> | undefined);
    this.effects.applyState(game.world.effects as EffectState | undefined);
    this.ambient.applyState(game.world.ships as ShipState | undefined);
    this.turrets.applyState(game.world.turrets);
    this.powers.applyState(game.world.powers);
    this.hud.setObjectives(this.questTracker.getObjectives());
    this.hud.setInventory(this.inventory.getSnapshot());
    this.combatSystem.setHp(game.player.hp);
    for (const id of Array.isArray(game.world.scenesSeen) ? game.world.scenesSeen : []) {
      if (typeof id === 'string') {
        this.scenesSeen.add(id);
      }
    }
    void this.restoreScenePeople([...this.scenesSeen]);
    for (const id of game.world.livePeople ?? []) if (this.liveSceneIds.has(id)) void this.startLiveScene(id, 0, true);
    for (const [id, t] of game.world.liveScenes ?? []) if (this.liveSceneIds.has(id)) void this.startLiveScene(id, t);
    this.safePlaces.length = 0;
    for (const p of game.player.places ?? []) if (Array.isArray(p?.position) && p.position.length === 3) this.safePlaces.push({ position: [...p.position], rotationY: p.rotationY || 0 });
    const place = this.placeToStand({ position: game.player.position, rotationY: Number.isFinite(game.player.rotationY) ? game.player.rotationY : 0 });
    this.onFootMode.placeAtSpawn(place);
    this._lastGround.valid = false;
    // The loaded place is where a death goes on from until a newer checkpoint is taken (it was none: dying in the
    // first seconds after a load restarted the level and lost what the save restored). Saves hold firm ground.
    this.checkpoint.valid = true;
    this.checkpoint.position[0] = place.position[0];
    this.checkpoint.position[1] = place.position[1] + 0.05;
    this.checkpoint.position[2] = place.position[2];
    this.checkpoint.rotationY = place.rotationY;
    this.checkpointTimer = 0;
    this.arokhAwakened = game.story?.arokhAwakened === true;
    this.beenIn.clear();
    for (const l of game.story?.beenIn ?? []) this.beenIn.add(l);
    if (game.arokh && this.flightMode.hasArokh()) {
      this.flightMode.applySaveState(game.arokh);
    }
    if (this.arokhAwakened && !this.arokhHeld()) this.flightMode.reveal();
    this.onFootMode.setEquippedWeaponVisual(this.inventory.getSnapshot().equippedWeaponId);
    this.bodyModel = game.player.bodyModel;
    if (game.player.bodyModel) {
      void this.assetProvider.loadGltf(game.player.bodyModel).then((gltf) => {
        if (!gltf) return;
        this.onFootMode.wearBody(gltf);
      this.powers.bodyChanged();
        this.powers.bodyChanged();
      });
    }
  }

  private quickSave(): void {
    if (this.menu.isOpen()) {
      return;
    }
    this.hud.showToast(this.saveGame('quick') ? `Quick saved (${actionKeyName('quickload')} loads)` : 'Cannot save right now', 2);
  }

  async restartLevel(): Promise<void> {
    if (this.restarting || this.disposed || !this.activeLevelId) {
      return;
    }
    this.restarting = true;
    try {
      // As she arrived, with what she carried then (or as the game was loaded): a plain load would empty her bag.
      const start = this.chapterStart?.levelId === this.activeLevelId ? structuredClone(this.chapterStart) : null;
      await this.loadActiveLevel(this.activeLevelId, false, false, start);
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
    this.touch = new TouchControls(document.body, this.input, {
      nextQuality: () => {
        const order: QualityPreset[] = ['potato', 'low', 'medium', 'high'];
        const next = order[(order.indexOf(this.qualityManager.getPreset()) + 1) % order.length];
        this.setQuality(next);
        this.hud.showToast(`Quality: ${next}`, 1.2);
      },
      bow: () => this.inventory.toggleBow(),
      special: () => this.onFootMode.wishSpecial(),
    });
    this.hud.toggleObjectives(); // start collapsed on small screens
  }

  setQuality(preset: QualityPreset): void {
    rememberQualityPreset(preset);
    const config = this.qualityManager.setPreset(preset);
    this.rendererManager.applyQuality(config);
    this.enemyManager.setQualityPreset(preset);
    this.effects.setDensity(preset === 'potato' ? 0.35 : 1);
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
    this.flashFader.dispose();
    this.map.dispose();
    this.keyLegend.dispose();
    this.questTracker.dispose();
    this.interactableSystem.dispose();
    this.enemyManager.dispose();
    this.controlModes.dispose();
    this.enemyDragons.clear();
    this.fireballs.dispose();
    this.worldManager.dispose();
    this.animationSystem.dispose();
    this.audioManager.dispose();
    this.menuAudio.dispose();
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
        this.onFootMode.setEquippedWeaponVisual(snapshot.equippedWeaponId, this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot');
      }),
      this.eventBus.on('pickup:collected', ({ label, entityId, type }) => {
        this.hud.showToast(label);
        this.levelLogic.onPickup(entityId);
        if (type === 'pickup_armor') {
          void this.wearArmor(entityId);
        }
      }),
      this.eventBus.on('weapon:broken', ({ label, weaponId }) => {
        // Its "Destruction Obj Generator" throws the pieces (a blade, a hilt...).
        const gen = (this.effectClasses[weaponId]?.fields?.['Destruction Obj Generator'] as { class?: string } | undefined)?.class;
        const at = new THREE.Vector3(), turn = new THREE.Quaternion();
        if (gen && this.onFootMode.weaponPlace(at, turn)) this.effects.spawn(gen, at, new THREE.Vector3(), turn);
        this.onFootMode.breakWeapon(weaponId);
        this.hud.showToast(`${label} broke`);
      }),
      this.eventBus.on('armor:broken', () => {
        this.bodyModel = null;
        this.onFootMode.wearOwnBody();
        this.powers.bodyChanged();
        this.hud.showToast('Armor broke');
      }),
      this.eventBus.on('trigger:entered', ({ triggerId, side }) => {
        this.levelLogic.onTriggerEntered(triggerId, side);
        if (this.levelLogic.knows(triggerId)) return; // its script plays the scene and works the exit
        const trigger = this.worldManager.getSpawnedEntities().find(({ def }) => def.id === triggerId)?.def;
        const scenes = trigger?.params.cutscenes;
        if (Array.isArray(scenes) && scenes.length) {
          void this.playScene(String(scenes[0]));
        }
        for (const { def } of this.worldManager.getSpawnedEntities()) {
          const { triggeredBy } = def.params;
          if (def.type === 'zone_portal' && Array.isArray(triggeredBy) && triggeredBy.includes(triggerId)) {
            this.leaveThrough(def);
            return;
          }
        }
      }),
      this.eventBus.on('destructible:broken', ({ entityId, position }) => {
        this.noises.make({ x: position[0], y: position[1], z: position[2] }, 'rustle');
        this.levelLogic.onBroken(entityId);
      }),
      this.eventBus.on('player:healed', ({ amount, source }) => {
        void amount; void source; // the original shows no text for healing: the health orb shows it
      }),
      this.eventBus.on('player:died', ({ sourceId }) => {
        const clipDur = this.animationSystem.getClipDuration('player', sourceId === 'drowning' ? 'drown' : 'death');
        this.deathOverlayTimer =
          clipDur !== null && clipDur > 0.2 ? Math.min(3.0, Math.max(1.2, clipDur)) : 1.5;
        if (getSettings().soulReturn) {
          for (const cls of this.soulReturn.classes) this.effects.prepare(cls);
          this.soulReturn.begin(this.deathOverlayTimer);
          this.deathOverlayTimer = -1;
        }
      }),
      // The original shows no text for doors and levers (no such string in any original file): a locked door has
      // Rynn say her "It's locked" line where its class gives one (Door field "Rynn's 'It's Locked Sound'").
      this.eventBus.on('door:locked', ({ doorId }) => {
        const def = this.worldManager.getSpawnedEntities().find((s) => s.def.id === doorId)?.def;
        const lines = def?.params.lockedSounds;
        if (Array.isArray(lines) && lines.length) {
          this.audioManager.playVoice(String(lines[Math.floor(Math.random() * lines.length)]));
        }
      }),
      this.eventBus.on('audio:muted', ({ muted }) => {
        this.hud.setMuted(muted);
        this.atmosphere.setMuted(muted);
        this.music.setMuted(muted || (this.audioManager.isHeld() && !this.menuSong));
        this.menuAudio.setMuted(muted);
      }),
      this.eventBus.on('quest:updated', () => {
        this.hud.setObjectives(this.questTracker.getObjectives());
      }),
      this.eventBus.on('enemy:killed', ({ entityId }) => {
        this.levelLogic.onEnemyKilled(entityId);
        const loot = this.enemyManager.takeDrops(entityId);
        if (loot) {
          this.interactableSystem.spawnEnemyDrops(entityId, loot.position, loot.drops);
        }
      }),
    );
  }

  private leaving = false;

  /** Rynn leaves the level through this exit (its script sent it On). */
  private leaveThrough(def: EntityDef): void {
    const { targetLevel } = def.params;
    // A level that is only its opening (the book) leaves when that scene ends, see loadActiveLevel. Its script says so too: both
    // together loaded the village twice, and the second time without what Rynn had done there.
    if (this.leaving || def.params.afterIntro === true) return;
    if (!this.levelIds.includes(String(targetLevel))) {
      this.hud.showToast(`${formatItemName(String(targetLevel))} is not part of this build`, 3);
      return;
    }
    this.leaving = true;
    const back = this.levelReturnsHere(String(targetLevel));
    if (this.activeLevelId && !back) {
      this.saves.markFinished(this.activeLevelId);
    }
    // The exit's own scene first (original field "ExitSequence": Ruined Village's altar plays "Book 1B"), then
    // the new level; after this simulation step: the level must not change while its entities are being updated.
    const exitScene = typeof def.params.exitScene === 'string' ? def.params.exitScene : '';
    const from = this.activeLevelId;
    setTimeout(() => void (async () => {
      try {
        // A scene that is playing ends first (the exit may be the last thing it starts).
        while (this.sceneDepth > 0 && !this.disposed) await new Promise<void>((r) => setTimeout(r, 50));
        if (this.disposed || this.activeLevelId !== from) return;
        if (exitScene) await this.playScene(exitScene);
        if (this.disposed || this.activeLevelId !== from) return;
        // A short visit (Ruined Village's book): the level is kept as she leaves it, after the exit's scene (which
        // moves her: original "Maintain Player Position" is where "Book 1B" ends), its fader too (held black).
        if (from && back) {
          // Two frames so she stands where the scene left her (the save takes her last firm ground).
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          if (this.disposed || this.activeLevelId !== from) return;
          const game = this.snapshotGame();
          if (game) this.levelStash.set(from, game);
          this.faderStash.set(from, this.screenFader.snapshot());
        }
        this.arrivingFrom = from;
        // Original "Maintain Player Position": she arrives at the same place relative to the matching transition
        // of the new level as she left this one (Ruined Village -> Wartok Canyons: out of the cave).
        this.keepArrival = def.params.keepPosition === true ? this.relativeToPortal(def) : null;
        await this.switchLevel(String(targetLevel), true);
      } finally {
        this.leaving = false;
      }
    })(), 0);
  }

  private entityDef(id: string): EntityDef | undefined {
    return this.worldManager.getSpawnedEntities().find(({ def }) => def.id === id)?.def;
  }

  /**
   * "Mind off" from a scene also makes a creature visible (message 0x11, dragon.rfl 0x100f5a90): Delon in the last level is placed
   * hidden and no scene action shows him. Where a scene has "show" or "hide" of its own for it, those are followed alone (ours).
   */
  private shownByMind(a: SceneData['actors'][number]): boolean {
    return typeof a.entity === 'string' && !!this.entityDef(a.entity)?.type.startsWith('enemy_')
      && !!a.events?.some((e) => e.ai === false) && !a.events.some((e) => typeof e.visible === 'boolean');
  }

  /** A creature a scene showed and left with its mind on fights on from where the scene put it (original: one object). */
  private keepSceneCreatures(data: SceneData): void {
    for (const a of data.actors) {
      if (typeof a.entity !== 'string') continue;
      let visible: boolean | undefined;
      let ai: boolean | undefined;
      for (const e of a.events ?? []) {
        if (typeof e.visible === 'boolean') visible = e.visible;
        if (typeof e.ai === 'boolean') ai = e.ai;
      }
      const def = this.entityDef(a.entity);
      if (def?.type === 'prop_static') {
        // A thing the scene moved lies where it moved it: the clamps that let Arokh go, Alwarren's rolled pillar.
        const to = a.keys?.[a.keys.length - 1];
        if (to?.position) {
          this.levelLogic.leadObject(a.entity, new THREE.Vector3(...to.position), to.rotation ? new THREE.Quaternion(...to.rotation) : null);
          this.levelLogic.leadObject(a.entity, null, null);
        }
      }
      if (visible === undefined && this.shownByMind(a)) visible = true;
      if (!def || visible === undefined || def.type === 'mount_arokh') continue;
      if (!def.type.startsWith('enemy_')) {
        this.levelLogic.sceneVisibility(a.entity, visible); // the key a scene hands over, a rune it reveals
        continue;
      }
      if (!visible) {
        if (ai === false && !this.enemyManager.vanish(a.entity)) this.enemyDragons.vanish(a.entity);
        continue;
      }
      if (ai === false) continue;
      const last = a.keys?.[a.keys.length - 1];
      const yaw = last ? new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...last.rotation), 'YXZ').y : null;
      const shown = this.enemyManager.appear(a.entity, last?.position ?? null, yaw) || this.enemyDragons.appear(a.entity, last?.position ?? null, yaw);
      if (shown) this.levelLogic.markShown(a.entity);
    }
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

  private async loadActiveLevel(levelId: string, playIntro: boolean, keepInventory = false, save: SaveGame | null = null): Promise<void> {
    const loaded = save; // (below, `save` may also become the memory of a level left for a short visit)
    this.loadSerial += 1;
    this.cutscenePlayer.abort(); // a scene of the level she leaves (F9 or a new game while it plays)
    this.controlModes.setEnabled(false);
    if (levelId === 'intro') this.loadingScreen.show('ruined_village', 'Drakan'); // it has no map picture of its own
    else this.loadingScreen.show(levelId);
    document.body.classList.toggle('at-title', levelId === 'intro');
    this.loadingScreen.setProgress(15, 'Loading world chunks...');
    this.activeLevelId = levelId;
    this.levelPlaced = false;
    this.levelShown = false;
    if (levelId !== 'intro') this.audioManager.setWaiting(true); // (the title loads while the logos sound)
    this.layersRead = [];
    this.flightTop = null;
    this.music.unloadLevel();
    void this.atmosphere.loadLevel(levelId, save ? (save.ambience ? save.song : save.song || null) ?? null : null, save?.ambience ?? null, save ? (save.sounds ?? 'all') : []).then(() => {
      this.placeLight.setLayers(this.atmosphere.layers);
      this.effects.openSky.setLayers(this.atmosphere.layers);
      const w = this.atmosphere.water;
      if (w) this.rendererManager.setUnderwaterFilter(w.filterColor, w.filterAlpha);
      if (this.activeLevelId === levelId) this.layersRead = this.atmosphere.layers;
      if (this.activeLevelId === levelId && this.flightTop !== null) this.flightMode.setSpace(this.layersRead, this.flightTop);
    });
    this.scenesSeen.clear();
    freeSkeletons(this.sceneNpcs);
    this.sceneNpcs.clear();
    this.checkpoint.valid = false;
    this.safePlaces.length = 0;
    this._lastGround.valid = false;
    this.deathOverlayTimer = -1;
    this.soulReturn.cancel();
    this.interactableSystem.clear();
    this.levelLogic.clear();
    this.clearLiveScenes();
    this.effects.clear();
    this.throwing.clear();
    this.gore.clear();
    this.quickening.stop();
    this.sky.clear();
    this.ambient.clear();
    this.flashFader.clear();
    this.enemyManager.clear();
    this.voices.clear();
    this.voiceList.length = 0;
    this.heads.clear();
    this.animationSystem.clear();
    if (this.controlModes.getActiveModeId() === 'flight') {
      this.controlModes.setMode('on_foot');
    }
    this.flightMode.detach();
    this.enemyDragons.clear();
    this.fireballs.clear();
    this.burning.clear();
    this.scorch.clear();
    if (!keepInventory) {
      this.inventory.reset();
      this.bodyModel = null;
    }
    this.combatSystem.reset();
    this.hud.setDead(false);

    let world: Awaited<ReturnType<WorldManager['loadLevel']>>;
    let initialMode: ControlModeId;
    try {
      world = await this.worldManager.loadLevel(levelId);
      // The level before stays too: a short visit (the book, an exit she comes back through) does not load it twice.
      if (this.heldLevels[0] !== levelId) this.heldLevels = [levelId, ...this.heldLevels.slice(0, 1)];
      this.assetProvider.keepLevels(this.heldLevels);
      this.loadingScreen.setTitle(world.level.displayName);
      this.loadingScreen.setProgress(60, 'Spawning entities & lighting...');
      this.rendererManager.applyLevelLighting(world.level.lighting);
      this.rendererManager.registerTorches(world.torches);
      this.rendererManager.applyQuality(this.qualityManager.getConfig());
      this.rendererManager.invalidateCullIndex();
      this.rendererManager.updateDistanceCulling(this.rendererManager.camera.position);

      this.interactableSystem.registerFromEntities(world.spawnedEntities);
      this.onFootMode.setLevelGravity(world.level.physics?.gravity?.value ?? null);
      const logic = await this.assetProvider.loadJson<{ nodes?: [] }>(`levels/${levelId}/logic.json`);
      // Exports before v35 left out the original's rotation of zero, which is a quarter turn in our axes.
      for (const n of (logic?.nodes ?? []) as { rotation?: number[] }[]) n.rotation ??= [0, -Math.PI / 2, 0];
      this.levelLogic.load(logic, world.spawnedEntities);
      await this.levelLogic.splitFloors(async (path) => (await this.assetProvider.loadGltf(path))?.scene.clone() ?? null);
      this.tellKeysApart((logic?.nodes ?? []) as EffectNode[], world.spawnedEntities);
      this.setLiveScenes(world.level, (logic?.nodes ?? []) as EffectNode[]);
      this.map.close();
      this.map.setLevel(levelId, world.level.displayName);
      this.effects.setGravity(world.level.physics?.gravity?.value ?? null);
      await this.classesReady;
      await this.effects.load((logic?.nodes ?? []) as EffectNode[]);
      for (const cls of this.interactableSystem.burstClasses()) this.effects.prepareBurst(cls);
      this.quickening.load((logic?.nodes ?? []) as EffectNode[], this.effectClasses);
      await this.ambient.load((logic?.nodes ?? []) as EffectNode[], this.effectClasses, this.assetProvider, (cls) => this.effects.modelOf(cls));
      await this.sky.load((logic?.nodes ?? []) as EffectNode[], this.effectClasses, this.assetProvider);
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
      this.enemyManager.setScripted(this.levelLogic.hasScripts());
      this.enemyPowers.load((logic?.nodes ?? []) as EffectNode[]);
      this.enemyRoutes.load((logic?.nodes ?? []) as EffectNode[], this.effectClasses);
      this.noises.clear();
      this.enemyDragons.setScripted(this.levelLogic.hasScripts());
      this.enemyManager.spawnFromEntities(world.spawnedEntities, this.activeBalance.enemies);
      this.enemyManager.setCovers(world.level.covers ?? [], world.spawnedEntities);
      for (const enemy of this.enemyManager.getEnemies()) this.gore.prepare(this.enemyManager.classOf(enemy.id) ?? {});
      this.gore.prepare(this.effectClasses.rynn?.fields ?? {});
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
            const gltf = await this.assetProvider.loadGltf(this.itemModels[id] ?? `models/${id}.glb`);
            return gltf ? gltf.scene.clone() : null;
          });
        }
      }

      const startBody = await this.assetProvider.loadGltf('models/rynn.glb');
      if (startBody && !keepInventory) {
        this.onFootMode.wearBody(startBody);
        this.powers.bodyChanged();
      }
      this.onFootMode.setSkin(this.skins.rynn); // also on the model useCharacterModel put in
      const box = new THREE.Box3();
      for (const chunk of world.level.chunks) {
        box.expandByPoint(this._blast.fromArray(chunk.bounds[0])).expandByPoint(this._blast.fromArray(chunk.bounds[1]));
      }
      await this.flightMode.attachLevel(world.spawnedEntities, box, this.assetProvider);
      this.flightTop = world.level.physics?.flightCeiling?.value ?? Infinity;
      this.flightMode.setSpace(this.layersRead, this.flightTop);
      if (this.arokhAwakened && !this.arokhHeld()) this.flightMode.reveal();
      this.enemyDragons.spawn(world.spawnedEntities, this.activeBalance.enemies);
      this.turrets.spawn(world.spawnedEntities);
      this.powers.reset(keepInventory);
      this.controlModes.setAllowedModes(
        this.flightMode.hasArokh() ? world.level.modesAllowed : world.level.modesAllowed.filter((m) => m !== 'flight'),
      );
      this.onFootMode.placeAtSpawn(world.level.spawns.player);
      this.loadingScreen.setProgress(95, 'Finalizing scene...');
      this.onFootMode.setLadders(parseLadders(world.level.extras?.ladders));
      this.onFootMode.setEquippedWeaponVisual(this.inventory.getSnapshot().equippedWeaponId);
      this.levelStartedAt = this.elapsedSec;
      if (levelId !== 'intro') this.saves.markReached(levelId); // the title is no chapter
      if (save) {
        this.applySave(save);
        playIntro = false;
      }

      initialMode = world.level.modesAllowed.includes('on_foot')
        ? 'on_foot'
        : world.level.modesAllowed[0] ?? 'on_foot';
      // Back on foot in a level she has been in: she stays on foot (in the saddle, in the middle of the way out, she was sent back at once).
      const walkedBack = this.keepArrival !== null && !this.keepArrival.riding && this.beenIn.has(levelId);
      if (!save && !walkedBack && this.flightMode.hasArokh() && this.flightMode.startsInSaddle()) {
        // Original: Arokh's Initial Mode 2 starts the level with Rynn riding him (Wartok Canyons).
        this.flightMode.startInSaddle();
        initialMode = 'flight';
      }
      this.beenIn.add(levelId);
      const keep = save ? null : this.keepArrival;
      this.keepArrival = null;
      if (keep && initialMode === 'flight') this.placeAtMatchingPortal(world.level.entities, levelId, keep, true);
      this.controlModes.setMode(initialMode);
      if (initialMode !== 'on_foot') this.onFootMode.setHidden(true); // no on-foot mode was left, so hide her here
      if (keep && initialMode === 'on_foot') this.placeAtMatchingPortal(world.level.entities, levelId, keep, false);
      if (save?.player.mode === 'flight' && save.arokh?.riding && this.flightMode.hasArokh()) {
        this.controlModes.setMode('flight'); // back in the saddle where the game was saved
      }

      // Only now is it known where she is: until here the music zones would be tested with her place in the level before.
      if (this.controlModes.getActiveModeId() === 'flight') this.flightMode.getPosition(this._playerPos);
      else this.onFootMode.getFeetPosition(this._playerPos);
      this.levelPlaced = true;

      const source = this.assetProvider.getSourceInfo();
      this.hud.setSourceInfo(source, world.level.displayName);
      this.eventBus.emit('world:loaded', {
        level: world.level,
        usedProceduralFallback: world.usedProceduralFallback,
      });
      this.eventBus.emit('engine:ready', { levelId: world.level.id, source });
      this.rendererManager.warmUp();
      this.loadingScreen.setProgress(100, 'Ready');
      this.menu.close();
      // The start of every level, as a chapter save. Written straight, because saveGame refuses while a level loads: until 25 Dec 2026
      // that kept every autosave but the first from being written. Not in the title or the book (scenes only: nobody could go on from
      // there), and not on a restart, whose empty bag would replace the good save.
      const sceneOnly = levelId === 'intro' || world.level.entities.some((e) => e.type === 'zone_portal' && e.params.afterIntro === true);
      if (!save && !sceneOnly && (playIntro || keepInventory) && world.level.spawns.player) {
        const chapter = this.snapshotGame();
        if (chapter) this.saves.write('auto', chapter);
        this.chapterStart = chapter;
      } else if (loaded) this.chapterStart = loaded;
    } finally {
      this.loadingScreen.hide();
      this.audioManager.setWaiting(false);
    }
    this.levelShown = true;
    this.atmosphere.start();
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
          setTimeout(() => {
            if (this.activeLevelId === levelId) void this.switchLevel(target, true);
          }, 0);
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
  }

  private static portalYaw(def: { rotation?: readonly number[] }): number {
    const r = def.rotation ?? [0, 0, 0];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, 'XYZ'));
    return new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  }

  private relativeToPortal(def: { position: readonly number[]; rotation?: readonly number[] }): {
    offset: THREE.Vector3; yaw: number; riding: boolean;
  } {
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
    return { offset, yaw: yaw - portalYaw, riding: !!arokh };
  }

  /** Mumbling, breathing, humming: every creature of the level, near or far (the module knows how far each sound carries). */
  private stepVoices(dt: number): void {
    const list = this.voiceList, foes = this.enemyManager.getEnemies(), flyers = this.enemyDragons.getFlyers();
    if (list.length !== foes.length + flyers.length) {
      list.length = 0;
      for (const e of foes) list.push({ id: e.id, position: e.position, silent: false, fields: this.enemyPowers.fieldsFor(e.id) ?? {} });
      for (const f of flyers) list.push({ id: f.id, position: f.root.position, silent: false, fields: this.enemyPowers.fieldsFor(f.id) ?? {} });
    }
    for (let i = 0; i < foes.length; i += 1) list[i].silent = foes[i].state === 'dead'; // (far ones are only not drawn)
    for (let i = 0; i < flyers.length; i += 1) list[foes.length + i].silent = flyers[i].dead || flyers[i].dormant || !flyers[i].root.visible;
    this.voices.step(dt, list, this._playerPos);
  }

  /** Is there ground within `depth` metres under this place? */
  private groundBelow(at: THREE.Vector3, depth: number): boolean {
    const hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    this.collisionWorld.raycast(at.clone().setY(at.y + 1), new THREE.Vector3(0, -1, 0), depth + 1, hit);
    return hit.hit;
  }

  /** The new level's transition back to the level she left: she (or Arokh with her) is placed relative to it. */
  private placeAtMatchingPortal(
    entities: readonly { type: string; position: readonly number[]; rotation?: readonly number[]; params: Record<string, unknown> }[],
    levelId: string,
    keep: { offset: THREE.Vector3; yaw: number; riding: boolean },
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
      this.reachFromPortal(new THREE.Vector3(portal.position[0], portal.position[1], portal.position[2]), at);
      // Before flight mode starts: he is placed there and the next enter() seats her at once, on the ground.
      // He arrives flying when he flew out: without ground right under him he would stand in the air and drop first.
      const st = this.flightMode.getSaveState();
      const riding = this.groundBelow(at, 2) ? 'ground' : 'air';
      if (st) this.flightMode.applySaveState({ ...st, position: [at.x, at.y, at.z], yaw, riding });
    } else if (this.groundBelow(at, 12)) { // else she stays at the level's own start: never set down over a drop
      // Flown in, but this level starts her on foot (Arokh's "Initial Mode"): onto the ground, not from his height.
      if (keep.riding) {
        const hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
        this.collisionWorld.raycast(at.clone().setY(at.y + 1), new THREE.Vector3(0, -1, 0), 13, hit);
        if (hit.hit) at.y = hit.point.y + 0.05;
      }
      this.onFootMode.placeAtSpawn({ position: [at.x, at.y, at.z], rotationY: yaw });
    }
  }

  /**
   * The Grotto's way out is a box 100 m high: flown out near its top, he came in above the Mines' roof, outside of everything, and could neither land
   * nor get off (owner, 25 Dec 2026). He arrives only where he could have flown to from the entrance, in the free part of the way there.
   */
  private reachFromPortal(portal: THREE.Vector3, at: THREE.Vector3): void {
    const hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    const from = portal.clone().setY(portal.y + 3), way = at.clone().setY(at.y + 3).sub(from), far = way.length(); // (his middle, not his feet)
    if (far < 1) return;
    way.divideScalar(far);
    this.collisionWorld.raycast(from, way, far + ARRIVAL_CLEAR_M, hit);
    if (hit.hit) at.copy(from).addScaledVector(way, Math.max(0, hit.distance - ARRIVAL_CLEAR_M)).setY(at.y - 3);
    if (!this.groundBelow(at, 400)) at.copy(portal);
  }

  private fixedUpdate(dt: number): void {
    if (this.skipAllScenes && this.cutscenePlayer.isPlaying()) {
      this.cutscenePlayer.skip(); // dev cheat
    }
    this.elapsedSec += dt;
    this.stepSmoother.track(this.worldManager.getSpawnedEntities());
    this.stepSmoother.beginStep();
    this.pieceSmoother.track(this.effects.flying());
    this.pieceSmoother.beginStep();
    {
      // Level machinery runs during scenes too (the temple floor opens while the book scene plays).
      const onFoot = this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot' && !this.combatSystem.isDead();
      if (onFoot) {
        this.onFootMode.getFeetPosition(this._playerPos);
      }
      this.liveScenes.fixedUpdate(dt);
      for (const p of this.livePeople.values()) p.player.update((p.t += dt), dt);
      for (const who of this.sceneNpcs.children) (who.userData.mixer as THREE.AnimationMixer | undefined)?.update(dt);
      this.levelLogic.fixedUpdate(dt, onFoot ? this._playerPos : null, onFoot && this.onFootMode.isGrounded(),
        onFoot ? this.onFootMode.getMoveInput(this._pushDir) : null, onFoot ? this.onFootMode.getWantedSpeed() : 0);
      this.onFootMode.pushing = onFoot && this.levelLogic.pushing;
      this.ambient.fixedUpdate(dt, onFoot ? this._playerPos : null, this.rendererManager.camera.position);
      this.effects.fixedUpdate(dt, onFoot ? this._playerPos : null, this.rendererManager.camera.position);
    }
    this.worldManager.update(this.elapsedSec);
    this.rendererManager.updateTorches(this.elapsedSec);

    if (this.controlModes.isEnabled()) {
      this.controlModes.fixedUpdate(dt);

      const isOnFoot = this.controlModes.getActiveModeId() === 'on_foot';
      this.enemyManager.setRiding(!isOnFoot && this.flightMode.aloft);
      this.fireballs.fixedUpdate(dt);
      this.throwing.fixedUpdate(dt);
      this.fireballs.forEachFlying((at) => this.enemyManager.missileNear(at));
      this.updateBurning(dt);
      if (!isOnFoot) {
        this.flightMode.getPosition(this._playerPos);
        this.interactableSystem.fixedUpdateVisualsOnly(dt);
        this.interactableSystem.evaluateTriggers(this._playerPos, dt, true);
        this.levelLogic.dragonAt(this._playerPos, AROKH_TOUCH_RADIUS);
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
            !this.powers.isInvisible(),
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
      const found = !this.combatSystem.isDead() && !this.powers.isInvisible();
      this.enemyDragons.fixedUpdate(dt, this.bodyCentre(), found, this.enemyShotBound);
      this.navaros.fixedUpdate(dt, this.bodyCentre(), found);
      this.stepVoices(dt);
      if (isOnFoot) this.flightMode.meetAgain(dt, this._playerPos);
      if (isOnFoot && !this.combatSystem.isDead()) this.flightMode.standGuard(dt, this._playerPos, this.onFootMode.getFacingYaw());
      this.powers.fixedUpdate(dt, isOnFoot);
      this.turrets.fixedUpdate(dt, this._rider.copy(this._playerPos).setY(this._playerPos.y + (isOnFoot ? 0.9 : 0)), found);
    }

    this.input.consumeStepEdges();
  }

  /**
   * Rynn can call Arokh once the story has given him to her: in a level that starts with him in sight, after his
   * awakening scene (Ruined Village), in a level she has finished, or always with the dev cheats.
   */
  private canCallArokh(): boolean {
    return !this.arokhHeld() && (this.cheats !== null || this.arokhAwakened || this.flightMode.isKnown());
  }

  /** A prisoner (Succubus Lair: placed hidden, shown by one scene only): he cannot come. Ruined Village hides him too, until his awakening. */
  private arokhHeld(): boolean {
    return this.flightMode.bound || (this.flightMode.captive && this.activeLevelId !== AROKH_AWAKENING_LEVEL);
  }

  private layersRead: readonly unknown[] = [];
  /** The level's flight ceiling once its Arokh is placed, else null. */
  private flightTop: number | null = null;

  private readonly hitArokhBound = (attacker: EnemyActor): void => this.flightMode.damage(attacker.damage);

  private readonly enemyShotBound = (from: THREE.Vector3, direction: THREE.Vector3, damage: number): void => {
    this.fireballs.launch(from, direction, 32, 4, damage, 'enemy');
  };

  /** The middle of Rynn's body, or of Arokh's with her in the saddle. */
  private bodyCentre(): THREE.Vector3 {
    return this._centre.copy(this._playerPos).setY(this._playerPos.y + (this.flightMode.isActive() ? 0 : 0.9));
  }
  private readonly _centre = new THREE.Vector3();

  private readonly _aim = new THREE.Vector3();
  private readonly _rider = new THREE.Vector3();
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
    this.turrets.forEach((_, p) => consider(p, this._still));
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
  private readonly _foe = new THREE.Vector3();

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
      this.enemyManager.applyDamage(e.id, damage, 'arokh', dir.x * 0.3, dir.z * 0.3);
      if (burn && e.hp > 0 && !this.burning.has(e.id)) this.setAlight(e.id, burn.seconds, burn.damagePerSecond, burn.sound);
    }
    const burnt = new Set<string>();
    for (let d = 2; d <= reach; d += 4) {
      this._flameEnd.copy(from).addScaledVector(dir, d);
      if (burn) this.effects.igniteNear(this._flameEnd, 0.4 + d * 0.075, burn.seconds, burn.damagePerSecond);
      this.enemyDragons.damageAround(this._flameEnd, 0.4 + d * 0.075, damage);
      this.turrets.forEach((id, p, radius) => {
        if (burnt.has(id) || p.distanceTo(this._flameEnd) > radius + 0.4 + d * 0.075) return;
        burnt.add(id);
        this.turrets.hurt(id, damage);
      });
      this.hurtBouldersNear(this._flameEnd, 0.4 + d * 0.075, damage, burnt);
      for (const box of this.interactableSystem.getDestructibles()) {
        if (box.alive && !burnt.has(box.id) && box.position.distanceTo(this._flameEnd) < 0.8 + d * 0.075) {
          burnt.add(box.id);
          this.interactableSystem.damageDestructible(box.id, damage);
          if (burn && box.alive && !this.burning.has(box.id)) this.setAlight(box.id, burn.seconds, burn.damagePerSecond, burn.sound);
        }
      }
    }
  }
  private readonly _flame = new THREE.Vector3();

  /** One of a creature's own sounds, by its class's field. */
  private ownSound(id: string, field: string): void {
    const e = this.enemyManager.getEnemies().find((x) => x.id === id);
    if (e && e.state !== 'dead') this.enemyPowers.sound(e, field);
  }

  /**
   * Fire asks what it touches (message 0x1087); creatures, Rynn and breakable things burn (0x101164a0, 0x100861d0, 0x1002b0a0), Arokh and the
   * dragons do not answer. `glows`: with flames, and it turns dark (gas only hurts).
   */
  private setAlight(id: string, seconds: number, dps: number, sound?: string | null, glows = true): void {
    const enemy = this.enemyManager.getEnemies().find((x) => x.id === id);
    const thing = enemy || id === 'player' ? null : this.interactableSystem.getDestructibles().find((x) => x.id === id && x.alive && x.root.visible);
    if (!enemy && !thing && id !== 'player') return;
    if (!this.burning.has(id)) {
      this.ownSound(id, 'Being burnt sound');
      if (sound) this.audioManager.playFile(sound, enemy?.position ?? thing?.position ?? null);
    }
    this.burning.set(id, { left: seconds, tick: 1, dps, flame: glows ? 0 : Infinity });
    if (!glows) return;
    this.scorch.burn(id, seconds, seconds, enemy ? enemy.root : thing ? thing.root : () => {
      const all: THREE.Material[] = [];
      this.onFootMode.forEachMaterial((m) => all.push(m));
      return all;
    });
  }

  /** What hurt her carries fire ("Damage Effect"): she burns. */
  private burnRynn(source: string): void {
    const effect = (this.effectClasses[source]?.fields?.['Damage Effect'] as { class?: string } | null | undefined)?.class;
    const fire = effect ? this.effectClasses[effect] : undefined;
    if (fire?.rfl !== FIRE_CLASS || this.combatSystem.isDead() || !this.combatSystem.canBeGrabbed() || this.onFootMode.isSwimming()) return;
    const f = fire.fields ?? {}, sound = f['Burning Sound'] as { sound?: string } | { sound?: string }[] | undefined;
    const file = (Array.isArray(sound) ? sound[0] : sound)?.sound;
    this.setAlight('player', Number(f['Maximum Burning Time'] ?? 3), Number(f['Damage / sec'] ?? 5), file ?? null);
  }

  private readonly scorch = new Scorch();

  private updateBurning(dt: number): void {
    this.scorch.step(dt);
    for (const [id, b] of this.burning) {
      const rynn = id === 'player';
      const e = rynn ? null : this.enemyManager.getEnemies().find((x) => x.id === id);
      const thing = rynn || e ? null : this.interactableSystem.getDestructibles().find((x) => x.id === id);
      // (Water puts her out: ours.)
      const over = rynn ? this.combatSystem.isDead() || this.onFootMode.isSwimming() || this.controlModes.getActiveModeId() !== 'on_foot' : e ? e.state === 'dead' : !thing?.alive;
      if (over || b.left <= 0) {
        this.burning.delete(id);
        this.scorch.out(id);
        continue;
      }
      b.left -= dt;
      b.tick -= dt;
      b.flame -= dt;
      if (b.tick <= 0) {
        b.tick += 1;
        if (rynn) this.combatSystem.hurt(b.dps, 'fire');
        else if (e) this.enemyManager.applyDamage(id, b.dps, 'player', 0, 0);
        else this.interactableSystem.damageDestructible(id, b.dps);
      }
      if (b.flame <= 0) {
        b.flame = 0.12;
        const at = rynn ? this._playerPos : (e ?? thing)!.position;
        const wide = rynn ? 0.3 : (e ?? thing)!.hitRadius, high = rynn ? 1.6 : e ? e.hitHeight : thing!.height;
        this._flame.set(at.x + (Math.random() - 0.5) * wide * 2, at.y + Math.random() * high, at.z + (Math.random() - 0.5) * wide * 2);
        this.fireballs.smallFire(this._flame);
      }
    }
  }

  private readonly boulderIds = new Set<string>();

  /** The breakable boulder at a point, for shots. */
  private boulderAt(point: THREE.Vector3, reach: number): string | null {
    let found: string | null = null;
    this.levelLogic.forEachBreakable((id, center, radius) => {
      if (!found && center.distanceTo(point) <= radius + reach) found = id;
    });
    if (found) this.boulderIds.add(found);
    return found;
  }

  private hurtBouldersNear(point: THREE.Vector3, reach: number, damage: number, done?: Set<string>): void {
    const near: string[] = [];
    this.levelLogic.forEachBreakable((id, center, radius) => {
      if (!done?.has(id) && center.distanceTo(point) <= radius + reach) near.push(id);
    });
    for (const id of near) {
      done?.add(id);
      this.levelLogic.hurtBoulder(id, damage);
    }
  }

  private fireballTouches(point: THREE.Vector3, owner: FireballOwner): boolean {
    if (owner === 'enemy') {
      const reach = this.flightMode.isActive() ? 2.6 : 1.3;
      return this._blast.copy(this._playerPos).setY(this._playerPos.y + (this.flightMode.isActive() ? 0 : 0.9)).distanceTo(point) < reach;
    }
    if (this.enemyDragons.touches(point) || this.turrets.at(point, 0.4) || this.boulderAt(point, 0.4)) {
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
    this.audioManager.playFile('audio/original/fire_ball_explosion.wav', point);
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
    this.turrets.damageAround(point, 1.0, damage);
    this.hurtBouldersNear(point, 1.0, damage);
    const burn = this.fireballs.getBurn();
    if (burn) this.effects.igniteNear(point, blast, burn.seconds, burn.damagePerSecond);
    for (const e of this.enemyManager.getEnemies()) {
      const dx = e.position.x - point.x;
      const dz = e.position.z - point.z;
      if (Math.hypot(dx, e.position.y + e.hitHeight * 0.5 - point.y, dz) < blast + e.hitRadius) {
        this.enemyManager.applyDamage(e.id, damage, 'arokh', dx, dz, false, this.fireballPierces);
        // The retail breath sets what it hits on fire ("Small Fire Effect").
        if (burn && e.state !== 'dead') this.setAlight(e.id, burn.seconds, burn.damagePerSecond, burn.sound);
      }
    }
    for (const d of this.interactableSystem.getDestructibles()) {
      if (d.alive && d.position.distanceTo(point) < blast) {
        this.interactableSystem.damageDestructible(d.id, damage);
        if (burn && d.alive) this.setAlight(d.id, burn.seconds, burn.damagePerSecond, burn.sound);
      }
    }
  }

  /** Creatures turn their necks after what they are after. */
  private turnHeads(frameDt: number): void {
    this._watched.copy(this._playerPos).y += 1.45;
    this.heads.turn(frameDt, this.enemyManager.watchers(this._watched));
    this.heads.turn(frameDt, this.enemyDragons.watchers(this._watched), true);
  }

  private readonly heads = new HeadTurn();
  private readonly _watched = new THREE.Vector3();

  private render(alpha: number, frameDt: number): void {
    if (!this.loop.isPaused()) {
      this.stepSmoother.apply(alpha);
      this.pieceSmoother.apply(alpha);
      this.flightMode.updateAlways(frameDt);
      this.screenFader.update(frameDt);
      this.flashFader.update(frameDt);
      if (this.mapPicture && this.mapPictureLeft > 0) {
        this.mapPictureLeft -= frameDt;
        this.mapPicture.style.visibility = this.mapPictureLeft > 0 && this.mapPictureLeft % 1 > 0.5 ? 'visible' : 'hidden';
      }
      this.heads.restore();
      this.animationSystem.update(frameDt);
      if (!this.cutscenePlayer.isPlaying()) this.turnHeads(frameDt);
      this.onFootMode.keepOnFloor(this.combatSystem.rising, frameDt);
      this.gore.apply();
      this.soulReturn.update(frameDt);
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
      if (this.combatSystem.rising && this.controlModes.getActiveModeId() === 'on_foot') {
        this.onFootMode.updateCamera(this.rendererManager.camera, 1, frameDt); // she cannot move yet, but the camera is with her
      }
    }

    const cam = this.rendererManager.camera;
    this.audioManager.listen(cam.position, this._listenerRight.setFromMatrixColumn(cam.matrixWorld, 0));
    // Zones test Rynn's body centre (feet + half her 1.65 m capsule), the listener is the camera.
    this._zonePos.copy(this._playerPos).y += 0.825;
    this.placeLight.update(frameDt, this.cutscenePlayer.isPlaying() || !this.levelPlaced ? cam.position : this._playerPos);
    // Sound never stops the frame: a bad position (NaN) or a browser audio error only skips this update.
    if (Number.isFinite(cam.position.x + cam.position.y + cam.position.z + this._zonePos.x + this._zonePos.y + this._zonePos.z)) {
      try {
        if (this.levelShown) this.atmosphere.update(frameDt, cam.position, this._zonePos);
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
      this.stopUnderwaterLoop = loop ? this.audioManager.playLoop(loop) : () => undefined;
    } else if (!under && this.stopUnderwaterLoop) {
      this.stopUnderwaterLoop();
      this.stopUnderwaterLoop = null;
    }
    if (!this.loop.isPaused()) this.quickening.update(frameDt);
    this.effects.render(cam.position, this.loop.isPaused() ? 1 : alpha);
    this.sky.update(cam.position, cam.far, this.rendererManager.isUnderwaterEffect());
    this._shakeFrom.copy(cam.position);
    const shake = Math.max(this.cameraShake, this.enemyShake);
    this.enemyShake = this.enemyShake > 0.003 ? this.enemyShake * Math.pow(0.88, frameDt * 60) : 0; // the same at every frame rate
    if (shake > 0 && !this.loop.isPaused()) {
      cam.position.x += (Math.random() * 2 - 1) * shake;
      cam.position.y += (Math.random() * 2 - 1) * shake;
      cam.position.z += (Math.random() * 2 - 1) * shake;
    }
    this.rendererManager.render();
    if (!this.loop.isPaused()) this.heads.restore();
    cam.position.copy(this._shakeFrom);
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
      breaths: this.flightMode.breathCount() > 1,
      hasBow: this.inventory.hasBow(),
      bowHeld: this.inventory.isBow(this.inventory.getEquippedWeapon().id),
      arrows: this.inventory.getSelected(true) !== null,
      crystals: this.inventory.getSelected(false) !== null,
      bladePower: this.powers.hasBladePower(),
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

  /** The original's sign that the map has something new: its parchment picture (0x17) blinks for 5.5 s, half a second each. */
  private async blinkMapPicture(): Promise<void> {
    if (!this.mapPicture) {
      // Fetched, not linked: a packed release has its pictures only inside its data, and the sign never showed there.
      const url = await this.assetProvider.resolveUrl('menu/misc/0017.png');
      const answer = url ? await fetch(url).catch(() => null) : null;
      if (!answer?.ok || this.mapPicture) return;
      const blob = await answer.blob();
      const img = document.createElement('img');
      img.alt = '';
      img.className = 'hud-map-sign';
      Object.assign(img.style, { position: 'absolute', left: 'var(--map-sign-left, 200px)', top: '14px', width: '64px', height: '64px', pointerEvents: 'none', visibility: 'hidden' } satisfies Partial<CSSStyleDeclaration>);
      img.src = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/png' }));
      this.hudRoot.appendChild(img);
      this.mapPicture = img;
    }
    this.mapPictureLeft = 5.5;
  }

  /** The map as it is now: the level's picture with the quests Rynn has heard of, open or done. */
  private refreshMap(): void {
    this.map.setObjectives(this.questTracker.getObjectives());
    this.map.setQuestPictures(this.levelLogic.mapPictures().map((p) => ({
      sheet: `menu/maps/${p.bitmap.toString(16)}.png`, source: p.source, size: p.size, at: p.at })));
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

    const code = standardCode(e); // the player's own keys
    if (!code) return;
    if (this.cutscenePlayer.isPlaying() && (code === 'Escape' || code === 'Space')) {
      e.preventDefault();
      this.cutscenePlayer.skip();
      this.music.hurry(0.6); // the music is where the scene's end would have left it
      return;
    }

    if (this.map.isOpen() && code === 'Escape') {
      e.preventDefault();
      this.map.close();
      return;
    }

    if (this.keyLegend.isOpen() && code === 'Escape') {
      this.keyLegend.hide();
      return;
    }

    if (this.cheats && this.cheats.handleKey(code)) {
      e.preventDefault();
      return;
    }

    switch (code) {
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
      case 'Digit2':
      case 'Digit3':
      case 'Digit4':
        if (this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot' && !this.combatSystem.isDead() && !this.menu.isOpen()) {
          if (code === 'Digit4') this.inventory.cycleFrom(3);
          else this.inventory.equipPlace(Number(code.slice(5)) - 1);
        }
        break;
      case 'Minus':
      case 'Equal': {
        const by = code === 'Equal' ? 10 : -10;
        const level = (v: number): number => Math.max(0, Math.min(100, v + by));
        changeSettings({ sound: level(getSettings().sound), music: level(getSettings().music) });
        this.hud.showToast(`Volume: sound ${getSettings().sound}, music ${getSettings().music}`, 1.2);
        break;
      }
      case 'KeyM':
        if (this.cutscenePlayer.isPlaying() || this.menu.isOpen()) break;
        this.refreshMap();
        this.map.toggle();
        break;
      case 'KeyN':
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
      case 'KeyB':
      case 'KeyX':
      case 'KeyF':
      case 'KeyG':
        if (this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot' && !this.combatSystem.isDead() && !this.menu.isOpen()) {
          if (code === 'KeyF') this.powers.useSelected();
          else if (code === 'KeyG') this.powers.useBladePower();
          else this.powers.selectNext(code === 'KeyB');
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
      case 'KeyI':
        // The inventory's look is not decided yet (OWNER_TODOS.md): for now she only reaches into her pocket.
        if (this.controlModes.isEnabled() && this.controlModes.getActiveModeId() === 'on_foot' && !this.combatSystem.isDead() && !this.menu.isOpen()) {
          this.onFootMode.openPocket(() => this.onFootMode.closePocket()); // no window yet: closed at once
        }
        break;
      case 'KeyR':
        if (this.combatSystem.isDead() && !this.soulReturn.isRunning()) {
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
