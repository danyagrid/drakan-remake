import type { LooseThing, WorldState } from './SaveSystem';
import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type {
  DestructibleDropSpec,
  EntityDef,
  EntityType,
  InteractPromptState,
  RaycastHit,
} from '../core/types';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { SpawnedEntity, WorldManager } from '../world/WorldManager';
import { formatItemName, type Inventory } from './Inventory';
import { actionKeyName } from '../core/KeyBindings';
import type { DetectorRule } from '../world/LevelLogicSystem';

const INTERACT_RADIUS = 2.65;
const CANNOT_USE_M = 2; // 0x1006c190: 1024 wu
const REACH_CHEST = 1.2; // ray starts above her feet
const REACH_KNEE = 0.5;
const REACH_HIP = 0.7; // a lever also needs this line: a railing or low wall between them blocks it
const LEVER_MAX_RISE = 1.2; // m between her feet and the lever's lowest point: not from the top of a wall or the floor above
const REACH_SLACK = 0.4; // free distance at the object's end of the ray
const REACH_AIM_UP = 0.4; // aim above the object's origin, clear of the floor it stands on
const BOX_REACH_TOLERANCE = 0.05; // m: a hit this close to the item's box is its own surface or the floor under it
const DOOR_SWING_ACCEL = 0.6; // rad/s^2: how fast a hinged door gathers way (dragon.rfl 0x100467e0)
/** A closing door hits who stands this near its leaf (her body is 0.35 m); an opening one shoves gently and only stops
 *  when it would squeeze her against something. */
const DOOR_HIT_GAP = 0.36;
const DOOR_SQUEEZE_GAP = 0.3;
const DOOR_FREE_GAP = 0.5;
const DOOR_BODY_HEIGHT = 1.65;
const UP = new THREE.Vector3(0, 1, 0);
const DOOR_SWING_START = 0.35; // rad/s: the push of a hand on it (ours: the original's doors are pushed by her body)
const GATE_COLLISION_STEP = 0.12; // m a gate moves before its solid box follows
const LEVER_ANIM_DURATION = 0.35;
const DEBRIS_POOL_SIZE = 24;
const DEBRIS_GRAVITY = 16.0;
const DEBRIS_LIFETIME = 1.25;

export interface DestructibleTarget {
  readonly id: string;
  readonly position: THREE.Vector3;
  readonly hitRadius: number;
  readonly height: number;
  readonly root: THREE.Object3D;
  alive: boolean;
}

interface PickupRecord {
  id: string;
  type: EntityType;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  baseY: number;
  phase: number;
  collected: boolean;
  params: Record<string, unknown>;
  label: string;
  /** It came out of a barrel, a body or a hand (its model, for a saved game); null: placed by the level. */
  loose: { model: string | null } | null;
}

interface LeverRecord {
  id: string;
  root: THREE.Group;
  handlePivot?: THREE.Group;
  active: boolean;
  animProgress: number;
  targetId: string | null;
  requiresKey: string | null;
  /** The original switch's own motion: turned (0), slid (1) or cranked round (2); null: the engine's plain lever. */
  motion: { type: number; degrees: number; distance: number; seconds: number } | null;
  /** Used once and then left alone. */
  once: boolean;
  /** "Activated" 0: it cannot be used until a script sends it On. */
  usable: boolean;
  sounds: (string | null)[];
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  /** Its message goes out as its motion ends. */
  pending: boolean;
}

type DoorSounds = Partial<Record<'openStart' | 'openLoop' | 'openStop' | 'closeStart' | 'closeLoop' | 'closeStop' | 'bang', string>>;

interface DoorRecord {
  id: string;
  root: THREE.Group;
  closedPos: THREE.Vector3;
  openPos: THREE.Vector3;
  /** Hinged doors: rad/s right now, and how often it has bounced off its stop. */
  spin: number;
  bounced: number;
  bounce: number;
  /** Sliding gates: m/s ("Open Speed", "Close Speed"); null on hinged doors. */
  openSpeed: number | null;
  closeSpeed: number | null;
  lockAfterClosing: boolean;
  /** Something was in the way as a script closed it: it opened again and closes once the way is free. */
  closeAgain: boolean;
  scriptClosed: boolean;
  sounds: DoorSounds;
  stopLoop: (() => void) | null;
  /** Where the solid box of a sliding gate stands now (0 closed .. 1 open). */
  solidAt: number;
  /** Hinged doors swing around their origin (the hinge) by this angle; null: the door slides to openPos (iron gates). */
  swingAngle: number | null;
  closedRotY: number;
  /** +1 if the door leaf reaches along its local +x from the hinge, -1 along -x. */
  leafSide: number;
  open: boolean;
  animProgress: number;
  locked: boolean;
  requiresKey: string | null;
  collisionActive: boolean;
  /** A gate that slides down when opened (Mines' cell gates) blocks the gateway in its open place instead. */
  openBlocker: THREE.Object3D | null;
  openCollisionActive: boolean;
  collisionChunkId: string;
  /** Invisible box that blocks the closed door (never drawn, not in the scene). */
  blocker: THREE.Object3D;
  halfWidth: number;
  halfDepth: number;
  height: number;
}

interface DestructibleRecord extends DestructibleTarget {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  hp: number;
  maxHp: number;
  drops: DestructibleDropSpec[];
  /** Only a script breaks it (the original's Initial Health 0). */
  scriptOnly: boolean;
  /** Effect classes it releases as it breaks: its pieces, and the blast of an exploding barrel. */
  burst: string | null;
  blast: string | null;
  collisionChunkId: string;
  /** Invisible (a target): shots meet the sphere around it, nothing else does. */
  unseen: boolean;
  /** One the scripts know: it bursts only into what its class names. */
  scripted: boolean;
  /** World box of the intact prop: a pickup inside it (a potion in a barrel) waits until it is broken. */
  box: THREE.Box3;
}

interface TriggerBox {
  center: [number, number, number];
  half: [number, number, number];
  axes: [[number, number], [number, number]];
}

/** Rynn's height, for the body-overlaps-box test of detector boxes. */
const BODY_HEIGHT = 1.8;
/** Height band of a circle trigger (old bundles): within this many metres above or below its centre. */
const CIRCLE_TRIGGER_BAND = 3.0;

function readTriggerBox(raw: unknown): TriggerBox | null {
  const b = raw as Partial<TriggerBox> | undefined;
  const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number');
  if (!b || !nums(b.center, 3) || !nums(b.half, 3) || !Array.isArray(b.axes) || b.axes.length !== 2) return null;
  if (!b.axes.every((a) => nums(a, 2))) return null;
  return b as TriggerBox;
}

interface TriggerRecord {
  id: string;
  x: number;
  y: number;
  z: number;
  radiusSq: number;
  /** Optional detector box (centre, half sizes, horizontal axes as world [x, z]); replaces the circle when present. */
  box: TriggerBox | null;
  event: string;
  once: boolean;
  fired: boolean;
  inside: boolean;
  /** Seconds of contact, and since the last contact (the original waits 0.1 s for both). */
  contact: number;
  away: number;
  /** "One Way?": the visitor came in from the front, so it stays quiet. */
  blocked: boolean;
  /** Which side of it the visitor is on: 1 in front, -1 behind. */
  side: number;
}

/** The original's wait before a detector fires, coming in or leaving (dragon.rfl 0x100339e0). */
const DETECT_DELAY_S = 0.1;

interface DebrisParticle {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  groundY: number;
}

export interface CustomInteractable {
  readonly id: string;
  readonly position: THREE.Vector3;
  readonly promptText: string;
  readonly radius?: number;
  readonly onInteract: () => void;
}

type InteractCandidateKind = 'none' | 'pickup' | 'lever' | 'door' | 'custom';

export class InteractableSystem {
  private readonly worldManager: WorldManager;
  private readonly collisionWorld: CollisionWorld;
  private readonly inventory: Inventory;
  private readonly audioManager: AudioManager;
  private readonly eventBus: EventBus;

  private readonly pickups: PickupRecord[] = [];
  private readonly levers: LeverRecord[] = [];
  private readonly doors: DoorRecord[] = [];
  private readonly doorsById = new Map<string, DoorRecord>();
  private readonly destructibles: DestructibleRecord[] = [];
  private readonly triggers: TriggerRecord[] = [];
  private triggerGate: ((triggerId: string) => boolean) | null = null;
  private triggerRule: ((triggerId: string) => DetectorRule | null) | null = null;
  /** Level scripts that take over a lever (the original Switch sends its links a message); true = handled there. */
  private switchHandler: ((leverId: string, on: boolean) => boolean) | null = null;
  private readonly customInteractables: CustomInteractable[] = [];

  private readonly debrisGroup = new THREE.Group();
  private readonly debrisGeo: THREE.BoxGeometry;
  private readonly debrisMat: THREE.MeshStandardMaterial;
  private readonly debrisPool: DebrisParticle[] = [];
  private nextDebrisIdx = 0;
  private dynamicDropCounter = 0;
  private elapsed = 0;

  private readonly _promptState: InteractPromptState = {
    visible: false,
    key: 'E',
    text: '',
    targetId: '',
  };
  private _bestKind: InteractCandidateKind = 'none';
  /** She reaches for a creature's own club or axe ("Player Weapon" 0): she says that she can't use it (0x1006c190). */
  onCannotUse: (() => void) | null = null;
  /** A thing before her that she cannot get at (0x1006c190, 0x1006d330: she walks up to it and gets stuck, or her hand does not get there). */
  onCannotReach: (() => void) | null = null;
  private _bestIndex = -1;

  // Pooled temporaries for zero-allocation hot loops.
  private readonly _toTarget = new THREE.Vector3();

