import type { CeilingCrawlers, Hanging } from './CeilingCrawlers';
import * as THREE from 'three';
import { clawParts, type ClawPart } from './ClawParts';
import type { Watcher } from './HeadTurn';
import { PLANS_ANEW_FROM, WayPlanner, type Way } from './WayPlanner';
import type { EventBus } from '../core/EventBus';
import type {
  CoverDef,
  EnemyBalance,
  EnemyVariant,
  EntityType,
  QualityPreset,
  RaycastHit,
  WaterQueryResult,
} from '../core/types';
import { travelAt, type AnimationSystem } from '../render/AnimationSystem';
import type { CapsuleResolution, CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity, WorldManager } from '../world/WorldManager';
import { IceLook } from '../world/Pieces';
import type { EnemyKind, EnemyPowers, PowerActor } from './EnemyPowers';
import { WHEN, type EnemyRoutes } from './EnemyRoutes';
import type { Noise, Noises } from './Noises';

/** Floating 3D health bars over enemies (not in the original; off). */
const SHOW_FLOATING_HP_BARS = false;

type BodyPlace = [id: string, x: number, y: number, z: number, yaw: number];
export type EnemyState = 'idle' | 'chase' | 'attack' | 'stagger' | 'flee' | 'special' | 'dead';

export interface EnemyActor {
  readonly id: string;
  readonly type: EntityType;
  readonly variant: EnemyVariant;
  state: EnemyState;
  readonly position: THREE.Vector3;
  facingYaw: number;
  hp: number;
  readonly maxHp: number;
  readonly damage: number;
  readonly capsuleRadius: number;
  readonly capsuleHeight: number;
  readonly attackRange: number;
  readonly attackArcDeg: number;
  readonly friendlyFire: boolean;
  readonly hitRadius: number;
  readonly hitHeight: number;
  readonly root: THREE.Object3D;
  /** Its strike already touched her (a crawler's claws): no further test of reach. */
  readonly byTouch: boolean;
  /**
   * It strikes with a weapon in its hand: the original switches the weapon itself on (0x100e11e0) and what it touches is hurt. 'swing': no
   * blow of it has touched Rynn yet, 'touched': this one has. Null: judged by reach and direction.
   */
  readonly contact: 'swing' | 'touched' | null;
  /** The damage of the part of its body that touches her ("Damage To Inflict"), or null: the weapon's. */
  readonly partDamage: number | null;
  /** The clip it strikes with, and the chance (%) that its weapon hits heavily. */
  readonly moveClip: string;
  readonly kind: EnemyKind | null;
  readonly runningStrike: { left: number; seconds: number; at: number } | null;
  /** Another creature that struck it and that it fights now, instead of Rynn. */
  readonly foe: { readonly id: string } | null;
}

export type EnemyAttackCallback = (attacker: EnemyActor) => void;

/** A scripted waypoint: the walker stops for `hold` s (its "Anim to Play"), then sends `message` to `targets`. */
export interface PathEvent {
  message: number;
  targets: number[];
  hold: number;
}

function readEvents(raw: unknown): Map<number, PathEvent> | null {
  if (!Array.isArray(raw)) return null;
  const out = new Map<number, PathEvent>();
  for (const e of raw as Array<Record<string, unknown>>) {
    if (typeof e?.at !== 'number' || typeof e.message !== 'number' || !Array.isArray(e.targets)) continue;
    out.set(e.at, { message: e.message, targets: (e.targets as unknown[]).filter((t): t is number => typeof t === 'number'),
      hold: typeof e.hold === 'number' && e.hold > 0 ? Math.min(10, e.hold) : 0 });
  }
  return out.size > 0 ? out : null;
}

/** How often the original asks "Defense %" during one swing, at the least (every frame of about half a second). */
const DUCK_ASKED = 12;
/** Rynn's own half width (m). */
const RYNN_BODY = 0.35;
/** Turning faster than this share of its "Max Turn Speed" it does not gain speed (0x10112c70). */
const TURNS_SHARPLY = 0.15;
/** Something in its way (0x10113db0, 0x10108a70, 0x10114430): it runs along it, the way it was going, so long at most and so long once it is past. */
const DETOUR_S = 1.5;
const DETOUR_PAST_S = 0.3;
/** So long it does not turn back along the same thing (ours). */
const DETOUR_KEEPS_S = 4;
/** Giants: what they step on while they walk or run is hurt (0x1001e7e0). */
const GIANT_CLASS = 0x3b;
const TRAMPLE_S = 1 / 30; // 0x1001e7e0: in every picture of the original in which a foot is at her, with no pause between two
/** 0x10112c70: near its goal its speed is this many times the way left, a second; in a fight only within 1.6 m (819 wu) of her. */
const EASE_IN = 4;
const EASE_IN_FIGHT = 1.6;
/** Half the thickness of a blade or club. */
const WEAPON_SIZE = 0.1;

interface HeldWeapon {
  object: THREE.Object3D;
  points: THREE.Vector3[];
  last: THREE.Vector3[];
}

function pointsAlong(object: THREE.Object3D): HeldWeapon {
  object.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(object.matrixWorld).invert();
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  object.traverse((o) => {
    const at = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : null;
    for (let i = 0; at && i < at.count; i += 1) box.expandByPoint(p.fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).applyMatrix4(back));
  });
  const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  const mid = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const points = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => { const q = mid.clone(); q[axis] += (u - 0.5) * size[axis]; return q; });
  return { object, points, last: points.map((q) => q.clone()) };
}
const CRAWLER_CLASS = 0x28;
/** Orcs and trolls. */
const ORC_CLASS = 0x31;
const SCAVENGER_CLASS = 0x29;
/** Its way to a body is blocked: it lets it be for so long (ours). */
const MEAL_GIVEN_UP_S = 20;
/** Orcs and trolls, goblins, knights. */
const DROPS_WEAPON: ReadonlySet<number> = new Set([ORC_CLASS, 0x58, 0x44]);

/** Looking for what it heard (0x10112560): in all this long, and until it is this close to the place. */
const SEARCH_S = 15;
const FOLLOW_S = 10;
const SEARCH_NEAR = 2;
/** Without anything to do it looks again for a way point after this long (0x1011a530). */
const LOOK_AGAIN_S = 3;
/** 0x101170e0: something in its way: it plans a way round, unless she is this near. */
const PLANS_FROM = 2;
/** On its planned way it takes a point as reached this near, and gives the way up after so long without getting on (ours). */
const WAY_POINT_NEAR = 0.2;
const WAY_STUCK_S = 1;
/** There is no way to her: it taunts her again after this long (ours; the original does so without a pause). */
const TAUNTS_AGAIN_S = 6;

interface Search {
  at: THREE.Vector3;
  run: boolean;
  left: number;
  /** The creature it runs after, for as long as this. */
  leader: EnemyInternal | null;
}

interface EnemyInternal extends EnemyActor {
  maxHp: number;
  /** Its health on Normal. */
  fullHp: number;
  foe: EnemyInternal | null;
  /** A crawler on a ceiling or on its thread, or null. */
  hang: Hanging | null;
  /** An orc's flight: where to, until it thinks again, and how long it has got nowhere. */
  flight: { x: number; z: number; again: number; stuck: number } | null;
  /** It would hide behind a big thing if it runs into one, and the one it has found. */
  seeks: boolean;
  cover: CoverDef | null;
  /** The size a thing must have for that (m^3), or null. */
  coverVolume: number | null;
  limbLost: boolean;
  /** Limbs it has lost, and the seconds until they cost it the next point of health. */
  stumps: number;
  bleedIn: number;
  disarmed: boolean;
  /** It holds no weapon and its class names no part of its body that hurts: its blows do nothing (0x10117c40). */
  harmless: boolean;
  byTouch: boolean;
  /** How far its swing is, and which of the clip's strikes have hit already (one bit each). */
  swing: { share: number; used: number };
  /** The damage of the part that touches her, when it is not the weapon. */
  partDamage: number | null;
  trampleWait: number;
  search: Search | null;
  /** Seconds until it looks for a way point again. */
  lookAgain: number;
  /** Seconds its chase has got nowhere. */
  /** Seconds it has stood on the ground so far: three mages are placed 14 to 19 m up in the air, that first drop does no harm (our choice). */
  stood: number;
  blocked: number;
  /** Dead: seconds since then, how long its fall takes, and whether its body lies there as a solid thing. */
  deadFor: number;
  fallSeconds: number;
  /** Seconds left of an extra idle clip. */
  extraIdle: number;
  /** It stands (or sits) in its resting pose; seconds left of getting up from it. */
  rests: boolean;
  rise: number;
  /** Seconds it still stays up to look again before it may sit down. */
  upFor: number;
  /** A scavenger at a body: whose, what it does there, for how much longer; how long it has not come nearer. */
  meal: { body: EnemyInternal | null; does: 'go' | 'feed' | 'pause'; left: number; nearest: number; stuck: number } | null;
  noMealFor: number;
  lies: boolean;
  /** The clip whose way carries it now (attack, flinch, answer to a duck). */
  moveClip: string;
  /** Crawlers: how far each attack clip gets (m), and the joints it wounds with. */
  reaches: Record<string, number> | null;
  claws: number[];
  clawParts: ClawPart[] | null;
  /** It runs along something in its way: which way, and how much longer. */
  detour: { x: number; z: number; left: number; chosen: number };
  /** The way it has planned to what it is after, or that there is none. */
  way: Way | null;
  /** On its way it has just brushed against something. */
  brushed: boolean;
  contact: 'swing' | 'touched' | null;
  weapon: HeldWeapon | null | undefined;
  velocity: THREE.Vector3;
  /** Its class's own rules (guns, spells, taunts...), or null in bundles without them. */
  kind: EnemyKind | null;
  act: PowerActor['act'];
  powerWait: number;
  body: PowerActor['body'];
  /** Seconds left of running from Arokh. */
  scaredFor: number;
  /** A blow struck on the run: it goes on running while its arms swing. */
  runningStrike: { left: number; seconds: number; at: number } | null;
  /** Ducking (class "Defense %", "Defense Speed", "Defense Attack %", "Defend Radius"); 0 chance: never ducks. */
  defenseChance: number;
  defenseSpeed: number;
  defenseAttackChance: number;
  defendRadiusSq: number;
  duckTimer: number;
  root: THREE.Group;
  spawnPos: THREE.Vector3;
  moveSpeed: number;
  /** m/s²: how fast it gets up to moveSpeed (the class's "Acceleration (lu/s^2)"). */
  acceleration: number;
  attackCooldown: number;
  /** Share (0-1) by which each delay between swings varies (class "Attack Speed Perturbation"). */
  attackCooldownJitter: number;
  aggroRadiusSq: number;
  leashRadiusSq: number;
  patrolRadius: number;
  capsuleRadius: number;
  capsuleHeight: number;
  armorMultiplier: number;
  /** Fastest it can turn, rad/s (the class's "Max Turn Speed (rot/s)"; Infinity = old bundles, smoothing only). */
  turnRate: number;
  /** "Turn Acceleration (rot/s^2)" in rad/s^2 (Infinity: old bundles), the speed it turns with now, and whether it turned in this step. */
  turnGain: number;
  turnSpeed: number;
  turned: boolean;
  /** How much its height changed in the last step, and how far the drawn body is still off the real height after a jump of it, m. */
  climb: number;
  lag: number;
  /** Seconds it has been turning on the spot; how long its turning clip still has to go, and which one. */
  turning: number;
  turnClipLeft: number;
  turnClip: 'turn_l' | 'turn_r';
  /** Set down on its ground once, before anyone sees it. */
  settled: boolean;
  /** Patrol walking speed, m/s (the class's "Walk Speed (lps)"), or null: a share of moveSpeed (old bundles). */
  walkSpeed: number | null;
  /** Tempo of its walking and running clips (0x101131f0). */
  tempo: number;
  attackWindup: number;
  attackDuration: number;
  staggerDuration: number;

  attackCooldownTimer: number;
  /** Attack timing taken from the original clip length (set at the first swing). */
  clipTimed: boolean;
  stateTimer: number;
  losCheckTimer: number;
  patrolAngle: number;
  patrolPauseTimer: number;
  /** Original senses: cos of half the field of view, and the 360° hearing range (squared, metres). */
  viewCos: number;
  hearingRadiusSq: number;
  /** The original's patrol path (waypoints, loopTo) or null: then wander (old bundles) or stand (wander false). */
  path: THREE.Vector3[] | null;
  loopTo: number | null;
  pathIndex: number;
  /** Runs its path (the original's "Move To By..." Running) instead of walking it. */
  pathRun: boolean;
  /** The way its waypoints send it on "Move to WayPoint" from a detector, or null. */
  messagePath: { path: THREE.Vector3[]; loopTo: number | null; run: boolean; events: Map<number, PathEvent> | null; ignorePlayer: boolean } | null;
  /** The original's "Move To When... Player Seen" chain: taken once, on first sight of Rynn, before it fights. */
  seenPath: { path: THREE.Vector3[]; loopTo: number | null; run: boolean; events: Map<number, PathEvent> | null; ignorePlayer: boolean } | null;
  /** Scripted stops of the path it walks now, by waypoint index. */
  pathEvents: Map<number, PathEvent> | null;
  /** Seconds left at a scripted stop; its event is sent when this runs out. */
  eventHold: number;
  pendingEvent: PathEvent | null;
  /** It ignores Rynn only until the end of this path (a message path whose first waypoint has "Ignore Player?"). */
  pathIgnore: boolean;
  /** On its "Player Seen" path: it has seen Rynn, so at the path's end it goes for her. */
  chaseAtEnd: boolean;
  /** Holds at its first waypoint without noticing Rynn ("Ignore Player?"), until a message moves it or it is hit. */
  ignoringPlayer: boolean;
  wander: boolean;
  /** At or below this health it runs away from Rynn ("Flee Health Limit"; 0 = never; orcs and trolls only, see wantsToFlee). */
  fleeBelowHp: number;
  /** What it leaves when it dies ("Death Items Discarded"), taken once by takeDrops. */
  drops: unknown[];
  attackDidStrike: boolean;

  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
}

interface EnemyArchetypeDefaults {
  maxHp: number;
  damage: number;
  moveSpeed: number;
  /** m/s², from the class's "Acceleration (lu/s^2)" x 4 m (spider: estimate). */
  acceleration: number;
  attackRange: number;
  attackCooldown: number;
  aggroRadius: number;
  friendlyFire: boolean;
  capsuleRadius: number;
  capsuleHeight: number;
  hitRadius: number;
  hitHeight: number;
  hpBarY: number;
  attackArcDeg: number;
  windup: number;
  duration: number;
  stagger: number;
}

const ARCHETYPE_DEFAULTS: Record<string, EnemyArchetypeDefaults> = {
  enemy_spider: {
    maxHp: 25,
    damage: 7,
    moveSpeed: 3.8,
    acceleration: 20,
    attackRange: 1.4,
    attackCooldown: 1.1,
    aggroRadius: 12.0,
    friendlyFire: false,
    capsuleRadius: 0.45,
    capsuleHeight: 0.65,
    hitRadius: 0.62,
    hitHeight: 0.72,
    hpBarY: 0.95,
    attackArcDeg: 90,
    windup: 0.25,
    duration: 0.55,
    stagger: 0.26,
  },
  enemy_scavenger: {
    maxHp: 45,
    damage: 12,
    moveSpeed: 3.2,
    acceleration: 8,
    attackRange: 2.0,
    attackCooldown: 1.35,
    aggroRadius: 14.0,
    friendlyFire: false,
    capsuleRadius: 0.36,
    capsuleHeight: 1.6,
    hitRadius: 0.5,
    hitHeight: 1.65,
    hpBarY: 1.9,
    attackArcDeg: 95,
    windup: 0.3,
    duration: 0.62,
    stagger: 0.3,
  },
  enemy_wartok: {
    maxHp: 95,
    damage: 22,
    moveSpeed: 3.5,
    acceleration: 20,
    attackRange: 2.6,
    attackCooldown: 1.6,
    aggroRadius: 16.0,
    friendlyFire: true,
    capsuleRadius: 0.6,
    capsuleHeight: 2.15,
    hitRadius: 0.8,
    hitHeight: 2.2,
    hpBarY: 2.55,
    attackArcDeg: 120,
    windup: 0.4,
    duration: 0.78,
    stagger: 0.2,
  },
};

/** The ball round all of Arokh (record 0x0208 of model 3471: 2.03 LU). */
const AROKH_BALL_M = 8.12;

/** Bodies of the later creatures, measured on their models (radius, height, metres); the others keep the Wartok's. */
const SPECIES_SIZE: ReadonlyArray<readonly [RegExp, number, number]> = [
  [/goblin/, 0.38, 1.05], [/primitive_giant/, 1.3, 4.8], [/giant/, 1.7, 6.8], [/knight/, 0.5, 1.9], [/mage|delon/, 0.42, 1.5]];

/** 6000 wu/s² as in 21 of the 23 levels' own "Gravity" (was 20, an estimate). */
const ENEMY_GRAVITY = 11.7188;
/** Landing faster than 6144 wu/s costs a creature 100 health (0x1011afc0). */
const DEADLY_FALL_MS = 12;
const DEADLY_FALL_DAMAGE = 100;
/** How far above a creature placed under its floor that floor is looked for (m; the original has no limit; goblin_12 of the Islands needs 6.7 m). */
const FLOOR_ABOVE_M = 10;
/** Highest step a creature gets onto (estimate): a goblin's rounds in the Islands lead over a ledge of 0.40 m. */
const CREATURE_STEP_M = 0.42;
/** An enemy closes in to this share of its attack radius and stops there (estimate). */
const HOLD_FRACTION = 0.85;
/** Rynn is heard (inside hearingRadius, from any side) when she moves faster than a walk, or always this close. */
const NOISY_SPEED = 3.2;
const ALWAYS_NOTICED = 2.2;
const WAYPOINT_REACHED = 0.7;
/** The original's detector message "Move to WayPoint" (its message list: Off, On, Lock, Unlock, Play Sequence,
 * Blow Up, Triggered, Move to WayPoint, ...). */
const MSG_MOVE_TO_WAYPOINT = 7;
const MSG_DESTROY = 5;
const MSG_GIB = 9;
/** A lying body is solid, but never higher than this (m): everybody can step over it, so none can close a way. */
const CORPSE_TOP = 0.3;
/** Up from its resting pose, a creature looks round this long before it may settle again (s, ours). */
const LOOK_AROUND_S = 0.6;
/** How far the mound goes into the ground (m), and how steep its sides are (rise over run; walkable up to 1). */
const CORPSE_ROOT = 0.25;
const CORPSE_SIDE = 0.55;
/** Patrol pace as a share of its chase speed when walking its waypoints. */
const PATROL_WALK_SHARE = 0.42;

function readPath(raw: unknown): THREE.Vector3[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((w): w is [number, number, number] => Array.isArray(w) && w.length === 3 && w.every((n) => Number.isFinite(n)))
    .map((w) => new THREE.Vector3(w[0], w[1], w[2]));
}

