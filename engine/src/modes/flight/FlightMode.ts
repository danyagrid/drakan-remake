import { atRest } from '../../render/AnimationSystem';
import * as THREE from 'three';
import { applySkin } from '../../render/Skins';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../../assets/IAssetProvider';
import type { AudioManager } from '../../audio/AudioManager';
import type { InputManager, MouseDelta } from '../../core/InputManager';
import type { FlightBalance, ModeDebugInfo, ModeTransferState, RaycastHit, VerifiedNumber } from '../../core/types';
import type { RendererManager } from '../../render/RendererManager';
import type { CapsuleResolution, CollisionWorld } from '../../world/CollisionWorld';
import type { SpawnedEntity } from '../../world/WorldManager';
import type { IControlMode } from '../ControlModeManager';
import { createFlightHud, type FlightHudHandle } from '../../ui/FlightHud';
import '../../ui/dragon.css';
import { ClipPlayer } from './ClipPlayer';

const HER_CALL = 'Dragon Call Sound';
/** Her calls last 0.8 to 1.6 s; when the original's answer comes is not traced (estimate). */
const ANSWER_AFTER = 1.5;
const APART_FROM = 31.25, TOGETHER_UNDER = 7.8125, APART_SECONDS = 180;

type State = 'waiting' | 'called' | 'mounting' | 'ground' | 'air' | 'landing' | 'dismounting' | 'falling' | 'led';

export interface FlightHooks {
  toast(text: string): void;
  rider(): { body: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null;
  shoot(from: THREE.Vector3, direction: THREE.Vector3, speed: number, life: number, damage: number): void;
  /** The enemy closest to the line of sight, as the point a shot must aim at to meet it. */
  aimHelp(origin: THREE.Vector3, sight: THREE.Vector3, from: THREE.Vector3, speed: number): THREE.Vector3 | null;
  dismounted(): void;
  crashed(): void;
  /** The water surface under (x, z), or -Infinity: Arokh stays above it. */
  waterSurfaceAt(x: number, z: number, belowY: number): number;
  /** One step of the flame breath from his jaw along `direction` (unit): draws the stream and burns what it reaches. */
  /** One shot of another power (a weapon class of the game) from his jaw. */
  breath(cls: string, from: THREE.Vector3, direction: THREE.Vector3): void;
  flame(from: THREE.Vector3, direction: THREE.Vector3, dt: number, breath: FlameBreath): void;
}

/**
 * The original's "Flame Breath Stream" (classes.json flame_breath_stream and its link): a stream that flies at
 * topSpeed and reaches `length`, a link every `linkEvery` seconds that does `linkDamage`. Defaults are the retail values
 * in metres (1 lu = 4 m); energyPerSecond reads the stream's "Energy Cost" per second (an estimate, see pipeline/PLANS_AND_FIXES_*.md).
 */
export interface FlameBreath {
  speed: number;
  length: number;
  linkEvery: number;
  linkDamage: number;
  energyPerSecond: number;
  startSound: string | null;
  loopSound: string | null;
}

const RETAIL_FLAME: FlameBreath = {
  speed: 7 * 4,
  length: 5 * 4,
  linkEvery: 0.05,
  linkDamage: 1,
  energyPerSecond: 25,
  startSound: 'audio/original/flameon_1.wav',
  loopSound: 'audio/original/magflameloop_1.wav',
};
/** The loop sound is 1.72 s long; replayed a little before its end while he breathes fire. */
const FLAME_LOOP_EVERY = 1.6;

/** Arokh in a saved game: where he is, whether the story has shown him, and whether Rynn rides him. */
export interface ArokhSave {
  position: [number, number, number];
  yaw: number;
  known: boolean;
  hp: number;
  energy: number;
  riding: 'ground' | 'air' | null;
  /** Power-ups he has taken, in order, and the one chosen (older saves have neither). */
  powers?: string[];
  power?: number;
  /** In a no-fly zone. */
  noFly?: boolean;
}

/** 2048 world units, one length unit (0x10055fc0). */
const NO_FLY_LANDS_BELOW = 4;
const RADIUS = 1.4;
const HEIGHT = 3.0;
const BODY_Y = 1.13; // Arokh's own origin above his feet
const MOUSE = 0.0022;
const MAX_PITCH = 1.15;
const MOUNT_RANGE = 7;
const MOUNT_SPEED = 1.6; // the original clips are played a little faster
const WATER_CLEARANCE = 1.2; // his feet stay this far above water; he cannot fly into it or under it
/** Fireballs leave his jaws inside this cone around where his head points, never sideways or backwards. */
const FIRE_CONE = THREE.MathUtils.degToRad(32);
/**
 * Calling Arokh (T). Owner's retest (22 Dec 2026): "arokh teleporting to you every time": he always started 70 m
 * ahead and 30 m up, wherever he stood. Now, if he is in the world within CALL_FROM_MAX of the landing place, he takes
 * off from where he is and flies there at his cruise speed (the class's "Max Fly Speed" 4.5 lu/s = 18 m/s, verified);
 * from further away, or the first time, he comes in from the sky (CALL_SKY_* ahead or from his own direction).
 * The original class also has "Follow Human Distance" 10 lu (40 m); its use is not known (not traced in the binary).
 */
const CALL_FROM_MAX = 150; // m (inferred)
const CALL_SKY_DIST = 70; // m out and
const CALL_SKY_UP = 30; // m up when he comes from the sky (as before)
const CALL_MIN_TIME = 2; // s: a short hop still takes off and lands (inferred)
// Where Rynn's mount clip starts, relative to Arokh: at his left shoulder, facing his tail. The clip ends in the saddle.
const MOUNT_START = new THREE.Vector3(-0.54, BODY_Y - 0.07, -1.1);

const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
const angle = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** What he can do from the start (field "Default Weapon"); the flame breath belongs to the fire crystals. */
const FIRE = { taken: '', name: 'Fire', main: 'fire_ball', alt: 'flame_breath_stream' };
const FIREBALL_CLASS = 0x30;

/** The scenes' names of his clips, and ours. */
const LED_CLIPS: Record<string, string> = { fly2hover: 'fly_to_hover', ready: 'idle' };

/** Arokh: waiting, coming when called, mounting, walking, flying, breathing fire, landing. */
export class FlightMode implements IControlMode {
  public readonly id = 'flight' as const;