  constructor(
    worldManager: WorldManager,
    collisionWorld: CollisionWorld,
    inventory: Inventory,
    audioManager: AudioManager,
    eventBus: EventBus,
  ) {
    this.worldManager = worldManager;
    this.collisionWorld = collisionWorld;
    this.inventory = inventory;
    this.audioManager = audioManager;
    this.eventBus = eventBus;

    this.debrisGroup.name = 'debris_pool';
    this.debrisGeo = new THREE.BoxGeometry(0.18, 0.08, 0.34);
    this.debrisMat = new THREE.MeshStandardMaterial({ color: '#854d0e', roughness: 0.88 });

    for (let i = 0; i < DEBRIS_POOL_SIZE; i += 1) {
      const mesh = new THREE.Mesh(this.debrisGeo, this.debrisMat);
      mesh.visible = false;
      mesh.castShadow = true;
      this.debrisGroup.add(mesh);
      this.debrisPool.push({
        mesh,
        active: false,
        life: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        groundY: 0,
      });
    }

    this.worldManager.rootGroup.add(this.debrisGroup);
  }

  registerFromEntities(entities: readonly SpawnedEntity[]): void {
    this.clear();

    for (let i = 0; i < entities.length; i += 1) {
      const spawned = entities[i];
      const def = spawned.def;

      switch (def.type) {
        case 'pickup_weapon':
        case 'pickup_potion':
        case 'pickup_key':
        case 'pickup_armor':
        case 'pickup_item':
          this.registerPickup(spawned, i);
          break;

        case 'lever': {
          const targetId = typeof def.params.targetId === 'string' && def.params.targetId.length > 0
            ? def.params.targetId
            : null;
          const requiresKey = typeof def.params.requiresKey === 'string' && def.params.requiresKey.length > 0
            ? def.params.requiresKey
            : null;
          this.levers.push({
            id: def.id,
            root: spawned.root,
            handlePivot: spawned.handlePivot,
            active: false,
            animProgress: 0,
            targetId,
            requiresKey,
            ...readLever(def.params),
            restPos: spawned.root.position.clone(),
            restQuat: spawned.root.quaternion.clone(),
            pending: false,
          });
          this.poseLever(this.levers[this.levers.length - 1]);
          break;
        }

        case 'door': {
          const locked = def.params.locked === true;
          const requiresKey = typeof def.params.requiresKey === 'string' && def.params.requiresKey.length > 0
            ? def.params.requiresKey
            : null;
          const rawOffset = Array.isArray(def.params.openOffset) && def.params.openOffset.length >= 3
            ? def.params.openOffset
            : [0, 3.5, 0];
          const ox = typeof rawOffset[0] === 'number' ? rawOffset[0] : 0;
          const oy = typeof rawOffset[1] === 'number' ? rawOffset[1] : 3.5;
          const oz = typeof rawOffset[2] === 'number' ? rawOffset[2] : 0;

          const closedPos = spawned.root.position.clone();
          const openPos = new THREE.Vector3(closedPos.x + ox, closedPos.y + oy, closedPos.z + oz);
          const collisionChunkId = `door_${def.id}`;

          spawned.root.updateMatrixWorld(true);
          // A solid box around the closed door or gate, not its own triangles: iron bars and see-through gate planes
          // are too thin and gappy for the capsule, so Rynn slipped through closed gates.
          const blocker = doorBlocker(spawned.root);
          this.collisionWorld.addChunk(collisionChunkId, blocker);

          const door: DoorRecord = {
            id: def.id,
            root: spawned.root,
            closedPos,
            openPos,
            spin: 0,
            bounced: 0,
            bounce: typeof def.params.bounce === 'number' ? def.params.bounce : 0,
            openSpeed: typeof def.params.openSpeed === 'number' ? Math.max(0.05, def.params.openSpeed) : null,
            closeSpeed: typeof def.params.closeSpeed === 'number' ? Math.max(0.05, def.params.closeSpeed) : null,
            lockAfterClosing: def.params.lockAfterClosing === true,
            closeAgain: false,
            scriptClosed: false,
            sounds: (def.params.sounds as DoorSounds | undefined) ?? {},
            stopLoop: null,
            solidAt: 0,
            // The original's "Opened Rotation Angle" with its "Open Direction" sign (exporter: params.openAngle).
            swingAngle: typeof def.params.openAngle === 'number' ? def.params.openAngle : null,
            closedRotY: spawned.root.rotation.y,
            leafSide: doorLeafSide(spawned.root),
            open: false,
            animProgress: 0,
            locked,
            requiresKey,
            collisionActive: true,
            openBlocker: openPos.y < closedPos.y - 0.5 ? movedCopy(blocker, openPos.clone().sub(closedPos)) : null,
            openCollisionActive: false,
            collisionChunkId,
            blocker,
            halfWidth: 1.75,
            halfDepth: 0.65,
            height: 3.5,
          };
          this.doors.push(door);
          this.doorsById.set(door.id, door);
          break;
        }

        case 'prop_destructible': {
          const maxHp = typeof def.params.hp === 'number' && def.params.hp > 0 ? def.params.hp : 15;
          const rawDrops = Array.isArray(def.params.drops) ? def.params.drops : [];
          const drops: DestructibleDropSpec[] = [];
          for (let d = 0; d < rawDrops.length; d += 1) {
            const candidate = rawDrops[d] as Partial<DestructibleDropSpec>;
            if (candidate && typeof candidate.type === 'string') {
              drops.push({
                type: candidate.type as EntityType,
                params: candidate.params && typeof candidate.params === 'object' ? candidate.params : {},
                chance: typeof candidate.chance === 'number' ? candidate.chance : 1.0,
              });
            }
          }

          const collisionChunkId = `destructible_${def.id}`;
          const unseen = Array.isArray(def.params.bounds);
          spawned.root.updateMatrixWorld(true);
          if (!unseen) this.collisionWorld.addChunk(collisionChunkId, spawned.root);

          this.destructibles.push({
            id: def.id,
            root: spawned.root,
            bodyPivot: spawned.bodyPivot,
            position: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
            hp: maxHp,
            maxHp,
            ...destructibleSize(spawned.root, def.params.scripted === true),
            scriptOnly: def.params.scripted === true && !(typeof def.params.hp === 'number' && def.params.hp > 0),
            alive: true,
            burst: typeof def.params.burst === 'string' ? def.params.burst : null,
            blast: typeof def.params.blast === 'string' ? def.params.blast : null,
            unseen,
            scripted: def.params.scripted === true,
            drops,
            collisionChunkId,
            box: new THREE.Box3().setFromObject(spawned.root),
          });
          break;
        }

        case 'trigger': {
          const radius = typeof def.params.radius === 'number' && def.params.radius > 0
            ? def.params.radius
            : 2.5;
          const event = typeof def.params.event === 'string' ? def.params.event : def.id;
          const once = def.params.once !== false;
          this.triggers.push({
            id: def.id,
            x: def.position[0],
            y: def.position[1],
            z: def.position[2],
            radiusSq: radius * radius,
            box: readTriggerBox(def.params.box),
            event,
            once,
            fired: false,
            inside: false,
            contact: 0,
            away: 0,
            blocked: false,
        side: 0,
          });
          break;
        }

        default:
          break;
      }
    }
  }

  /** A switch at its place between off (0) and on (1): it turns about its own x axis from +half to -half of its angle,
   *  or slides along its own y axis (dragon.rfl 0x10040870, 0x10040dd0). */
  private poseLever(lever: LeverRecord): void {
    const m = lever.motion;
    if (!m) {
      if (lever.handlePivot) lever.handlePivot.rotation.x = -0.55 + lever.animProgress * 1.1;
      return;
    }
    if (m.type === 1) {
      this._leverAxis.set(0, 1, 0).applyQuaternion(lever.restQuat);
      lever.root.position.copy(lever.restPos).addScaledVector(this._leverAxis, -m.distance * lever.animProgress);
    } else {
      const from = m.type === 2 ? 0 : 0.5;
      const angle = THREE.MathUtils.degToRad(m.degrees) * (from - lever.animProgress);
      this._leverTurn.setFromAxisAngle(this._leverAxis.set(1, 0, 0), angle);
      lever.root.quaternion.copy(lever.restQuat).multiply(this._leverTurn);
    }
    lever.root.updateMatrixWorld(true);
  }

  /** A sliding gate: at its own constant speed, its solid box going with it (0x10047470). */
  private stepGate(door: DoorRecord, target: number, dt: number, playerPos: THREE.Vector3 | null): void {
    const way = Math.max(0.01, door.openPos.distanceTo(door.closedPos));
    if (door.animProgress !== target) {
      const step = ((door.open ? door.openSpeed : door.closeSpeed ?? door.openSpeed) as number) * dt / way;
      const before = door.animProgress;
      door.animProgress = door.open ? Math.min(1, before + step) : Math.max(0, before - step);
      if (this.leafHits(door, before, door.animProgress, playerPos)) {
        door.animProgress = before;
        if (!door.open) this.reopen(door);
        return;
      }
      this.poseDoor(door, door.animProgress);
      if (door.animProgress === target) {
        door.stopLoop?.();
        door.stopLoop = null;
        this.doorSound(door, door.open ? 'openStop' : 'closeStop');
        if (!door.open && door.lockAfterClosing) door.locked = true;
      }
    }
    const moved = Math.abs(door.animProgress - door.solidAt);
    if (moved * way < GATE_COLLISION_STEP && !(moved > 0 && door.animProgress === target)) return;
    door.solidAt = door.animProgress;
    this.placeLeaf(door);
  }