function readLoopTo(raw: unknown, length: number): number | null {
  return typeof raw === 'number' && raw >= 0 && raw < length ? raw : null;
}
/** A fleeing enemy stops once Rynn is this far away, and runs again when she comes closer than FLEE_AGAIN. */
const FLEE_SAFE = 16;
const FLEE_AGAIN = 9;
const ATTACK_CLIPS = ['attack_1', 'attack_2', 'attack_3', 'attack_4', 'attack_5', 'attack_6'] as const;
/** 0x1011ac40: turning faster than 0.025 (read as rot/s) it steps round with its "Turn Left / Right" clips, each to its end. */
const TURN_STEPS_FROM = 0.025 * Math.PI * 2;
/** 0x1011ac40: it runs from 1.1 times its walking speed on, and stands below the square root of 0.125 of it. */
const RUNS_ABOVE = 1.1;
const STANDS_BELOW = Math.sqrt(0.125);
const LOS_CHECK_INTERVAL = 0.25;
const HP_BAR_WIDTH = 0.95;

const num0 = (v: unknown): number => (typeof v === 'number' ? v : 0);

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** As in the original the fraction is cut off (0x100f32c0). */
export const scaledHealth = (full: number, scale: number): number => (full > 0 ? Math.max(1, Math.trunc(full * scale)) : full);

export class EnemyManager {
  private lastPlayerPos: THREE.Vector3 | null = null;
  private playerNoisy = false;
  private readonly collisionWorld: CollisionWorld;
  private readonly worldManager: WorldManager;
  private readonly animationSystem: AnimationSystem;
  private readonly eventBus: EventBus;

  private readonly enemies: EnemyInternal[] = [];
  private readonly enemiesById = new Map<string, EnemyInternal>();