  private root: THREE.Group | null = null;
  private readonly rotor = new THREE.Group(); // turns around the body instead of the feet
  private anim: ClipPlayer | null = null;
  private saddle: THREE.Object3D | null = null;
  private jaw: THREE.Object3D | null = null;
  private riderOffsetY = 0;
  private readonly riderGroup = new THREE.Group();
  private riderAnim: ClipPlayer | null = null;

  private state: State = 'waiting';
  private timer = 0;
  private known = false; // false while the story still hides him
  private initialMode = 0; // Dragon field Initial Mode (2: starts with Rynn riding)
  private resume: 'ground' | 'air' | null = null; // a loaded game puts Rynn straight into the saddle
  private active = false;
  private readonly prev = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly callTarget = new THREE.Vector3();
  private readonly callFrom = new THREE.Vector3();
  private callTime = 5;
  private callArc = 0;
  private landYaw = 0;
  private yaw = 0;
  private prevYaw = 0;
  private pitch = 0;
  private roll = 0;
  private yawRate = 0;
  private throttle = 0;
  private strafe = 0;
  private climb = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private hp = 200;
  private energy = 100;
  private fireTimer = 0;
  private flaming = false;
  private flameSoundTimer = 0;
  private flameCfg: FlameBreath = { ...RETAIL_FLAME };
  private flapTimer = 0;
  private camDist = 8.4;
  private zoom = 1;
  private camBlend = 0;
  private readonly bounds = new THREE.Box3();
  private sounds: Record<string, string[]> = {};
  private readonly hud: FlightHudHandle;

  private readonly _mouse: MouseDelta = { x: 0, y: 0 };
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _a = new THREE.Vector3();
  private readonly _b = new THREE.Vector3();
  private readonly _m = new THREE.Matrix4();
  private readonly _q = new THREE.Quaternion();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly _solve: CapsuleResolution = {
    grounded: false,
    hitWall: false,
    hitCeiling: false,
    groundNormal: new THREE.Vector3(0, 1, 0),
  };

  constructor(
    private balance: FlightBalance,
    private readonly input: InputManager,
    private readonly collision: CollisionWorld,
    private readonly renderer: RendererManager,
    private readonly audio: AudioManager,
    private readonly hooks: FlightHooks,
    hudRoot: HTMLElement,
  ) {
    this.hud = createFlightHud(hudRoot);
    this.rotor.rotation.order = 'YXZ';
  }

  setBalance(balance: FlightBalance): void {
    this.balance = balance;
  }

  private stat(name: string, fallback: number): number {
    return (this.balance as unknown as Record<string, VerifiedNumber | undefined>)[name]?.value ?? fallback;
  }

  // -- level ----------------------------------------------------------------

  /** Arokh's look (render/Skins.ts). */
  setSkin(skin: string): void {
    this.skin = skin;
    if (this.root) {
      applySkin(this.root, 'arokh', skin);
    }
  }

  private skin = 'original';

  async attachLevel(entities: readonly SpawnedEntity[], box: THREE.Box3, assets: IAssetProvider): Promise<void> {
    this.detach();
    this.bounds.copy(box);
    const found = entities.find((e) => e.def.type === 'mount_arokh');
    if (!found || found.clips.length === 0) {
      return;
    }
    const { def, root, bodyPivot, clips } = found;
    this.root = root;
    applySkin(root, 'arokh', this.skin);
    this.pos.copy(root.position);
    this.prev.copy(this.pos);
    this._fwd.set(0, 0, -1).applyEuler(root.rotation);
    this.yaw = this.prevYaw = Math.atan2(-this._fwd.x, -this._fwd.z);
    root.rotation.set(0, this.yaw, 0);
    this.rotor.clear();
    this.rotor.position.set(0, BODY_Y, 0);
    this.rotor.rotation.set(0, 0, 0);
    bodyPivot.position.set(0, -BODY_Y, 0);
    this.rotor.add(bodyPivot);
    root.add(this.rotor);
    root.traverse((o) => {
      o.frustumCulled = false;
    });
    this.anim = new ClipPlayer(bodyPivot, clips);
    this.anim.play('idle', 0);
    this.saddle = bodyPivot.getObjectByName(String(def.params.saddleNode)) ?? null;
    this.jaw = bodyPivot.getObjectByName(String(def.params.jawNode)) ?? null;
    this.riderOffsetY = Number(def.params.riderOffsetY) || 0;
    this.initialMode = Number(def.params.initialMode) || 0;
    this.known = def.params.hidden !== true;
    this.noFly = false;
    root.visible = this.known;
    this.hp = this.stat('maxHp', 200);
    this.energy = this.stat('energyMax', 100);
    this.apart = 0;
    this.state = 'waiting';
    if (Object.keys(this.sounds).length === 0) {
      await this.loadSounds(assets);
    }
  }

  private async loadSounds(assets: IAssetProvider): Promise<void> {
    const doc = await assets.loadJson<{ classes: Record<string, { fields: Record<string, unknown> }> }>('classes.json');
    this.flameCfg = readFlameBreath(doc?.classes);
    this.classes = doc?.classes ?? this.classes;
    for (const [key, value] of [...Object.entries(doc?.classes.dragon?.fields ?? {}), [HER_CALL, doc?.classes.rynn?.fields[HER_CALL]] as const]) {
      const list = (Array.isArray(value) ? value : [value]) as Array<{ sound?: string } | null>;
      const files = list.map((v) => v?.sound).filter((v): v is string => typeof v === 'string');
      if (files.length > 0) {
        this.sounds[key] = files;
      }
    }
  }

  detach(): void {
    this.riderGroup.removeFromParent();
    this.anim?.dispose();
    this.anim = null;
    this.root = null;
    this.active = false;
    this.hud.setVisible(false);
  }

  /** The level's Arokh starts with Rynn in the saddle (original: Dragon field Initial Mode 2, e.g. Wartok Canyons,
   *  confirmed by the original playthrough): the next enter() seats her at once, on the ground. */
  startsInSaddle(): boolean {
    return this.initialMode === 2;
  }

  startInSaddle(): void {
    this.resume = 'ground';
  }

  hasArokh(): boolean {
    return this.root !== null;
  }

  /** True once the story has shown him (or the level starts with him), so Rynn can call him. */
  /** The story has shown him (game-wide: after Ruined Village's awakening he is with Rynn in every level). */
  reveal(): void {
    this.known = true;
    if (this.root) this.root.visible = true;
  }