  /** The solid box of a door where it stands now: turned round the hinge, or moved along the gate's way. */
  private placeLeaf(door: DoorRecord): void {
    const leaf = door.blocker.clone(true);
    if (door.swingAngle === null) {
      leaf.position.add(this._gateMove.copy(door.openPos).sub(door.closedPos).multiplyScalar(door.solidAt));
    } else {
      this._leafTurn.setFromAxisAngle(UP, door.swingAngle * door.solidAt);
      leaf.position.sub(door.closedPos).applyQuaternion(this._leafTurn).add(door.closedPos);
      leaf.quaternion.premultiply(this._leafTurn);
    }
    this.collisionWorld.addChunk(door.collisionChunkId, leaf);
    door.collisionActive = true;
  }

  /** Would moving the leaf from `from` to `to` run it into her, or into somebody else who is alive? */
  private leafHits(door: DoorRecord, from: number, to: number, playerPos: THREE.Vector3 | null): boolean {
    const limit = to < from ? DOOR_HIT_GAP : DOOR_SQUEEZE_GAP;
    const strikes = (at: THREE.Vector3): boolean => {
      const gap = this.leafGap(door, to, at);
      return gap < limit && gap < this.leafGap(door, from, at) - 1e-6;
    };
    if (playerPos && strikes(playerPos)) return true;
    for (const at of this.bodies()) if (at.distanceToSquared(door.closedPos) < 25 && strikes(at)) return true;
    return false;
  }

  /** How far somebody standing at `at` is from the leaf at `u` (metres, level); Infinity above or below it. */
  private leafGap(door: DoorRecord, u: number, at: THREE.Vector3): number {
    const mesh = door.blocker.children[0] as THREE.Mesh | undefined;
    if (!mesh) return Infinity;
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const box = geo.boundingBox as THREE.Box3;
    mesh.updateWorldMatrix(true, false);
    this._leafInverse.copy(mesh.matrixWorld).invert();
    const size = mesh.getWorldScale(this._leafSize);
    // The place seen from the closed leaf: the leaf's motion taken back off it.
    const p = this._leafPoint.copy(at);
    if (door.swingAngle === null) p.sub(this._gateMove.copy(door.openPos).sub(door.closedPos).multiplyScalar(u));
    else p.sub(door.closedPos).applyAxisAngle(UP, -door.swingAngle * u).add(door.closedPos);
    p.applyMatrix4(this._leafInverse);
    if (p.y > box.max.y || p.y + DOOR_BODY_HEIGHT / size.y < box.min.y) return Infinity;
    const dx = Math.max(box.min.x - p.x, 0, p.x - box.max.x) * size.x;
    const dz = Math.max(box.min.z - p.z, 0, p.z - box.max.z) * size.z;
    return Math.hypot(dx, dz);
  }

  /** The owner's rule (25 Dec 2026): a closing door that hits somebody opens again. */
  private reopen(door: DoorRecord): void {
    const scripted = door.scriptClosed;
    this.setDoorOpen(door.id, true, false);
    door.closeAgain = scripted;
  }

  /** A door a script wanted closed tries again once it stands open and nobody is near its way. */
  private closeWhenFree(door: DoorRecord, playerPos: THREE.Vector3 | null): void {
    if (door.animProgress < 1 || door.spin !== 0) return;
    for (let u = 0; u <= 1.001; u += 0.1) {
      if (playerPos && this.leafGap(door, u, playerPos) < DOOR_FREE_GAP) return;
      for (const at of this.bodies()) if (this.leafGap(door, u, at) < DOOR_FREE_GAP) return;
    }
    this.setDoorOpen(door.id, false, true);
  }

  private bodies: () => Iterable<THREE.Vector3> = () => [];

  /** Where the others stand that a door must not close through. */
  setBodies(at: () => Iterable<THREE.Vector3>): void {
    this.bodies = at;
  }

  private readonly _gateMove = new THREE.Vector3();
  private readonly _leafTurn = new THREE.Quaternion();
  private readonly _leafInverse = new THREE.Matrix4();
  private readonly _leafSize = new THREE.Vector3();
  private readonly _leafPoint = new THREE.Vector3();

  /** A hinged door gathers way evenly, strikes its stop and bounces off it up to three times (0x100467e0). */
  private stepSwing(door: DoorRecord, target: number, dt: number, playerPos: THREE.Vector3 | null): void {
    const before = door.animProgress;
    const whole = Math.max(0.05, Math.abs(door.swingAngle ?? 1));
    const dir = target === 1 ? 1 : -1;
    door.spin += dir * DOOR_SWING_ACCEL * dt;
    door.animProgress += (door.spin * dt) / whole;
    door.animProgress = dir > 0 ? Math.max(0, door.animProgress) : Math.min(1, door.animProgress);
    const next = Math.max(0, Math.min(1, door.animProgress));
    if (next !== before && this.leafHits(door, before, next, playerPos)) {
      // Closing on somebody it opens again; opening against somebody it stays where it is until they step aside.
      door.animProgress = before;
      door.spin = 0;
      if (!door.open) this.reopen(door);
      return;
    }
    if (dir > 0 ? door.animProgress >= 1 : door.animProgress <= 0) {
      door.animProgress = target;
      const speed = Math.abs(door.spin) * door.bounce;
      if (dir > 0 && door.bounced < 3 && speed > 0.05) {
        if (door.bounced === 0) this.doorSound(door, 'bang');
        door.bounced += 1;
        door.spin = -dir * speed;
      } else {
        if (dir > 0 && door.bounced === 0) this.doorSound(door, 'bang');
        door.spin = 0;
        door.stopLoop?.();
        door.stopLoop = null;
        this.doorSound(door, door.open ? 'openStop' : 'closeStop');
        if (!door.open && door.lockAfterClosing) door.locked = true;
      }
    }
    this.poseDoor(door, door.animProgress);
    door.solidAt = door.animProgress;
    this.placeLeaf(door);
  }

  /** One of the door's own sounds, at the door; false when it has none. */
  /** Creatures can hear doors (0x10040bb0, 0x10040dd0). */
  onDoorHeard: ((file: string, at: THREE.Vector3) => void) | null = null;

  private doorSound(door: DoorRecord, which: keyof DoorSounds): boolean {
    const file = door.sounds[which];
    if (!file) return false;
    this.onDoorHeard?.(file, door.closedPos);
    if (which === 'openLoop' || which === 'closeLoop') {
      door.stopLoop?.();
      door.stopLoop = this.audioManager.playLoop(file, door.closedPos);
    } else {
      this.audioManager.playFile(file, door.closedPos);
    }
    return true;
  }

  private readonly _leverAxis = new THREE.Vector3();
  private readonly _leverTurn = new THREE.Quaternion();

  /** Place a door between closed (0) and open (1): swing around the hinge, or slide for doors without an angle. */
  private poseDoor(door: DoorRecord, u: number): void {
    if (door.swingAngle === null) {
      door.root.position.lerpVectors(door.closedPos, door.openPos, u);
    } else {
      door.root.position.copy(door.closedPos);
      door.root.rotation.y = door.closedRotY + door.swingAngle * u;
    }
  }

  fixedUpdate(
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    input: InputManager,
  ): void {
    this.updateAnimationsAndDebris(dt, playerPos);
    this.evaluateTriggers(playerPos, dt);
    this.selectBestInteractable(playerPos, playerForward);

    if (this.walking) {
      // (on her way to it)
    } else if (this._promptState.visible && !this.reaching && input.wasKeyPressed('KeyE')) {
      this.executeInteraction(this._bestKind, this._bestIndex);
      this.selectBestInteractable(playerPos, playerForward);
    } else if (!this._promptState.visible && !this.reaching && input.wasKeyPressed('KeyE')) this.complain(playerPos, playerForward);
  }

  /** E with nothing to use: she says why, if something lies there after all. */
  private complain(playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    const maxSq = INTERACT_RADIUS * INTERACT_RADIUS;
    let behind = false;
    for (const p of this.pickups) {
      if (p.collected || !p.root.visible) continue;
      if (p.params.takeable === false) {
        if (p.root.position.distanceToSquared(playerPos) > CANNOT_USE_M * CANNOT_USE_M) continue;
        this.onCannotUse?.();
        return;
      }
      behind ||= this.scoreCandidate(playerPos, playerForward, p.root.position, maxSq) < Infinity && !this.insideIntactProp(p.root);
    }
    if (behind) this.onCannotReach?.();
  }

  fixedUpdateVisualsOnly(dt: number): void {
    this._promptState.visible = false;
    this._promptState.text = '';
    this._promptState.targetId = '';
    this._bestKind = 'none';
    this._bestIndex = -1;
    this.updateAnimationsAndDebris(dt, null);
  }

  /** Barrels and the like that a giant may lift. */
  forEachLiftable(visit: (id: string, box: THREE.Box3) => void): void {
    for (const d of this.destructibles) if (d.alive && d.root.visible && !d.scriptOnly && !d.unseen) visit(d.id, d.box);
  }

  /** A giant has it in his hand, or it flies; false when it is broken. */
  carryDestructible(id: string, center: THREE.Vector3, turn: THREE.Vector3 | null): boolean {
    const d = this.destructibles.find((x) => x.id === id);
    if (!d || !d.alive) return false;
    this.collisionWorld.removeChunk(d.collisionChunkId);
    d.box.getCenter(this._burstAt);
    const move = center.clone().sub(this._burstAt);
    d.root.position.add(move);
    d.box.translate(move);
    d.position.add(move);
    if (turn && turn.lengthSq() > 0) {
      // About its middle, not its foot.
      const by = new THREE.Quaternion().setFromAxisAngle(turn.clone().normalize(), turn.length());
      d.root.position.sub(center).applyQuaternion(by).add(center);
      d.root.quaternion.premultiply(by);
    }
    return true;
  }

