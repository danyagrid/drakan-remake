import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type {
  EnemyBalance,
  EnemyVariant,
  EntityType,
  QualityPreset,
  RaycastHit,
  WaterQueryResult,
} from '../core/types';
import type { AnimationSystem } from '../render/AnimationSystem';
import type { CapsuleResolution, CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity, WorldManager } from '../world/WorldManager';

/** Floating 3D health bars over enemies (not in the original; off). */
const SHOW_FLOATING_HP_BARS = false;

export type EnemyState = 'idle' | 'chase' | 'attack' | 'stagger' | 'flee' | 'dead';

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
  readonly attackRange: number;
  readonly attackArcDeg: number;
  readonly friendlyFire: boolean;
  readonly hitRadius: number;
  readonly hitHeight: number;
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

interface MaterialFlashEntry {
  material: THREE.MeshStandardMaterial;
  baseHex: number;
  baseIntensity: number;
}

interface EnemyInternal extends EnemyActor {
  /** Ducking (class "Defense %", "Defense Speed", "Defense Attack %", "Defend Radius"); 0 chance: never ducks. */
  defenseChance: number;
  defenseSpeed: number;
  defenseAttackChance: number;
  defendRadiusSq: number;
  duckTimer: number;
  root: THREE.Group;
  spawnPos: THREE.Vector3;
  velocity: THREE.Vector3;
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
  /** Patrol walking speed, m/s (the class's "Walk Speed (lps)"), or null: a share of moveSpeed (old bundles). */
  walkSpeed: number | null;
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
  /** At or below this health it runs away from Rynn ("Flee Health Limit"; 0 = never). */
  fleeBelowHp: number;
  /** What it leaves when it dies ("Death Items Discarded"), taken once by takeDrops. */
  drops: unknown[];
  attackDidStrike: boolean;
  hitFlashTimer: number;

  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  flashEntries: MaterialFlashEntry[];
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

const ENEMY_GRAVITY = 20.0;
/** An enemy closes in to this share of its attack radius and stops there (estimate). */
const HOLD_FRACTION = 0.85;
/** Rynn is heard (inside hearingRadius, from any side) when she moves faster than a walk, or always this close. */
const NOISY_SPEED = 3.2;
const ALWAYS_NOTICED = 2.2;
const WAYPOINT_REACHED = 0.7;
/** The original's detector message "Move to WayPoint" (its message list: Off, On, Lock, Unlock, Play Sequence,
 * Blow Up, Triggered, Move to WayPoint, ...). */
const MSG_MOVE_TO_WAYPOINT = 7;
const MSG_GIB = 9;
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
const LOS_CHECK_INTERVAL = 0.25;
const HP_BAR_WIDTH = 0.95;

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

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
    const ids = this.triggerTargets.get(triggerId) ?? [];
    this.wake(ids);
    if (this.triggerMessages.get(triggerId) === MSG_MOVE_TO_WAYPOINT) {
      for (const id of ids) this.takeMessagePath(id);
    }
  }

  /** A level message reached this enemy (a pickup, timer or waypoint links to it): it wakes; "Move to WayPoint"
   * sends it along its message path. */
  receiveMessage(id: string, msg: number): void {
    if (this.dormant.has(id)) this.wokenByMessage.add(id);
    this.wake([id]);
    if (msg === MSG_MOVE_TO_WAYPOINT) this.takeMessagePath(id);
    // Original message 9 "Gib" (8 "I'm Dead"): the script kills it outright, as the falling push tree does the
    // sitting Wartok it lands on. The burst into pieces is not drawn yet; it plays its death.
    if (msg === MSG_GIB) {
      const e = this.enemiesById.get(id);
      if (e && e.state !== 'dead') this.applyDamage(id, e.hp / Math.max(0.01, e.armorMultiplier) + 1, 'script', 0, 0);
    }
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
    if (!enemy || !enemy.messagePath || enemy.state === 'dead') return;
    this.takePath(enemy, enemy.messagePath);
    enemy.messagePath = null;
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

      const defaults = ARCHETYPE_DEFAULTS[def.type];
      const bal = enemiesBalance[def.type];
      const variant: EnemyVariant = def.params.variant === 'plate' ? 'plate' : 'leather';
      const isPlateWartok = def.type === 'enemy_wartok' && variant === 'plate';

      const baseMaxHp = bal ? bal.maxHp.value : defaults.maxHp;
      const hasHpOverride = typeof def.params.hp === 'number' && def.params.hp > 0;
      const maxHp = hasHpOverride
        ? (def.params.hp as number)
        : isPlateWartok
          ? Math.round(baseMaxHp * 1.25)
          : baseMaxHp;

      const damage = bal ? bal.damage.value : defaults.damage;
      const baseSpeed = bal ? bal.moveSpeed.value : defaults.moveSpeed;
      // Both Wartok classes have the same "Max Speed (lu/s)"; the slower plate Wartok is kept only for bundles
      // without balance data.
      const moveSpeed = isPlateWartok && !bal ? baseSpeed * 0.92 : baseSpeed;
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
      this.nudgeOutOfDeepWater(pos, defaults.capsuleRadius, defaults.capsuleHeight);

      const zeroVel = new THREE.Vector3(0, 0, 0);
      this.collisionWorld.resolveCapsule(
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

      const hpBarGroup = new THREE.Group();
      hpBarGroup.position.set(0, defaults.hpBarY, 0);
      hpBarGroup.visible = false;
      const bgMesh = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
      const fillMesh = new THREE.Mesh(this.hpFillGeo, this.hpFillMat);
      fillMesh.position.set(-(HP_BAR_WIDTH - 0.06) * 0.5, 0, 0.005);
      hpBarGroup.add(bgMesh, fillMesh);
      spawned.root.add(hpBarGroup);

      const flashEntries: MaterialFlashEntry[] = [];
      spawned.bodyPivot.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) {
          return;
        }
        const mat = mesh.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          flashEntries.push({
            material: mat,
            baseHex: mat.emissive.getHex(),
            baseIntensity: mat.emissiveIntensity,
          });
        }
      });

      this.animationSystem.registerActor(
        def.id,
        spawned.root,
        spawned.clips,
        {
          bodyPivot: spawned.bodyPivot,
          weaponPivot: spawned.weaponPivot,
        },
      );

      const enemy: EnemyInternal = {
        id: def.id,
        type: def.type,
        variant,
        state: 'idle',
        position: pos,
        facingYaw,
        hp: maxHp,
        maxHp,
        damage,
        attackRange,
        attackArcDeg: defaults.attackArcDeg,
        friendlyFire,
        hitRadius: defaults.hitRadius,
        hitHeight: defaults.hitHeight,

        root: spawned.root,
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
        walkSpeed: num(def.params.walkSpeed),
        attackWindup: defaults.windup,
        attackDuration: defaults.duration,
        staggerDuration: defaults.stagger,

        attackCooldownTimer: 0,
        clipTimed: false,
        stateTimer: 0,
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
        hitFlashTimer: 0,

        hpBarGroup,
        hpBarFill: fillMesh,
        flashEntries,
      };

      this.enemies.push(enemy);
      this.enemiesById.set(enemy.id, enemy);
    }
  }

  /**
   * Rynn starts a swing. A Wartok that sees it coming, inside its class "Defend Radius" and not busy attacking or
   * flinching, ducks with its "Defense %" chance: the class duck clip at its "Defense Speed", and a strike from the
   * front passes over it meanwhile. Its "Defense Reduction %" is 0, so ducking is the only defence; after it, the
   * "Defense Attack %" chance lets it strike back at once. Which swings it reacts to, and that the duck avoids the
   * strike whole, are estimates (to inspect in the original); the numbers are the class's.
   */
  onPlayerSwing(playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    for (const enemy of this.enemies) {
      if (enemy.defenseChance <= 0 || enemy.duckTimer > 0 || (enemy.state !== 'chase' && enemy.state !== 'idle')) continue;
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > enemy.defendRadiusSq || distSq < 1e-4 || Math.abs(enemy.position.y - playerPos.y) > 2) continue;
      const dist = Math.sqrt(distSq);
      const aimed = (dx * playerForward.x + dz * playerForward.z) / dist > 0.5;
      const sees = (Math.sin(enemy.facingYaw) * dx + Math.cos(enemy.facingYaw) * dz) / dist >= enemy.viewCos;
      if (!aimed || !sees || Math.random() >= enemy.defenseChance) continue;
      const clip = this.animationSystem.getClipDuration(enemy.id, 'block');
      if (!clip || clip < 0.1) continue;
      enemy.duckTimer = clip / enemy.defenseSpeed;
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
      this.animationSystem.setGuarding(enemy.id, true);
    }
  }

  /** True while the enemy ducks under strikes from in front (see onPlayerSwing). */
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
  ): boolean {
    const enemy = this.enemiesById.get(enemyId);
    if (!enemy || enemy.state === 'dead') {
      return false;
    }

    enemy.ignoringPlayer = false; // "Ignore Damage?" is 0 for every waypoint we ship: a hit ends the hold
    if (enemy.duckTimer > 0) {
      enemy.duckTimer = 0; // struck anyway (from behind, or by another): the duck ends
      this.animationSystem.setGuarding(enemy.id, false);
    }
    const scaled = Math.max(1, Math.round(amount * enemy.armorMultiplier));
    enemy.hp = Math.max(0, enemy.hp - scaled);
    enemy.root.visible = true;

    const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    enemy.hpBarFill.scale.x = Math.max(0.001, ratio);
    // The original shows nothing over enemies: the floating bars stay off (HP is kept for a HUD target bar).
    enemy.hpBarGroup.visible = SHOW_FLOATING_HP_BARS && enemy.hp > 0;

    enemy.hitFlashTimer = 0.16;
    for (let i = 0; i < enemy.flashEntries.length; i += 1) {
      const f = enemy.flashEntries[i];
      f.material.emissive.setHex(0xffffff);
      f.material.emissiveIntensity = 0.65;
    }

    const kLen = Math.hypot(knockDirX, knockDirZ);
    const kx = kLen > 1e-4 ? knockDirX / kLen : 0;
    const kz = kLen > 1e-4 ? knockDirZ / kLen : 0;

    if (enemy.hp <= 0) {
      enemy.state = 'dead';
      enemy.stateTimer = 0;
      enemy.velocity.set(0, 0, 0);
      enemy.hpBarGroup.visible = false;
      this.animationSystem.playAction(enemy.id, 'death', 0.65);
      this.eventBus.emit('enemy:killed', {
        entityId: enemy.id,
        enemyType: enemy.type,
        killerId: sourceId,
      });
      return true;
    }

    // The original flinch plays whole at its recorded speed, and the enemy stays staggered for it; a hit during a
    // flinch does not restart it (Wave 6 timing pass).
    const flinch = this.animationSystem.getClipDuration(enemy.id, 'hit');
    if (flinch && flinch > 0.1) enemy.staggerDuration = flinch;
    const restart = enemy.state !== 'stagger';
    enemy.state = 'stagger';
    if (restart) enemy.stateTimer = 0;
    enemy.attackDidStrike = false;
    const knockPower = enemy.type === 'enemy_wartok' ? 2.4 : 4.2;
    enemy.velocity.x = kx * knockPower;
    enemy.velocity.z = kz * knockPower;
    if (restart) this.animationSystem.playAction(enemy.id, 'hit', enemy.staggerDuration);
    return true;
  }

  fixedUpdate(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    onAttack: EnemyAttackCallback,
  ): void {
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
    for (let i = 0; i < count; i += 1) {
      const enemy = this.enemies[i];

      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer -= dt;
        if (enemy.hitFlashTimer <= 0) {
          enemy.hitFlashTimer = 0;
          for (let f = 0; f < enemy.flashEntries.length; f += 1) {
            const entry = enemy.flashEntries[f];
            entry.material.emissive.setHex(entry.baseHex);
            entry.material.emissiveIntensity = entry.baseIntensity;
          }
        }
      }

      if (enemy.hpBarGroup.visible) {
        enemy.hpBarGroup.rotation.y =
          Math.atan2(playerPos.x - enemy.position.x, playerPos.z - enemy.position.z) -
          enemy.facingYaw;
      }

      if (enemy.state === 'dead') {
        continue;
      }

      const dx = playerPos.x - enemy.position.x;
      const dz = playerPos.z - enemy.position.z;
      const distSq = dx * dx + dz * dz;

      if (distSq > this.cullDistSq) {
        enemy.root.visible = false;
        continue;
      }
      enemy.root.visible = true;

      if (enemy.state === 'idle' && distSq > this.sleepDistSq) {
        continue;
      }

      if (enemy.attackCooldownTimer > 0) {
        enemy.attackCooldownTimer = Math.max(0, enemy.attackCooldownTimer - dt);
      }
      if (enemy.duckTimer > 0) {
        enemy.duckTimer = Math.max(0, enemy.duckTimer - dt);
        enemy.velocity.x = 0;
        enemy.velocity.z = 0;
        if (enemy.duckTimer > 0) {
          this.animationSystem.setLocomotion(enemy.id, 'idle', 0);
          continue; // crouched: no turning, walking or swinging until the duck ends
        }
        this.animationSystem.setGuarding(enemy.id, false);
        if (Math.random() < enemy.defenseAttackChance) enemy.attackCooldownTimer = 0; // strikes back at once
      }
      if (enemy.losCheckTimer > 0) {
        enemy.losCheckTimer -= dt;
      }
      enemy.stateTimer += dt;

      const dist = Math.sqrt(Math.max(1e-5, distSq));
      this._toPlayer.set(dx / dist, 0, dz / dist);

      let movingSpeed = 0;

      if (enemy.state === 'idle') {
        if (playerAlive && !enemy.ignoringPlayer && enemy.losCheckTimer <= 0 && this.notices(enemy, distSq, playerPos)) {
          if (enemy.seenPath) {
            this.takePath(enemy, enemy.seenPath); // first sight: its "Player Seen" waypoints first (stays idle)
            enemy.seenPath = null;
            enemy.chaseAtEnd = true;
          } else {
            enemy.state = this.wantsToFlee(enemy) ? (dist < FLEE_AGAIN ? 'flee' : 'idle') : 'chase';
            enemy.stateTimer = 0;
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
          enemy.velocity.x *= 0.82;
          enemy.velocity.z *= 0.82;
        }
      } else if (enemy.state === 'chase') {
        if (playerAlive && this.wantsToFlee(enemy)) {
          enemy.state = 'flee';
          enemy.stateTimer = 0;
        } else if (!playerAlive || distSq > enemy.leashRadiusSq) {
          enemy.state = 'idle';
          enemy.stateTimer = 0;
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
        } else if (dist <= enemy.attackRange * 0.92 && Math.abs(playerPos.y - enemy.position.y) < 2.2 && enemy.attackCooldownTimer <= 0) {
          enemy.state = 'attack';
          enemy.stateTimer = 0;
          enemy.attackDidStrike = false;
          enemy.velocity.x = 0;
          enemy.velocity.z = 0;
          // The class lists several "Attack Animations" (Wartok attackLow, attackMed, attack2); it uses one of them
          // per swing (picked at random, estimate), each timed by its own clip. Old bundles: attack_1 only.
          const pick = this.pickAttackClip(enemy);
          const anim = pick ?? (enemy.type === 'enemy_wartok' ? 'attack_1' : 'lunge');
          // Timed by the original attack clip (Wartok "attackLow" 0.93 s): it plays at its own length, the strike
          // lands at the same share of it as before (estimate), and the next swing may follow when it ends. The
          // class "Attack Speed" (0.8) is not applied: what it scales in the original is not known.
          // 'lunge' plays the first of the class "Attack Animations" (attack_1: scavenger "attacklow" 0.60 s, spider
          // "jumpattack"), so all three kinds are timed by attack_1.
          const clipLength = this.animationSystem.getClipDuration(enemy.id, pick ?? 'attack_1');
          if (clipLength && clipLength > 0.1) {
            enemy.attackWindup = clipLength * (enemy.attackWindup / Math.max(0.1, enemy.attackDuration));
            enemy.attackDuration = clipLength;
            enemy.attackCooldown = 0;
            enemy.clipTimed = true;
          }
          this.animationSystem.playAction(enemy.id, anim, enemy.attackDuration);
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
          const inReach = dist <= enemy.attackRange * HOLD_FRACTION;
          if (inReach || this.isDeepWaterAhead(enemy.position, this._moveDir, enemy.capsuleRadius + 0.55)) {
            this.accelerateTo(enemy, 0, 0, dt);
          } else {
            this.accelerateTo(enemy, this._moveDir.x * enemy.moveSpeed, this._moveDir.z * enemy.moveSpeed, dt);
          }

          const targetYaw = Math.atan2(-this._toPlayer.x, -this._toPlayer.z);
          this.turnToward(enemy, targetYaw, 9.0, dt);
        }
      } else if (enemy.state === 'attack') {
        enemy.velocity.x *= 0.78;
        enemy.velocity.z *= 0.78;
        if (enemy.stateTimer < enemy.attackWindup * 0.65 && playerAlive) {
          const targetYaw = Math.atan2(-this._toPlayer.x, -this._toPlayer.z);
          this.turnToward(enemy, targetYaw, 8.0, dt);
        }
        if (!enemy.attackDidStrike && enemy.stateTimer >= enemy.attackWindup) {
          enemy.attackDidStrike = true;
          onAttack(enemy);
        }
        if (enemy.stateTimer >= enemy.attackDuration) {
          // A2: the class's perturbation spreads the delay between swings (inferred use; the delay itself is an estimate).
          enemy.attackCooldownTimer = enemy.attackCooldown * (1 + (Math.random() * 2 - 1) * enemy.attackCooldownJitter);
          enemy.state = playerAlive ? 'chase' : 'idle';
          enemy.stateTimer = 0;
        }
      } else if (enemy.state === 'stagger') {
        const damp = Math.max(0, 1 - dt * 9.0);
        enemy.velocity.x *= damp;
        enemy.velocity.z *= damp;
        if (enemy.stateTimer >= enemy.staggerDuration) {
          enemy.state = !playerAlive ? 'idle' : this.wantsToFlee(enemy) ? 'flee' : 'chase';
          enemy.stateTimer = 0;
        }
      } else if (enemy.state === 'flee') {
        movingSpeed = this.stepFlee(enemy, i, dist, dt);
      }

      enemy.velocity.y -= ENEMY_GRAVITY * dt;
      const fromX = enemy.position.x;
      const fromZ = enemy.position.z;
      enemy.position.addScaledVector(enemy.velocity, dt);

      this.collisionWorld.resolveCapsule(
        enemy.position,
        enemy.velocity,
        enemy.capsuleRadius,
        enemy.capsuleHeight,
        0.35,
        true,
        this._capsuleResult,
      );

      // Gentle lateral wall steer during chase so enemies slide past pillars smoothly.
      if (enemy.state === 'chase' && this._capsuleResult.hitWall) {
        const steerSign = i % 2 === 0 ? 1 : -1;
        enemy.position.x += -this._toPlayer.z * steerSign * enemy.moveSpeed * 0.35 * dt;
        enemy.position.z += this._toPlayer.x * steerSign * enemy.moveSpeed * 0.35 * dt;
      }

      enemy.root.position.copy(enemy.position);
      enemy.root.rotation.set(0, enemy.facingYaw, 0);

      // The legs follow how far it really went, not where it wanted to go: pressed against a wall or Rynn, it does
      // not run on the spot.
      if (enemy.state === 'chase' && dt > 0) {
        movingSpeed = Math.min(movingSpeed || enemy.moveSpeed, Math.hypot(enemy.position.x - fromX, enemy.position.z - fromZ) / dt);
        if (movingSpeed < 0.35) movingSpeed = 0;
      }
      const normSpeed = enemy.moveSpeed > 0 ? movingSpeed / enemy.moveSpeed : 0;
      if (movingSpeed > 0.35) {
        this.animationSystem.setLocomotion(enemy.id, enemy.state === 'chase' || enemy.state === 'flee' ? 'run' : 'walk', normSpeed);
      } else {
        this.animationSystem.setLocomotion(enemy.id, 'idle', 0);
      }
    }
  }

  /** Ids of defeated enemies, for a saved game. */
  getDefeatedIds(): string[] {
    return this.enemies.filter((e) => e.state === 'dead').map((e) => e.id);
  }

  /** For a loaded game: wake what these triggers and messages woke, then take out the enemies already defeated. */
  applyState(firedTriggers: readonly string[], defeated: readonly string[], woken: readonly string[] = []): void {
    for (const id of firedTriggers) {
      this.wakeTargets(id);
    }
    for (const id of woken) {
      this.wake([id]);
    }
    for (const id of defeated) {
      const sleeping = this.dormant.get(id);
      if (sleeping) {
        this.dormant.delete(id);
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

  getEnemies(): readonly EnemyActor[] {
    return this.enemies;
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

  clear(): void {
    this.lastPlayerPos = null;
    this.playerNoisy = false;
    this.dormant.clear();
    this.triggerTargets.clear();
    this.triggerMessages.clear();
    this.wokenByMessage.clear();
    for (let i = 0; i < this.enemies.length; i += 1) {
      const enemy = this.enemies[i];
      this.animationSystem.unregisterActor(enemy.id);
      enemy.root.remove(enemy.hpBarGroup);
      for (let f = 0; f < enemy.flashEntries.length; f += 1) {
        const entry = enemy.flashEntries[f];
        entry.material.emissive.setHex(entry.baseHex);
        entry.material.emissiveIntensity = entry.baseIntensity;
      }
    }
    this.enemies.length = 0;
    this.enemiesById.clear();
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
    if (distSq <= ALWAYS_NOTICED * ALWAYS_NOTICED) {
      return true;
    }
    if (this.playerNoisy && distSq <= enemy.hearingRadiusSq) {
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
   * Change the horizontal velocity toward (vx, vz) by at most the class's acceleration (verified: Wartoks 20 m/s²,
   * the Scavenger 8 m/s², so it takes 1.6 s to reach its 12.8 m/s); stopping is three times as quick (estimate).
   */
  private accelerateTo(enemy: EnemyInternal, vx: number, vz: number, dt: number): void {
    const dx = vx - enemy.velocity.x;
    const dz = vz - enemy.velocity.z;
    const need = Math.hypot(dx, dz);
    const braking = vx * vx + vz * vz < enemy.velocity.x * enemy.velocity.x + enemy.velocity.z * enemy.velocity.z;
    const step = enemy.acceleration * (braking ? 3 : 1) * dt;
    if (need <= step) {
      enemy.velocity.x = vx;
      enemy.velocity.z = vz;
    } else {
      enemy.velocity.x += (dx / need) * step;
      enemy.velocity.z += (dz / need) * step;
    }
  }

  /** Turns towards yaw smoothly (rate per second), never faster than the class's "Max Turn Speed". */
  private turnToward(enemy: EnemyInternal, yaw: number, rate: number, dt: number): void {
    const diff = shortestAngleDiff(enemy.facingYaw, yaw);
    let step = diff * Math.min(1, dt * rate);
    const cap = enemy.turnRate * dt;
    if (step > cap) step = cap;
    else if (step < -cap) step = -cap;
    enemy.facingYaw += step;
  }

  /** One of its exported attack clips (attack_1..attack_3), at random; null when it has fewer than two. */
  private pickAttackClip(enemy: EnemyInternal): 'attack_1' | 'attack_2' | 'attack_3' | null {
    const keys = (['attack_1', 'attack_2', 'attack_3'] as const).filter((k) => {
      const d = this.animationSystem.getClipDuration(enemy.id, k);
      return typeof d === 'number' && d > 0.1;
    });
    if (keys.length < 2) return null;
    return keys[Math.floor(Math.random() * keys.length)];
  }

  private wantsToFlee(enemy: EnemyInternal): boolean {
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
  private stepFlee(enemy: EnemyInternal, selfIndex: number, dist: number, dt: number): number {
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
    const blend = Math.min(1, dt * 10.0);
    enemy.velocity.x += (this._moveDir.x * enemy.moveSpeed - enemy.velocity.x) * blend;
    enemy.velocity.z += (this._moveDir.z * enemy.moveSpeed - enemy.velocity.z) * blend;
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

  private addEnemySeparation(enemy: EnemyInternal, selfIndex: number, outDir: THREE.Vector3): void {
    for (let j = 0; j < this.enemies.length; j += 1) {
      if (j === selfIndex) {
        continue;
      }
      const other = this.enemies[j];
      if (other.state === 'dead') {
        continue;
      }
      const minDist = enemy.capsuleRadius + other.capsuleRadius + 0.3;
      const sx = enemy.position.x - other.position.x;
      const sz = enemy.position.z - other.position.z;
      const sq = sx * sx + sz * sz;
      if (sq > 1e-4 && sq < minDist * minDist) {
        const d = Math.sqrt(sq);
        const weight = (minDist - d) / minDist;
        outDir.x += (sx / d) * weight * 1.1;
        outDir.z += (sz / d) * weight * 1.1;
      }
    }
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