  isKnown(): boolean {
    return this.root !== null && this.known;
  }

  getSaveState(): ArokhSave | null {
    if (!this.root) {
      return null;
    }
    const riding = this.active ? (this.state === 'ground' || this.state === 'mounting' ? 'ground' : 'air') : null;
    return { position: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw, known: this.known, hp: this.hp, energy: this.energy, riding,
      powers: this.powers.slice(1).map((p) => p.taken), power: this.power, noFly: this.noFly };
  }

  /** After attachLevel: put him where the save had him. With `riding`, the next enter() seats Rynn at once. */
  applySaveState(save: ArokhSave): void {
    if (!this.root || !save.position.every(Number.isFinite)) {
      return;
    }
    this.pos.set(save.position[0], save.position[1], save.position[2]);
    this.prev.copy(this.pos);
    this.yaw = this.prevYaw = Number.isFinite(save.yaw) ? save.yaw : this.yaw;
    this.known = save.known === true || this.known;
    this.root.visible = this.known;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    this.fallen = false;
    this.hp = Number.isFinite(save.hp) && save.hp > 0 ? save.hp : this.hp;
    this.energy = Number.isFinite(save.energy) ? save.energy : this.energy;
    this.noFly = save.noFly === true;
    if (Array.isArray(save.powers)) {
      this.forgetPowers();
      for (const p of save.powers) this.learn(p);
      this.power = Math.max(0, Math.min(this.powers.length - 1, save.power ?? 0));
    }
    this.state = 'waiting';
    this.resume = save.riding === 'ground' || save.riding === 'air' ? save.riding : null;
  }

  isActive(): boolean {
    return this.active;
  }

  getPosition(out: THREE.Vector3): void {
    out.copy(this.pos);
    out.y += BODY_Y;
  }

  private say(field: string, chance = 1): void {
    const list = this.sounds[field];
    if (list && Math.random() < chance) {
      this.audio.playFile(list[Math.floor(Math.random() * list.length)], this.pos);
    }
  }

  /** Rynn calls or whistles (her field "Dragon Call Sound"); he answers once she has finished. */
  private herCall(): void {
    const list = this.sounds[HER_CALL];
    if (list) this.audio.playFile(list[Math.floor(Math.random() * list.length)]);
  }

  /** What Rynn says when they meet again, and how likely each of the two speaks (%, "Separated Sound Chance"). */
  greetings: { rynn: string[]; rynnPct: number; arokhPct: number } = { rynn: [], rynnPct: 0, arokhPct: 0 };
  private apart = 0;

  /**
   * After a long time apart one of them greets the other (0x1006be70): the time further than 31.25 m from each other counts, and when she comes closer
   * than 7.8 m after three minutes of it, both roll; if both would speak, a coin decides.
   */
  meetAgain(dt: number, her: THREE.Vector3): void {
    if (!this.root || !this.known || !this.root.visible || this.active) return;
    const away = her.distanceTo(this.pos);
    if (away > APART_FROM) this.apart += dt;
    if (away >= TOGETHER_UNDER || this.apart === 0) return;
    const long = this.apart >= APART_SECONDS;
    this.apart = 0;
    if (!long) return;
    const roll = 1 + Math.floor(Math.random() * 100), him = roll <= this.greetings.arokhPct, she = roll <= this.greetings.rynnPct;
    if (she && (!him || Math.random() < 0.5)) {
      const list = this.greetings.rynn;
      if (list.length) this.audio.playFile(list[Math.floor(Math.random() * list.length)]);
    } else if (him) this.say('Separated Sounds');
  }

  /** What he still has to answer; counted in game time, so nothing sounds during a pause. */
  private pendingAnswer: { field: string; wait: number; at: THREE.Object3D } | null = null;

  private answer(field: string): void {
    if (this.sounds[HER_CALL] && this.root) this.pendingAnswer = { field, wait: ANSWER_AFTER, at: this.root };
    else this.say(field);
  }

  private stepAnswer(dt: number): void {
    const p = this.pendingAnswer;
    if (!p || (p.wait -= dt) > 0) return;
    this.pendingAnswer = null;
    if (p.at === this.root) this.say(p.field); // not after a level change
  }

  // -- while Rynn walks: prompt, mount, call --------------------------------

  canMount(playerPos: THREE.Vector3): boolean {
    return this.root !== null && this.known && this.state === 'waiting' && playerPos.distanceTo(this.pos) < MOUNT_RANGE;
  }

  /** Let Arokh fly in and land near Rynn. Needs open sky above her. */
  call(playerPos: THREE.Vector3, playerYaw: number): void {
    if (!this.root || this.active || this.state === 'called') {
      return;
    }
    this.herCall();
    if (this.known && playerPos.distanceTo(this.pos) < MOUNT_RANGE + 3) {
      this.answer("I'm Close Enough Sounds");
      return;
    }
    const place = this.landingPlace(playerPos, playerYaw);
    if (!place) {
      this.answer("Can't Land Sounds");
      this.hooks.toast('Arokh cannot land here. Look for open sky.');
      return;
    }
    this.callTarget.copy(place);
    const there = this.known && this.root.visible && this.pos.distanceTo(place) <= CALL_FROM_MAX;
    if (there) {
      // He is in the world: he takes off from where he stands.
      this.callFrom.copy(this.pos);
      this.callArc = Math.min(15, 0.25 * this.pos.distanceTo(place));
    } else {
      // From the sky: from his own direction if he has been here, else ahead of Rynn (where the camera looks).
      this._fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      if (this.known) this._fwd.set(this.pos.x - place.x, 0, this.pos.z - place.z);
      if (this._fwd.lengthSq() < 1e-6) this._fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      this._fwd.normalize();
      this.callFrom.copy(place).addScaledVector(this._fwd, CALL_SKY_DIST);
      this.callFrom.y += CALL_SKY_UP;
      this.callArc = 0;
    }
    this.callTime = Math.max(CALL_MIN_TIME, this.callFrom.distanceTo(place) / this.stat('cruiseSpeed', 18));
    this.landYaw = playerYaw + Math.PI; // he lands facing her
    this.known = true;
    this.root.visible = true;
    this.state = 'called';
    this.timer = 0;
    this.yaw = this.prevYaw = Math.atan2(-(place.x - this.callFrom.x), -(place.z - this.callFrom.z));
    this.answer('Call Response Sounds');
    this.hooks.toast('Arokh is coming');
  }