  damageDestructible(id: string, damage: number): boolean {
    let target: DestructibleRecord | null = null;
    for (let i = 0; i < this.destructibles.length; i += 1) {
      if (this.destructibles[i].id === id) {
        target = this.destructibles[i];
        break;
      }
    }
    if (!target || !target.alive || !target.root.visible) {
      return false;
    }
    if (target.scriptOnly && Number.isFinite(damage)) {
      return true; // struck, but only a script breaks it
    }

    target.hp -= damage;

    if (target.hp > 0) {
      return true;
    }

    target.alive = false;
    this.collisionWorld.removeChunk(target.collisionChunkId);
    this.worldManager.removeDynamicObject(target.root);
    target.box.getCenter(this._burstAt);
    target.root.getWorldQuaternion(this._burstTurn);
    // It flies apart into its own pieces (its class's "Explosion Generator"); plain splinters only in old exports.
    const burst = target.burst !== null && this.burstHook !== null && this.burstHook(target.burst, this._burstAt, this._burstTurn);
    if (!burst && !target.scripted) this.spawnDebrisBurst(target.position.x, target.position.y + 0.45, target.position.z, target.position.y);
    if (target.blast) this.burstHook?.(target.blast, this._burstAt, this._burstTurn);
    if (burst || !target.scripted) this.audioManager.play('barrel_break');

    this.eventBus.emit('destructible:broken', {
      entityId: target.id,
      position: [target.position.x, target.position.y, target.position.z],
    });

    this.spawnDrops(target);
    return true;
  }

  private readonly _burstAt = new THREE.Vector3();
  private readonly _burstTurn = new THREE.Quaternion();
  private burstHook: ((cls: string, at: THREE.Vector3, turn: THREE.Quaternion) => boolean) | null = null;

  /** Releases an effect class at a place; false when the level's data does not have it. */
  setBurst(hook: (cls: string, at: THREE.Vector3, turn: THREE.Quaternion) => boolean): void {
    this.burstHook = hook;
  }

  /** Every effect class the level's props can break into. */
  burstClasses(): Set<string> {
    const all = new Set<string>();
    for (const d of this.destructibles) for (const cls of [d.burst, d.blast]) if (cls) all.add(cls);
    return all;
  }

  /** What the player changed in this level, for a saved game. */
  getState(): Omit<WorldState, 'defeatedEnemies'> {
    return {
      collected: this.pickups.filter((p) => p.collected).map((p) => p.id),
      broken: this.destructibles.filter((d) => !d.alive).map((d) => d.id),
      openDoors: this.doors.filter((d) => d.open && !d.closeAgain).map((d) => d.id),
      unlockedDoors: this.doors.filter((d) => !d.locked).map((d) => d.id),
      activeLevers: this.levers.filter((l) => l.active).map((l) => l.id),
      firedTriggers: this.triggers.filter((t) => t.fired).map((t) => t.id),
      loose: this.pickups.filter((p) => p.loose && !p.collected).map((p) => ({
        id: p.id, type: p.type, position: [p.root.position.x, this.falling.find((f) => f.root === p.root)?.rest ?? p.root.position.y, p.root.position.z] as [number, number, number],
        model: p.loose?.model ?? null, params: p.params,
      })),
    };
  }

  /** Puts a freshly loaded level into a saved state at once, without sounds, drops or events. */
  applyState(state: Omit<WorldState, 'defeatedEnemies'>): void {
    const has = (list: string[], id: string): boolean => list.includes(id);
    for (const p of this.pickups) {
      if (!p.collected && has(state.collected, p.id)) {
        p.collected = true;
        this.worldManager.removeDynamicObject(p.root);
      }
    }
    for (const d of this.destructibles) {
      if (d.alive && has(state.broken, d.id)) {
        d.alive = false;
        this.collisionWorld.removeChunk(d.collisionChunkId);
        this.worldManager.removeDynamicObject(d.root);
      }
    }
    for (const lever of this.levers) {
      lever.active = has(state.activeLevers, lever.id);
      lever.animProgress = lever.active ? 1 : 0;
      lever.pending = false;
      this.poseLever(lever);
    }
    for (const door of this.doors) {
      if (has(state.unlockedDoors, door.id)) {
        door.locked = false;
      }
      door.open = has(state.openDoors, door.id);
      door.animProgress = door.open ? 1 : 0;
      door.spin = 0;
      this.poseDoor(door, door.open ? 1 : 0);
      door.closeAgain = false;
      if (door.openSpeed !== null || door.swingAngle !== null) {
        door.solidAt = door.animProgress;
        this.placeLeaf(door);
      } else if (door.open && door.collisionActive) {
        this.collisionWorld.removeChunk(door.collisionChunkId);
        door.collisionActive = false;
      }
    }
    for (const t of this.triggers) {
      t.fired = has(state.firedTriggers, t.id);
    }
  }

  /** What lay about when the game was saved. A weapon whose owner lives (again) is in its hand. */
  restoreLoose(things: readonly LooseThing[] | undefined, dead: readonly string[]): void {
    for (const t of Array.isArray(things) ? things : []) {
      if (typeof t?.id !== 'string' || !Array.isArray(t.position) || this.pickups.some((p) => p.id === t.id)) continue;
      const params = t.params && typeof t.params === 'object' ? { ...t.params } : {};
      const from = typeof params.from === 'string' ? params.from : null;
      if (from && !dead.includes(from)) continue;
      const root = from ? this.worldManager.getSpawnedEntities().find((e) => e.def.id === from)?.root : null;
      const held = root?.getObjectByName(params.hung === 'shield' ? 'held_shield' : 'held_weapon') ?? null;
      if (from && !held) continue;
      this.dynamicDropCounter = Math.max(this.dynamicDropCounter, Number(/_drop_(\d+)$/.exec(t.id)?.[1]) || 0);
      const spawned = this.worldManager.spawnDynamicEntity({
        id: t.id, type: t.type as EntityType, position: t.position, rotation: [0, 0, 0], scale: [1, 1, 1], model: t.model ?? null, params,
      });
      if (held) layWeapon(spawned, held);
      this.registerPickup(spawned, this.pickups.length, true);
    }
  }

  /**
   * A weapon falls out of a creature's hand (dragon.rfl 0x100c2290): it lies level at once, always turned the same way, falls with
   * the level's gravity, sounds on the ground and stays there. Nothing falls where the ground is not below or too far down.
   */
  dropWeapon(enemyId: string, weaponId: string, held: THREE.Object3D, damage: number, takeable: boolean, sound: string | null, gravity: number): boolean {
    const at = held.getWorldPosition(new THREE.Vector3());
    const ground = this.collisionWorld.footing(at.x, at.y, at.z, 0, WEAPON_FALLS_M);
    if (!ground) return false;
    const floor = ground.y;
    this.dynamicDropCounter += 1;
    const spawned = this.worldManager.spawnDynamicEntity({
      id: `${enemyId}_drop_${this.dynamicDropCounter}`, type: 'pickup_weapon', position: [at.x, at.y, at.z], rotation: [0, 0, 0], scale: [1, 1, 1], model: null,
      params: { weaponId, damage, from: enemyId, ...(takeable ? {} : { takeable: false }), ...(held.name === 'held_shield' ? { hung: 'shield' } : {}) },
    });
    const low = layWeapon(spawned, held);
    this.registerPickup(spawned, this.pickups.length, true);
    this.falling.push({ root: spawned.root, speed: 0, gravity, rest: floor - low, sound });
    return true;
  }

  private readonly falling: Array<{ root: THREE.Object3D; speed: number; gravity: number; rest: number; sound: string | null }> = [];

  private stepFalling(dt: number): void {
    for (let i = this.falling.length - 1; i >= 0; i -= 1) {
      const f = this.falling[i];
      f.speed += f.gravity * dt;
      f.root.position.y -= f.speed * dt;
      if (f.root.position.y > f.rest) continue;
      f.root.position.y = f.rest;
      this.falling.splice(i, 1);
      if (f.sound && f.root.parent) this.audioManager.playFile(f.sound, f.root.position);
    }
  }

  getDestructibles(): readonly DestructibleTarget[] {
    return this.destructibles;
  }

  registerCustomInteractable(item: CustomInteractable): void {
    this.customInteractables.push(item);
  }

  getPromptState(): Readonly<InteractPromptState> {
    this._promptState.key = actionKeyName('use');
    return this._promptState;
  }

  clear(): void {
    this.reaching = null;
    this.walking = false;
    this.falling.length = 0;
    this.pickups.length = 0;
    this.levers.length = 0;
    for (const door of this.doors) door.stopLoop?.();
    this.doors.length = 0;
    this.doorsById.clear();
    this.destructibles.length = 0;
    this.triggers.length = 0;
    this.customInteractables.length = 0;
    this._promptState.visible = false;
    this._promptState.text = '';
    this._promptState.targetId = '';
    this._bestKind = 'none';
    this._bestIndex = -1;
    this.elapsed = 0;
    this.dynamicDropCounter = 0;

    for (let i = 0; i < this.debrisPool.length; i += 1) {
      this.debrisPool[i].active = false;
      this.debrisPool[i].life = 0;
      this.debrisPool[i].mesh.visible = false;
    }
  }

  dispose(): void {
    this.clear();
    this.worldManager.rootGroup.remove(this.debrisGroup);
    this.debrisGeo.dispose();
    this.debrisMat.dispose();
  }