  private readonly hpBgGeo = new THREE.PlaneGeometry(HP_BAR_WIDTH, 0.11);
  private readonly hpFillGeo: THREE.PlaneGeometry;
  private readonly hpBgMat = new THREE.MeshBasicMaterial({
    color: '#0f172a',
    side: THREE.DoubleSide,
    depthTest: true,
  });
  private readonly hpFillMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    side: THREE.DoubleSide,
    depthTest: true,
  });

  private powers: EnemyPowers | null = null;
  /** The class rules of the walking enemies (EnemyPowers). */
  setPowers(powers: EnemyPowers): void {
    this.powers = powers;
  }

  private crawlers: CeilingCrawlers | null = null;
  setCrawlers(crawlers: CeilingCrawlers): void {
    this.crawlers = crawlers;
  }

  private routes: EnemyRoutes | null = null;
  private noises: Noises | null = null;
  /** The level's way points, and what can be heard in it. */
  setSenses(routes: EnemyRoutes, noises: Noises): void {
    this.routes = routes;
    this.noises = noises;
  }

  /** It goes by the level's own way points and by its class's senses (bundles that have them). */
  private guided(enemy: EnemyInternal): EnemyRoutes | null {
    return enemy.kind && this.routes?.knows(enemy.id) ? this.routes : null;
  }

  private rynnHealth: () => number = () => 1;
  /** Rynn's health as a share of the whole: it counts in how bold they are. */
  setRynnHealth(fn: () => number): void {
    this.rynnHealth = fn;
  }

  private sleepDistSq = 45 * 45;
  private cullDistSq = 75 * 75;

  // Pooled temporaries for zero-allocation AI/physics updates.
  private readonly _toPlayer = new THREE.Vector3();
  private readonly _moveDir = new THREE.Vector3();
  private readonly _rayOrigin = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _rayHit: RaycastHit = {
    hit: false,
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _capsuleResult: CapsuleResolution = {
    grounded: false,
    hitWall: false,
    hitCeiling: false,
    groundNormal: new THREE.Vector3(0, 1, 0),
  };
  private readonly _waterResult: WaterQueryResult = {
    inWater: false,
    submerged: false,
    surfaceY: -Infinity,
    bottomY: -Infinity,
    volumeId: '',
  };

  private readonly dormant = new Map<string, SpawnedEntity>();
  private readonly triggerTargets = new Map<string, string[]>();
  /** The message each detector sends its targets (the original's list: 1 On, 6 Triggered, 7 Move to WayPoint...). */
  private readonly triggerMessages = new Map<string, number>();
  private readonly wokenByMessage = new Set<string>();
  private activeBalance: Record<string, EnemyBalance> = {};
  private readonly unsubTrigger: () => void;

  constructor(
    collisionWorld: CollisionWorld,
    worldManager: WorldManager,
    animationSystem: AnimationSystem,
    eventBus: EventBus,
  ) {
    this.collisionWorld = collisionWorld;
    this.worldManager = worldManager;
    this.animationSystem = animationSystem;
    this.eventBus = eventBus;
    this.planner = new WayPlanner(collisionWorld, (x, y, z) => this.isDeepWaterAhead(this._planned.set(x, y, z), this._planned, 0));
    this.unsubTrigger = this.eventBus.on('trigger:entered', ({ triggerId }) => this.wakeTargets(triggerId));

    this.hpFillGeo = new THREE.PlaneGeometry(HP_BAR_WIDTH - 0.06, 0.07);
    this.hpFillGeo.translate((HP_BAR_WIDTH - 0.06) * 0.5, 0, 0);
  }

  setQualityPreset(preset: QualityPreset): void {
    if (preset === 'low' || preset === 'potato') {
      this.sleepDistSq = 28 * 28;
      this.cullDistSq = 42 * 42;
    } else if (preset === 'medium') {
      this.sleepDistSq = 45 * 45;
      this.cullDistSq = 75 * 75;
    } else {
      this.sleepDistSq = 70 * 70;
      this.cullDistSq = 120 * 120;
    }
  }

  spawnFromEntities(
    entities: readonly SpawnedEntity[],
    enemiesBalance: Record<string, EnemyBalance>,
  ): void {
    this.clear();
    this.activeBalance = enemiesBalance;

    const awake: SpawnedEntity[] = [];
    for (let i = 0; i < entities.length; i += 1) {
      const { def, root } = entities[i];
      if (def.type === 'trigger' && Array.isArray(def.params.targets)) {
        this.triggerTargets.set(def.id, def.params.targets.map(String));
        if (typeof def.params.message === 'number') this.triggerMessages.set(def.id, def.params.message);
      }
      if (def.type.startsWith('enemy_') && def.params.dormant === true) {
        root.visible = false;
        this.dormant.set(def.id, entities[i]);
      } else {
        awake.push(entities[i]);
      }
    }
    this.addEnemies(awake, enemiesBalance);
    // Placed already dead by the level (params.startDead): a corpse that is not fought, counted or woken.
    for (const { def } of awake) {
      const enemy = def.params.startDead === true ? this.enemiesById.get(def.id) : undefined;
      if (enemy) {
        enemy.hp = 0;
        enemy.state = 'dead';
        enemy.velocity.set(0, 0, 0);
        enemy.hpBarGroup.visible = false;
        this.animationSystem.poseDead(enemy.id);
      }
    }
  }

  /** Dormant enemies appear when the player enters a trigger that lists them in params.targets. */
  private wakeTargets(triggerId: string): void {
    if (this.scripted) return; // the level's scripts send the message themselves
    this.wakeTargetsNow(triggerId);
  }

  private wakeTargetsNow(triggerId: string): void {
    const ids = this.triggerTargets.get(triggerId) ?? [];
    this.wake(ids);
    if (this.triggerMessages.get(triggerId) === MSG_MOVE_TO_WAYPOINT) {
      for (const id of ids) this.takeMessagePath(id);
    }
  }

  /** A level message reached this enemy (a pickup, timer or waypoint links to it): it wakes; "Move to WayPoint"
   * sends it along its message path. */
  receiveMessage(id: string, msg: number): void {
    const asleep = this.dormant.get(id);
    if (asleep) {
      // Confirmed in dragon.rfl 0x100f5a90 / 0x101164a0: On (1), Triggered (6), I'm Dead (8) and "taken" (0x1004) make a
      // hidden creature appear. "Move to WayPoint" only tells it where to go once it does; 5 and 9 end it unseen.
      if (msg === MSG_MOVE_TO_WAYPOINT) {
        this.moveOnWaking.add(id);
        return;
      }
      if (msg === MSG_DESTROY || msg === MSG_GIB) {
        this.dormant.delete(id);
        this.diedUnseen.add(id);
        this.eventBus.emit('enemy:killed', { entityId: id, enemyType: asleep.def.type, killerId: 'script' });
        return;
      }
      if (msg === 0 || msg === 2 || msg === 3) return;
      this.wokenByMessage.add(id);
      this.wake([id]);
      if (this.moveOnWaking.delete(id)) this.takeMessagePath(id);
      return;
    }
    if (msg === MSG_MOVE_TO_WAYPOINT) this.takeMessagePath(id);
    // Original message 9 "Gib" (8 "I'm Dead"): the script kills it outright, as the falling push tree does the
    // sitting Wartok it lands on. A Gib leaves nothing whole (Gore.hit, below any "Gib Cutoff"); without blood it just dies.
    if (msg === MSG_GIB || msg === MSG_DESTROY) {
      const e = this.enemiesById.get(id);
      if (e && e.state !== 'dead') this.applyDamage(id, e.hp / Math.max(0.01, e.armorMultiplier) + (msg === MSG_GIB ? 10000 : 1), 'script', 0, 0);
    }
  }

  /** The level has scripts: they wake enemies, not the triggers' target lists (those are for old bundles). */
  setScripted(scripted: boolean): void {
    this.scripted = scripted;
  }

  private scripted = false;
  private readonly moveOnWaking = new Set<string>();
  private readonly diedUnseen = new Set<string>();

  /** A scene or a visibility toggler shows a hidden creature, where the scene leaves it. */
  appear(id: string, position: readonly number[] | null = null, yaw: number | null = null): boolean {
    const asleep = this.dormant.get(id);
    if (!asleep) return false;
    if (position) asleep.root.position.set(position[0], position[1], position[2]);
    if (yaw !== null) asleep.root.rotation.set(0, yaw, 0);
    this.wokenByMessage.add(id);
    this.wake([id]);
    if (this.moveOnWaking.delete(id)) this.takeMessagePath(id);
    return true;
  }

  /** A scene took this creature away for good (it is hidden, its mind off, at the scene's end): no death, no loot. */
  vanish(id: string): boolean {
    const enemy = this.enemiesById.get(id);
    if (!enemy || enemy.state === 'dead') return false;
    enemy.hp = 0;
    enemy.state = 'dead';
    enemy.velocity.set(0, 0, 0);
    enemy.hpBarGroup.visible = false;
    enemy.root.visible = false;
    return true;
  }

  private readonly frozen = new Map<string, { age: number; freezing: number; frozen: number; thawing: number; effect: string; look: IceLook }>();

  /** The original's Freeze effect (class 0x20): the creature stands still while it freezes, is frozen and thaws. */
  freeze(id: string, freezing: number, frozen: number, thawing: number, effect: string): void {
    const enemy = this.enemiesById.get(id);
    if (!enemy || enemy.state === 'dead' || this.frozen.has(id)) return;
    this.frozen.set(id, { age: 0, freezing, frozen, thawing, effect, look: new IceLook(enemy.root) });
    this.animationSystem.setFrozen(id, true);
  }

  private thaw(id: string): void {
    this.frozen.get(id)?.look.end();
    if (this.frozen.delete(id)) this.animationSystem.setFrozen(id, false);
  }

  /** The ice of a creature bursts: shows its pieces and plays the effect's "Shattering Sound". */
  onShatter: ((enemy: EnemyActor, effect: string) => void) | null = null;
  onThaw: ((enemy: EnemyActor, effect: string) => void) | null = null;

  isFrozen(id: string): boolean {
    return this.frozen.has(id);
  }

  /** Enemies woken by level messages, for the save. */
  getWokenByMessage(): string[] {
    return [...this.wokenByMessage];
  }

  private wake(ids: readonly string[]): void {
    const woken: SpawnedEntity[] = [];
    for (const id of ids) {
      const spawned = this.dormant.get(id);
      if (spawned) {
        this.dormant.delete(id);
        spawned.root.visible = true;
        woken.push(spawned);
      }
    }
    if (woken.length > 0) {
      this.addEnemies(woken, this.activeBalance);
    }
  }

  private takeMessagePath(id: string): void {
    const enemy = this.enemiesById.get(id);
    if (!enemy || enemy.state === 'dead') return;
    const routes = this.guided(enemy);
    if (routes) {
      // 0x101164a0: not while it reels from a blow or is in the middle of an act of its own.
      if (enemy.state !== 'stagger' && enemy.state !== 'special' && routes.begin(id, WHEN.message)) this.toRoute(enemy);
      return;
    }
    if (!enemy.messagePath) return;
    this.takePath(enemy, enemy.messagePath);
    enemy.messagePath = null;
  }

  private toRoute(enemy: EnemyInternal): void {
    enemy.state = 'idle';
    enemy.stateTimer = 0;
    enemy.search = null;
    enemy.runningStrike = null;
  }

  private takePath(enemy: EnemyInternal, way: NonNullable<EnemyInternal['messagePath']>): void {
    enemy.path = way.path;
    enemy.loopTo = way.loopTo;
    enemy.pathIndex = 0;
    enemy.pathRun = way.run;
    enemy.pathEvents = way.events;
    enemy.ignoringPlayer = way.ignorePlayer;
    enemy.pathIgnore = way.ignorePlayer;
    enemy.eventHold = 0;
    enemy.pendingEvent = null;
  }

  private waypointEventHandler: ((targets: readonly number[], msg: number) => void) | null = null;

  /** Where scripted waypoints send their messages (the level logic). */
  setWaypointEventHandler(fn: (targets: readonly number[], msg: number) => void): void {
    this.waypointEventHandler = fn;
  }

  private addEnemies(
    entities: readonly SpawnedEntity[],
    enemiesBalance: Record<string, EnemyBalance>,
  ): void {
    for (let i = 0; i < entities.length; i += 1) {
      const spawned = entities[i];
      const def = spawned.def;
      if (
        def.type !== 'enemy_spider' &&
        def.type !== 'enemy_scavenger' &&
        def.type !== 'enemy_wartok'
      ) {
        continue;
      }

      const species = typeof def.params.species === 'string' ? def.params.species : '';
      const size = def.type === 'enemy_wartok' ? SPECIES_SIZE.find(([name]) => name.test(species)) : undefined;
      const defaults = size
        ? { ...ARCHETYPE_DEFAULTS[def.type], capsuleRadius: size[1], capsuleHeight: size[2], hitRadius: size[1] * 1.3, hitHeight: size[2] * 1.05, hpBarY: size[2] + 0.35 }
        : ARCHETYPE_DEFAULTS[def.type];
      // Each kind has its own speed, reach and health ("enemy_<species>"); older bundles know only the Wartok's.
      const bal = enemiesBalance[`enemy_${species}`]
        ?? enemiesBalance[def.type === 'enemy_wartok' && !species ? `enemy_wartok_${String(def.params.variant)}` : def.type] ?? enemiesBalance[def.type];
      const kind = this.powers?.kindOf(def.id, spawned.root) ?? null;
      const variant: EnemyVariant = def.params.variant === 'plate' ? 'plate' : 'leather';
      const isPlateWartok = def.type === 'enemy_wartok' && variant === 'plate';

      const baseMaxHp = bal ? bal.maxHp.value : defaults.maxHp;
      const hasHpOverride = typeof def.params.hp === 'number' && def.params.hp > 0;
      const fullHp = hasHpOverride
        ? (def.params.hp as number)
        : isPlateWartok
          ? Math.round(baseMaxHp * 1.25)
          : baseMaxHp;
      const maxHp = scaledHealth(fullHp, this.healthScale);

      const damage = kind ? kind.damage : bal ? bal.damage.value : defaults.damage;
      const baseSpeed = bal ? bal.moveSpeed.value : defaults.moveSpeed;
      // Both Wartok classes have the same "Max Speed (lu/s)"; the slower plate Wartok is kept only for bundles
      // without balance data.
      // 0x100f3716: each one is a little quicker or slower than its class, from 0.95 to 1.15 times "Max Speed".
      const moveSpeed = kind ? baseSpeed * (0.95 + Math.random() * 0.2) : isPlateWartok && !bal ? baseSpeed * 0.92 : baseSpeed;
      const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
      // The class's "Break Off Radius (lu)": how far Rynn may get before it gives up the chase (old bundles: 1.8 x
      // its detect radius).
      const breakOff = num(def.params.breakOffRadius);
      const turnDeg = num(def.params.turnSpeedDeg);
      const armorPct = typeof def.params.armorPct === 'number' && def.params.armorPct >= 0 && def.params.armorPct < 100
        ? def.params.armorPct : null;
      const pct = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.min(100, v) / 100 : 0);
      const defendRadius = num(def.params.defendRadius) ?? 0;
      const attackRange = bal ? bal.attackRange.value : defaults.attackRange;
      const attackCooldown = bal ? bal.attackCooldown.value : defaults.attackCooldown;
      const aggroRadius =
        typeof def.params.aggroRadius === 'number' && def.params.aggroRadius > 0
          ? def.params.aggroRadius
          : bal
            ? bal.aggroRadius.value
            : defaults.aggroRadius;
      const patrolRadius =
        typeof def.params.patrolRadius === 'number' && def.params.patrolRadius >= 0
          ? def.params.patrolRadius
          : 3.0;
      const friendlyFire =
        typeof def.params.friendlyFire === 'boolean'
          ? def.params.friendlyFire
          : bal && typeof bal.friendlyFire === 'boolean'
            ? bal.friendlyFire
            : defaults.friendlyFire;

      const fov =
        typeof def.params.fieldOfViewDeg === 'number' && def.params.fieldOfViewDeg > 0 ? def.params.fieldOfViewDeg : 360;
      const hearing =
        typeof def.params.hearingRadius === 'number' && def.params.hearingRadius >= 0 ? def.params.hearingRadius : aggroRadius;
      const path = readPath(def.params.waypoints);
      const loopTo = readLoopTo(def.params.loopTo, path.length);
      const rawMessage = def.params.messagePath as { waypoints?: unknown; loopTo?: unknown; run?: unknown; events?: unknown; ignorePlayer?: unknown } | undefined;
      const messageWay = readPath(rawMessage?.waypoints);
      const messagePath = messageWay.length > 0
        ? { path: messageWay, loopTo: readLoopTo(rawMessage?.loopTo, messageWay.length), run: rawMessage?.run === true,
            events: readEvents(rawMessage?.events), ignorePlayer: rawMessage?.ignorePlayer === true }
        : null;
      const rawSeen = def.params.seenPath as { waypoints?: unknown; loopTo?: unknown; run?: unknown; events?: unknown } | undefined;
      const seenWay = readPath(rawSeen?.waypoints);
      // On its way after seeing her it does not turn on her: it fights once it has reached the end.
      const seenPath = seenWay.length > 0
        ? { path: seenWay, loopTo: readLoopTo(rawSeen?.loopTo, seenWay.length), run: rawSeen?.run === true,
            events: readEvents(rawSeen?.events), ignorePlayer: true }
        : null;

      const pos = new THREE.Vector3(def.position[0], def.position[1], def.position[2]);
      const hangs = typeof def.params.hangsFrom === 'number' && kind?.rfl === CRAWLER_CLASS && this.crawlers !== null;
      if (!hangs) {
        this.nudgeOutOfDeepWater(pos, defaults.capsuleRadius, defaults.capsuleHeight);
        this.ontoFloor(pos);
      }

      const zeroVel = new THREE.Vector3(0, 0, 0);
      if (!hangs) this.collisionWorld.resolveCapsule(
        pos,
        zeroVel,
        defaults.capsuleRadius,
        defaults.capsuleHeight,
        0.2,
        true,
        this._capsuleResult,
      );

      spawned.root.position.copy(pos);
      // The placed rotation can be a pure turn written as (180°, y, 180°). Keep only the yaw it means: setting just
      // rotation.y on such an Euler turns the model mirrored (it faced away from Rynn while the AI faced her).
      spawned.root.rotation.set(def.rotation[0], def.rotation[1], def.rotation[2]);
      const ahead = new THREE.Vector3(0, 0, -1).applyEuler(spawned.root.rotation);
      const facingYaw = Math.atan2(-ahead.x, -ahead.z);
      spawned.root.rotation.set(0, facingYaw, 0);

      // 0x10117c40: the parts of its body its class names hurt where they touch; without them and without a weapon a blow does nothing.
      const parts = kind?.fields['Dmg Inflicting Chans'];
      const armed = spawned.root.getObjectByName('held_weapon') !== undefined;
      const hurtsBy = !kind || armed ? 'weapon' : Array.isArray(parts) && parts.length > 0 ? 'body' : 'nothing';

      const hpBarGroup = new THREE.Group();
      hpBarGroup.position.set(0, defaults.hpBarY, 0);
      hpBarGroup.visible = false;
      const bgMesh = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
      const fillMesh = new THREE.Mesh(this.hpFillGeo, this.hpFillMat);
      fillMesh.position.set(-(HP_BAR_WIDTH - 0.06) * 0.5, 0, 0.005);
      hpBarGroup.add(bgMesh, fillMesh);
      spawned.root.add(hpBarGroup);

      this.animationSystem.registerActor(
        def.id,
        spawned.root,
        spawned.clips,
        {
          bodyPivot: spawned.bodyPivot,
          weaponPivot: spawned.weaponPivot,
        },
      );
      if (this.powers) this.animationSystem.ownClips(def.id, this.powers.ownClips(def.id));

      const enemy: EnemyInternal = {
        id: def.id,
        type: def.type,
        variant,
        state: 'idle',
        position: pos,
        facingYaw,
        hp: maxHp,
        maxHp,
        fullHp,
        damage,
        attackRange,
        attackArcDeg: defaults.attackArcDeg,
        friendlyFire,
        hitRadius: defaults.hitRadius,
        hitHeight: defaults.hitHeight,

        root: spawned.root,
        foe: null,
        hang: null,
        flight: null,
        seeks: false,
        cover: null,
        coverVolume: num(def.params.coverVolume),
        limbLost: false,
        stumps: 0,
        bleedIn: 0,
        disarmed: false,
        search: null,
        lookAgain: 0,
        stood: 0,
        blocked: 0,
        kind,
        act: null,
        powerWait: 0,
        body: null,
        scaredFor: 0,
        runningStrike: null,
        spawnPos: pos.clone(),
        velocity: zeroVel,
        moveSpeed,
        acceleration: bal?.acceleration && bal.acceleration.value > 0 ? bal.acceleration.value : defaults.acceleration,
        attackCooldown,
        attackCooldownJitter: bal?.attackCooldownJitter ? Math.min(1, Math.max(0, bal.attackCooldownJitter.value)) : 0,
        aggroRadiusSq: aggroRadius * aggroRadius,
        leashRadiusSq: breakOff !== null ? breakOff * breakOff : aggroRadius * aggroRadius * 3.24,
        patrolRadius,
        capsuleRadius: defaults.capsuleRadius,
        capsuleHeight: defaults.capsuleHeight,
        // The class's "Armor %" (plate Wartok 40, leather 0); old bundles: 0.6 for plate.
        armorMultiplier: armorPct !== null ? 1 - armorPct / 100 : variant === 'plate' ? 0.6 : 1.0,
        turnRate: turnDeg !== null ? THREE.MathUtils.degToRad(turnDeg) : Infinity,
        turnGain: Number(kind?.fields['Turn Acceleration (rot/s^2)']) > 0 ? Number(kind?.fields['Turn Acceleration (rot/s^2)']) * Math.PI * 2 : Infinity,
        turnSpeed: 0,
        turned: false,
        settled: false,
        climb: 0,
        lag: 0,
        turning: 0,
        turnClipLeft: 0,
        turnClip: 'turn_l',
        walkSpeed: num(def.params.walkSpeed),
        tempo: 1,
        attackWindup: defaults.windup,
        attackDuration: defaults.duration,
        staggerDuration: defaults.stagger,

        attackCooldownTimer: 0,
        clipTimed: false,
        stateTimer: 0,
        deadFor: 0,
        fallSeconds: 0,
        extraIdle: 0,
        rests: true,
        rise: 0,
        upFor: 0,
        meal: null,
        noMealFor: 0,
        lies: false,
        losCheckTimer: Math.random() * LOS_CHECK_INTERVAL,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolPauseTimer: 1.0 + Math.random() * 2.0,
        viewCos: Math.cos(THREE.MathUtils.degToRad(Math.min(360, fov)) / 2),
        hearingRadiusSq: hearing * hearing,
        path: path.length > 0 ? path : null,
        loopTo,
        pathIndex: 0,
        pathRun: false,
        messagePath,
        seenPath,
        defenseChance: pct(def.params.defensePct),
        defenseSpeed: num(def.params.defenseSpeed) ?? 1,
        defenseAttackChance: pct(def.params.defenseAttackPct),
        defendRadiusSq: defendRadius * defendRadius,
        duckTimer: 0,
        pathEvents: readEvents(def.params.pathEvents),
        eventHold: 0,
        pendingEvent: null,
        pathIgnore: false,
        chaseAtEnd: false,
        ignoringPlayer: def.params.holdIgnoringPlayer === true,
        // Exports with senses (v6+) carry the original's paths; an enemy without one stands guard, as in the original.
        wander: !('fieldOfViewDeg' in def.params),
        fleeBelowHp: typeof def.params.fleeBelowHp === 'number' ? def.params.fleeBelowHp : 0,
        drops: Array.isArray(def.params.drops) ? [...(def.params.drops as unknown[])] : [],
        attackDidStrike: false,
        moveClip: 'attack_1',
        reaches: null,
        claws: Array.isArray(kind?.fields['Dmg Inflicting Chans']) ? (kind?.fields['Dmg Inflicting Chans'] as number[]) : [],
        clawParts: null,
        detour: { x: 0, z: 0, left: 0, chosen: 0 },
        way: null,
        brushed: false,
        contact: null,
        weapon: undefined,
        byTouch: hurtsBy === 'body',
        harmless: hurtsBy === 'nothing',
        swing: { share: 1, used: 0 },
        partDamage: null,
        trampleWait: 0,

        hpBarGroup,
        hpBarFill: fillMesh,
      };

      this.enemies.push(enemy);
      this.enemiesById.set(enemy.id, enemy);
      if (kind?.rfl === CRAWLER_CLASS) spawned.root.scale.multiplyScalar(0.9 + Math.random() * 0.2); // 0x100e5020: no two alike
      if (hangs && this.crawlers) {
        enemy.hang = this.crawlers.start(def.params, kind?.fields ?? null, enemy.id, pos.x, pos.z);
        if (enemy.hang) this.crawlers.pose(enemy, enemy.hang);
      }
      if (kind) this.powers?.dressWeapon(enemy, () => this.enemiesById.get(enemy.id) === enemy && enemy.state !== 'dead', () => enemy.state === 'attack' || enemy.runningStrike !== null);
    }
  }

  /**
   * Rynn starts a swing. A creature that sees her, with her inside its class "Defend Radius" and not busy attacking or
   * flinching, ducks (0x10118c30, 0x10119850): at any swing, whoever it is aimed at, and the original asks again every frame of the
   * swing, so a "Defense %" of 50 is as good as certain. The class duck clip runs at its "Defense Speed"; whether the blade meets
   * it down there decides the blade's own way (CombatSystem). After it, "Defense Attack %" lets it strike back at once.
   */
  onPlayerSwing(playerPos: THREE.Vector3): void {
    for (const enemy of this.enemies) {
      if (enemy.defenseChance <= 0 || enemy.duckTimer > 0 || (enemy.state !== 'chase' && enemy.state !== 'idle' && !(enemy.state === 'attack' && enemy.kind && !enemy.attackDidStrike))) continue;
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > enemy.defendRadiusSq || distSq < 1e-4 || Math.abs(enemy.position.y - playerPos.y) > 2) continue;
      const dist = Math.sqrt(distSq);
      const sees = (Math.sin(enemy.facingYaw) * dx + Math.cos(enemy.facingYaw) * dz) / dist >= enemy.viewCos;
      if (!sees || Math.random() >= 1 - (1 - enemy.defenseChance) ** DUCK_ASKED) continue;
      const clip = this.animationSystem.getClipDuration(enemy.id, 'block');
      const away = this.powers?.phaseOut(enemy) ?? null;
      if (away === null && (!clip || clip < 0.1)) continue;
      enemy.duckTimer = away ?? (clip ?? 0) / Math.max(0.2, enemy.defenseSpeed + (Math.random() * 2 - 1) * num0(enemy.kind?.fields['Defense Speed Perturbation'])); // 0x10119af0
      if (enemy.state === 'attack') enemy.state = 'chase'; // 0x10118c30: it breaks off its own swing to duck
      this.powers?.sound(enemy, 'Defense Sounds');
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      this.animationSystem.setGuarding(enemy.id, true);
    }
  }

  /** True while the enemy ducks: only what comes as low as it is meets it (see onPlayerSwing). */
  isDucking(enemyId: string): boolean {
    const enemy = this.enemiesById.get(enemyId);
    return !!enemy && enemy.duckTimer > 0;
  }

  applyDamage(
    enemyId: string,
    amount: number,
    sourceId: string,
    knockDirX: number,
    knockDirZ: number,
    blade = false,
    piercing = false,
  ): boolean {
    const enemy = this.enemiesById.get(enemyId);
    if (!enemy || enemy.state === 'dead') {
      return false;
    }

    let fromBehind = false;
    const unaware = enemy.state === 'idle';
    const routes = this.guided(enemy);
    const unmoved = routes?.ignoresDamage(enemyId) === true; // its way point's "Ignore Damage?"
    if (!unmoved) {
      routes?.leave(enemyId);
      enemy.search = null;
    }
    enemy.ignoringPlayer = false;
    if (enemy.hang?.phase === 'fall') return false; // dead already, it only has to land
    // 0x100b9b50: struck while it is frozen or thawing (not while it still freezes), it bursts, whatever health it had.
    const ice = this.frozen.get(enemyId);
    const bursts = ice !== undefined && ice.age >= ice.freezing;
    // 0x101148e0: whoever struck it last is the one it fights.
    if (enemy.kind && !unmoved) {
      const by = this.enemiesById.get(sourceId) ?? this.flyerFoe(sourceId);
      if (by && by !== enemy && by.state !== 'dead') enemy.foe = by;
      else if (sourceId === 'player' || sourceId === 'arokh') enemy.foe = null;
    }
    // 0x10114c3f: struck while it ducks, "Defense Reduction %" is taken off (75 for one kind of Ebon Knight, 0 for all others).
    const ducked = enemy.duckTimer > 0 ? 1 - Math.min(1, num0(enemy.kind?.fields['Defense Reduction %(0-100)']) / 100) : 1;
    if (enemy.duckTimer > 0) {
      enemy.duckTimer = 0; // struck anyway (from behind, or by another): the duck ends
      this.animationSystem.setGuarding(enemy.id, false);
    }
    // 0x101148e0: struck from behind by someone it has not noticed, it takes the class's "Back Stab %" on top; never from Arokh.
    let dealt = amount * ducked;
    if (enemy.kind && this.powers) {
      const len = Math.hypot(knockDirX, knockDirZ);
      const behind = len > 1e-4 && (-Math.sin(enemy.facingYaw) * knockDirX - Math.cos(enemy.facingYaw) * knockDirZ) / len > 0;
      if (behind && enemy.state === 'idle' && sourceId !== 'arokh') dealt *= 1 + enemy.kind.backStab;
      dealt *= this.powers.curlUp(enemy.kind);
      fromBehind = behind;
    }
    // Weapons and missiles with "Armor Piercing" ignore the class's "Armor %" altogether (0x10114c86).
    const scaled = Math.max(1, Math.round(dealt * (piercing ? 1 : enemy.armorMultiplier)));
    const healthLeft = bursts ? 0 : enemy.hp - scaled;
    enemy.hp = Math.max(0, healthLeft);
    if (bursts) this.onShatter?.(enemy, ice.effect);
    const torn = bursts || this.bleeds?.(enemy, healthLeft, knockDirX, knockDirZ, blade) === true;
    enemy.root.visible = true;

    const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    enemy.hpBarFill.scale.x = Math.max(0.001, ratio);
    // The original shows nothing over enemies: the floating bars stay off (HP is kept for a HUD target bar).
    enemy.hpBarGroup.visible = SHOW_FLOATING_HP_BARS && enemy.hp > 0;

    const kLen = Math.hypot(knockDirX, knockDirZ);
    const kx = kLen > 1e-4 ? knockDirX / kLen : 0;
    const kz = kLen > 1e-4 ? knockDirZ / kLen : 0;

    if (enemy.hp <= 0) {
      this.thaw(enemyId);
      if (enemy.hang && this.crawlers) {
        if (!torn && this.crawlers.killed(enemy, enemy.hang, sourceId)) return true;
        this.crawlers.drop(enemy.hang);
        enemy.hang = null;
      }
      enemy.state = 'dead';
      enemy.stateTimer = 0;
      enemy.velocity.set(0, 0, 0);
      enemy.hpBarGroup.visible = false;
      routes?.leave(enemyId);
      this.powers?.end(enemy);
      if (enemy.kind && this.powers) {
        // 0x10118100: struck from behind it falls forwards, if its class has a clip for that; every clip at its own pace.
        // Taken unawares it has a clip of its own ("Idle Death"); else one of its class's "Death" list, at random.
        const has = (clip: string): boolean => this.animationSystem.getClipDuration(enemy.id, clip) !== null;
        const falls = ['death', 'slump_2', 'slump_3'].filter(has);
        const fall = unaware && has('slump_still') ? 'slump_still' : fromBehind && has('slump_fwd') ? 'slump_fwd' : falls[Math.floor(Math.random() * falls.length)] ?? 'death';
        enemy.fallSeconds = this.animationSystem.getClipDuration(enemy.id, fall) ?? 0.65;
        this.animationSystem.playAction(enemy.id, 'death', enemy.fallSeconds, fall);
        this.powers.sound(enemy, 'Death Sounds');
      } else {
        this.animationSystem.playAction(enemy.id, 'death', 0.65);
      }
      this.disarm(enemy);
      if (torn) enemy.root.visible = false; // nothing is left of it but the pieces
      this.eventBus.emit('enemy:killed', {
        entityId: enemy.id,
        enemyType: enemy.type,
        killerId: sourceId,
      });
      return true;
    }

    if (unmoved) {
      if (enemy.kind && this.powers) this.powers.hurtSound(enemy, scaled);
      return true;
    }
    if (enemy.hang && this.crawlers) {
      this.powers?.hurtSound(enemy, scaled);
      enemy.state = 'chase';
      enemy.stateTimer = 0;
      this.crawlers.struck(enemy, enemy.hang);
      return true;
    }
    if (routes && scaled > 3) this.noises?.make(enemy.position, 'alarm', null, enemy.id); // 0x101148e0: its cry brings others
    // The original flinch plays whole at its recorded speed, and the enemy stays staggered for it; a hit during a
    // flinch does not restart it (Wave 6 timing pass).
    let flinchClip: string = 'hit';
    if (enemy.kind && this.powers) {
      this.powers.hurtSound(enemy, scaled);
      const striking = enemy.state === 'attack' && Math.abs(enemy.stateTimer - enemy.attackWindup) < 0.12;
      const clip = striking || enemy.act?.name === 'teleport' ? null : this.powers.flinchClip(enemy.kind, scaled);
      if (!clip) {
        if (enemy.state === 'idle') { enemy.state = 'chase'; enemy.stateTimer = 0; } // it felt it all the same
        return true;
      }
      if (this.animationSystem.getClipDuration(enemy.id, clip)) flinchClip = clip;
      this.powers.end(enemy);
      enemy.runningStrike = null;
    }
    const flinch = this.animationSystem.getClipDuration(enemy.id, flinchClip);
    if (flinch && flinch > 0.1) enemy.staggerDuration = flinch;
    const restart = enemy.state !== 'stagger';
    enemy.state = 'stagger';
    if (restart) enemy.stateTimer = 0;
    enemy.attackDidStrike = false;
    enemy.moveClip = flinchClip;
    // The flinch itself carries it (the crawler's "knockback" 0.8 m); only old exports, without that way, push it.
    const knockPower = enemy.kind ? 0 : enemy.type === 'enemy_wartok' ? 2.4 : 4.2;
    enemy.velocity.x = kx * knockPower;
    enemy.velocity.z = kz * knockPower;
    if (restart) this.animationSystem.playAction(enemy.id, 'hit', enemy.staggerDuration, flinchClip);
    return true;
  }

  fixedUpdate(
    dt: number,
    rynnPos: THREE.Vector3,
    rynnAlive: boolean,
    onAttack: EnemyAttackCallback,
  ): void {
    let playerPos = rynnPos; // whom each of them is after: Rynn, or another creature that struck it
    let playerAlive = rynnAlive;
    const count = this.enemies.length;
    // How fast Rynn moves: running, jumping and fighting are heard, walking and standing are not.
    if (this.lastPlayerPos) {
      const moved = Math.hypot(playerPos.x - this.lastPlayerPos.x, playerPos.y - this.lastPlayerPos.y, playerPos.z - this.lastPlayerPos.z);
      const speed = dt > 0 ? moved / dt : 0;
      this.playerNoisy = speed > NOISY_SPEED && speed < 40; // a teleport (load, ladder) is not a noise
    } else {
      this.lastPlayerPos = new THREE.Vector3();
    }
    this.lastPlayerPos.copy(playerPos);
    this.noises?.step(dt);
    for (let i = 0; i < count; i += 1) {
      const enemy = this.enemies[i];
      if (enemy.stumps > 0) this.bleed(enemy, dt);
      playerPos = rynnPos;
      playerAlive = rynnAlive;

      if (enemy.hpBarGroup.visible) {
        enemy.hpBarGroup.rotation.y =
          Math.atan2(playerPos.x - enemy.position.x, playerPos.z - enemy.position.z) -
          enemy.facingYaw;
      }

      if (enemy.state === 'dead') {
        this.layDown(enemy, dt, playerPos);
        continue;
      }
      if (!enemy.settled) this.settle(enemy);
      if (!enemy.turned) enemy.turnSpeed = 0;
      enemy.turned = false;

      let dx = playerPos.x - enemy.position.x;
      let dz = playerPos.z - enemy.position.z;
      let distSq = dx * dx + dz * dz;

      if (distSq > this.cullDistSq) {
        enemy.root.visible = false;
        if (enemy.hang) this.crawlers?.hide(enemy.hang);
        continue;
      }
      enemy.root.visible = true;

      const ice = this.frozen.get(enemy.id);
      if (ice !== undefined) {
        enemy.velocity.x = 0;
        enemy.velocity.z = 0;
        const thaws = ice.freezing + ice.frozen;
        const before = ice.age;
        ice.age += dt;
        if (ice.age < thaws + ice.thawing) {
          ice.look.set(ice.age < ice.freezing ? ice.age / ice.freezing : ice.age < thaws ? 1 : 1 - (ice.age - thaws) / ice.thawing);
          if (before < thaws && ice.age >= thaws) this.onThaw?.(enemy, ice.effect);
          continue;
        }
        this.thaw(enemy.id);
      }

      if (enemy.hang && this.crawlers) {
        const hang = enemy.hang;
        const after = playerAlive && (enemy.state === 'chase' || enemy.state === 'attack');
        const now = this.crawlers.step(enemy, hang, dt, playerPos, after, () => this.touches(enemy, playerPos), () => onAttack(enemy));
        if (now === 'busy') continue;
        if (now !== 'hang') {
          enemy.hang = null;
          enemy.stateTimer = 0;
          enemy.state = playerAlive ? 'chase' : 'idle';
          if (now === 'dead') {
            this.applyDamage(enemy.id, 1, hang.killer, 0, 0, false, true);
            continue;
          }
        }
      }

      if (enemy.foe) {
        if (enemy.foe.state === 'dead' || !enemy.foe.root.visible) enemy.foe = null;
        else {
          playerPos = enemy.foe.position;
          playerAlive = true;
          dx = playerPos.x - enemy.position.x;
          dz = playerPos.z - enemy.position.z;
          distSq = dx * dx + dz * dz;
        }
      }

      const routes = this.guided(enemy);
      if (enemy.state === 'idle' && distSq > this.sleepDistSq && routes?.occasion(enemy.id) !== WHEN.message) {
        continue;
      }

      if (enemy.attackCooldownTimer > 0) {
        enemy.attackCooldownTimer = Math.max(0, enemy.attackCooldownTimer - dt);
      }
      if (enemy.kind?.rfl === GIANT_CLASS && playerAlive) this.trample(enemy, dt, playerPos, onAttack);
      this.powers?.tick(enemy, dt, playerPos, enemy.state === 'attack' && enemy.attackDidStrike);
      if (enemy.duckTimer > 0) {
        enemy.duckTimer = Math.max(0, enemy.duckTimer - dt);
        enemy.velocity.x = 0;
        enemy.velocity.z = 0;
        if (enemy.duckTimer > 0) {
          this.animationSystem.setLocomotion(enemy.id, 'idle', 0);
          continue; // crouched: no turning, walking or swinging until the duck ends
        }
        this.animationSystem.setGuarding(enemy.id, false);
        if (Math.random() < enemy.defenseAttackChance) {
          enemy.attackCooldownTimer = 0; // strikes back at once
          const clip = enemy.kind ? this.animationSystem.getClipDuration(enemy.id, 'riposte') : null;
          if (clip && playerAlive && distSq <= enemy.attackRange * enemy.attackRange) this.strikeWith(enemy, 'riposte', clip); // "Defense Attack Animation"
        }
      }
      if (enemy.losCheckTimer > 0) {
        enemy.losCheckTimer -= dt;
      }
      if (enemy.powerWait > 0) enemy.powerWait -= dt;
      enemy.stateTimer += dt;

      const dist = Math.sqrt(Math.max(1e-5, distSq));
      this._toPlayer.set(dx / dist, 0, dz / dist);

      let movingSpeed = 0;

      let running = false;
      let pressing = false;
      const meal = enemy.kind?.rfl === SCAVENGER_CLASS ? this.stepMeal(enemy, dt, distSq, playerPos, playerAlive) : null;
      if (enemy.state !== 'idle') {
        enemy.rests = false;
        enemy.rise = 0;
      }
      if (enemy.rise > 0) {
        this.halt(enemy);
        enemy.rise -= dt;
        if (enemy.rise <= 0) {
          enemy.losCheckTimer = 0;
          enemy.upFor = LOOK_AROUND_S;
        }
      } else if (meal !== null) {
        movingSpeed = meal;
        running = meal > (enemy.walkSpeed ?? enemy.moveSpeed * PATROL_WALK_SHARE) * 1.05;
      } else if (enemy.state === 'idle' && routes) {
        movingSpeed = this.stepRoute(enemy, routes, dt, playerPos, playerAlive, distSq);
        running = movingSpeed > (enemy.walkSpeed ?? enemy.moveSpeed * PATROL_WALK_SHARE) * 1.05;
      } else if (enemy.state === 'idle') {
        if (playerAlive && !enemy.ignoringPlayer && enemy.losCheckTimer <= 0 && this.notices(enemy, distSq, playerPos)) {
          if (this.getsUp(enemy)) {
            // up first, then it looks again
          } else if (enemy.seenPath) {
            this.takePath(enemy, enemy.seenPath); // first sight: its "Player Seen" waypoints first (stays idle)
            enemy.seenPath = null;
            enemy.chaseAtEnd = true;
          } else {
            enemy.state = this.wantsToFlee(enemy) ? (dist < FLEE_AGAIN ? 'flee' : 'idle') : 'chase';
            enemy.stateTimer = 0;
            if (enemy.state === 'chase') this.powers?.sound(enemy, 'I See You Snd');
            this.scare(enemy);
          }
        }
        if (enemy.losCheckTimer <= 0) {
          enemy.losCheckTimer = LOS_CHECK_INTERVAL;
        }

        if (enemy.state === 'idle' && enemy.path) {
          movingSpeed = this.stepPath(enemy, dt);
        } else if (enemy.state === 'idle' && enemy.wander && enemy.patrolRadius > 0.35) {
          if (enemy.patrolPauseTimer > 0) {
            enemy.patrolPauseTimer -= dt;
            enemy.velocity.x *= 0.8;
            enemy.velocity.z *= 0.8;
          } else {
            const tx = enemy.spawnPos.x + Math.cos(enemy.patrolAngle) * enemy.patrolRadius * 0.65;
            const tz = enemy.spawnPos.z + Math.sin(enemy.patrolAngle) * enemy.patrolRadius * 0.65;
            const pdx = tx - enemy.position.x;
            const pdz = tz - enemy.position.z;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist < 0.45) {
              enemy.patrolAngle += 1.9;
              enemy.patrolPauseTimer = 1.6;
              enemy.velocity.x = 0;
              enemy.velocity.z = 0;
            } else {
              const pSpeed = enemy.moveSpeed * 0.42;
              this._moveDir.set(pdx / pDist, 0, pdz / pDist);
              if (this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.65)) {
                enemy.patrolAngle += 2.2;
                enemy.patrolPauseTimer = 0.8;
                enemy.velocity.x = 0;
                enemy.velocity.z = 0;
              } else {
                enemy.velocity.x = this._moveDir.x * pSpeed;
                enemy.velocity.z = this._moveDir.z * pSpeed;
                const yaw = Math.atan2(-this._moveDir.x, -this._moveDir.z);
                this.turnToward(enemy, yaw, 6.0, dt);
                movingSpeed = pSpeed;
              }
            }
          }
        } else if (enemy.state === 'idle') {
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
        }
      } else if (enemy.state === 'chase') {
        if (playerAlive && this.wantsToFlee(enemy)) {
          this.runAway(enemy);
        } else if (playerAlive && this.keepWay(enemy, playerPos, dist) === 'none' && routes?.begin(enemy.id, WHEN.unreachable)) {
          // 0x1011ab20: there is no way to her: its "Player Unreachable" way points, at once.
          enemy.way = null;
          enemy.blocked = 0;
          this.toRoute(enemy);
        } else if (!playerAlive || distSq > enemy.leashRadiusSq) {
          enemy.state = 'idle';
          enemy.stateTimer = 0;
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
          // 0x1011a860: it has beaten her.
          if (!playerAlive && this.rynnHealth() <= 0 && this.powers?.begin(enemy, 'cheer')) enemy.state = 'special';
        } else if (!enemy.foe && this.scare(enemy)) {
          // it runs from Arokh
        } else if ((!enemy.foe || enemy.kind?.rfl !== GIANT_CLASS) && this.powers && enemy.kind && this.powers.consider(enemy, playerPos, dist, Math.sqrt(enemy.aggroRadiusSq), () => this.hasLineOfSight(enemy, playerPos),
          () => !this.isDeepWaterAhead(enemy.position, this._moveDir.copy(this._toPlayer).normalize(), 5))) {
          enemy.state = 'special';
          enemy.runningStrike = null;
          enemy.stateTimer = 0;
        } else if ((!enemy.kind || enemy.kind.hasMelee) && !enemy.runningStrike && dist <= enemy.attackRange * 0.92 && Math.abs(playerPos.y - enemy.position.y) < 2.2 && enemy.attackCooldownTimer <= 0 && this.reaches(enemy, dist) && this.hasLineOfSight(enemy, playerPos)) {
          enemy.state = 'attack';
          enemy.stateTimer = 0;
          enemy.attackDidStrike = false;
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
          // The class lists several "Attack Animations" (Wartok attackLow, attackMed, attack2); it uses one of them
          // per swing (picked at random, estimate), each timed by its own clip. Old bundles: attack_1 only.
          const pick = this.pickAttackClip(enemy, dist);
          enemy.moveClip = pick ?? 'attack_1';
          const anim = pick ?? (enemy.type === 'enemy_wartok' ? 'attack_1' : 'lunge');
          this.powers?.attackSound(enemy);
          // Timed by the original attack clip (Wartok "attackLow" 0.93 s): it plays at its own length, the strike
          // lands at the same share of it as before (estimate), and the next swing may follow when it ends.
          // 'lunge' plays the first of the class "Attack Animations" (attack_1: scavenger "attacklow" 0.60 s, spider
          // "jumpattack"), so all three kinds are timed by attack_1.
          const clipLength = this.animationSystem.getClipDuration(enemy.id, pick ?? 'attack_1');
          if (clipLength && clipLength > 0.1) {
            // 0x10118640: the clip runs at the class's "Attack Speed", a little faster or slower each time.
            const seconds = enemy.kind && this.powers ? this.powers.attackSeconds(enemy.kind, clipLength) : clipLength;
            enemy.attackWindup = seconds * (enemy.attackWindup / Math.max(0.1, enemy.attackDuration));
            enemy.attackDuration = seconds;
            enemy.attackCooldown = 0;
            enemy.clipTimed = true;
          }
          if (anim === 'attack_4' || anim === 'attack_5' || anim === 'attack_6') this.animationSystem.playAction(enemy.id, 'attack_1', enemy.attackDuration, anim);
          else this.animationSystem.playAction(enemy.id, anim, enemy.attackDuration);
        } else {
          this._moveDir.copy(this._toPlayer);
          this.addEnemySeparation(enemy, i, this._moveDir);

          const mLen = Math.hypot(this._moveDir.x, this._moveDir.z);
          if (mLen > 1e-4) {
            this._moveDir.x /= mLen;
            this._moveDir.z /= mLen;
          }

          // Inside its attack radius it has nothing to gain by pushing on: it stands, faces Rynn and waits for its
          // next swing (it ran on the spot against her, or into her, while the cooldown ran).
          enemy.detour.chosen += dt;
          const point = enemy.way?.state === 'found' ? enemy.way.points[enemy.way.at] : undefined;
          const stands = enemy.way?.state === 'none';
          if (stands && enemy.way && (enemy.way.quiet -= dt) <= 0) {
            enemy.way.quiet = TAUNTS_AGAIN_S;
            if (this.powers?.begin(enemy, 'taunt')) enemy.state = 'special';
          }
          if (point) {
            enemy.detour.left = 0;
            this._moveDir.set(point.x - enemy.position.x, 0, point.z - enemy.position.z).normalize();
            if (enemy.brushed) this.steerOff(enemy, this._moveDir);
          } else if (enemy.detour.left > 0) {
            enemy.detour.left -= dt;
            if (enemy.detour.left > DETOUR_PAST_S && this.freeAhead(enemy, dist)) enemy.detour.left = DETOUR_PAST_S;
            this._moveDir.set(enemy.detour.x, 0, enemy.detour.z);
          }
          const inReach = dist <= (enemy.reaches ? Math.min(enemy.attackRange, Math.max(0.8, Math.min(...Object.values(enemy.reaches)))) : enemy.attackRange) * HOLD_FRACTION
            && (dist < PLANS_FROM || this.hasLineOfSight(enemy, playerPos)); // (a long weapon does not reach through a wall)
          if (inReach || stands || this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.55)) {
            this.accelerateTo(enemy, 0, 0, dt);
          } else {
            const pace = dist < EASE_IN_FIGHT ? Math.min(enemy.moveSpeed, dist * EASE_IN) : enemy.moveSpeed;
            this.accelerateTo(enemy, this._moveDir.x * pace, this._moveDir.z * pace, dt);
          }
          this.stepRunningStrike(enemy, dist, playerPos, dt, onAttack);

          const around = (enemy.detour.left > 0 || !!point) && !inReach && !stands;
          const targetYaw = around ? Math.atan2(-this._moveDir.x, -this._moveDir.z) : Math.atan2(-this._toPlayer.x, -this._toPlayer.z);
          this.turnToward(enemy, targetYaw, 9.0, dt);

          pressing = !inReach && !stands;
        }
      } else if (enemy.state === 'attack') {
        if (!this.followClip(enemy, enemy.attackDuration, dt, dist)) {
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
        }
        if (enemy.stateTimer < enemy.attackWindup * 0.65 && playerAlive) {
          const targetYaw = Math.atan2(-this._toPlayer.x, -this._toPlayer.z);
          this.turnToward(enemy, targetYaw, 8.0, dt);
        }
        if (enemy.byTouch) {
          // Without a weapon it hurts with parts of its own body ("Dmg Inflicting Chans", 0x10117c40): only where they really touch her. Scavengers struck
          // her from up to 2.9 m away while this was known of crawlers only (found 26 Dec 2026).
          if (enemy.stateTimer >= enemy.attackWindup && enemy.stateTimer - dt < enemy.attackWindup) this.powers?.blow(enemy, enemy.attackDuration, playerPos);
        } else if (!enemy.attackDidStrike && enemy.stateTimer >= enemy.attackWindup) {
          enemy.attackDidStrike = true;
          enemy.contact = this.weaponOf(enemy) ? 'swing' : null; // here it only meets others and things; Rynn below
          if (!enemy.disarmed && !enemy.harmless) onAttack(enemy); // the weapon is what strikes (0x100e11e0)
          this.powers?.blow(enemy, enemy.attackDuration, playerPos);
        }
        this.strikeByTouch(enemy, enemy.moveClip, enemy.stateTimer / Math.max(0.1, enemy.attackDuration), playerPos, dt, onAttack);
        if (enemy.stateTimer >= enemy.attackDuration) {
          // A2: the class's perturbation spreads the delay between swings (inferred use; the delay itself is an estimate).
          enemy.attackCooldownTimer = enemy.attackCooldown * (1 + (Math.random() * 2 - 1) * enemy.attackCooldownJitter);
          // 0x101184f0: after each blow at another creature "Retaliate" is the chance that it stays with it; else back to Rynn. From a
          // flyer (kind 5) it always turns back; from Arokh (kind 2, like Rynn) never by itself.
          if (enemy.foe && enemy.foe.id !== 'arokh' && (!this.enemiesById.has(enemy.foe.id) || Math.random() > num0(enemy.kind?.fields['Retaliate (0-1)']))) {
            enemy.foe = null;
            playerAlive = rynnAlive;
          }
          enemy.state = playerAlive ? 'chase' : 'idle';
          enemy.stateTimer = 0;
          if (!playerAlive && this.rynnHealth() <= 0 && this.powers?.begin(enemy, 'cheer')) enemy.state = 'special';
          else if (playerAlive && this.powers?.wantsTaunt(enemy, dist) && this.powers.begin(enemy, 'taunt')) enemy.state = 'special';
        }
      } else if (enemy.state === 'special') {
        const powers = this.powers as EnemyPowers;
        const pace = powers.step(enemy, dt, playerPos, (rate) => this.turnToward(enemy, Math.atan2(-this._toPlayer.x, -this._toPlayer.z), rate, dt));
        if (pace === null) {
          enemy.state = playerAlive ? 'chase' : 'idle';
          enemy.stateTimer = 0;
        } else {
          movingSpeed = pace;
        }
        if (enemy.act?.name === 'teleport') {
          enemy.root.position.copy(enemy.position);
          enemy.root.rotation.set(0, enemy.facingYaw + (Number(enemy.root.userData.spin) || 0), 0);
          this.animationSystem.setLocomotion(enemy.id, 'idle', 0);
          continue; // it passes through walls on its way
        }
      } else if (enemy.state === 'stagger') {
        if (!this.followClip(enemy, enemy.staggerDuration, dt, Infinity)) {
          const damp = Math.max(0, 1 - dt * 9.0);
          enemy.velocity.x *= damp;
          enemy.velocity.z *= damp;
        }
        if (enemy.stateTimer >= enemy.staggerDuration) {
          enemy.state = !playerAlive ? 'idle' : 'chase';
          enemy.stateTimer = 0;
          if (playerAlive && this.wantsToFlee(enemy)) this.runAway(enemy);
        }
      } else if (enemy.state === 'flee') {
        movingSpeed = this.stepFlee(enemy, i, dist, dt, playerPos);
      }

      const fromX = enemy.position.x;
      const fromZ = enemy.position.z;
      const heightBefore = enemy.position.y;
      if (enemy.hang && this.crawlers) {
        this.crawlers.creep(enemy, enemy.hang, dt);
        movingSpeed = dt > 0 ? Math.hypot(enemy.position.x - fromX, enemy.position.z - fromZ) / dt : 0;
        this.animationSystem.setLocomotion(enemy.id, movingSpeed <= 0.35 ? 'idle' : enemy.state === 'chase' || running ? 'run' : 'walk', movingSpeed / Math.max(0.1, enemy.moveSpeed));
        continue;
      }
      enemy.velocity.y -= ENEMY_GRAVITY * dt;
      const falling = enemy.velocity.y;
      const fromY = enemy.position.y;
      const goX = enemy.velocity.x * dt;
      const goZ = enemy.velocity.z * dt;
      enemy.position.addScaledVector(enemy.velocity, dt);

      const onLand = this.throughThings(enemy, fromY) || movingSpeed > 0.35 && enemy.stood > 1 && this.overLand(enemy, fromX, fromY, fromZ, goX, goZ);
      if (!onLand) this.collisionWorld.resolveCapsule(
        enemy.position,
        enemy.velocity,
        enemy.capsuleRadius,
        enemy.capsuleHeight,
        CREATURE_STEP_M,
        true,
        this._capsuleResult,
      );
      const landed = this._capsuleResult.grounded && enemy.stood > 1;
      if (this._capsuleResult.grounded) enemy.stood += dt;
      if (falling < -DEADLY_FALL_MS && landed) {
        enemy.root.position.copy(enemy.position);
        this.applyDamage(enemy.id, DEADLY_FALL_DAMAGE, 'fall', 0, 0, false, true);
        if (this.hasDied(enemy)) continue;
      }

      enemy.brushed = this._capsuleResult.hitWall;
      // Its step was turned aside: along what stands in its way it goes on, the way the step was turned.
      if (enemy.state === 'chase' && this._capsuleResult.hitWall && enemy.way?.state !== 'found') {
        const x = enemy.position.x - fromX, z = enemy.position.z - fromZ, went = Math.hypot(x, z), meant = Math.hypot(goX, goZ);
        if (meant > 1e-4 && went < meant * 0.9 && !enemy.way && enemy.kind && dist > PLANS_FROM) enemy.way = this.planner.start(enemy.position, playerPos, Math.sqrt(enemy.aggroRadiusSq), enemy.capsuleRadius);
        if (meant > 1e-4 && went <= meant * 0.3) {
          if (enemy.detour.left <= 0 || enemy.detour.chosen > 0.25) this.chooseSide(enemy, i); // head-on; a side just chosen is kept
        } else if (meant > 1e-4 && went < meant * 0.9) {
          // Not back the way it has just come: it would run to and fro before a long wall.
          const back = enemy.detour.chosen < DETOUR_KEEPS_S && enemy.detour.x * x + enemy.detour.z * z < 0;
          if (enemy.detour.left <= 0) {
            enemy.detour.left = DETOUR_S;
            enemy.detour.chosen = 0;
          }
          if (!back) {
            enemy.detour.x = x / went;
            enemy.detour.z = z / went;
          }
        }
      }

      enemy.root.position.copy(enemy.position);
      // Steps and steep ground: the body follows its feet's height over a moment, it does not leap.
      // A slope is followed at once (else it would sink into the hill), only what comes as a jump is spread.
      const rise = enemy.position.y - heightBefore, jump = rise - enemy.climb;
      enemy.climb = THREE.MathUtils.clamp(rise, -0.15, 0.15);
      if (this._capsuleResult.grounded && enemy.stood > 1 && Math.abs(jump) > 0.05 && Math.abs(jump) < CREATURE_STEP_M + 0.3) enemy.lag -= jump;
      enemy.lag *= Math.exp(-14 * dt);
      enemy.root.position.y += enemy.lag;
      enemy.root.rotation.set(0, enemy.facingYaw, 0);

      if (enemy.state === 'flee' && enemy.flight && dt > 0) {
        const went = Math.hypot(enemy.position.x - fromX, enemy.position.z - fromZ) / dt;
        enemy.flight.stuck = went < 0.35 ? enemy.flight.stuck + dt : 0;
        if (went < 0.35) movingSpeed = 0;
        if (enemy.seeks && !enemy.cover && (this._capsuleResult.hitWall || went < 0.35)) enemy.cover = this.coverAt(enemy);
      }

      // The legs follow how far it really went, not where it wanted to go: pressed against a wall or Rynn, it does
      // not run on the spot.
      if (enemy.state === 'chase' && dt > 0) {
        movingSpeed = Math.min(movingSpeed || enemy.moveSpeed, Math.hypot(enemy.position.x - fromX, enemy.position.z - fromZ) / dt);
        if (movingSpeed < 0.35) movingSpeed = 0;
        enemy.blocked = pressing && movingSpeed === 0 ? enemy.blocked + dt : Math.max(0, enemy.blocked - dt);
      }
      const normSpeed = enemy.moveSpeed > 0 ? movingSpeed / enemy.moveSpeed : 0;
      const still = movingSpeed <= (enemy.walkSpeed !== null ? Math.max(0.2, enemy.walkSpeed * STANDS_BELOW) : 0.35);
      enemy.turning = still && Math.abs(enemy.turnSpeed) > TURN_STEPS_FROM ? enemy.turning + dt : 0;
      enemy.turnClipLeft = still ? enemy.turnClipLeft - dt : 0;
      if (enemy.turning > 0.12 && enemy.turnClipLeft <= 0) { // (not for the moment before it runs off)
        enemy.turnClip = enemy.turnSpeed > 0 ? 'turn_l' : 'turn_r';
        enemy.turnClipLeft = this.animationSystem.getClipDuration(enemy.id, enemy.turnClip) ?? 0;
      }
      if (!still) {
        const walk = enemy.walkSpeed;
        const fast = walk !== null ? movingSpeed > walk * RUNS_ABOVE : enemy.state === 'chase' || enemy.state === 'flee' || running;
        if (walk !== null) {
          // 0x101131f0. Faster than its walk with one clip for both gaits: its speed by its walking speed, nothing else. The tempo comes round to it by its difference a second.
          const slow = movingSpeed <= walk;
          const tempo = !slow && this.animationSystem.oneGait(enemy.id) ? movingSpeed / Math.max(0.1, walk) : Math.max(0.8, (1.2 * movingSpeed) / Math.max(0.1, slow ? walk : enemy.moveSpeed));
          enemy.tempo += (tempo - enemy.tempo) * Math.min(1, dt);
          this.animationSystem.setPace(enemy.id, enemy.tempo);
        }
        this.animationSystem.setLocomotion(enemy.id, fast ? 'run' : 'walk', normSpeed);
      } else if (enemy.turnClipLeft > 0) {
        this.animationSystem.setLocomotion(enemy.id, enemy.turnClip, 0);
      } else {
        this.animationSystem.setLocomotion(enemy.id, enemy.state === 'chase' || enemy.state === 'attack' ? 'stance' : 'idle', 0);
      }
      this.stepExtraIdle(enemy, dt, still && enemy.turnClipLeft <= 0);
    }
  }

  /**
   * Standing about, it scratches itself, looks around, shifts its weight: "Spontaneous Idle Anims", one of the list, then its base idle again.
   * The original rolls "less than 0.1 times the step's length" (0x1011a530), read here as once in ten seconds on average (the condition around it,
   * a flag of the running clip, was not followed).
   */
  private stepExtraIdle(enemy: EnemyInternal, dt: number, still: boolean): void {
    const calm = still && enemy.state === 'idle' && enemy.rise <= 0 && !enemy.meal && !this.guided(enemy)?.active(enemy.id) && !enemy.search;
    if (enemy.extraIdle > 0) {
      enemy.extraIdle -= dt;
      if (!calm) {
        enemy.extraIdle = 0;
        this.animationSystem.endMove(enemy.id);
      }
      return;
    }
    if (!calm) {
      if (enemy.rise <= 0) enemy.rests = false;
    } else if (!enemy.rests) {
      if ((enemy.upFor -= dt) > 0) return;
      enemy.rests = true; // 0x1011a470: "Into Idle", then its resting pose
      const length = this.animationSystem.getClipDuration(enemy.id, 'settle');
      if (length && this.animationSystem.playMove(enemy.id, 'settle', undefined, false, 0.05, 0.25)) enemy.extraIdle = length;
      return;
    }
    const list = enemy.kind?.fields['Spontaneous Idle Anims'];
    if (!calm || !Array.isArray(list) || Math.random() >= dt * 0.1) return;
    const clip = `extra_${1 + Math.floor(Math.random() * list.length)}`;
    const length = this.animationSystem.getClipDuration(enemy.id, clip);
    if (length && this.animationSystem.playMove(enemy.id, clip, undefined, false, 0.05, 0.25)) enemy.extraIdle = length;
  }

  /** It leaves its resting pose, for a fight, a path or a noise: "Out Of Idle" first, if it has one. Then it looks again and decides (0x10117890, 0x1011a530). */
  private getsUp(enemy: EnemyInternal): boolean {
    if (!enemy.rests) return false;
    enemy.rests = false;
    enemy.extraIdle = 0;
    const length = this.animationSystem.getClipDuration(enemy.id, 'rise_up');
    if (!length || !this.animationSystem.playMove(enemy.id, 'rise_up', undefined, false, 0.05, 0.25)) return false;
    enemy.rise = length;
    return true;
  }

  /** Ids of defeated enemies, for a saved game. */
  getDefeatedIds(): string[] {
    return [...this.enemies.filter((e) => e.state === 'dead').map((e) => e.id), ...this.diedUnseen];
  }

  /** Where the bodies lie, for a saved game: [id, x, y, z, yaw]. */
  getBodies(): BodyPlace[] {
    return this.enemies.filter((e) => e.state === 'dead' && e.root.visible).map((e) => [e.id, e.position.x, e.position.y, e.position.z, e.facingYaw]);
  }

  /** For a loaded game, after applyState: they lie where they fell (owner: "you kill [it] in very first location and go to ruins. [It] dissapears"). */
  layBodies(bodies: unknown): void {
    for (const b of Array.isArray(bodies) ? (bodies as BodyPlace[]) : []) {
      const enemy = Array.isArray(b) && b.length === 5 ? this.enemiesById.get(b[0]) : undefined;
      if (!enemy || enemy.state !== 'dead' || !b.slice(1).every((v) => Number.isFinite(v))) continue;
      enemy.position.set(b[1], b[2], b[3]);
      enemy.facingYaw = b[4];
      enemy.root.position.copy(enemy.position);
      enemy.root.rotation.set(0, enemy.facingYaw + (Number(enemy.root.userData.spin) || 0), 0);
      enemy.root.visible = true;
      this.animationSystem.poseDead(enemy.id);
      enemy.deadFor = 60;
    }
  }

  /** For a loaded game: wake what these triggers and messages woke, then take out the enemies already defeated. */
  applyState(firedTriggers: readonly string[], defeated: readonly string[], woken: readonly string[] = []): void {
    for (const id of firedTriggers) {
      if (!this.scripted || !woken.length) this.wakeTargetsNow(id); // older saves kept only the triggers
    }
    for (const id of woken) {
      this.wake([id]);
    }
    for (const id of defeated) {
      const sleeping = this.dormant.get(id);
      if (sleeping) {
        this.dormant.delete(id);
        this.diedUnseen.add(id);
        continue;
      }
      const enemy = this.enemiesById.get(id);
      if (enemy && enemy.state !== 'dead') {
        enemy.hp = 0;
        enemy.state = 'dead';
        enemy.velocity.set(0, 0, 0);
        enemy.hpBarGroup.visible = false;
        enemy.root.visible = false;
      }
    }
  }

  /** Is a body of it there to be struck (the dead, until they are in pieces)? */
  isBody(id: string): boolean {
    const enemy = this.enemiesById.get(id);
    return enemy !== undefined && enemy.state === 'dead' && enemy.root.visible;
  }

  /**
   * The original (0x101148e0): the dead go on taking damage. Every blow draws blood, and once their health is at or below
   * the class's "Gib Cutoff" nothing but pieces is left. Returns true when the body burst.
   */
  strikeBody(id: string, amount: number, dirX: number, dirZ: number, blade: boolean): boolean {
    const enemy = this.enemiesById.get(id);
    if (!enemy || !this.isBody(id)) return false;
    enemy.hp -= Math.max(1, Math.round(amount));
    if (this.bleeds?.(enemy, enemy.hp, dirX, dirZ, blade) !== true) return false;
    enemy.root.visible = false;
    this.takeAway(enemy);
    return true;
  }

  /** Fallen, the body becomes solid where it lies, as soon as nobody stands in it. */
  private layDown(enemy: EnemyInternal, dt: number, playerPos: THREE.Vector3): void {
    if (enemy.lies) {
      if (!enemy.root.visible) this.takeAway(enemy);
      return;
    }
    if (!enemy.root.visible) return;
    enemy.deadFor += dt;
    if (enemy.deadFor < enemy.fallSeconds + 0.2) return;
    const turn = this._corpseTurn.setFromAxisAngle(this._corpseUp.set(0, 1, 0), enemy.facingYaw);
    const back = this._corpseBack.copy(turn).invert();
    const box = this._corpseBox.makeEmpty();
    enemy.root.updateMatrixWorld(true);
    enemy.root.traverse((o) => {
      if (!/^j_\d+_/.test(o.name) || /weapon|sheath/i.test(o.name)) return;
      box.expandByPoint(o.getWorldPosition(this._corpseAt).sub(enemy.position).applyQuaternion(back));
    });
    if (box.isEmpty()) return;
    const near = (at: THREE.Vector3, r: number): boolean => {
      const p = this._corpseAt.copy(at).sub(enemy.position).applyQuaternion(back);
      return p.x > box.min.x - r && p.x < box.max.x + r && p.z > box.min.z - r && p.z < box.max.z + r && Math.abs(p.y) < 2;
    };
    if (near(playerPos, 0.4)) return;
    for (const e of this.enemies) if (e.state !== 'dead' && near(e.position, e.capsuleRadius + 0.05)) return;
    const top = Math.min(CORPSE_TOP, Math.max(0.12, box.max.y));
    const wide = Math.max(0.3, box.max.x - box.min.x);
    const long = Math.max(0.3, box.max.z - box.min.z);
    const geo = new THREE.BoxGeometry(wide, top + CORPSE_ROOT, long);
    // Its sides slope down into the ground like a mound: on a hillside a plain box would be too high a step from below.
    const at = geo.getAttribute('position');
    const out = (top + CORPSE_ROOT) / CORPSE_SIDE;
    for (let k = 0; k < at.count; k += 1) {
      if (at.getY(k) > 0) continue;
      at.setX(k, at.getX(k) + Math.sign(at.getX(k)) * out);
      at.setZ(k, at.getZ(k) + Math.sign(at.getZ(k)) * out);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo);
    mesh.position.set((box.min.x + box.max.x) / 2, (top - CORPSE_ROOT) / 2, (box.min.z + box.max.z) / 2);
    // It lies with the ground: tilted on a hillside.
    const ground = this.collisionWorld.footing(enemy.position.x, enemy.position.y, enemy.position.z, 0.5, 1.5);
    if (ground) turn.premultiply(this._corpseBack.setFromUnitVectors(this._corpseUp.set(0, 1, 0), ground.normal));
    mesh.position.applyQuaternion(turn).add(enemy.position);
    if (ground) mesh.position.y += ground.y - enemy.position.y;
    mesh.quaternion.copy(turn);
    this.collisionWorld.addChunk(`corpse_${enemy.id}`, mesh, false, false, true);
    mesh.geometry.dispose();
    enemy.lies = true;
  }

  private takeAway(enemy: EnemyInternal): void {
    if (!enemy.lies) return;
    enemy.lies = false;
    this.collisionWorld.removeChunk(`corpse_${enemy.id}`);
  }

  private readonly _corpseTurn = new THREE.Quaternion();
  private readonly _corpseBack = new THREE.Quaternion();
  private readonly _corpseUp = new THREE.Vector3();
  private readonly _corpseAt = new THREE.Vector3();
  private readonly _corpseBox = new THREE.Box3();

  getEnemies(): readonly EnemyActor[] {
    return this.enemies;
  }

  /** Arokh on the ground, whom creatures walk round as they do each other (0x10115ca0 asks for kinds 6 and 2). */
  arokhStands: (() => THREE.Vector3 | null) | null = null;

  /** The living creatures that are really there (not those a scene hides), solid for Rynn. */
  *getSolid(): Iterable<EnemyActor> {
    for (const e of this.enemies) if (e.state !== 'dead' && e.root.visible) yield e;
  }

  getAliveCount(): number {
    let alive = 0;
    for (let i = 0; i < this.enemies.length; i += 1) {
      if (this.enemies[i].state !== 'dead') {
        alive += 1;
      }
    }
    return alive;
  }

  getTotalCount(): number {
    return this.enemies.length;
  }

  /** Every living creature in sight, and what it is after (HeadTurn). `rynn` is the middle of her head. */
  *watchers(rynn: THREE.Vector3): Generator<Watcher> {
    const w = this.watcher;
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.hang || !enemy.root.visible || this.frozen.has(enemy.id)) continue;
      w.id = enemy.id;
      w.root = enemy.root;
      w.fields = enemy.kind?.fields;
      const after = !enemy.meal && enemy.state === 'chase' || enemy.state === 'attack' || enemy.state === 'special';
      w.target = !after ? null : enemy.foe ? this._watched.copy(enemy.foe.position).setY(enemy.foe.position.y + enemy.foe.hitHeight * 0.8) : rynn;
      yield w;
    }
  }

  private readonly _watched = new THREE.Vector3();
  private readonly watcher: Watcher = { id: '', root: new THREE.Object3D(), fields: undefined, target: null };

  clear(): void {
    this.lastPlayerPos = null;
    this.playerNoisy = false;
    this.crawlers?.clear();
    this.dormant.clear();
    this.triggerTargets.clear();
    this.triggerMessages.clear();
    this.wokenByMessage.clear();
    this.wokenBy.clear();
    this.moveOnWaking.clear();
    this.diedUnseen.clear();
    for (let i = 0; i < this.enemies.length; i += 1) {
      const enemy = this.enemies[i];
      this.animationSystem.unregisterActor(enemy.id);
      this.takeAway(enemy);
      enemy.root.remove(enemy.hpBarGroup);
    }
    this.enemies.length = 0;
    this.enemiesById.clear();
    this.balls.clear();
  }

  dispose(): void {
    this.unsubTrigger();
    this.clear();
    this.hpBgGeo.dispose();
    this.hpFillGeo.dispose();
    this.hpBgMat.dispose();
    this.hpFillMat.dispose();
  }

  /** The original's senses: seen inside the field of view and aggroRadius with a clear line, or heard all around. */
  private notices(enemy: EnemyInternal, distSq: number, playerPos: THREE.Vector3): boolean {
    if (distSq <= ALWAYS_NOTICED * ALWAYS_NOTICED && !this.guided(enemy)) {
      return true;
    }
    if (this.guided(enemy)) {
      // The original only looks and listens (0x100f4d60, 0x101169e0): behind its back a quiet step is not noticed.
    } else if (this.playerNoisy && distSq <= enemy.hearingRadiusSq) {
      return true;
    }
    if (distSq > enemy.aggroRadiusSq) {
      return false;
    }
    const dist = Math.sqrt(distSq);
    const ahead = (-Math.sin(enemy.facingYaw) * (playerPos.x - enemy.position.x) - Math.cos(enemy.facingYaw) * (playerPos.z - enemy.position.z)) / dist;
    return ahead >= enemy.viewCos && this.hasLineOfSight(enemy, playerPos);
  }

  /**
   * Runs along (vx, vz), whose length is the pace it wants (dragon.rfl 0x10112c70, 0x100cc8a0): what its class's "Acceleration" adds shrinks with
   * what is missing to that pace, so the Scavenger (8 m/s2, 12.8 m/s) has two thirds of it after 1.6 s. Turning sharply it only keeps the speed it
   * has. It never brakes: with another thing to do it stands at once (0x100f42b0), and near its goal the pace itself goes down (EASE_IN).
   */
  private accelerateTo(enemy: EnemyInternal, vx: number, vz: number, dt: number): void {
    const pace = Math.hypot(vx, vz);
    if (pace < 1e-4) {
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      return;
    }
    const x = vx / pace, z = vz / pace;
    let speed = THREE.MathUtils.clamp(enemy.velocity.x * x + enemy.velocity.z * z, 0, pace);
    const turns = Number.isFinite(enemy.turnRate) && Math.abs(enemy.turnSpeed) > enemy.turnRate * TURNS_SHARPLY;
    if (!turns || speed <= pace * 0.1) speed = Math.min(pace, speed + (1 - speed / Math.max(pace, enemy.moveSpeed)) * enemy.acceleration * dt);
    enemy.velocity.x = x * speed;
    enemy.velocity.z = z * speed;
  }

  private readonly planner: WayPlanner;
  private readonly _planned = new THREE.Vector3();

  /** What has become of its way to her (0x101066f0): the search goes on, points are reached, and when she has moved far off it plans anew. */
  private keepWay(enemy: EnemyInternal, goal: THREE.Vector3, dist: number): Way['state'] | null {
    let way = enemy.way;
    if (!way) return null;
    if (way.goal.distanceTo(goal) >= PLANS_ANEW_FROM) {
      way = enemy.way = this.planner.start(enemy.position, goal, Math.sqrt(enemy.aggroRadiusSq), enemy.capsuleRadius);
    }
    if (way.state === 'searching') this.planner.search(way);
    if (way.state === 'found') {
      let to = way.points[way.at];
      while (to && Math.hypot(to.x - enemy.position.x, to.z - enemy.position.z) < WAY_POINT_NEAR) to = way.points[way.at += 1];
      if (!to || enemy.blocked > WAY_STUCK_S) enemy.way = null; // from there it goes straight at her
    }
    // She has come where nothing is between them: the way is of no use any more.
    if (enemy.way && dist < 4 && Math.abs(goal.y - enemy.position.y) < 0.6 && this.freeAhead(enemy, dist, dist)) enemy.way = null;
    return enemy.way?.state ?? null;
  }

  /** It stands before something: off to the side on which the way to her is free sooner. */
  private chooseSide(enemy: EnemyInternal, index: number): void {
    const l = Math.hypot(this._toPlayer.x, this._toPlayer.z) || 1;
    const x = this._toPlayer.x / l, z = this._toPlayer.z / l, r = enemy.capsuleRadius, y = enemy.position.y + CREATURE_STEP_M + 0.2;
    const free = (fx: number, fz: number, dx: number, dz: number, far: number): boolean => {
      this._freeHit.hit = false;
      this.collisionWorld.raycast(this._freeFrom.set(fx, y, fz), this._freeWay.set(dx, 0, dz), far, this._freeHit);
      return !this._freeHit.hit;
    };
    let side = index % 2 === 0 ? 1 : -1, way = 0;
    // Already on its way round and stopped again: the other way.
    const before = enemy.detour.x * -z + enemy.detour.z * x > 0 ? 1 : -1;
    if (enemy.detour.left > 0) side = -before;
    else {
      if (enemy.detour.chosen < DETOUR_KEEPS_S) side = before;
      search: for (let off = r; off <= 7; off += 0.5) {
        for (const s of [side, -side]) {
          const sx = -z * s, sz = x * s;
          if (!free(enemy.position.x, enemy.position.z, sx, sz, off + r) || !free(enemy.position.x + sx * off, enemy.position.z + sz * off, x, z, r + 1)) continue;
          side = s;
          way = off; // as far as the edge: it goes on until it is past it
          break search;
        }
      }
    }
    enemy.detour.x = -z * side;
    enemy.detour.z = x * side;
    enemy.detour.left = DETOUR_S + way / Math.max(1, enemy.moveSpeed);
    enemy.detour.chosen = 0;
  }

  /** A corner is before one of its shoulders: a little to the other side. */
  private steerOff(enemy: EnemyInternal, way: THREE.Vector3): void {
    const { x, z } = way, r = enemy.capsuleRadius;
    let off = 0;
    for (const side of [-1, 1]) {
      this._freeFrom.set(enemy.position.x - z * r * side, enemy.position.y + CREATURE_STEP_M + 0.2, enemy.position.z + x * r * side);
      this._freeHit.hit = false;
      this.collisionWorld.raycast(this._freeFrom, this._freeWay.set(x, 0, z), r + 0.3, this._freeHit);
      if (this._freeHit.hit) off -= side;
    }
    if (off) way.set(x - z * off, 0, z + x * off).normalize();
  }

  /** Nothing is right before it on the straight way to her. */
  private freeAhead(enemy: EnemyInternal, dist: number, far = enemy.capsuleRadius + 0.8): boolean {
    const l = Math.hypot(this._toPlayer.x, this._toPlayer.z) || 1;
    const x = this._toPlayer.x / l, z = this._toPlayer.z / l, r = enemy.capsuleRadius;
    for (const side of [-1, 1]) {
      this._freeFrom.set(enemy.position.x - z * r * side, enemy.position.y + CREATURE_STEP_M + 0.2, enemy.position.z + x * r * side);
      this._freeHit.hit = false;
      this.collisionWorld.raycast(this._freeFrom, this._freeWay.set(x, 0, z), Math.min(dist, far), this._freeHit);
      if (this._freeHit.hit) return false;
    }
    return true;
  }

  private readonly _freeFrom = new THREE.Vector3();
  private readonly _freeWay = new THREE.Vector3();
  private readonly _freeHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  /** The level places some a little over or in their ground; the drop to it was seen when she came near (owner: "fallling into places"). */
  private settle(enemy: EnemyInternal): void {
    enemy.settled = true;
    if (enemy.hang) return;
    const p = enemy.position;
    const f = this.collisionWorld.footing(p.x, p.y, p.z, 1, 3);
    if (!f || f.steep) return;
    p.y = f.y;
    enemy.root.position.y = f.y;
  }

  /** Turns towards yaw smoothly (rate per second), never faster than the class's "Max Turn Speed". */
  private turnToward(enemy: EnemyInternal, yaw: number, rate: number, dt: number): void {
    if (dt <= 0) return;
    const diff = shortestAngleDiff(enemy.facingYaw, yaw);
    const gain = enemy.turnGain;
    // It gathers speed and brakes ("Turn Acceleration (rot/s^2)"): turned round in half a second, the giants looked like toys.
    let want = Number.isFinite(gain) ? Math.sign(diff) * Math.min(Math.abs(diff) * rate, Math.sqrt(2 * gain * Math.abs(diff))) : diff * Math.min(1 / dt, rate);
    want = THREE.MathUtils.clamp(want, -enemy.turnRate, enemy.turnRate);
    enemy.turnSpeed += THREE.MathUtils.clamp(want - enemy.turnSpeed, -gain * dt, gain * dt);
    const step = enemy.turnSpeed * dt;
    if (Math.abs(step) >= Math.abs(diff) && step * diff > 0) { // there
      enemy.facingYaw += diff;
      enemy.turnSpeed = 0;
    } else enemy.facingYaw += step;
    enemy.turned = true;
  }

  /** What it does to those it kills or wounds (Engine: blood). True: its body is torn to pieces. */
  /** The class's own fields, null in bundles without them. */
  classOf(id: string): Record<string, unknown> | null {
    return this.enemies.find((e) => e.id === id)?.kind?.fields ?? null;
  }

  bleeds: ((enemy: EnemyActor, healthLeft: number, dirX: number, dirZ: number, blade: boolean) => boolean) | null = null;
  private healthScale = 1;

  /** Difficulty: creatures have their health times the scale (GameSettings.ts); changed in mid-game they keep their share. */
  setHealthScale(scale: number): void {
    if (scale === this.healthScale) return;
    this.healthScale = scale;
    for (const e of this.enemies) {
      const share = e.hp / Math.max(1, e.maxHp);
      e.maxHp = scaledHealth(e.fullHp, scale);
      if (e.hp > 0) e.hp = e.maxHp * share;
    }
  }

  /** Carries it the way its clip goes, stretched over `seconds`; false when the clip has no way of its own. */
  private followClip(enemy: EnemyInternal, seconds: number, dt: number, dist: number): boolean {
    const way = this.animationSystem.clipTravel(enemy.id, enemy.moveClip);
    if (!way || dt <= 0) return false;
    const pace = way[way.length - 1][0] / Math.max(0.1, seconds);
    const now = travelAt(way, enemy.stateTimer * pace);
    const before = travelAt(way, Math.max(0, enemy.stateTimer - dt) * pace);
    const x = (now[0] - before[0]) / dt;
    let z = (now[1] - before[1]) / dt;
    if (z < 0 && dist < enemy.capsuleRadius + 0.4) z = 0; // it lands on her, not behind her
    const cos = Math.cos(enemy.facingYaw), sin = Math.sin(enemy.facingYaw);
    enemy.velocity.x = x * cos + z * sin;
    enemy.velocity.z = -x * sin + z * cos;
    return true;
  }

  /** Whether one of its attacks gets as far as her. Crawlers know each clip's reach; the others go by "Attack Radius". */
  private reaches(enemy: EnemyInternal, dist: number): boolean {
    const weapon = enemy.byTouch ? null : this.weaponOf(enemy);
    if (!enemy.byTouch && !weapon) return true;
    if (!enemy.reaches) {
      const known = this.reachOf.get((enemy.kind?.cls ?? '') + (enemy.byTouch ? '/body' : ''));
      if (known) enemy.reaches = known;
      else {
        enemy.reaches = {};
        for (const clip of ATTACK_CLIPS) {
          if (this.animationSystem.getClipDuration(enemy.id, clip)) enemy.reaches[clip] = this.animationSystem.clipReach(enemy.id, clip, enemy.claws, weapon ?? undefined) + (weapon ? RYNN_BODY * 0.6 : RYNN_BODY);
        }
        this.reachOf.set((enemy.kind?.cls ?? '') + (enemy.byTouch ? '/body' : ''), enemy.reaches);
      }
    }
    return Object.values(enemy.reaches).some((r) => dist <= r);
  }

  private readonly reachOf = new Map<string, Record<string, number>>();
  private readonly _claw = new THREE.Vector3();
  private readonly _toClaw = new THREE.Matrix4();

  /** The weapon in its hand: the object and points along its longest side (in its own space); null without one. */
  private weaponOf(enemy: EnemyInternal): HeldWeapon | null {
    if (enemy.weapon === undefined) {
      let object: THREE.Object3D | null = null;
      enemy.root.traverse((o) => { if (o.name === 'held_weapon') object ??= o; });
      enemy.weapon = object ? pointsAlong(object) : null;
    }
    return enemy.disarmed ? null : enemy.weapon;
  }

  /**
   * A blow with a weapon hurts Rynn when the weapon gets to her body, and only then (owner, 25 Dec 2026: "wartoks can attack me on distance, without
   * touching me"). `share`: how far the swing is. Between two steps the way of each point counts, not only where it is.
   */
  private strikeByTouch(enemy: EnemyInternal, clip: string, share: number, playerPos: THREE.Vector3, dt: number, onAttack: EnemyAttackCallback): void {
    if (dt <= 0 || (enemy.foe && !enemy.byTouch)) return;
    const weapon = enemy.byTouch ? null : this.weaponOf(enemy);
    if (!weapon && enemy.claws.length === 0) return;
    const fresh = share < enemy.swing.share;
    if (fresh) enemy.swing.used = 0;
    enemy.swing.share = share;
    let touches = false;
    for (let i = 0; weapon && i < weapon.points.length; i += 1) {
      const now = weapon.object.localToWorld(this._claw.copy(weapon.points[i]));
      const was = weapon.last[i];
      if (fresh) was.copy(now);
      for (let k = 0; k <= 3 && !touches; k += 1) {
        const u = k / 3;
        const x = was.x + (now.x - was.x) * u, y = was.y + (now.y - was.y) * u, z = was.z + (now.z - was.z) * u;
        const at = Math.max(playerPos.y + 0.15, Math.min(playerPos.y + 1.55, y));
        touches = Math.hypot(x - playerPos.x, y - at, z - playerPos.z) < RYNN_BODY + WEAPON_SIZE;
      }
      was.copy(now);
    }
    // Each strike of the clip (0x100fe770) hurts once, by the weapon or by a part of its body, whichever is there first (0x10100c20, 0x10100c70).
    const strikes = this.strikesOf(enemy, clip);
    const which = strikes.findIndex(([from, to], n) => share >= from && share <= to && (enemy.swing.used & (1 << n)) === 0);
    if (which < 0) return;
    const byPart = !touches && enemy.claws.length > 0 && this.touches(enemy, playerPos);
    if (!touches && !byPart) return;
    strikes.forEach(([from, to], n) => { if (share >= from && share <= to) enemy.swing.used |= 1 << n; });
    enemy.attackDidStrike = enemy.attackDidStrike || enemy.byTouch;
    enemy.partDamage = byPart ? num0(enemy.kind?.fields['Damage To Inflict']) : null;
    enemy.contact = 'touched';
    onAttack(enemy);
    enemy.partDamage = null;
    enemy.contact = weapon ? 'swing' : null;
  }

  /** Dragons, drones and succubi, whom creatures on the ground can fight too. */
  flyers: { find(id: string): { root: THREE.Object3D; dead: boolean; radius: number } | null; hurt(id: string, amount: number, by: string): void } | null = null;

  private flyerFoe(id: string): EnemyInternal | null {
    const f = this.flyers?.find(id);
    if (!f) return null;
    // Only what a foe is asked for: where it is, whether it lives and is there.
    return { id, root: f.root, position: f.root.position, hitHeight: 0, hitRadius: f.radius, get state() { return f.dead ? 'dead' : 'chase'; } } as unknown as EnemyInternal;
  }

  private trample(enemy: EnemyInternal, dt: number, playerPos: THREE.Vector3, onAttack: EnemyAttackCallback): void {
    enemy.trampleWait = Math.max(0, enemy.trampleWait - dt);
    if (enemy.trampleWait > 0 || enemy.foe || enemy.claws.length === 0 || (enemy.state !== 'chase' && enemy.state !== 'idle')) return;
    if (Math.hypot(enemy.velocity.x, enemy.velocity.z) < 0.4 || !this.touches(enemy, playerPos)) return;
    enemy.trampleWait = TRAMPLE_S;
    enemy.partDamage = num0(enemy.kind?.fields['Damage To Inflict']);
    enemy.contact = 'touched';
    onAttack(enemy);
    enemy.partDamage = null;
    enemy.contact = null;
  }

  /** The strikes of one of its clips, looked up once per class. A clip in which nothing gets fast enough has none, and does not hurt. */
  private strikesOf(enemy: EnemyInternal, clip: string): [number, number][] {
    const key = `${enemy.kind?.cls ?? enemy.type}/${enemy.byTouch}/${clip}`;
    let known = this.strikesAt.get(key);
    if (!known) {
      const hand = Number(enemy.kind?.fields['Weapon Channel'] ?? -1);
      known = this.animationSystem.clipStrikes(enemy.id, clip, enemy.byTouch || hand < 0 ? enemy.claws : [hand, ...enemy.claws]);
      this.strikesAt.set(key, known);
    }
    return known;
  }

  private readonly strikesAt = new Map<string, [number, number][]>();

  /**
   * One of the parts it hurts with ("Dmg Inflicting Chans") is at Rynn's body. The original tests the parts of the model itself (0x10117c40); here
   * each is the box round the skin that hangs on its joint.
   */
  private touches(enemy: EnemyInternal, playerPos: THREE.Vector3): boolean {
    for (const { joint, box } of (enemy.clawParts ??= clawParts(enemy.root, enemy.claws))) {
      this._toClaw.copy(joint.matrixWorld);
      const size = this._toClaw.getMaxScaleOnAxis();
      this._toClaw.invert();
      for (let up = 0.2; up <= 1.5; up += 0.13) {
        this._claw.set(playerPos.x, playerPos.y + up, playerPos.z).applyMatrix4(this._toClaw);
        if (box.distanceToPoint(this._claw) * size < RYNN_BODY) return true;
      }
    }
    return false;
  }

  /** One of its exported attack clips (all the class lists, attack_1..attack_6), at random; null when it has fewer than two. */
  private pickAttackClip(enemy: EnemyInternal, dist: number): (typeof ATTACK_CLIPS)[number] | null {
    const keys = ATTACK_CLIPS.filter((k) => {
      const d = this.animationSystem.getClipDuration(enemy.id, k);
      return typeof d === 'number' && d > 0.1;
    });
    if (enemy.reaches) {
      const near = keys.filter((k) => dist <= (enemy.reaches as Record<string, number>)[k]);
      if (enemy.kind && this.powers && keys.length > 1 && !enemy.byTouch) {
        const own = keys[this.powers.pickAttack(enemy.kind, keys.length, enemy.hp / Math.max(1, enemy.maxHp), this.rynnHealth())];
        if (near.includes(own)) return own;
      }
      return near[Math.floor(Math.random() * near.length)] ?? null;
    }
    if (keys.length < 2) return null;
    if (enemy.kind && this.powers) return keys[this.powers.pickAttack(enemy.kind, keys.length, enemy.hp / Math.max(1, enemy.maxHp), this.rynnHealth())];
    return keys[Math.floor(Math.random() * keys.length)];
  }

  /** Rynn comes on Arokh: orcs and trolls run (0x1010f070). */
  private scare(enemy: EnemyInternal): boolean {
    if (!this.arokhComes || !this.powers || !this.powers.fearsArokh(enemy.kind) || !enemy.kind) return false;
    this.panic(enemy, true);
    return true;
  }

  /**
   * An orc or troll loses its nerve (0x1010f2e0): with its "Cower Percentage" it cowers where it stands, else it runs
   * (0x1010f550). With its "Seek Cover Percentage" it hides behind the first big thing it runs into (stepPanic).
   */
  private panic(enemy: EnemyInternal, mayCower: boolean): void {
    if (!this.powers || !enemy.kind) return;
    enemy.stateTimer = 0;
    enemy.runningStrike = null;
    enemy.flight = null;
    enemy.cover = null;
    // One roll for all three: it cowers, just runs ("Flee Percentage") or runs for cover.
    const roll = Math.random() * 100;
    const cowers = num0(enemy.kind.fields['Cower Percentage(0-100)']);
    const runs = cowers + num0(enemy.kind.fields['Flee Percentage(0-100)']);
    enemy.seeks = mayCower && enemy.coverVolume !== null && roll >= runs && roll < runs + num0(enemy.kind.fields['Seek Cover Percentage(0-100)']);
    if (mayCower && roll < cowers && this.powers.begin(enemy, 'cringe')) {
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      enemy.state = 'special';
      return;
    }
    enemy.state = 'flee';
    enemy.scaredFor = this.powers.fleeSeconds(enemy.kind);
    this.powers.sound(enemy, 'Flee Sound');
    if (this.guided(enemy)?.begin(enemy.id, WHEN.fleeing)) this.toRoute(enemy);
  }

  /** A ball of a dragon's breath flies here: orcs and trolls within "Missile Reaction Dist" run (0x100f5580, 0x1010ef90). */
  missileNear(at: THREE.Vector3): void {
    for (const enemy of this.enemies) {
      if (enemy.kind?.rfl !== ORC_CLASS || enemy.state === 'dead' || enemy.scaredFor > 0 || this.frozen.has(enemy.id) || !enemy.root.visible) continue;
      const reach = num0(enemy.kind.fields['Missile Reaction Dist (lu)']) * 4;
      if (enemy.position.distanceToSquared(at) >= reach * reach || this.guided(enemy)?.occasion(enemy.id) === WHEN.fleeing) continue;
      if (enemy.state === 'special') this.powers?.end(enemy);
      this.panic(enemy, false);
    }
  }

  private arokhComes = false;
  /** The one they hunt is riding Arokh, and he is in the air (object + 0x70 is 0 from his take-off to his landing); on the ground they fight him. */
  setRiding(riding: boolean): void {
    this.arokhComes = riding;
  }

  /** Starts one swing with this clip, timed by it. */
  private strikeWith(enemy: EnemyInternal, clip: string, length: number): void {
    const seconds = enemy.kind && this.powers ? this.powers.attackSeconds(enemy.kind, length) : length;
    enemy.state = 'attack';
    enemy.moveClip = clip;
    enemy.stateTimer = 0;
    enemy.attackDidStrike = false;
    enemy.attackWindup = seconds * (enemy.attackWindup / Math.max(0.1, enemy.attackDuration));
    enemy.attackDuration = seconds;
    enemy.attackCooldown = 0;
    enemy.clipTimed = true;
    this.powers?.attackSound(enemy);
    this.animationSystem.playAction(enemy.id, 'attack_1', seconds, clip);
  }

  /**
   * 0x10118640: too far for a standing blow it swings on the run, legs running, arms striking ("Upper Body Attacks",
   * "Upper Body Channel"), if it will be in reach by then.
   */
  private stepRunningStrike(enemy: EnemyInternal, dist: number, playerPos: THREE.Vector3, dt: number, onAttack: EnemyAttackCallback): void {
    const k = enemy.kind;
    if (!k?.upperJoint || !this.powers) return;
    const run = enemy.runningStrike;
    if (run) {
      const before = run.left;
      run.left -= dt;
      if (!enemy.byTouch && before > run.at && run.left <= run.at && dist <= enemy.attackRange && !enemy.disarmed && !enemy.harmless) {
        enemy.contact = this.weaponOf(enemy) ? 'swing' : null;
        onAttack(enemy);
      }
      this.strikeByTouch(enemy, 'ub_strike', 1 - run.left / Math.max(0.1, run.seconds), playerPos, dt, onAttack);
      if (run.left <= 0) {
        enemy.runningStrike = null;
        enemy.attackCooldownTimer = Math.max(enemy.attackCooldownTimer, 0.3);
      }
      return;
    }
    const speed = Math.hypot(enemy.velocity.x, enemy.velocity.z);
    if (speed < enemy.moveSpeed * 0.6 || dist <= enemy.attackRange || dist > enemy.attackRange + k.runningReach + speed * 0.4
      || Math.abs(playerPos.y - enemy.position.y) > 2.2 || enemy.attackCooldownTimer > 0) return;
    const clip = this.animationSystem.getClipDuration(enemy.id, 'ub_strike');
    if (!clip) return;
    const seconds = this.powers.attackSeconds(k, clip);
    enemy.runningStrike = { left: seconds, seconds, at: seconds * (1 - enemy.attackWindup / Math.max(0.1, enemy.attackDuration)) };
    this.powers.attackSound(enemy);
    this.animationSystem.playUpperBody(enemy.id, 'ub_strike', seconds, k.upperJoint);
  }

  /** Idle by the original's rules: its way points, what it sees, what it hears. Returns how fast it goes. */
  private stepRoute(enemy: EnemyInternal, routes: EnemyRoutes, dt: number, playerPos: THREE.Vector3, playerAlive: boolean, distSq: number): number {
    const id = enemy.id;
    const occasion = routes.occasion(id);
    const hunting = occasion === WHEN.seen || occasion === WHEN.unreachable;
    const fleeing = occasion === WHEN.fleeing;
    if (playerAlive && !hunting && !fleeing && !routes.blind(id) && enemy.losCheckTimer <= 0) {
      enemy.losCheckTimer = LOS_CHECK_INTERVAL;
      if (this.notices(enemy, distSq, playerPos)) {
        if (this.getsUp(enemy)) return 0;
        enemy.search = null;
        if (this.wantsToFlee(enemy)) {
          if (distSq < FLEE_AGAIN * FLEE_AGAIN) this.runAway(enemy);
          return 0;
        }
        this.powers?.sound(enemy, 'I See You Snd');
        this.noises?.make(enemy.position, 'alarm', null, id);
        if (this.scare(enemy)) return 0;
        if (routes.sees(id) === 'fight') this.fight(enemy, routes);
        return 0;
      }
    }
    if (routes.asleep(id) || (!hunting && !fleeing && !routes.blind(id))) {
      const noise = num0(enemy.kind?.fields['Ignore Sounds']) === 1 ? null : this.noises?.heard(id, enemy.position, Math.sqrt(enemy.hearingRadiusSq), dt);
      if (noise && routes.asleep(id)) {
        this.wokenBy.set(id, noise);
        routes.rouse(id);
      } else if (noise && !enemy.search) this.lookInto(enemy, routes, noise);
    }
    if (enemy.search) return this.getsUp(enemy) ? 0 : this.stepSearch(enemy, enemy.search, dt);
    if (!routes.active(id)) {
      this.halt(enemy);
      enemy.lookAgain -= dt;
      if (enemy.lookAgain <= 0) {
        enemy.lookAgain = LOOK_AGAIN_S * (1 + Math.random());
        if (routes.begin(id, WHEN.idle)) this.getsUp(enemy);
      }
      return 0;
    }
    if (!routes.asleep(id) && this.getsUp(enemy)) return 0;
    const step = routes.step(id, enemy.position, dt, hunting, distSq <= enemy.attackRange * enemy.attackRange);
    if (step.do === 'go') return this.goTo(enemy, step.to, step.run, dt);
    this.halt(enemy);
    if (step.do === 'fight') this.fight(enemy, routes);
    else if (step.do === 'over' && fleeing) enemy.state = 'flee';
    else if (step.do === 'awake') {
      // "Investigate upon awaking %": it looks for what woke it, else it goes on with its rounds.
      const heard = this.wokenBy.get(id);
      this.wokenBy.delete(id);
      if (heard && Math.random() * 100 < num0(enemy.kind?.fields['Investigate upon awaking %(0-100)'])) this.lookInto(enemy, routes, heard);
      else routes.onward(id);
    }
    return 0;
  }

  private readonly wokenBy = new Map<string, Noise>();

  private fight(enemy: EnemyInternal, routes: EnemyRoutes): void {
    routes.leave(enemy.id);
    enemy.search = null;
    enemy.state = 'chase';
    enemy.stateTimer = 0;
    enemy.blocked = 0;
    enemy.way = null;
  }

  /** It runs from her: by its "Fleeing" way points if it has any (0x1010f550). */
  private runAway(enemy: EnemyInternal): void {
    enemy.stateTimer = 0;
    if (enemy.kind?.rfl === ORC_CLASS && this.powers) {
      this.panic(enemy, true);
      return;
    }
    if (this.guided(enemy)?.begin(enemy.id, WHEN.fleeing)) this.toRoute(enemy);
    else enemy.state = 'flee';
  }

  /** 0x10112560: a rustle it walks to, an alarm it runs to; both make it call out. A call it follows. */
  private lookInto(enemy: EnemyInternal, routes: EnemyRoutes, noise: Noise): void {
    routes.leave(enemy.id);
    const at = new THREE.Vector3(noise.x, noise.y, noise.z);
    if (noise.kind === 'huh' || noise.kind === 'there') {
      const leader = noise.source ? this.enemiesById.get(noise.source) ?? null : null;
      enemy.search = { at, run: noise.kind === 'there', left: FOLLOW_S, leader };
      return;
    }
    const alarm = noise.kind === 'alarm';
    enemy.search = { at, run: alarm, left: SEARCH_S, leader: null };
    this.powers?.sound(enemy, alarm ? 'I See You Snd' : 'I Hear You Snd');
    this.noises?.make(enemy.position, alarm ? 'there' : 'huh', null, enemy.id);
  }

  private stepSearch(enemy: EnemyInternal, search: Search, dt: number): number {
    search.left -= dt;
    if (search.leader && search.leader.state !== 'dead') search.at.copy(search.leader.position);
    const way = Math.hypot(search.at.x - enemy.position.x, search.at.z - enemy.position.z);
    const near = SEARCH_NEAR + (search.leader ? search.leader.capsuleRadius + enemy.capsuleRadius : 0);
    if (search.left <= 0 || (way <= near && !search.leader)) {
      enemy.search = null;
      enemy.lookAgain = LOOK_AGAIN_S * (1 + Math.random());
      this.halt(enemy);
      return 0;
    }
    if (way > near) return this.goTo(enemy, search.at, search.run, dt);
    this.halt(enemy);
    return 0;
  }

  private halt(enemy: EnemyInternal): void {
    enemy.velocity.x *= 0.8;
    enemy.velocity.z *= 0.8;
  }

  /**
   * A scavenger that sees nobody eats what lies about (0x1010ace0, 0x1010c8d0): the nearest body within its "Detect Radius", also Rynn's own.
   * It runs there, waddles from its "Approach Radius" on (0x1010b360), feeds once within the "Feeding Radius" (0x1010ad20), waits for its
   * "Feeding Break" and up to half of it more (0x1010afa0), and feeds again. Null: it does something else.
   */
  private stepMeal(enemy: EnemyInternal, dt: number, distSq: number, playerPos: THREE.Vector3, playerAlive: boolean): number | null {
    if (enemy.noMealFor > 0) enemy.noMealFor -= dt;
    const f = enemy.kind?.fields;
    if (f && playerAlive && enemy.state === 'chase') {
      const bite = this.quickBite(enemy, f, dt, distSq);
      if (bite) return 0;
    }
    const seen = enemy.state === 'idle' && playerAlive && !enemy.ignoringPlayer && enemy.losCheckTimer <= 0 && this.notices(enemy, distSq, playerPos);
    if (!f || enemy.state !== 'idle' || enemy.seenPath || enemy.search || enemy.noMealFor > 0 || seen) {
      this.endMeal(enemy);
      return null; // the usual thoughts follow, and see her too
    }
    const rynn = !playerAlive && this.rynnHealth() <= 0;
    if (enemy.meal && !(enemy.meal.body ? enemy.meal.body.state === 'dead' && enemy.meal.body.root.visible : rynn)) this.endMeal(enemy);
    if (!enemy.meal) {
      if (enemy.losCheckTimer > 0) return null;
      const reach = num0(f['Detect Radius (lu)']) * 4;
      let best = reach * reach, body: EnemyInternal | null = null, found = false;
      if (rynn && distSq < best) { best = distSq; found = true; }
      for (const other of this.enemies) {
        if (other === enemy || other.state !== 'dead' || !other.root.visible) continue;
        const d = other.position.distanceToSquared(enemy.position);
        if (d < best) { best = d; body = other; found = true; }
      }
      if (!found) return null;
      enemy.meal = { body, does: 'go', left: 0, nearest: Infinity, stuck: 0 };
    }
    if (enemy.losCheckTimer <= 0) enemy.losCheckTimer = LOS_CHECK_INTERVAL;
    const meal = enemy.meal, at = meal.body ? meal.body.position : playerPos;
    const far = at.distanceTo(enemy.position), near = Math.max(1, num0(f['Feeding Radius (lu)']) * 4);
    meal.left -= dt;
    if (meal.does === 'feed') {
      this.halt(enemy);
      if (meal.left > 0) return 0;
      const wait = num0(f['Feeding Break(s)']);
      meal.does = 'pause';
      meal.left = wait * (1 + Math.random() * 0.5);
    }
    if (far <= near * (meal.does === 'pause' ? 1.1 : 1)) { // 1.2 times the square
      this.halt(enemy);
      this.turnToward(enemy, Math.atan2(-(at.x - enemy.position.x), -(at.z - enemy.position.z)), 6.0, dt);
      if (meal.left > 0) return 0;
      const length = this.animationSystem.getClipDuration(enemy.id, 'feed');
      if (length && this.animationSystem.playMove(enemy.id, 'feed', undefined, false, 0.05, 0.25)) {
        meal.does = 'feed';
        enemy.extraIdle = 0;
        meal.left = length;
      } else meal.left = 1;
      return 0;
    }
    meal.does = 'go';
    if (far < meal.nearest - 0.1) {
      meal.nearest = far;
      meal.stuck = 0;
    } else if ((meal.stuck += dt) > 2) {
      this.endMeal(enemy);
      enemy.noMealFor = MEAL_GIVEN_UP_S;
      return null;
    }
    return this.goTo(enemy, at, far > num0(f['Approach Radius (lu)']) * 4, dt);
  }

  /** Between two blows it eats from a body that lies beside it: "Grab Quick Bite Percent" with every picture (0x1010be50). True while it does. */
  private quickBite(enemy: EnemyInternal, f: Record<string, unknown>, dt: number, distSq: number): boolean {
    if (enemy.meal?.does === 'feed') {
      enemy.meal.left -= dt;
      this.halt(enemy);
      return enemy.meal.left > 0;
    }
    const chance = num0(f['Grab Quick Bite Percent (0-100)']) / 100;
    if (enemy.attackCooldownTimer <= 0 || distSq > enemy.attackRange * enemy.attackRange || Math.random() >= 1 - Math.pow(1 - chance, dt * 30)) return false;
    const near = Math.max(1, num0(f['Feeding Radius (lu)']) * 4);
    const body = this.enemies.find((o) => o !== enemy && o.state === 'dead' && o.root.visible && o.position.distanceToSquared(enemy.position) <= near * near);
    const length = body ? this.animationSystem.getClipDuration(enemy.id, 'feed') : null;
    if (!body || !length || !this.animationSystem.playMove(enemy.id, 'feed', undefined, false, 0.05, 0.25)) return false;
    enemy.meal = { body, does: 'feed', left: length, nearest: Infinity, stuck: 0 };
    this.halt(enemy);
    return true;
  }

  private endMeal(enemy: EnemyInternal): void {
    if (enemy.meal?.does === 'feed') this.animationSystem.endMove(enemy.id);
    enemy.meal = null;
  }

  /** Walks or runs straight to a place; stands before deep water. */
  private goTo(enemy: EnemyInternal, to: THREE.Vector3, run: boolean, dt: number): number {
    const dx = to.x - enemy.position.x;
    const dz = to.z - enemy.position.z;
    const way = Math.max(1e-4, Math.hypot(dx, dz));
    this._moveDir.set(dx / way, 0, dz / way);
    if (this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.65)) {
      this.halt(enemy);
      return 0;
    }
    const pace = Math.min(run ? enemy.moveSpeed : enemy.walkSpeed ?? enemy.moveSpeed * PATROL_WALK_SHARE, way / Math.max(dt, 1e-3));
    const blend = Math.min(1, dt * 8.0);
    enemy.velocity.x += (this._moveDir.x * pace - enemy.velocity.x) * blend;
    enemy.velocity.z += (this._moveDir.z * pace - enemy.velocity.z) * blend;
    const over = (way * EASE_IN) / Math.max(1e-4, Math.hypot(enemy.velocity.x, enemy.velocity.z));
    if (over < 1) {
      enemy.velocity.x *= over;
      enemy.velocity.z *= over;
    }
    this.turnToward(enemy, Math.atan2(-this._moveDir.x, -this._moveDir.z), 6.0, dt);
    // Pressed against something its legs stand still.
    return Math.min(pace, Math.hypot(enemy.velocity.x, enemy.velocity.z));
  }

  /**
   * Only orcs and trolls run when they have little health left (0x1010f070). Every creature carries the number, but the code of the others
   * never reads it: scavengers used to run off after one hit (owner, 26 Dec 2026: "enemies are running away from you? original?").
   */
  private wantsToFlee(enemy: EnemyInternal): boolean {
    if (enemy.kind && enemy.kind.rfl !== ORC_CLASS) return false;
    return enemy.fleeBelowHp > 0 && enemy.hp <= enemy.fleeBelowHp;
  }

  /** Walks the patrol path: next waypoint when near; at the end it continues at loopTo, or stays at the last one. */
  private stepPath(enemy: EnemyInternal, dt: number): number {
    const path = enemy.path as THREE.Vector3[];
    if (enemy.eventHold > 0) {
      // A scripted stop (waving others over, pounding a boulder loose): it stands, then sends its message.
      enemy.velocity.x *= 0.8;
      enemy.velocity.z *= 0.8;
      enemy.eventHold -= dt;
      if (enemy.eventHold <= 0 && enemy.pendingEvent) {
        const ev = enemy.pendingEvent;
        enemy.pendingEvent = null;
        this.waypointEventHandler?.(ev.targets, ev.message);
      }
      return 0;
    }
    if (enemy.pathIndex >= path.length) {
      if (enemy.pathIgnore) {
        enemy.pathIgnore = false;
        enemy.ignoringPlayer = false; // the scripted walk is over: it notices Rynn again
      }
      if (enemy.chaseAtEnd) {
        enemy.chaseAtEnd = false; // it saw her before its "Player Seen" walk: now it fights (left to its leash)
        enemy.state = 'chase';
        enemy.stateTimer = 0;
      }
      enemy.velocity.x *= 0.8;
      enemy.velocity.z *= 0.8;
      return 0;
    }
    const target = path[enemy.pathIndex];
    const pdx = target.x - enemy.position.x;
    const pdz = target.z - enemy.position.z;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist < WAYPOINT_REACHED) {
      const ev = enemy.pathEvents?.get(enemy.pathIndex);
      if (ev) {
        enemy.pendingEvent = ev;
        enemy.eventHold = Math.max(dt, ev.hold);
      }
      enemy.pathIndex += 1;
      if (enemy.pathIndex >= path.length && enemy.loopTo !== null) {
        enemy.pathIndex = enemy.loopTo;
      }
      return 0;
    }
    const pSpeed = enemy.pathRun ? enemy.moveSpeed : enemy.walkSpeed ?? enemy.moveSpeed * PATROL_WALK_SHARE;
    this._moveDir.set(pdx / pDist, 0, pdz / pDist);
    if (this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.65)) {
      enemy.pathIndex = enemy.loopTo ?? path.length; // the way is flooded: give up this leg
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      return 0;
    }
    const blend = Math.min(1, dt * 8.0);
    enemy.velocity.x += (this._moveDir.x * pSpeed - enemy.velocity.x) * blend;
    enemy.velocity.z += (this._moveDir.z * pSpeed - enemy.velocity.z) * blend;
    const yaw = Math.atan2(-this._moveDir.x, -this._moveDir.z);
    this.turnToward(enemy, yaw, 6.0, dt);
    return pSpeed;
  }

  /** Runs straight away from Rynn until she is FLEE_SAFE away; then it stands, watching her. */
  /**
   * 0x1010f8c0: away from her, as far again as she is, with a random "Flee Pertubation" to the side, thought over every
   * "Flee Perturb Period". There, or stuck for 0.3 s, it cowers; after its "Flee Time Limit" it comes to its senses, but
   * never once it has lost a limb. With a cover it goes to the side away from her, for as long as the thing is there.
   */
  private stepPanic(enemy: EnemyInternal, f: Record<string, unknown>, dt: number, from: THREE.Vector3): number {
    enemy.scaredFor -= dt;
    if (enemy.scaredFor <= 0 && !enemy.limbLost) {
      enemy.scaredFor = 0;
      enemy.flight = null;
      enemy.seeks = false;
      enemy.cover = null;
      enemy.state = 'idle';
      enemy.stateTimer = 0;
      this.halt(enemy);
      return 0;
    }
    if (enemy.cover && !this.coverStands(enemy.cover)) {
      enemy.cover = null;
      enemy.flight = null;
    }
    if (enemy.cover) {
      const { at, radius } = enemy.cover;
      const far = Math.max(1e-3, Math.hypot(from.x - at[0], from.y - at[1], from.z - at[2]));
      const flight = (enemy.flight ??= { x: 0, z: 0, again: 0, stuck: 0 });
      flight.x = at[0] - ((from.x - at[0]) / far) * radius;
      flight.z = at[2] - ((from.z - at[2]) / far) * radius;
    } else if (!enemy.flight || (enemy.flight.again <= 0 && enemy.scaredFor > 0)) {
      const wild = num0(f['Flee Pertubation (lu)']) * 4;
      enemy.flight = {
        x: 2 * enemy.position.x - from.x + (Math.random() * 2 - 1) * wild,
        z: 2 * enemy.position.z - from.z + (Math.random() * 2 - 1) * wild,
        again: num0(f['Flee Perturb Period(s)']) || 1, stuck: enemy.flight?.stuck ?? 0,
      };
    }
    const flight = enemy.flight;
    flight.again -= dt;
    const left = Math.hypot(flight.x - enemy.position.x, flight.z - enemy.position.z);
    if (left < 0.25 || flight.stuck > (enemy.cover ? 1 : 0.3)) {
      enemy.flight = null;
      enemy.seeks = false;
      enemy.cover = null;
      enemy.scaredFor = 0;
      enemy.stateTimer = 0;
      this.halt(enemy);
      enemy.state = this.powers?.begin(enemy, 'cringe') ? 'special' : 'idle';
      return 0;
    }
    return this.goTo(enemy, this._fleeTo.set(flight.x, enemy.position.y, flight.z), left > 4, dt);
  }
  private readonly _fleeTo = new THREE.Vector3();

  private covers: ReadonlyArray<{ def: CoverDef; volume: number; root: THREE.Object3D | null }> = [];
  /** The level's things that are big enough to hide behind. */
  setCovers(covers: readonly CoverDef[], entities: readonly SpawnedEntity[]): void {
    const roots = new Map(entities.map((e) => [e.def.id, e.root]));
    this.covers = covers.filter((def) => def.box.length === 12).map((def) => ({
      def, volume: [3, 6, 9].reduce((v, k) => v * Math.hypot(def.box[k], def.box[k + 1], def.box[k + 2]), 1), root: def.entity ? roots.get(def.entity) ?? null : null,
    }));
  }

  private coverStands(def: CoverDef): boolean {
    const c = this.covers.find((x) => x.def === def);
    return !!c && (!def.entity || (!!c.root?.parent && c.root.visible));
  }

  /** The thing it is pressed against, if that is at least as big as 0x10113390 asks for. */
  private coverAt(enemy: EnemyInternal): CoverDef | null {
    let best: CoverDef | null = null;
    let nearest = enemy.capsuleRadius + 0.2;
    for (const { def, volume } of this.covers) {
      if (volume < (enemy.coverVolume ?? Infinity)) continue;
      const b = def.box;
      const px = enemy.position.x - b[0];
      const py = enemy.position.y + enemy.capsuleHeight * 0.4 - b[1];
      const pz = enemy.position.z - b[2];
      let off = 0;
      for (const k of [3, 6, 9]) {
        const long = Math.hypot(b[k], b[k + 1], b[k + 2]);
        if (long < 1e-4) continue;
        const along = (px * b[k] + py * b[k + 1] + pz * b[k + 2]) / long;
        off = Math.hypot(off, Math.max(0, -along, along - long));
      }
      if (off < nearest && this.coverStands(def)) {
        nearest = off;
        best = def;
      }
    }
    return best;
  }

  /** 0x10088070, 0x10088390: each lost limb costs "Bleeding Damage (hp/s)", point by point, until it is dead. */
  private bleed(enemy: EnemyInternal, dt: number): void {
    const rate = enemy.stumps * num0(enemy.kind?.fields['Bleeding Damage (hp/s)']);
    if (rate <= 0 || enemy.state === 'dead' || this.frozen.has(enemy.id)) return;
    enemy.bleedIn -= dt;
    if (enemy.bleedIn > 0) return;
    enemy.bleedIn += 1 / rate;
    if (enemy.hp > 1) enemy.hp -= 1;
    else this.applyDamage(enemy.id, 1, 'player', 0, 0, false, true);
  }

  /** Its weapon falls out of its hand. */
  onDisarmed: ((enemy: EnemyActor & { kind: EnemyKind | null }, held: THREE.Object3D) => void) | null = null;

  /** A limb came off: it lets go of its weapon too (0x1010ffb0, 0x100fc2c0, 0x10103110). */
  loseLimb(id: string): void {
    const enemy = this.enemiesById.get(id);
    if (!enemy) return;
    enemy.limbLost = true;
    enemy.stumps = Math.min(4, enemy.stumps + 1);
    enemy.bleedIn = 0;
    this.disarm(enemy);
  }

  /** Orcs, goblins and knights drop what they hold, when a limb is lost and when they die. Giants keep theirs. */
  private disarm(enemy: EnemyInternal): void {
    if (enemy.disarmed || !enemy.kind || !DROPS_WEAPON.has(enemy.kind.rfl)) return;
    // A troll's shield falls in the same moment (0x1010ffb0).
    const shield = enemy.root.getObjectByName('held_shield');
    if (shield?.visible) {
      shield.updateWorldMatrix(true, false);
      this.onDisarmed?.(enemy, shield);
      shield.visible = false;
    }
    let held: THREE.Object3D | null = null;
    enemy.root.traverse((o) => { if (o.name === 'held_weapon') held ??= o; });
    if (!held) return; // nothing in its hand, as the Wartok in the village's cellar
    enemy.disarmed = true;
    enemy.byTouch = enemy.claws.length > 0; // a troll goes on with its fists
    enemy.reaches = null;
    const weapon = held as THREE.Object3D;
    const drawn = !enemy.body || enemy.body.hands.length === 0 || enemy.body.blades > 0.5;
    weapon.updateWorldMatrix(true, false);
    if (drawn) this.onDisarmed?.(enemy, weapon);
    enemy.root.traverse((o) => { if (o.name === 'weapon_l') for (const c of o.children) c.visible = false; });
    weapon.visible = false;
  }

  private stepFlee(enemy: EnemyInternal, selfIndex: number, dist: number, dt: number, from: THREE.Vector3): number {
    if (enemy.kind?.rfl === ORC_CLASS && this.powers) return this.stepPanic(enemy, enemy.kind.fields, dt, from);
    if (enemy.scaredFor > 0) {
      enemy.scaredFor -= dt;
      if (enemy.scaredFor <= 0 || dist >= FLEE_SAFE) {
        enemy.scaredFor = 0;
        enemy.path = null;
        // Out of breath ("Flee Time Limit") or far enough (0x1010f3e0): it crouches and trembles for its "Cower Time Limit".
        enemy.state = this.powers?.begin(enemy, 'cringe') ? 'special' : 'idle';
        enemy.stateTimer = 0;
        return 0;
      }
    }
    if (dist >= FLEE_SAFE) {
      enemy.state = 'idle';
      enemy.stateTimer = 0;
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      enemy.path = null; // it does not go back to its rounds
      return 0;
    }
    this._moveDir.set(-this._toPlayer.x, 0, -this._toPlayer.z);
    this.addEnemySeparation(enemy, selfIndex, this._moveDir);
    const mLen = Math.hypot(this._moveDir.x, this._moveDir.z);
    if (mLen > 1e-4) {
      this._moveDir.x /= mLen;
      this._moveDir.z /= mLen;
    }
    if (this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.55)) {
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      return 0;
    }
    this.accelerateTo(enemy, this._moveDir.x * enemy.moveSpeed, this._moveDir.z * enemy.moveSpeed, dt);
    const yaw = Math.atan2(-this._moveDir.x, -this._moveDir.z);
    this.turnToward(enemy, yaw, 9.0, dt);
    return Math.hypot(enemy.velocity.x, enemy.velocity.z);
  }

  /** The items a dead enemy leaves (once): spawned by the caller at its body. */
  takeDrops(enemyId: string): { position: THREE.Vector3; drops: unknown[] } | null {
    const enemy = this.enemiesById.get(enemyId);
    if (!enemy || enemy.drops.length === 0) {
      return null;
    }
    const drops = enemy.drops;
    enemy.drops = [];
    return { position: enemy.position.clone(), drops };
  }

  private hasLineOfSight(enemy: EnemyInternal, playerPos: THREE.Vector3): boolean {
    const startY = enemy.position.y + enemy.capsuleHeight * 0.72;
    const targetY = playerPos.y + 1.1;
    this._rayOrigin.set(enemy.position.x, startY, enemy.position.z);
    this._rayDir.set(
      playerPos.x - enemy.position.x,
      targetY - startY,
      playerPos.z - enemy.position.z,
    );
    const dist = this._rayDir.length();
    if (dist < 0.1) {
      return true;
    }
    this._rayDir.divideScalar(dist);
    this.collisionWorld.raycast(this._rayOrigin, this._rayDir, dist - 0.1, this._rayHit);
    return !this._rayHit.hit;
  }

  private isDeepWaterAhead(pos: THREE.Vector3, dir: THREE.Vector3, probeDist: number): boolean {
    const px = pos.x + dir.x * probeDist;
    const pz = pos.z + dir.z * probeDist;
    this.worldManager.queryWater(px, pos.y, pos.y + 1.5, pz, this._waterResult);
    return this._waterResult.inWater && this._waterResult.surfaceY - this._waterResult.bottomY > 0.8;
  }

  /** Radius of the ball round a body as it was modelled (kept in the original's model at +0x34). */
  private readonly balls = new Map<string, number>();
  private ballOf(enemy: EnemyInternal): number {
    const known = this.balls.get(enemy.id);
    if (known !== undefined) return known;
    enemy.root.updateWorldMatrix(true, true);
    const back = new THREE.Matrix4().copy(enemy.root.matrixWorld).invert(), own = new THREE.Matrix4();
    const box = new THREE.Box3(), at = new THREE.Vector3(), scale = enemy.root.getWorldScale(new THREE.Vector3()).x;
    const eachPoint = (visit: () => void): void => enemy.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      own.multiplyMatrices(back, m.matrixWorld);
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i += 1) {
        at.fromBufferAttribute(p, i).applyMatrix4(own);
        visit();
      }
    });
    eachPoint(() => box.expandByPoint(at));
    const middle = box.getCenter(new THREE.Vector3());
    let most = 0;
    if (!box.isEmpty()) eachPoint(() => { most = Math.max(most, at.distanceToSquared(middle)); });
    const ball = most > 0 ? Math.sqrt(most) * scale : enemy.hitHeight / 2;
    this.balls.set(enemy.id, ball);
    return ball;
  }

  private addEnemySeparation(enemy: EnemyInternal, selfIndex: number, outDir: THREE.Vector3): void {
    const given = enemy.kind?.fields?.['Creature Avoidance Factor'], factor = typeof given === 'number' ? given : 0.85;
    if (factor === 0) return; // 0x10115ca0: slaves go straight on past each other
    const arokh = enemy.foe?.id === 'arokh' ? null : this.arokhStands?.() ?? null; // (whom it fights it goes to: ours, not read in the original)
    for (let j = arokh ? -1 : 0; j < this.enemies.length; j += 1) {
      if (j === selfIndex) {
        continue;
      }
      const other = j < 0 ? null : this.enemies[j];
      if (other?.state === 'dead') {
        continue;
      }
      // 0x10115ca0: nearer than the factor times the bigger of the two bodies' balls, and only when it goes towards the other.
      const place = other ? other.position : arokh!, pace = other ? Math.hypot(other.velocity.x, other.velocity.z) : 0;
      const minDist = factor * Math.max(this.ballOf(enemy), other ? this.ballOf(other) : AROKH_BALL_M);
      const tx = place.x - enemy.position.x;
      const tz = place.z - enemy.position.z;
      const sq = tx * tx + tz * tz;
      if (sq < 1e-4 || sq >= minDist * minDist || Math.abs(place.y - enemy.position.y) > 2) continue;
      const d = Math.sqrt(sq), towards = (outDir.x * tx + outDir.z * tz) / d;
      if (towards <= 0) continue;
      if (Math.hypot(enemy.velocity.x, enemy.velocity.z) >= 2 * pace) {
        // Twice as fast as the other, or that one stands: past it, 2.5 to the side for 1 ahead, on the side it is on already.
        const side = outDir.x * tz - outDir.z * tx > 0 ? -1 : 1;
        const x = outDir.x, z = outDir.z;
        outDir.x += -z * side * 2.5;
        outDir.z += x * side * 2.5;
      } else {
        // As fast as the other: it stays behind.
        outDir.x -= (tx / d) * towards;
        outDir.z -= (tz / d) * towards;
        if (Math.hypot(outDir.x, outDir.z) < 0.2) outDir.x = outDir.z = 0;
      }
    }
  }

  private hasDied(enemy: EnemyInternal): boolean {
    return enemy.state === 'dead';
  }

  /**
   * Some creatures are placed below their floor (Wartok 414 in the Succubus' Lair by 1.6 m). The original sets one that
   * is below the ground up onto it (0x1011afc0); ours fell through the world without end.
   */
  private ontoFloor(pos: THREE.Vector3): void {
    if (this.collisionWorld.footing(pos.x, pos.y, pos.z, 0.5, 60)) return;
    // The nearest one: from the top down it was the roof over a troll's hut in the Canyons.
    for (let up = 1; up <= FLOOR_ABOVE_M; up += 0.5) {
      const above = this.collisionWorld.footing(pos.x, pos.y, pos.z, up, 0);
      if (!above) continue;
      pos.y = above.y;
      return;
    }
  }

  /**
   * On its rounds the ground itself is never too steep: the original only sets a creature onto its layer's height
   * (0x1011afc0). Ours slid off sideways where a way leads through a crease of the land (knight 413 of the Volcano).
   */
  private overLand(enemy: EnemyInternal, x: number, y: number, z: number, goX: number, goZ: number): boolean {
    const step = Math.hypot(goX, goZ);
    if (step < 1e-4) return false;
    const ground = this.collisionWorld.footing(x + goX, y, z + goZ, 0.5, 1);
    if (!ground || !ground.steep || !this.collisionWorld.lastHitLand()) return false;
    const at = ground.y;
    this._rayDir.set(goX / step, 0, goZ / step);
    for (const up of [0.45, enemy.capsuleHeight * 0.6]) {
      this._rayOrigin.set(x, y + up, z);
      this.collisionWorld.raycast(this._rayOrigin, this._rayDir, enemy.capsuleRadius + step, this._rayHit);
      if (this._rayHit.hit && !this.collisionWorld.lastHitLand()) return false; // a thing stands there
    }
    enemy.position.set(x + goX, Math.max(at, y - 6 * step), z + goZ); // down a flank it goes with the ground
    enemy.velocity.y = 0;
    this._capsuleResult.grounded = true;
    this._capsuleResult.hitWall = false;
    return true;
  }

  /**
   * On its way to a way point with "Ignore Collisions?" and at it (0x10113390 skips all of its collisions) a creature walks
   * through walls and things and is only kept on the ground (0x1011afc0).
   */
  private throughThings(enemy: EnemyInternal, fromY: number): boolean {
    if (enemy.state !== 'idle' || !this.guided(enemy)?.passesThrough(enemy.id)) return false;
    const { x, z } = enemy.position;
    let floor = this.collisionWorld.layerHeight(x, fromY, z, 1.5, 1.5);
    if (floor === null || floor < fromY - 0.5) {
      // A bridge or a floor of boards that it stands on carries it all the same.
      const on = this.collisionWorld.footing(x, fromY, z, 0.4, 0.4);
      if (on) floor = on.y;
    }
    if (floor === null) return false;
    if (enemy.position.y <= floor + 0.5) {
      enemy.position.y = floor;
      enemy.velocity.y = 0;
    }
    this._capsuleResult.grounded = enemy.position.y === floor;
    this._capsuleResult.hitWall = false;
    return true;
  }

  private nudgeOutOfDeepWater(pos: THREE.Vector3, radius: number, height: number): void {
    this.worldManager.queryWater(pos.x, pos.y, pos.y + height, pos.z, this._waterResult);
    if (!this._waterResult.inWater || this._waterResult.surfaceY - this._waterResult.bottomY <= 0.8) {
      return;
    }

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.7, 0.7],
      [-0.7, 0.7],
      [0.7, -0.7],
      [-0.7, -0.7],
    ];
    const maxStep = radius + 1.25;
    for (let step = 0.4; step <= maxStep; step += 0.4) {
      for (let i = 0; i < dirs.length; i += 1) {
        const nx = pos.x + dirs[i][0] * step;
        const nz = pos.z + dirs[i][1] * step;
        this.worldManager.queryWater(nx, pos.y, pos.y + height, nz, this._waterResult);
        if (!this._waterResult.inWater || this._waterResult.surfaceY - this._waterResult.bottomY <= 0.8) {
          pos.x = nx;
          pos.z = nz;
          return;
        }
      }
    }
  }
}