  private landingPlace(p: THREE.Vector3, yaw: number): THREE.Vector3 | null {
    for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4, Math.PI]) {
      const x = p.x - Math.sin(yaw + turn) * 6;
      const z = p.z - Math.cos(yaw + turn) * 6;
      this.collision.raycast(this._a.set(x, p.y + 2.5, z), this._b.set(0, -1, 0), 7, this._hit);
      if (!this._hit.hit || this._hit.normal.y < 0.8) {
        continue;
      }
      const ground = this._hit.point.clone();
      this.collision.raycast(this._a.set(x, ground.y + 1.5, z), this._b.set(0, 1, 0), 28, this._hit);
      if (!this._hit.hit) {
        return ground;
      }
    }
    return null;
  }

  /**
   * A scene without a camera leads him (Grotto 58: he flies through the opened gate and lands beside Rynn). `position` is the scene's
   * key (his object's middle, `above` over his feet); null: he stands where he is. False: Rynn rides him, he is hers.
   */
  lead(position: THREE.Vector3 | null, yaw: number, clip: string, above: number): boolean {
    if (!this.root || this.active || this.state === 'mounting') return false;
    if (!position) {
      this.moveTo([this.pos.x, this.pos.y, this.pos.z], yaw);
      this.state = 'waiting';
      return true;
    }
    this.known = true;
    this.root.visible = true;
    this.state = 'led';
    this.pos.copy(position);
    this.pos.y -= above;
    this.yaw = this.prevYaw = yaw;
    const own = LED_CLIPS[clip] ?? clip;
    this.anim?.play(own, 0.4, own === 'landing' || own === 'fly_to_hover');
    return true;
  }

  /** Runs in every mode: Arokh's animation and his arrival. */
  updateAlways(dt: number): void {
    this.stepAnswer(dt);
    if (!this.root || !this.anim) {
      return;
    }
    if (!this.active) {
      if (this.state === 'called') {
        this.timer += dt;
        const u = Math.min(1, this.timer / this.callTime);
        const k = u * u * (3 - 2 * u); // eases out of the start and into the landing
        // Straight from where he started to the landing place, over an arc when he takes off from the ground.
        this.pos.lerpVectors(this.callFrom, this.callTarget, k);
        this.pos.y += this.callArc * 4 * k * (1 - k);
        // He faces where he flies, and turns to face Rynn over the last fifth.
        if (u > 0.8) this.yaw += angle(this.yaw, this.landYaw) * Math.min(1, dt * 4);
        this.pos.y = Math.max(this.pos.y, this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y) + WATER_CLEARANCE);
        this.anim.play(u < 0.6 ? 'soar' : 'hover', 0.4);
        this.flap(dt);
        if (u >= 1) {
          this.state = 'waiting';
          this.anim.play('idle', 0.5);
        }
      }
      this.root.position.copy(this.pos);
      this.root.rotation.set(0, this.yaw, 0);
      this.rotor.rotation.set(0, 0, 0);
    }
    if (this.root.visible) {
      this.anim.update(dt);
      this.riderAnim?.update(dt);
    }
  }

  private flap(dt: number): void {
    this.flapTimer -= dt;
    if (this.flapTimer <= 0) {
      this.flapTimer = this.anim?.current === 'hover' ? 0.75 : 1;
      this.say('Wing Flap Sounds');
    }
  }

  // -- riding ---------------------------------------------------------------

  enter(): void {
    if (!this.root || !this.anim) {
      return;
    }
    this.active = true;
    this.state = 'mounting';
    this.timer = 0;
    this.throttle = this.strafe = this.climb = this.yawRate = this.pitch = this.roll = 0;
    this.velocity.set(0, 0, 0);
    this.aimYaw = this.yaw;
    this.aimPitch = 0.05;
    this.camBlend = 0;
    this.hud.setVisible(true);

    const rider = this.hooks.rider();
    this.riderGroup.clear();
    this.riderAnim = null;
    if (rider) {
      const body = SkeletonUtils.clone(rider.body);
      atRest(body);
      body.position.set(0, this.riderOffsetY, 0);
      body.traverse((o) => {
        o.frustumCulled = false;
      });
      this.riderGroup.add(body);
      this.riderAnim = new ClipPlayer(body, rider.clips);
    }
    this.riderGroup.position.copy(MOUNT_START);
    this.riderGroup.rotation.set(0, Math.PI, 0);
    this.root.add(this.riderGroup);
    if (this.resume) {
      // A loaded game: in the saddle at once, on the ground or in the air as saved.
      this.state = this.resume;
      this.resume = null;
      this.sit();
      this.anim.play(this.state === 'air' ? 'hover' : 'idle', 0);
      return;
    }
    this.riderAnim?.play('mount', 0, true, MOUNT_SPEED);
    this.anim.play('mount', 0.2, true, MOUNT_SPEED);
  }

  private sit(): void {
    this.riderGroup.position.set(0, 0, 0);
    this.riderGroup.rotation.set(0, 0, 0);
    (this.saddle ?? this.root)?.add(this.riderGroup);
    this.riderAnim?.play('ride', 0);
  }

  exit(out?: ModeTransferState): void {
    this.flaming = false;
    if (out && this.root) {
      // Beside his left shoulder, or the right one when a wall is there.
      this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 1.4), this._b.copy(this._right).negate(), 3.2, this._hit);
      out.position.copy(this.pos).addScaledVector(this._right, this._hit.hit ? 2.6 : -2.6);
      this.collision.raycast(this._a.copy(out.position).setY(this.pos.y + 2), this._b.set(0, -1, 0), 6, this._hit);
      if (this._hit.hit) {
        out.position.y = this._hit.point.y + 0.05;
      } else {
        out.position.copy(this.pos);
      }
      out.yaw = this.yaw;
    }
    this.riderGroup.removeFromParent();
    this.riderAnim = null;
    this.active = false;
    this.state = 'waiting';
    if (!this.fallen) this.anim?.play('idle', 0.3); // shot down he stays lying as he fell
    this.hud.setVisible(false);
  }

  damage(amount: number): void {
    if (!this.active || this.state === 'falling') {
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.say('Got Hit Sounds');
    if (this.hp <= 0) {
      this.state = 'falling';
      this.timer = 0;
      if (!this.anim?.play('fall_start', 0.2, true)) this.anim?.play('fall_loop', 0.3);
    } else if (this.hp < this.stat('maxHp', 200) * 0.25) {
      this.say('Health Low Sounds', 0.3);
    }
  }

  /** When "Fly-->Hover" began (this.timer). */
  private hoverFrom = 0;

  /**
   * What he can breathe: pairs of a main weapon (left mouse) and an alternative one (right mouse), as dragon.rfl keeps them
   * (0x10056550, message 0x1005): a new pair is added at the end and chosen at once; all share his one store of energy.
   */
  private powers: Array<{ taken: string; name: string; main: string; alt: string }> = [{ ...FIRE }];
  private power = 0;
  private classes: Record<string, { rfl?: number; fields: Record<string, unknown> }> = {};
  private altTimer = 0;
  private altHeld = false;

  private learn(classKey: string): void {
    const f = this.classes[classKey]?.fields ?? {};
    const ref = (v: unknown): string => (v as { class?: string } | undefined)?.class ?? '';
    const main = ref(f.Weapon);
    if (!main) return;
    // Both fire crystals teach what he can do from the start.
    let at = this.powers.findIndex((p) => p.main === main || (p.main === FIRE.main && this.classes[main]?.rfl === FIREBALL_CLASS));
    if (at < 0) {
      const named = Object.values(this.classes).find((c) => ref(c.fields?.Weapon) === main && typeof c.fields.DisplayName === 'string');
      const name = String(f.DisplayName ?? named?.fields.DisplayName ?? (main.includes('magma') ? 'Magma' : 'Fire'));
      at = this.powers.push({ taken: classKey, name, main, alt: ref(f['Alt. Weapon']) }) - 1;
    }
    this.power = at;
  }

  /** In a no-fly zone (detector task 3, flag +0x560 of Arokh): he cannot take off, and lands when he comes near the ground. */
  noFly = false;

  /** The next (or the one before) of his powers. */
  breathCount(): number {
    return this.powers.length;
  }

  private nextPower(step: number): void {
    if (this.powers.length < 2) return;
    this.power = (this.power + step + this.powers.length) % this.powers.length;
    this.fireTimer = Math.max(this.fireTimer, 0.1);
  }

  /** A new game: he knows fire only. */
  forgetPowers(): void {
    this.powers = [{ ...FIRE }];
    this.power = 0;
  }

  /** He flew into a power-up: it may heal him, and he keeps what it teaches him. */
  powerUp(classKey: string, health: number): void {
    if (health > 0) this.hp = Math.min(this.stat('maxHp', 200), this.hp + health);
    this.learn(classKey);
  }

  /** The level's scripts put him somewhere else to wait (cave exits); never while Rynn rides him. */
  moveTo(position: readonly [number, number, number], yaw: number): void {
    if (!this.root || !this.known || this.active) return;
    this.pos.set(position[0], position[1], position[2]);
    this.prev.copy(this.pos);
    this.yaw = this.prevYaw = yaw;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, yaw, 0);
    this.state = 'waiting';
    this.anim?.play('idle', 0.3);
  }

  /** Shot down: he lies where he fell until the game goes on from an earlier point. */
  private fallen = false;

  isFallen(): boolean {
    return this.fallen;
  }

  heal(): void {
    this.hp = this.stat('maxHp', 200);
    if (this.fallen) {
      this.fallen = false;
      this.roll = this.pitch = 0;
      this.anim?.play('idle', 0.3);
    }
  }

  fixedUpdate(dt: number): void {
    if (!this.root || !this.anim) {
      return;
    }
    this.prev.copy(this.pos);
    this.prevYaw = this.yaw;
    this.timer += dt;
    this.energy = Math.min(this.stat('energyMax', 100), this.energy + this.stat('energyRecharge', 10) * dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);

    if (this.state === 'mounting') {
      if (this.timer >= this.anim.duration('mount') / MOUNT_SPEED) {
        this.sit();
        this.state = 'ground';
        this.anim.play('idle', 0.3);
        this.say('Done Mounting Sounds', 0.6);
        this.hooks.toast(this.input.isTouchMode() ? 'Up: take off · Use: dismount' : 'Space: take off · E: dismount');
      }
    } else if (this.state === 'dismounting') {
      if (this.timer >= 0.9) {
        this.say('Done Dismounting Sounds', 0.4);
        this.hooks.dismounted();
        return;
      }
    } else if (this.state === 'falling') {
      if (this.anim.current === 'fall_impact') {
        // On the ground: his impact clip, then the ride is over.
        this.velocity.set(0, 0, 0);
        if (this.timer >= this.anim.duration('fall_impact')) {
          this.fallen = true;
          this.hooks.crashed();
          return;
        }
      } else {
        this.velocity.y -= 12 * dt;
        this.roll += dt;
        this.move(dt, false);
        if (this.anim.current === 'fall_start' && this.timer >= this.anim.duration('fall_start')) this.anim.play('fall_loop', 0.1);
        if (this._solve.grounded || this.timer > 6) {
          if (!this._solve.grounded || !this.anim.play('fall_impact', 0.1, true)) {
            this.fallen = true;
            this.hooks.crashed();
            return;
          }
          this.timer = 0;
          this.roll = this.pitch = 0;
        }
      }
    } else if (this.state === 'ground') {
      this.stepGround(dt);
    } else {
      this.stepAir(dt);
    }

    this.hud.setValues(
      (100 * this.hp) / this.stat('maxHp', 200),
      (100 * this.energy) / this.stat('energyMax', 100),
    );
    this.hud.setPower(this.powers[this.power].name);
  }

  private axis(plus: string, plus2: string, minus: string, minus2: string, touch: number): number {
    const on = (a: string, b: string): number => (this.input.isKeyDown(a) || this.input.isKeyDown(b) ? 1 : 0);
    return THREE.MathUtils.clamp(on(plus, plus2) - on(minus, minus2) + touch, -1, 1);
  }

  private stepGround(dt: number): void {
    const ahead = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', this.input.getTouchMoveY());
    const side = this.axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft', this.input.getTouchMoveX());
    const run = this.input.isKeyDown('ShiftLeft') || this.input.isTouchRunning();
    const walk = this.stat('walkSpeed', 6);
    const top = ahead > 0 && run ? this.stat('runSpeed', 10) : walk;
    this.throttle = approach(this.throttle, ahead * top, this.stat('throttleAccel', 10) * 1.6 * dt);
    this.strafe = approach(this.strafe, side * walk * 0.8, 24 * dt);
    const yawBefore = this.yaw;
    this.turnTo(this.aimYaw, dt, ahead !== 0 || side !== 0 ? 1.6 : 0);
    const turnRate = angle(yawBefore, this.yaw) / Math.max(1e-3, dt);
    const turning = Math.abs(turnRate) > 0.3 ? Math.sign(turnRate) : 0;
    this.pitch *= Math.exp(-6 * dt);
    this.roll *= Math.exp(-8 * dt);
    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fall = this.velocity.y - 20 * dt;
    this.velocity.copy(this._fwd).multiplyScalar(this.throttle).addScaledVector(this._right, this.strafe);
    this.velocity.y = fall;
    this.move(dt, true);

    const clip =
      this.throttle > 7.5 ? 'run'
      : this.throttle > 0.5 ? 'walk'
      : this.throttle < -0.5 ? 'walk_back'
      : this.strafe > 0.5 ? 'strafe_r'
      : this.strafe < -0.5 ? 'strafe_l'
      : turning !== 0 && this.anim?.duration('ground_turn_l') ? (turning > 0 ? 'ground_turn_l' : 'ground_turn_r')
      : 'idle';
    this.anim?.play(clip, 0.25);
    this.breathe(dt);

    if (this.input.wasKeyPressed('Space')) {
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 2), this._up, 9, this._hit);
      if (this.noFly) {
        this.say("Can't Fly Sounds");
      } else if (this._hit.hit) {
        this.say("Can't Fly Sounds");
        this.hooks.toast('Not enough room to take off');
      } else {
        this.state = 'air';
        this.climb = 9;
        this.timer = 0;
        this.say('Take Off Sounds', 0.25);
        this.anim?.play('fly', 0.2);
      }
    } else if (this.input.wasKeyPressed('KeyE')) {
      this.state = 'dismounting';
      this.timer = 0;
      this.throttle = this.strafe = 0;
      this.riderAnim?.play('dismount', 0.1, true, 1.5);
      this.anim?.play('dismount', 0.2, true, 1.5);
    } else if (!this._solve.grounded && this.velocity.y < -9) {
      this.state = 'air'; // walked over an edge: spread the wings
      this.climb = 0;
      this.timer = 0;
    }
  }

  private stepAir(dt: number): void {
    const input = this.input;
    const ahead = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', input.getTouchMoveY());
    const side = this.axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft', input.getTouchMoveX());
    const down = input.isKeyDown('KeyC') || input.isKeyDown('ControlLeft');
    const lift = (input.isKeyDown('Space') ? 1 : 0) - (down ? 1 : 0);
    const boost = input.isKeyDown('ShiftLeft') || input.isTouchRunning();

    // Climbing costs speed, diving adds it.
    const rise = Math.sin(this.pitch);
    const dive = this.stat('diveFactor', 3);
    const cruise = boost ? this.stat('boostSpeed', 27) : this.stat('cruiseSpeed', 18);
    const top = cruise * (rise > 0 ? 1 - (1 - this.stat('climbFactor', 0.5)) * rise : 1 - (dive - 1) * 0.3 * rise);
    const want = ahead >= 0 ? ahead * top : ahead * this.stat('reverseSpeed', 13);
    const gain = Math.abs(want) > Math.abs(this.throttle) ? this.stat('throttleAccel', 10) : this.stat('throttleDecel', 10);
    this.throttle = approach(this.throttle, want, (gain * (boost ? 1.6 : 1) + Math.max(0, -rise) * dive * 4) * dt);
    const sideTop = this.stat('strafeSpeed', 18) * (this.throttle > 6 ? 0.45 : 0.7);
    this.strafe = approach(this.strafe, side * sideTop, this.stat('strafeAccel', 60) * 0.5 * dt);
    this.climb = approach(this.climb, lift * this.stat('hoverClimbSpeed', 16), this.stat('climbAccel', 40) * 0.5 * dt);

    const moving = Math.min(1, Math.abs(this.throttle) / 6);
    this.turnTo(this.aimYaw, dt, 1);
    const wantPitch = this.throttle < 0 ? 0 : -this.aimPitch * moving;
    this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-this.stat('pitchDamping', 6) * 0.6 * dt));
    const bank = THREE.MathUtils.clamp(this.yawRate * 0.55 * moving - (this.strafe / 18) * 0.5, -0.95, 0.95);
    this.roll += (bank - this.roll) * (1 - Math.exp(-this.stat('rollDamping', 8) * 0.5 * dt));

    const cp = Math.cos(this.pitch);
    this._fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.velocity.copy(this._fwd).multiplyScalar(this.throttle).addScaledVector(this._right, this.strafe);
    this.velocity.y += this.climb;
    const before = this.velocity.length();
    this.move(dt, false);
    const after = this.velocity.length();

    // Scraping along a rock is fine; losing most of the speed against one is a crash.
    if (this._solve.hitWall && before > 11 && after < before * 0.6 && this.timer > 0) {
      this.throttle *= 0.25;
      this.say('Crash Sounds');
      this.anim?.play('crash', 0.1, true);
      this.timer = -0.6; // let the crash clip play
    }

    const wantsDown = down || this.state === 'landing' || Math.abs(this.throttle) < 4;
    if (this._solve.grounded && this._solve.groundNormal.y > 0.75 && wantsDown && lift <= 0) {
      this.state = 'ground';
      this.climb = 0;
      this.velocity.y = 0;
      this.throttle = Math.min(this.throttle, this.stat('runSpeed', 10));
      this.anim?.play('idle', 0.5);
      return;
    }
    if (input.wasKeyPressed('KeyE')) {
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 0.5), this._b.set(0, -1, 0), 22, this._hit);
      if (this._hit.hit && this._hit.normal.y > 0.75) {
        this.state = 'landing';
      } else {
        this.say("Can't Land Sounds");
        this.hooks.toast('Fly lower over flat ground to land');
      }
    }
    if (this.noFly && this.state === 'air' && lift <= 0) {
      this.collision.raycast(this._a.copy(this.pos).setY(this.pos.y + 0.5), this._b.set(0, -1, 0), NO_FLY_LANDS_BELOW + 0.5, this._hit);
      if (this._hit.hit && this._hit.normal.y > 0.75) this.state = 'landing';
    }
    if (this.state === 'landing') {
      if (!this.noFly && (ahead !== 0 || lift > 0)) {
        this.state = 'air';
      } else {
        this.climb = approach(this.climb, -7, 40 * dt);
      }
    }

    if (this.timer >= 0) {
      // The original's choice (0x10051370): slowing down, "Fly-->Hover" plays to its end, then he hovers; sideways and
      // up have clips of their own; he soars only diving, nose under the soar angle; between the two speeds he goes on
      // with what he does.
      const now = this.anim?.current ?? '';
      const soars = Math.sin(this.pitch) < -(now === 'soar' ? 0.1 : this.stat('soarAngle', 0.3));
      const slowing = this.anim ? this.anim.duration('fly_to_hover') : 0;
      let clip: string;
      if (now === 'fly_to_hover' && this.timer - this.hoverFrom < slowing) clip = now;
      else if (now === 'fly_to_hover') clip = 'hover';
      else if (side < 0) clip = 'air_strafe_l';
      else if (side > 0) clip = 'air_strafe_r';
      else if (lift > 0 && this.anim?.duration('air_strafe_up')) clip = 'air_strafe_up';
      else if (this.throttle > this.stat('flyAnimSpeed', 6)) clip = soars && ahead > 0 ? 'soar' : 'fly';
      else if (this.throttle < -0.1) clip = 'hover_back';
      else if (this.throttle < this.stat('hoverAnimSpeed', 2)) clip = now === 'hover' || slowing <= 0 ? 'hover' : 'fly_to_hover';
      else clip = now === 'fly' || now === 'soar' || now === 'hover' ? now : 'fly';
      if (clip === 'fly_to_hover' && now !== clip) this.hoverFrom = this.timer;
      this.anim?.play(clip, clip === 'fly_to_hover' || now === 'fly_to_hover' ? 0.15 : 0.35, clip === 'fly_to_hover', clip === 'fly' && (boost || this.pitch > 0.3) ? 1.35 : 1);
      if (clip !== 'soar') {
        this.flap(dt);
      }
    }
    this.breathe(dt);
  }

  private turnTo(target: number, dt: number, rate: number): void {
    const limit = THREE.MathUtils.degToRad(this.stat('turnRateDeg', 75)) * 1.25 * rate;
    const want = THREE.MathUtils.clamp(angle(this.yaw, target) * 3.5, -limit, limit);
    this.yawRate += (want - this.yawRate) * (1 - Math.exp(-this.stat('turnDamping', 8) * dt));
    this.yaw += this.yawRate * dt;
  }

  private move(dt: number, walking: boolean): void {
    this.pos.addScaledVector(this.velocity, dt);
    const { min, max } = this.bounds;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, min.x + 3, max.x - 3);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, min.y, max.y + 45);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, min.z + 3, max.z - 3);
    this.collision.resolveCapsule(this.pos, this.velocity, RADIUS, HEIGHT, walking ? 0.9 : 0, walking, this._solve);
    const water = this.hooks.waterSurfaceAt(this.pos.x, this.pos.z, this.pos.y) + WATER_CLEARANCE;
    if (this.pos.y < water) {
      this.pos.y = water;
      this.velocity.y = Math.max(0, this.velocity.y);
      this.climb = Math.max(0, this.climb);
    }
  }

  private breathe(dt: number): void {
    if (this.input.wasKeyPressed('KeyV') || this.input.wasKeyPressed('BracketRight')) this.nextPower(1);
    else if (this.input.wasKeyPressed('BracketLeft')) this.nextPower(-1);
    const p = this.powers[this.power];
    if (p.main !== FIRE.main) {
      this.breathePower(p, dt);
      return;
    }
    this.flameBreath(dt);
    const cost = this.stat('energyCost', 5);
    if (!this.input.isMouseDown(0) || this.flaming || this.fireTimer > 0 || this.energy < cost) {
      return;
    }
    this.fireTimer = this.stat('breathCooldown', 0.3);
    this.energy -= cost;
    const speed = this.stat('fireballSpeed', 60);
    this.aimFromJaw(speed);
    this.hooks.shoot(this._a, this._b, speed, this.stat('fireballLifetime', 6), this.stat('breathDamage', 15));
  }

  /** Ice, lightning, magma, gas: each weapon class brings its own cost and reloading time; "Auto Fire" 0 asks for a new press. */
  private breathePower(p: { main: string; alt: string }, dt: number): void {
    this.flaming = false;
    this.altTimer = Math.max(0, this.altTimer - dt);
    const alt = this.input.isMouseDown(2);
    const pressed = alt && !this.altHeld;
    this.altHeld = alt;
    const cls = this.input.isMouseDown(0) ? p.main : alt ? p.alt : '';
    if (!cls || this.fireTimer > 0) return;
    const f = this.classes[cls]?.fields ?? {};
    const num = (key: string, fallback: number): number => (typeof f[key] === 'number' ? (f[key] as number) : fallback);
    if (cls === p.alt && num('Auto Fire', 1) === 0 && !pressed) return;
    const cost = num('Energy Cost (0-100)', 5);
    if (this.energy < cost) return;
    this.energy -= cost;
    this.fireTimer = num('Reloading Time (sec)', 0.5);
    this.aimFromJaw(num('Top Speed (lu/s)', 200) * 4);
    this.hooks.breath(cls, this._a, this._b);
  }

  /** From his jaw (_a) towards what the middle of the screen shows (_b), with the same help as for fireballs. */
  private aimFromJaw(speed: number): void {
    const from = this._a;
    if (this.jaw) this.jaw.getWorldPosition(from);
    else from.copy(this.pos);
    const cam = this.renderer.camera;
    cam.getWorldDirection(this._b);
    this.collision.raycast(cam.position, this._b, 220, this._hit);
    const help = this.hooks.aimHelp(cam.position, this._b, from, speed);
    const reach = this._hit.hit ? Math.max(this._hit.distance, this.camDist + 10) : 220;
    if (help) this._b.copy(help).sub(from).normalize();
    else this._b.multiplyScalar(reach).add(cam.position).sub(from).normalize();
    this.limitToHead(this._b);
  }

  /** Right mouse: the flame breath, a short stream from his jaw while held, as long as his fire energy lasts. */
  private flameBreath(dt: number): void {
    const cfg = this.flameCfg;
    // 0x100d6f90: the stream needs as much energy as it costs a second, to begin and to go on.
    const want = this.input.isMouseDown(2) && this.energy >= cfg.energyPerSecond;
    if (!want) {
      this.flaming = false;
      return;
    }
    if (!this.flaming) {
      this.flameSoundTimer = 0;
      if (cfg.startSound) {
        this.audio.playFile(cfg.startSound, this.pos);
      }
    }
    this.flaming = true;
    this.energy = Math.max(0, this.energy - cfg.energyPerSecond * dt);
    this.flameSoundTimer -= dt;
    if (this.flameSoundTimer <= 0 && cfg.loopSound) {
      this.flameSoundTimer = FLAME_LOOP_EVERY;
      this.audio.playFile(cfg.loopSound, this.pos);
    }
    const from = this._a;
    if (this.jaw) {
      this.jaw.getWorldPosition(from);
    } else {
      from.copy(this.pos);
    }
    // Where the middle of the screen points, within the cone in front of his head, like the fireballs.
    const cam = this.renderer.camera;
    cam.getWorldDirection(this._b);
    this.collision.raycast(cam.position, this._b, 120, this._hit);
    const reach = this._hit.hit ? Math.max(this._hit.distance, this.camDist + 4) : 120;
    this._b.multiplyScalar(reach).add(cam.position).sub(from).normalize();
    this.limitToHead(this._b);
    this.hooks.flame(from, this._b, dt, cfg);
  }

  /** Turns a shot direction back into the cone in front of his head (his yaw and the body's pitch). */
  private limitToHead(dir: THREE.Vector3): void {
    const cp = Math.cos(this.pitch);
    const head = this._fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
    const cos = dir.dot(head);
    if (cos >= Math.cos(FIRE_CONE)) {
      return;
    }
    const side = dir.addScaledVector(head, -cos); // the part of the direction across his head
    if (side.lengthSq() < 1e-6) {
      dir.copy(head); // straight backwards: shoot ahead
      return;
    }
    side.normalize().multiplyScalar(Math.sin(FIRE_CONE));
    dir.addScaledVector(head, Math.cos(FIRE_CONE)).normalize();
  }

  // -- camera ---------------------------------------------------------------

  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void {
    if (!this.root) {
      return;
    }
    this.input.consumeMouseDelta(this._mouse);
    this.aimYaw -= this._mouse.x * MOUSE;
    this.aimPitch = THREE.MathUtils.clamp(this.aimPitch + this._mouse.y * MOUSE, -MAX_PITCH, MAX_PITCH);
    this.zoom = THREE.MathUtils.clamp(this.zoom + this.input.consumeWheelDelta() * 0.0006, 0.7, 2.2);

    this.root.position.lerpVectors(this.prev, this.pos, alpha);
    this.root.rotation.set(0, this.prevYaw + angle(this.prevYaw, this.yaw) * alpha, 0);
    this.rotor.rotation.set(this.pitch, 0, this.roll);

    const dist = this.stat('cameraDistance', 8.44) * this.zoom * (1 + Math.max(0, this.throttle) / 90);
    const pivot = this._a.copy(this.root.position);
    pivot.y += BODY_Y + this.stat('cameraHeight', 2.37) * 0.6;
    const cp = Math.cos(this.aimPitch);
    this._b.set(Math.sin(this.aimYaw) * cp, Math.sin(this.aimPitch) + 0.12, Math.cos(this.aimYaw) * cp).normalize();
    this.collision.raycast(pivot, this._b, dist, this._hit);
    const free = this._hit.hit ? Math.max(2, this._hit.distance - 0.4) : dist;
    this.camDist = free < this.camDist ? free : this.camDist + (free - this.camDist) * Math.min(1, frameDt * 5);
    this._b.multiplyScalar(this.camDist).add(pivot);
    this._m.lookAt(this._b, pivot, this._up);
    this._q.setFromRotationMatrix(this._m);
    this.camBlend = Math.min(1, this.camBlend + frameDt * 1.4);
    if (this.camBlend < 1) {
      camera.position.lerp(this._b, this.camBlend * this.camBlend);
      camera.quaternion.slerp(this._q, this.camBlend * this.camBlend);
    } else {
      camera.position.copy(this._b);
      camera.quaternion.copy(this._q);
    }
    this.renderer.setUnderwaterEffect(false);
    this.renderer.updateShadowFocus(this.root.position);
  }

  getDebugInfo(out: ModeDebugInfo): void {
    out.modeId = this.id;
    out.locomotionState = this.state === 'ground' ? 'ground' : 'air';
    out.grounded = this.state === 'ground';
    out.inWater = false;
    out.submerged = false;
    out.x = this.pos.x;
    out.y = this.pos.y;
    out.z = this.pos.z;
    out.oxygen = 1;
    out.maxOxygen = 1;
    out.speed = this.velocity.length();
  }

  /** Arokh as he is drawn, and Rynn in his saddle (the quickening takes him apart). */
  getFigures(): { body: THREE.Object3D | null; rider: THREE.Object3D } {
    return { body: this.root, rider: this.riderGroup };
  }

  /** Hide the model while a scene shows its own actor in its place. */
  setHidden(hidden: boolean): void {
    if (this.root) {
      this.root.visible = !hidden;
    }
  }

  dispose(): void {
    this.detach();
    this.hud.dispose();
  }
}

/** The flame breath values of classes.json (flame_breath_stream and its link), or the retail defaults. */
function readFlameBreath(classes: Record<string, { fields: Record<string, unknown> }> | undefined): FlameBreath {
  const stream = classes?.flame_breath_stream?.fields ?? {};
  const link = classes?.flame_breath_stream_link?.fields ?? {};
  const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);
  const sound = (v: unknown, fallback: string | null): string | null =>
    v && typeof v === 'object' && typeof (v as { sound?: unknown }).sound === 'string' ? (v as { sound: string }).sound : fallback;
  return {
    speed: num(stream['Top Speed (lu/s)'], 7) * 4,
    length: num(stream['Stream Length (0=forever)'], 5) * 4,
    linkEvery: num(link['Reloading Time (sec)'], RETAIL_FLAME.linkEvery),
    linkDamage: num(link.Damage, RETAIL_FLAME.linkDamage),
    energyPerSecond: num(stream['Energy Cost (0-100)'], RETAIL_FLAME.energyPerSecond),
    startSound: sound(link['Launch Sound'], RETAIL_FLAME.startSound),
    loopSound: sound(stream['Looped Sound'], RETAIL_FLAME.loopSound),
  };
}