  private registerPickup(spawned: SpawnedEntity, index: number, loose = false): void {
    const def = spawned.def;
    let label = 'Item';

    if (def.type === 'pickup_weapon') {
      const weaponId = typeof def.params.weaponId === 'string' ? def.params.weaponId : 'sword';
      label = formatItemName(weaponId);
    } else if (def.type === 'pickup_potion') {
      const healAmount = typeof def.params.healAmount === 'number' ? def.params.healAmount : 25;
      label = healAmount >= 75 ? 'Blue Potion (+100 HP)' : 'Red Potion (+25 HP)';
    } else if (def.type === 'pickup_key') {
      const keyId = typeof def.params.keyId === 'string' ? def.params.keyId : def.id;
      label = typeof def.params.label === 'string' ? def.params.label : formatItemName(keyId);
    } else if (def.type === 'pickup_item') {
      label = String(def.params.label ?? formatItemName(String(def.params.itemId ?? def.id)));
    } else if (def.type === 'pickup_armor') {
      const armorValue = typeof def.params.armorValue === 'number' ? def.params.armorValue : 25;
      label = `Armor (+${Math.round(armorValue)})`;
    }

    this.pickups.push({
      id: def.id,
      type: def.type,
      root: spawned.root,
      bodyPivot: spawned.bodyPivot,
      baseY: spawned.bodyPivot.position.y,
      phase: index * 1.13,
      collected: false,
      params: def.params,
      label,
      loose: loose ? { model: def.model } : null,
    });
  }

  private updateAnimationsAndDebris(dt: number, playerPos: THREE.Vector3 | null): void {
    if (playerPos) {
      this.lastPlayerPos = (this.lastPlayerPos ?? new THREE.Vector3()).copy(playerPos);
    }
    this.elapsed += dt;
    this.stepReach(dt);
    this.stepFalling(dt);

    // Pickups lie still where the level placed them, as in the original (no spin, no bob; owner, 22 Dec 2026).

    for (let i = 0; i < this.levers.length; i += 1) {
      const lever = this.levers[i];
      const target = lever.active ? 1 : 0;
      if (lever.animProgress !== target) {
        const step = dt / (lever.motion ? Math.max(0.05, lever.motion.seconds) : LEVER_ANIM_DURATION);
        if (lever.animProgress < target) {
          lever.animProgress = Math.min(1, lever.animProgress + step);
        } else {
          lever.animProgress = Math.max(0, lever.animProgress - step);
        }
        this.poseLever(lever);
        if (lever.pending && lever.motion?.type === 2) this.sendLever(lever); // a crank sends all the way round
        if (lever.pending && lever.animProgress === target) {
          if (lever.motion?.type === 2) {
            lever.pending = false;
            continue;
          }
          lever.pending = false;
          this.sendLever(lever);
        }
      }
    }

    for (let i = 0; i < this.doors.length; i += 1) {
      const door = this.doors[i];
      const target = door.open ? 1 : 0;
      if (door.closeAgain) this.closeWhenFree(door, playerPos);
      if (door.openSpeed !== null) {
        this.stepGate(door, target, dt, playerPos);
        continue;
      }
      if (door.swingAngle !== null) {
        if (door.animProgress !== target || door.spin !== 0) this.stepSwing(door, target, dt, playerPos);
        continue;
      }
      if (door.animProgress !== target || door.spin !== 0) this.stepSwing(door, target, dt, null);

      if (door.openBlocker) {
        const down = door.open && door.animProgress >= 0.95;
        if (down !== door.openCollisionActive) {
          if (down) {
            this.collisionWorld.addChunk(`${door.collisionChunkId}_open`, door.openBlocker);
          } else {
            this.collisionWorld.removeChunk(`${door.collisionChunkId}_open`);
          }
          door.openCollisionActive = down;
        }
      }

      if (!door.open && door.animProgress <= 0.05 && !door.collisionActive) {
        const blockedByPlayer = playerPos !== null &&
          Math.abs(playerPos.x - door.closedPos.x) < door.halfWidth &&
          Math.abs(playerPos.z - door.closedPos.z) < door.halfDepth &&
          playerPos.y < door.closedPos.y + door.height &&
          playerPos.y + 1.7 > door.closedPos.y;
        if (!blockedByPlayer) {
          door.root.updateMatrixWorld(true);
          this.collisionWorld.addChunk(door.collisionChunkId, door.blocker);
          door.collisionActive = true;
        }
      }
    }

    for (let i = 0; i < this.debrisPool.length; i += 1) {
      const p = this.debrisPool[i];
      if (!p.active) {
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= DEBRIS_GRAVITY * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < p.groundY + 0.04) {
        p.mesh.position.y = p.groundY + 0.04;
        p.vy = -p.vy * 0.3;
        p.vx *= 0.68;
        p.vz *= 0.68;
      }
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      p.mesh.rotation.z += p.rz * dt;
      const scale = Math.min(1, p.life / 0.35);
      p.mesh.scale.setScalar(scale);
    }
  }

  /** Asked before a trigger fires (LevelLogicSystem: a detector its scripts switched off stays quiet). */
  setSwitchHandler(handler: ((leverId: string, on: boolean) => boolean) | null): void {
    this.switchHandler = handler;
  }

  /** How each detector notices visitors (LevelLogicSystem); null for triggers without a script object. */
  setTriggerRule(rule: ((triggerId: string) => DetectorRule | null) | null): void {
    this.triggerRule = rule;
  }

  /** Lock and Unlock messages: the door stays as it is. */
  setDoorLockedById(doorId: string, locked: boolean): void {
    const door = this.doorsById.get(doorId);
    if (!door) return;
    door.locked = locked;
    if (!locked) door.requiresKey = null; // its lock was opened with the key already
  }

  /** On makes a switch usable; Off turns it back without a message (dragon.rfl 0x10040a70). */
  enableLeverById(id: string): void {
    const lever = this.levers.find((l) => l.id === id);
    if (lever) lever.usable = true;
  }

  /** A switch that hangs on a rope moves with it. */
  placeLever(id: string, position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    const lever = this.levers.find((l) => l.id === id);
    if (!lever) return;
    lever.restPos.copy(position);
    lever.restQuat.copy(quaternion);
    this.poseLever(lever);
  }

  resetLeverById(id: string): void {
    const lever = this.levers.find((l) => l.id === id);
    if (!lever) return;
    lever.active = !lever.active;
    lever.pending = false;
    lever.animProgress = lever.active ? 1 : 0;
    this.poseLever(lever);
  }

  /**
   * The breakable a shot meets at a point (the original's buildings take damage from any shot, dragon.rfl 0x1002a530). One
   * without faces is met by its sphere and the shot's: the arrow of the Volcano's puzzle passes 1.2 m above its middle.
   */
  shotAt(p: THREE.Vector3, radius: number): string | null {
    for (const d of this.destructibles) {
      if (!d.alive || d.scriptOnly || !d.root.visible) continue;
      if (d.unseen) {
        d.box.getBoundingSphere(this._sphere);
        if (this._sphere.center.distanceTo(p) <= this._sphere.radius + radius) return d.id;
      } else if (d.box.distanceToPoint(p) <= 0.1) return d.id;
    }
    return null;
  }

  private readonly _sphere = new THREE.Sphere();

  /** A group carried this prop along: its place, its box and its collision follow. */
  propMoved(id: string): void {
    const d = this.destructibles.find((x) => x.id === id);
    if (!d || !d.alive) return;
    d.root.updateMatrixWorld(true);
    d.position.copy(d.root.position);
    d.box.setFromObject(d.root);
    if (!d.unseen && d.root.visible) this.collisionWorld.addChunk(d.collisionChunkId, d.root);
  }

  /** A script breaks a prop, whatever its health. */
  breakById(id: string): void {
    this.damageDestructible(id, Infinity);
  }

  setTriggerGate(gate: ((triggerId: string) => boolean) | null): void {
    this.triggerGate = gate;
  }

  /** Opened or closed by the level's scripts (a lock, a detector), unlocking it. */
  setDoorOpenById(doorId: string, open: boolean): void {
    if (this.doorsById.has(doorId)) {
      this.setDoorOpen(doorId, open, true);
    }
  }

  evaluateTriggers(playerPos: THREE.Vector3, dt = 0, riding = false): void {
    for (let i = 0; i < this.triggers.length; i += 1) {
      const tr = this.triggers[i];
      if (tr.once && tr.fired) {
        continue;
      }
      const rule = this.triggerRule?.(tr.id) ?? null;
      if (rule) {
        this.stepDetector(tr, rule, playerPos, dt, riding);
        continue;
      }
      const isInside = this.insideTrigger(tr, playerPos);
      if (isInside && !tr.inside) {
        if (this.triggerGate && !this.triggerGate(tr.id)) {
          continue; // not yet: fires once its detector is switched on, even if Rynn is still standing in it
        }
        tr.inside = true;
        tr.fired = true;
        this.eventBus.emit('trigger:entered', { triggerId: tr.id, event: tr.event });
      } else if (!isInside) {
        tr.inside = false;
      }
    }
  }

  /** An original detector: whom it notices, coming in or leaving, one way or both, 0.1 s after the contact changes. */
  private stepDetector(tr: TriggerRecord, rule: DetectorRule, at: THREE.Vector3, dt: number, riding: boolean): void {
    const noticed = riding ? rule.which !== 0 : rule.which === 0 || rule.which === 2;
    if (noticed && this.insideTrigger(tr, at)) {
      const b = tr.box;
      // Kept up to date for as long as they touch: a zone acts on the side they leave on.
      tr.side = b ? Math.sign((at.x - b.center[0]) * b.axes[1][0] + (at.z - b.center[2]) * b.axes[1][1]) : 0;
      if (tr.contact === 0) {
        // Its forward axis is its model's z; the side counts where the visitor first touches it.
        tr.blocked = rule.oneWay && tr.side > 0;
      }
      tr.contact += Math.max(dt, 1e-6);
      tr.away = 0;
      if (tr.inside || rule.onLeave || tr.blocked || tr.contact < DETECT_DELAY_S) return;
      this.fireTrigger(tr); // once switched on it fires even if she is still standing in it
      return;
    }
    if (tr.contact === 0) return;
    tr.away += dt;
    if (tr.away < DETECT_DELAY_S) return;
    if (rule.onLeave && !tr.blocked) this.fireTrigger(tr);
    tr.contact = 0;
    tr.away = 0;
    tr.inside = false;
  }

  private fireTrigger(tr: TriggerRecord): void {
    if (this.triggerGate && !this.triggerGate(tr.id)) return;
    tr.inside = true;
    tr.fired = true;
    this.eventBus.emit('trigger:entered', { triggerId: tr.id, event: tr.event, side: tr.side });
  }

  /** Inside the detector's box (her body overlapping it), or within the circle of an old bundle. */
  private insideTrigger(tr: TriggerRecord, feet: THREE.Vector3): boolean {
    const b = tr.box;
    if (b) {
      const dx = feet.x - b.center[0];
      const dz = feet.z - b.center[2];
      const along = dx * b.axes[0][0] + dz * b.axes[0][1];
      const across = dx * b.axes[1][0] + dz * b.axes[1][1];
      const bottom = b.center[1] - b.half[1];
      const top = b.center[1] + b.half[1];
      return Math.abs(along) <= b.half[0] && Math.abs(across) <= b.half[2] && feet.y <= top && feet.y + BODY_HEIGHT >= bottom;
    }
    const dx = feet.x - tr.x;
    const dz = feet.z - tr.z;
    return dx * dx + dz * dz <= tr.radiusSq && Math.abs(feet.y - tr.y) <= CIRCLE_TRIGGER_BAND;
  }

  private selectBestInteractable(playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    let bestScore = Infinity;
    let bestKind: InteractCandidateKind = 'none';
    let bestIndex = -1;
    let bestText = '';
    let bestTargetId = '';

    const maxSq = INTERACT_RADIUS * INTERACT_RADIUS;

    for (let i = 0; i < this.pickups.length; i += 1) {
      const p = this.pickups[i];
      // 0x10070680: creatures' clubs and axes ("Player Weapon" 0) are not for her.
      if (p.collected || !p.root.visible || p.params.takeable === false) {
        continue;
      }
      const score = this.scoreCandidate(playerPos, playerForward, p.root.position, maxSq);
      if (score < bestScore && this.canReach(playerPos, p.root, true) && !this.insideIntactProp(p.root)) {
        bestScore = score;
        bestKind = 'pickup';
        bestIndex = i;
        bestText = `Pick up ${p.label}`;
        bestTargetId = p.id;
      }
    }

    for (let i = 0; i < this.levers.length; i += 1) {
      const l = this.levers[i];
      if (!l.root.visible || !l.usable || l.pending || (l.once && l.active)) continue;
      const score = this.scoreCandidate(playerPos, playerForward, l.root.position, maxSq);
      if (score < bestScore && this.canReachLever(playerPos, l.root)) {
        bestScore = score;
        bestKind = 'lever';
        bestIndex = i;
        bestText = l.active ? 'Reset Lever' : 'Pull Lever';
        bestTargetId = l.id;
      }
    }

    for (let i = 0; i < this.doors.length; i += 1) {
      const d = this.doors[i];
      if (d.openSpeed !== null && !d.requiresKey) continue; // gates obey only their switches and scripts, as in the original
      const score = this.scoreCandidate(playerPos, playerForward, d.closedPos, (INTERACT_RADIUS + 0.55) * (INTERACT_RADIUS + 0.55));
      if (score < bestScore && this.canReachDoor(playerPos, d)) {
        bestScore = score;
        bestKind = 'door';
        bestIndex = i;
        if (d.open) {
          bestText = d.swingAngle === null ? 'Close Gate' : 'Close Door';
        } else if (d.requiresKey && !this.inventory.hasKey(d.requiresKey)) {
          bestText = `Locked (${formatItemName(d.requiresKey)} required)`;
        } else if (d.locked) {
          bestText = d.swingAngle === null ? 'Locked Gate' : 'Locked Door';
        } else {
          bestText = d.swingAngle === null ? 'Open Gate' : 'Open Door';
        }
        bestTargetId = d.id;
      }
    }

    for (let i = 0; i < this.customInteractables.length; i += 1) {
      const item = this.customInteractables[i];
      const radius = item.radius ?? INTERACT_RADIUS;
      const score = this.scoreCandidate(playerPos, playerForward, item.position, radius * radius);
      if (score < bestScore) {
        bestScore = score;
        bestKind = 'custom';
        bestIndex = i;
        bestText = item.promptText;
        bestTargetId = item.id;
      }
    }

    this._bestKind = bestKind;
    this._bestIndex = bestIndex;
    this._promptState.visible = bestKind !== 'none';
    this._promptState.key = 'E';
    this._promptState.text = bestText;
    this._promptState.targetId = bestTargetId;
  }

  /**
   * Nothing solid between Rynn's chest and the object: a lever or pickup behind a wall cannot be used (found in Ruined
   * Village: about a third of the spots in reach of each lever were through a wall). The original has no use-range
   * field; she has a "Can't Reach" line, and its objects are used by touch, so a wall blocks (inferred). The last
   * REACH_SLACK metres are free: the object's own mount or the wall it sits on.
   */
  /**
   * A pickup lying inside an unbroken barrel, jug or crate (the original puts potions in barrels; its pickups are
   * taken by touch, so the prop must be broken first). The reach rays let the last REACH_SLACK metres through, which
   * passed a barrel's wall: found by reach.js (two potions in the temple-yard barrels prompted from every side).
   */
  private insideIntactProp(item: THREE.Object3D): boolean {
    // The whole item must be inside (a mace leaning on a barrel stays usable).
    const box = this.itemBox(item);
    if (box.isEmpty()) return false;
    for (const d of this.destructibles) {
      if (!d.alive || !d.root.visible) continue;
      this._propBox.copy(d.box).expandByScalar(0.03); // the potion's base sits level with the barrel's bottom
      if (this._propBox.containsBox(box)) return true;
    }
    return false;
  }

  /** World box of a pickup or lever, kept from its first use: pickups lie still and a lever only tilts in place. */
  private itemBox(item: THREE.Object3D): THREE.Box3 {
    let box = this._itemBoxes.get(item);
    if (!box) {
      box = new THREE.Box3().setFromObject(item);
      this._itemBoxes.set(item, box);
    }
    return box;
  }

  private readonly _itemBoxes = new WeakMap<THREE.Object3D, THREE.Box3>();
  private readonly _propBox = new THREE.Box3();

  /**
   * A lever is pulled standing beside it: same floor, and clear at chest and at hip height. The chest line alone let
   * levers be used over a railing and from the top of a wall 2 m above them (found by reach.js __leverSides: Grimstone
   * Mines, Wartok Canyons). The lever's own base may stand in the way of the hip line, hence REACH_SLACK.
   */
  private canReachLever(playerPos: THREE.Vector3, lever: THREE.Object3D): boolean {
    // Its lowest point, not its origin: a crank turns round its middle at hand height (Wartok Canyons, 1.21 m).
    const box = this.itemBox(lever);
    const foot = box.isEmpty() ? lever.position.y : Math.min(lever.position.y, box.min.y);
    if (foot - playerPos.y > LEVER_MAX_RISE || playerPos.y - lever.position.y > LEVER_MAX_RISE) return false;
    if (!this.canReach(playerPos, lever, false)) return false;
    this._reachFrom.set(playerPos.x, playerPos.y + REACH_HIP, playerPos.z);
    this._reachDir.set(lever.position.x - playerPos.x, 0, lever.position.z - playerPos.z);
    const dist = this._reachDir.length() - REACH_SLACK;
    if (dist <= 0) return true;
    this._reachDir.normalize();
    this.collisionWorld.raycast(this._reachFrom, this._reachDir, dist, this._reachHit);
    return !this._reachHit.hit;
  }

  /** A door or gate is used from in front of it, not through the wall beside it: a clear line to its nearest edge or middle. */
  private canReachDoor(playerPos: THREE.Vector3, door: DoorRecord): boolean {
    const box = this._doorBox.setFromObject(door.root);
    if (box.isEmpty()) return true;
    const y = playerPos.y + REACH_CHEST;
    for (let k = 0; k < 2; k += 1) {
      if (k === 0) box.getCenter(this._doorAim);
      else box.clampPoint(this._doorAim.set(playerPos.x, y, playerPos.z), this._doorAim);
      this._reachFrom.set(playerPos.x, y, playerPos.z);
      this._reachDir.set(this._doorAim.x - playerPos.x, 0, this._doorAim.z - playerPos.z);
      const dist = this._reachDir.length();
      if (dist <= REACH_SLACK) return true;
      this._reachDir.multiplyScalar(1 / dist);
      this.collisionWorld.raycast(this._reachFrom, this._reachDir, dist, this._reachHit);
      if (!this._reachHit.hit || this._reachHit.distance >= dist - REACH_SLACK) return true; // the leaf itself or its frame
    }
    return false;
  }

  private readonly _doorBox = new THREE.Box3();
  private readonly _doorAim = new THREE.Vector3();

  private canReach(playerPos: THREE.Vector3, item: THREE.Object3D, lowItem: boolean): boolean {
    // From her chest or her knees: a steep ray from the chest can clip the edge of the crate or table a pickup lies by.
    // The knee ray is only for items lying on the floor (a crate edge can block the chest ray to a potion); a lever
    // needs a clear line from her chest, or the knee ray would reach it through gaps under walls.
    const box = this.itemBox(item);
    if (box.isEmpty()) {
      return this.clearRay(playerPos, item.position, REACH_CHEST) || (lowItem && this.clearRay(playerPos, item.position, REACH_KNEE));
    }
    return this.clearToBox(playerPos, box, REACH_CHEST) || (lowItem && (this.clearToBox(playerPos, box, REACH_KNEE) || this.clearToTop(playerPos, box)));
  }

  /**
   * Nothing solid on the line from her (chest or knee) to the middle of the item before the line enters the item's
   * own box. Replaces the free last REACH_SLACK metres, which let a mace lying behind a 0.4 m wall and a mace on the
   * far side of a barrel be taken (found by reach.js: 27 such spots in Ruined Village). The lever's mount and the
   * wall it is fixed to lie inside or behind its box, so they still do not block.
   */
  private clearToBox(playerPos: THREE.Vector3, box: THREE.Box3, fromHeight: number): boolean {
    this._reachFrom.set(playerPos.x, playerPos.y + fromHeight, playerPos.z);
    box.getCenter(this._reachDir).sub(this._reachFrom);
    const dist = this._reachDir.length();
    if (dist < 1e-3) return true;
    this._reachDir.multiplyScalar(1 / dist);
    this._reachRay.set(this._reachFrom, this._reachDir);
    const entry = this._reachRay.intersectBox(box, this._reachEntry) ? this._reachEntry.distanceTo(this._reachFrom) : dist;
    if (entry < 0.05) return true; // she stands in its box
    this.collisionWorld.raycast(this._reachFrom, this._reachDir, entry, this._reachHit);
    return !this._reachHit.hit || this._reachHit.distance >= entry - BOX_REACH_TOLERANCE;
  }

  /** The Flame Sword of the Wartok Canyons stands with its middle in a stone: what sticks out of it is enough to take hold of. */
  private clearToTop(playerPos: THREE.Vector3, box: THREE.Box3): boolean {
    this._reachFrom.set(playerPos.x, playerPos.y + REACH_CHEST, playerPos.z);
    box.getCenter(this._reachDir).setY(box.max.y - Math.min(0.1, (box.max.y - box.min.y) / 4)).sub(this._reachFrom);
    const dist = this._reachDir.length();
    if (dist < 0.05) return true;
    this.collisionWorld.raycast(this._reachFrom, this._reachDir.multiplyScalar(1 / dist), dist, this._reachHit);
    return !this._reachHit.hit || this._reachHit.distance >= dist - BOX_REACH_TOLERANCE;
  }

  private readonly _reachRay = new THREE.Ray();
  private readonly _reachEntry = new THREE.Vector3();

  private clearRay(playerPos: THREE.Vector3, target: THREE.Vector3, fromHeight: number): boolean {
    this._reachFrom.set(playerPos.x, playerPos.y + fromHeight, playerPos.z);
    this._reachDir.set(target.x, target.y + REACH_AIM_UP, target.z).sub(this._reachFrom); // origins sit at floor level
    const dist = this._reachDir.length();
    if (dist <= REACH_SLACK) return true;
    this._reachDir.multiplyScalar(1 / dist);
    this.collisionWorld.raycast(this._reachFrom, this._reachDir, dist, this._reachHit);
    return !this._reachHit.hit || this._reachHit.distance >= dist - REACH_SLACK;
  }

  private readonly _reachFrom = new THREE.Vector3();
  private readonly _reachDir = new THREE.Vector3();
  private readonly _reachHit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

  private scoreCandidate(
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    targetPos: THREE.Vector3,
    maxDistSq: number,
  ): number {
    this._toTarget.set(
      targetPos.x - playerPos.x,
      targetPos.y - playerPos.y,
      targetPos.z - playerPos.z,
    );
    const horizSq = this._toTarget.x * this._toTarget.x + this._toTarget.z * this._toTarget.z;
    if (horizSq > maxDistSq || Math.abs(this._toTarget.y) > 2.4) {
      return Infinity;
    }
    const dist = Math.sqrt(Math.max(1e-5, horizSq));
    const dot = (this._toTarget.x * playerForward.x + this._toTarget.z * playerForward.z) / dist;
    return dist - Math.max(-0.2, dot) * 0.65;
  }

  private reaching: { index: number; left: number } | null = null;
  private walking = false;
  private approachHook: ((x: number, z: number, done: (there: boolean | null) => void) => boolean) | null = null;

  /** `hook`: she goes up to a thing first; false: she stands near enough. */
  setApproach(hook: (x: number, z: number, done: (there: boolean | null) => void) => boolean): void {
    this.approachHook = hook;
  }

  private reachHook: ((height: number) => number) | null = null;

  /** `hook`: she reaches for a thing this high above her feet; returns when her hand is there (s, 0 = at once). */
  setReach(hook: (height: number) => number): void {
    this.reachHook = hook;
  }

  /** The thing comes along when her hand is there, whatever became of the clip meanwhile: nothing is ever lost. */
  private stepReach(dt: number): void {
    if (!this.reaching) return;
    this.reaching.left -= dt;
    if (this.reaching.left > 0) return;
    this.executeInteraction('pickup', this.reaching.index);
    this.reaching = null;
  }

  private executeInteraction(kind: InteractCandidateKind, index: number): void {
    if (index < 0) {
      return;
    }

    if (kind === 'pickup') {
      const p = this.pickups[index];
      if (!p || p.collected) {
        return;
      }
      if (!this.reaching && !this.walking && this.approachHook) {
        // Something in her way: she takes it from where she stands, as far as she could until now.
        this.walking = this.approachHook(p.root.position.x, p.root.position.z, (there) => {
          if (there !== null) this.executeInteraction('pickup', index);
          this.walking = false;
        });
        if (this.walking) return;
      }
      if (!this.reaching) {
        const wait = this.reachHook?.(p.root.position.y - (this.lastPlayerPos?.y ?? p.root.position.y)) ?? 0;
        if (wait > 0) {
          this.reaching = { index, left: wait };
          return;
        }
      } else if (this.reaching.left > 0) {
        return; // her hand is on its way to another thing
      }
      p.collected = true;
      this.worldManager.removeDynamicObject(p.root);
      this.audioManager.play('pickup');

      let itemId = p.id;
      let label = p.label;

      if (p.type === 'pickup_weapon') {
        itemId = typeof p.params.weaponId === 'string' ? p.params.weaponId : 'sword';
        const res = this.inventory.addWeapon(itemId, typeof p.params.damage === 'number' ? p.params.damage : undefined);
        label = res.label;
      } else if (p.type === 'pickup_potion') {
        const healAmount = typeof p.params.healAmount === 'number' ? p.params.healAmount : 25;
        const res = this.inventory.addPotionByHealAmount(healAmount);
        itemId = `potion_${res.kind}`;
        label = res.label;
      } else if (p.type === 'pickup_key') {
        itemId = typeof p.params.keyId === 'string' ? p.params.keyId : p.id;
        const customLabel = typeof p.params.label === 'string' ? p.params.label : undefined;
        const res = this.inventory.addKey(itemId, customLabel);
        label = res.label;
      } else if (p.type === 'pickup_item') {
        itemId = String(p.params.itemId ?? p.id);
        const kind = p.params.itemKind === 'arrows' || p.params.itemKind === 'magic_potion' ? p.params.itemKind : 'crystal';
        const count = typeof p.params.quantity === 'number' ? p.params.quantity : 1;
        this.inventory.addItem(itemId, kind, p.label, count);
        if (count > 1) label = `${p.label} (${count})`;
      } else if (p.type === 'pickup_armor') {
        const armorVal = typeof p.params.armorValue === 'number' ? p.params.armorValue : 25;
        const res = this.inventory.addArmor(armorVal);
        itemId = 'armor';
        label = `Armor (${res.armorValue})`;
      }

      this.eventBus.emit('pickup:collected', {
        entityId: p.id,
        type: p.type,
        itemId,
        label,
      });
      return;
    }

    if (kind === 'lever') {
      const lever = this.levers[index];
      if (!lever) {
        return;
      }
      if (lever.requiresKey && !this.inventory.hasKey(lever.requiresKey)) {
        this.audioManager.play('locked');
        this.eventBus.emit('door:locked', {
          doorId: lever.targetId ?? lever.id,
          requiresKey: lever.requiresKey,
        });
        return;
      }

      lever.active = lever.motion?.type === 2 ? true : !lever.active;
      const own = lever.sounds[lever.active ? 0 : 1];
      if (own) this.audioManager.playFile(own);
      else if (!lever.motion) this.audioManager.play('lever');
      this.eventBus.emit('lever:toggled', {
        leverId: lever.id,
        targetId: lever.targetId,
        active: lever.active,
      });

      if (lever.motion) {
        if (lever.motion.type === 2) lever.animProgress = 0; // a crank goes round once more each time
        lever.pending = true; // its message goes out as its motion ends
      } else {
        this.sendLever(lever);
      }
      return;
    }

    if (kind === 'door') {
      const door = this.doors[index];
      if (!door) {
        return;
      }
      if (door.open) {
        this.setDoorOpen(door.id, false, false);
        return;
      }
      if (door.requiresKey) {
        if (!this.inventory.hasKey(door.requiresKey)) {
          this.audioManager.play('locked');
          this.eventBus.emit('door:locked', { doorId: door.id, requiresKey: door.requiresKey });
          return;
        }
        door.locked = false;
      } else if (door.locked) {
        this.audioManager.play('locked');
        this.eventBus.emit('door:locked', { doorId: door.id, requiresKey: null });
        return;
      }
      this.setDoorOpen(door.id, true, false);
      return;
    }

    if (kind === 'custom') {
      this.customInteractables[index]?.onInteract();
    }
  }

  private sendLever(lever: LeverRecord): void {
    if (this.switchHandler?.(lever.id, lever.active)) return;
    if (lever.targetId) this.setDoorOpen(lever.targetId, lever.active, true);
  }

  private lastPlayerPos: THREE.Vector3 | null = null;

  /** Closed positions of the doors (dev cheats jump there). */
  doorPositions(): { id: string; position: [number, number, number]; normal: [number, number] }[] {
    return this.doors.map((d) => ({
      id: d.id,
      position: [d.closedPos.x, d.closedPos.y, d.closedPos.z],
      normal: [Math.sin(d.closedRotY), Math.cos(d.closedRotY)],
    }));
  }

  /** True for iron gates and portcullises (they slide), false for wooden doors on hinges. */
  isGate(doorId: string): boolean {
    return this.doorsById.get(doorId)?.swingAngle === null;
  }

  private setDoorOpen(doorId: string, open: boolean, unlock: boolean): void {
    const door = this.doorsById.get(doorId);
    if (!door) {
      return;
    }
    if (unlock) {
      door.locked = false;
    }
    if (door.open === open) {
      return;
    }
    door.open = open;
    door.closeAgain = false;
    door.scriptClosed = !open && unlock;
    door.bounced = 0;
    door.spin = (open ? 1 : -1) * DOOR_SWING_START;
    door.stopLoop?.();
    door.stopLoop = null;
    // Turned round in mid-swing it only runs the other way: its start sound belongs to a leaf at rest.
    const turned = door.animProgress > 0.001 && door.animProgress < 0.999;
    const began = turned || this.doorSound(door, open ? 'openStart' : 'closeStart');
    const runs = this.doorSound(door, open ? 'openLoop' : 'closeLoop');
    if (!began && !runs && Object.keys(door.sounds).length === 0) this.audioManager.play('door_open');
    // Only a closed door may choose its side: one opened again while it still swings must not jump over to the other.
    if (open && door.swingAngle !== null && this.lastPlayerPos && door.animProgress <= 0.001) {
      // Swing away from Rynn, like a door she pushes open, never towards her (or into the wall behind her).
      const n = new THREE.Vector3(Math.sin(door.closedRotY), 0, Math.cos(door.closedRotY));
      const side = Math.sign(this.lastPlayerPos.clone().sub(door.closedPos).dot(n)) || 1;
      door.swingAngle = Math.abs(door.swingAngle) * side * door.leafSide;
    }
    if (open) {
      if (door.collisionActive && door.openSpeed === null && door.swingAngle === null) {
        this.collisionWorld.removeChunk(door.collisionChunkId);
        door.collisionActive = false;
      }
      this.eventBus.emit('door:opened', { doorId: door.id });
    } else {
      this.eventBus.emit('door:closed', { doorId: door.id });
    }
  }

  /** Items a killed enemy leaves (exporter: params.drops, the original's "Death Items Discarded"), at its body. */
  spawnEnemyDrops(enemyId: string, at: THREE.Vector3, rawDrops: readonly unknown[]): void {
    for (let i = 0; i < rawDrops.length; i += 1) {
      const d = rawDrops[i] as { type?: unknown; params?: unknown; chance?: unknown; model?: unknown } | null;
      if (!d || typeof d.type !== 'string' || (typeof d.chance === 'number' && Math.random() > d.chance)) {
        continue;
      }
      this.dynamicDropCounter += 1;
      const angle = (i / Math.max(1, rawDrops.length)) * Math.PI * 2;
      const spread = rawDrops.length > 1 ? 0.45 : 0;
      const dropDef: EntityDef = {
        id: `${enemyId}_drop_${this.dynamicDropCounter}`,
        type: d.type as EntityType,
        position: [at.x + Math.cos(angle) * spread, at.y + 0.08, at.z + Math.sin(angle) * spread],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        model: typeof d.model === 'string' ? d.model : null,
        params: d.params && typeof d.params === 'object' ? { ...(d.params as Record<string, unknown>) } : {},
      };
      const spawned = this.worldManager.spawnDynamicEntity(dropDef);
      this.registerPickup(spawned, this.pickups.length, true);
    }
  }

  private spawnDrops(source: DestructibleRecord): void {
    for (let i = 0; i < source.drops.length; i += 1) {
      const drop = source.drops[i];
      const chance = drop.chance ?? 1.0;
      if (Math.random() > chance) {
        continue;
      }

      this.dynamicDropCounter += 1;
      const offsetX = source.drops.length > 1 ? (i - (source.drops.length - 1) * 0.5) * 0.55 : 0;
      const dropDef: EntityDef = {
        id: `${source.id}_drop_${this.dynamicDropCounter}`,
        type: drop.type,
        position: [source.position.x + offsetX, source.position.y + 0.08, source.position.z],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        model: null,
        params: drop.params ? { ...drop.params } : {},
      };
      const spawned = this.worldManager.spawnDynamicEntity(dropDef);
      this.registerPickup(spawned, this.pickups.length, true);
    }
  }

  private spawnDebrisBurst(x: number, y: number, z: number, groundY: number): void {
    const count = 8;
    for (let i = 0; i < count; i += 1) {
      const p = this.debrisPool[this.nextDebrisIdx];
      this.nextDebrisIdx = (this.nextDebrisIdx + 1) % this.debrisPool.length;

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const speed = 1.6 + Math.random() * 2.2;
      p.active = true;
      p.life = DEBRIS_LIFETIME * (0.7 + Math.random() * 0.45);
      p.groundY = groundY;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.6 + Math.random() * 2.6;
      p.vz = Math.sin(angle) * speed;
      p.rx = (Math.random() - 0.5) * 10;
      p.ry = (Math.random() - 0.5) * 10;
      p.rz = (Math.random() - 0.5) * 10;
      p.mesh.position.set(x, y, z);
      p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
    }
  }
}

/** 2000 wu: a weapon held higher than this over the ground is not dropped (0x100c2290). */
const WEAPON_FALLS_M = (2000 * 4) / 2048;
/** How it lies: level, its blade to (1, 0, 1), as 0x100c2290 sets it. */
const WEAPON_LIES = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);

/** Puts a copy of the weapon out of a hand into the item. Returns its lowest point under the item's own place. */
function layWeapon(spawned: SpawnedEntity, held: THREE.Object3D): number {
  const copy = held.clone(true);
  copy.visible = true;
  copy.position.set(0, 0, 0);
  copy.quaternion.copy(WEAPON_LIES);
  // Its owner's size, not a knight's blade that is just growing.
  held.parent?.getWorldScale(copy.scale);
  copy.scale.multiplyScalar(Number(held.userData.fullSize) || 1);
  spawned.bodyPivot.clear();
  spawned.bodyPivot.add(copy);
  spawned.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(copy);
  return box.isEmpty() ? 0 : box.min.y - spawned.root.position.y;
}

/** Which way a door leaf reaches from its hinge (the model origin) along local x: +1 or -1. */
function doorLeafSide(root: THREE.Object3D): number {
  let min = 0;
  let max = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox;
      if (b) {
        min = Math.min(min, b.min.x);
        max = Math.max(max, b.max.x);
      }
    }
  });
  return max >= -min ? 1 : -1;
}

/**
 * A box around the door's meshes in the door's own frame, at least 0.3 m thick, placed like the closed door.
 * Used as its collision instead of the model's triangles.
 */
/** The blocker moved by `offset` (world metres): where a gate that slides down ends up blocking. */
function movedCopy(blocker: THREE.Object3D, offset: THREE.Vector3): THREE.Object3D {
  const copy = blocker.clone(true);
  copy.position.add(offset);
  copy.updateMatrixWorld(true);
  return copy;
}

function doorBlocker(root: THREE.Object3D): THREE.Object3D {
  root.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  const m = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.visible && mesh.geometry) {
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      part.copy(mesh.geometry.boundingBox as THREE.Box3).applyMatrix4(m.multiplyMatrices(toLocal, mesh.matrixWorld));
      box.union(part);
    }
  });
  const holder = new THREE.Group();
  if (box.isEmpty()) {
    return holder; // nothing to block with
  }
  const size = box.getSize(new THREE.Vector3());
  const thin = Math.min(size.x, size.y, size.z);
  if (thin < 0.3) {
    // the plane of the bars or planks: make it 0.3 m thick around its middle
    if (thin === size.x) size.x = 0.3;
    else if (thin === size.z) size.z = 0.3;
    else size.y = 0.3;
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
  box.getCenter(mesh.position);
  holder.add(mesh);
  holder.applyMatrix4(root.matrixWorld);
  holder.updateMatrixWorld(true);
  return holder;
}

/** A switch's own motion and rules (exporter: lever params from the original Switch class); an old bundle has none. */
function readLever(params: Record<string, unknown>): Pick<LeverRecord, 'motion' | 'once' | 'usable' | 'sounds'> {
  const m = params.motion as { type?: number; degrees?: number; distance?: number; seconds?: number } | undefined;
  return {
    motion: m ? { type: m.type ?? 0, degrees: m.degrees ?? 20, distance: m.distance ?? 0, seconds: m.seconds ?? 0.5 } : null,
    once: params.once === true,
    usable: params.active !== false,
    sounds: Array.isArray(params.sounds) ? params.sounds.map((s) => (typeof s === 'string' ? s : null)) : [],
  };
}

/** How near a blow must come: the barrel size of old, or a scripted building's own size. */
function destructibleSize(root: THREE.Object3D, scripted: boolean): { hitRadius: number; height: number } {
  if (!scripted) return { hitRadius: 0.58, height: 1.0 };
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return { hitRadius: Math.max(0.58, Math.max(size.x, size.z) / 2), height: Math.max(1, size.y) };
}
