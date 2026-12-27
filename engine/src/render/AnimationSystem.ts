import * as THREE from 'three';
import { BARE_GUARD, BARE_GUARD_HOLD_S, makeBareGuard } from './BareGuard';

/** jump: taking off; fall: in the air; climb: on a ladder (speed sign = up or down). */
export type LocomotionAnimState =
  | 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'fall' | 'climb'
  // Original controls: strafing (running / walking) and moving backward, Rynn's own clips.
  | 'gstrafe_l' | 'gstrafe_r' | 'wstrafe_l' | 'wstrafe_r' | 'backpedal'
  // Turning on the spot with the mouse: Rynn's "Turn Left" / "Turn Right" clips.
  | 'turn_l' | 'turn_r'
  // Creatures: waiting in a fight ("Combat Ready").
  | 'stance'
  // The rest of her original moves: crouching, sliding, pushing, ladder rests, swimming.
  | 'crouch' | 'waddle' | 'slide_fwd' | 'slide_back' | 'push' | 'ladder_rest_ul' | 'ladder_rest_ur' | 'ladder_rest_dr'
  | 'tread' | 'uw_rest' | 'backstroke' | 'dive';
const DIRECT_LOCOMOTION = new Set(['gstrafe_l', 'gstrafe_r', 'wstrafe_l', 'wstrafe_r', 'backpedal', 'turn_l', 'turn_r', 'stance',
  'crouch', 'waddle', 'slide_fwd', 'slide_back', 'push', 'ladder_rest_ul', 'ladder_rest_ur', 'ladder_rest_dr',
  'tread', 'uw_rest', 'backstroke', 'dive']);
export type ActionAnimState =
  | 'attack_1'
  | 'attack_2'
  | 'attack_3'
  | 'dodge'
  | 'hit'
  | 'lunge'
  | 'land'
  | 'death';
export type AnimState = LocomotionAnimState | ActionAnimState | 'block';

export interface ProceduralRigParts {
  bodyPivot: THREE.Object3D;
  weaponPivot?: THREE.Object3D;
  capeMesh?: THREE.Object3D;
}

interface SubtreeBoneInfo {
  bones: Set<string>;
  sig: string;
}

/**
 * Every change of clip continues from the pose on the screen: the difference between that pose and the new clip's is
 * kept per bone and fades to nothing. The clips themselves switch at once, so a change in the middle of a change, or a
 * clip starting over (hit after hit), never jumps; cross-fading by weights did (up to 142 degrees in one frame,
 * pipeline/tools/scenecheck/posejumps.js). Seven numbers per bone: position, rotation.
 */
interface PoseBlend {
  bones: THREE.Object3D[];
  shown: Float32Array;
  raw: Float32Array; // the clips' own pose, which the mixer must find again before its next update
  offset: Float32Array;
  rawSaved: boolean; // the bones hold a blended pose, `raw` the clips' own
  pending: boolean; // a clip changed: work out the offset at the next update
  elapsed: number;
  seconds: number; // 0: no blend running
}

function readPose(bones: readonly THREE.Object3D[], out: Float32Array): void {
  for (let i = 0, k = 0; i < bones.length; i += 1, k += 7) {
    bones[i].position.toArray(out, k);
    bones[i].quaternion.toArray(out, k + 3);
  }
}

function writePose(bones: readonly THREE.Object3D[], from: Float32Array): void {
  for (let i = 0, k = 0; i < bones.length; i += 1, k += 7) {
    bones[i].position.fromArray(from, k);
    bones[i].quaternion.fromArray(from, k + 3);
  }
}

const _bq = new THREE.Quaternion();
const _bq2 = new THREE.Quaternion();
const _aimFrom = new THREE.Vector3();
const _aimTo = new THREE.Vector3();
const _identity = new THREE.Quaternion();

interface ActorAnimEntry {
  pace: number;
  hair: { parts: { bone: THREE.Object3D; at: { evaluate(t: number): ArrayLike<number> }; rest: THREE.Quaternion; pose: THREE.Quaternion; shown: THREE.Quaternion }[]; length: number; second: number; until: number; share: number } | null;
  id: string;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clipActions: Partial<Record<AnimState, THREE.AnimationAction>>;
  rawClips: Map<string, THREE.AnimationClip>;
  rawClipsLower: Map<string, THREE.AnimationClip>;
  subtreeBoneNames: Map<string, SubtreeBoneInfo | null>;
  upperBodyActions: Map<string, THREE.AnimationAction | null>;
  activeMixerAction: THREE.AnimationAction | null;
  activeClipState: AnimState | null;
  upperBodyAction: THREE.AnimationAction | null;
  upperBodyElapsed: number;
  upperBodyDuration: number;
  /** The action is fitted to its duration even where that makes it slower than recorded. */
  actionExact?: boolean;
  blend: PoseBlend | null;
  idleFor: number;
  rig: ProceduralRigParts | null;

  baseBodyX: number;
  baseBodyY: number;
  baseBodyZ: number;
  baseBodyRotX: number;
  baseBodyRotY: number;
  baseBodyRotZ: number;

  baseWeaponX: number;
  baseWeaponY: number;
  baseWeaponZ: number;
  baseWeaponRotX: number;
  baseWeaponRotY: number;
  baseWeaponRotZ: number;

  baseCapeRotX: number;

  locomotion: LocomotionAnimState;
  speedNorm: number;
  /** How long the change to this leg clip takes, where the original says so. */
  locomotionBlend?: number;
  guarding: boolean;
  /** The arms' part of the guard while the legs step round, and the second at which the whole clip goes on afterwards. */
  guardArms?: THREE.AnimationAction | null;
  guardBack?: number;
  /** The block clip is a whole parry (blade up, down again): it waits with the blade up while the block is held. */
  parry: boolean;
  guardAgain: boolean; // raised again while the blade was still going down: the clip starts over
  action: ActionAnimState | null;
  actionClip: THREE.AnimationAction | null; // a clip of its own instead of the one mapped to the action
  actionElapsed: number;
  actionDuration: number;
  phase: number;
  dead: boolean;
}

const UPPER_BODY_DEFAULT_JOINT = 'j_01_upperbody';
/** Rynn's "Torso chan" (joint 2): from here up her moving swings and the bow play. */
const TORSO_JOINT = 'j_02_torso';
const LOOK_FRESH_S = 0.15;
const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);

interface Look {
  entry: ActorAnimEntry;
  torso: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  /** What turned the arrow into the view last, in the space of the torso's parent. */
  turn: THREE.Quaternion;
  aimed: boolean;
  saved: [THREE.Quaternion, THREE.Quaternion];
  bent: boolean;
  pitch: number;
  eased: number;
  bow: { clip: string; moving: boolean } | null;
  action: THREE.AnimationAction | null;
  /** Second of the clip, and how fast it runs (0: held). */
  at: number;
  rate: number;
  /** Not asked for in this long: she does something else. */
  fresh: number;
}
// Matches ScenePlayer OVERLAY_WEIGHT: Three.js averages simultaneous weights, so 40 gives ~97.6% dominance.
const UPPER_BODY_PEAK_WEIGHT = 40;
const UPPER_BODY_BLEND_IN = 0.09;
const UPPER_BODY_BLEND_OUT = 0.16;
/** How fast a joint may turn while one pose passes into another (rad/s), and the longest that may take (s). */
const BLEND_TURN = 4.5;
const BLEND_LONGEST = 0.24;
const ONE_SHOT_BLEND = 0.1;
const LOCOMOTION_BLEND = 0.2;
/** Rynn's whole block clip (block02, 0.64 s) and the part of it at which the blade is up in front of her. */
const PARRY_CLIP = 'parry';
const LOW_GUARD_CLIP = 'crouch_defend';
/** The original's guard (0x1005d990, 0x1005ec90): raised 1.5 times faster, held after 0.3 s of the clip (0.45 s crouched). */
const PARRY_HOLD_S = 0.3;
const LOW_GUARD_HOLD_S = 0.45;
const GUARD_RAISE_RATE = 1.5;
/** Standing still for less than this between two moves (combo swings, an enemy between steps) does not show. */
const IDLE_DELAY = 0.06;

// Leak-free cache of filtered upper-body AnimationClip copies keyed by source clip -> `${rootJoint}\0${boneSig}`.
const filteredClipCache = new WeakMap<THREE.AnimationClip, Map<string, THREE.AnimationClip | null>>();

const ONE_SHOT_STATES = new Set<AnimState>([
  'attack_1',
  'attack_2',
  'attack_3',
  'dodge',
  'hit',
  'lunge',
  'land',
  'death',
]);

function mapClipsToActions(
  mixer: THREE.AnimationMixer,
  clips: readonly THREE.AnimationClip[],
): Partial<Record<AnimState, THREE.AnimationAction>> {
  const mapped: Partial<Record<AnimState, THREE.AnimationAction>> = {};
  const attackClips: THREE.AnimationClip[] = [];

  for (let i = 0; i < clips.length; i += 1) {
    const clip = clips[i];
    const name = clip.name.toLowerCase();
    const action = mixer.clipAction(clip);

    if (DIRECT_LOCOMOTION.has(name)) {
      mapped[name as AnimState] = action; // looping locomotion clips named for their state
    } else if (name === 'jump' || name === 'land') {
      // The original take-off and landing of Rynn: played once, holding the last frame until the next state.
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      mapped[name] = action;
    } else if (name === 'in_air' || name === 'fall' || name === 'fall_loop') {
      mapped.fall = action;
    } else if (name === 'climb') {
      mapped.climb = action;
    } else if (name === 'death' || (!mapped.death && (name.includes('death') || name.includes('die')))) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      mapped.death = action;
    } else if (name.includes('dodge') || name.includes('roll')) {
      action.setLoop(THREE.LoopOnce, 1);
      // Holds its last frame until the next clip has faded in: a one-off clip that switched itself off at its end let
      // the body blend toward the bind pose for ~14 frames after every swing (the T-pose bug).
      action.clampWhenFinished = true;
      mapped.dodge = action;
    } else if (name.includes('hit') || name.includes('hurt') || name.includes('stagger')) {
      action.setLoop(THREE.LoopOnce, 1);
      // Holds its last frame until the next clip has faded in: a one-off clip that switched itself off at its end let
      // the body blend toward the bind pose for ~14 frames after every swing (the T-pose bug).
      action.clampWhenFinished = true;
      mapped.hit = action;
    } else if (name.includes('lunge') || name.includes('bite')) {
      action.setLoop(THREE.LoopOnce, 1);
      // Holds its last frame until the next clip has faded in: a one-off clip that switched itself off at its end let
      // the body blend toward the bind pose for ~14 frames after every swing (the T-pose bug).
      action.clampWhenFinished = true;
      mapped.lunge = action;
    } else if (name.includes('attack') || name.includes('swing') || name.includes('slash')) {
      action.setLoop(THREE.LoopOnce, 1);
      // Holds its last frame until the next clip has faded in: a one-off clip that switched itself off at its end let
      // the body blend toward the bind pose for ~14 frames after every swing (the T-pose bug).
      action.clampWhenFinished = true;
      attackClips.push(clip);
    } else if (name.includes('block') || name.includes('guard')) {
      mapped.block = action;
    } else if (name.includes('swim')) {
      mapped.swim = action;
    } else if (name.includes('run') || name.includes('sprint')) {
      mapped.run = action;
    } else if (name.includes('walk')) {
      mapped.walk = action;
    } else if (name.includes('idle')) {
      mapped.idle = action;
    }
  }

  // No "Defense Animations": the giants' "Duck", the crawlers' "Defend" (they curl up).
  if (!mapped.block) {
    const own = clips.find((c) => c.name === 'duck') ?? clips.find((c) => c.name === 'curl');
    if (own) {
      mapped.block = mixer.clipAction(own);
      mapped.block.setLoop(THREE.LoopOnce, 1);
      mapped.block.clampWhenFinished = true;
    }
  }
  if (attackClips.length > 0) {
    mapped.attack_1 = mixer.clipAction(attackClips[0]);
    mapped.attack_2 = mixer.clipAction(attackClips[1 % attackClips.length]);
    mapped.attack_3 = mixer.clipAction(attackClips[2 % attackClips.length]);
  }

  return mapped;
}

/** Place (x, z) along a clip's way at time t. */
export function travelAt(way: ReadonlyArray<readonly [number, number, number]>, t: number): [number, number] {
  let i = 1;
  while (i < way.length - 1 && way[i][0] < t) i += 1;
  const a = way[i - 1], b = way[i];
  const u = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-6, b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/**
 * Puts every joint back to how the model came. Clips leave out joints that stay as they are ("run" has no neck and no left collar bone), and
 * the mixer then keeps whatever angle they have when it is made: from a scene, a fall, another clip.
 */
export function atRest(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    const rest = o.userData.rest as number[] | undefined;
    if (rest) {
      o.position.fromArray(rest);
      o.quaternion.fromArray(rest, 3);
    } else o.userData.rest = [...o.position.toArray(), ...o.quaternion.toArray()];
  });
}

/**
 * The renderer leaves out what lies outside the picture, going by a sphere round each skinned mesh that it measures once, in the pose of that moment
 * and per piece of the body: 0.7 m for a giant whose arms reach 4.8 m further. Bodies vanished in plain sight (owner, 25 Dec 2026: "in grotto
 * dragons disappear randomly, before and after dying"). One sphere for the whole body, wide enough for every clip.
 */
function roundWholeBody(root: THREE.Object3D): void {
  const box = new THREE.Box3();
  const at = new THREE.Vector3();
  const meshes: THREE.SkinnedMesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
    if ((o as THREE.Bone).isBone) box.expandByPoint(o.getWorldPosition(at));
  });
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const back = new THREE.Matrix4();
  for (const mesh of meshes) {
    const own = sphere.clone().applyMatrix4(back.copy(mesh.matrixWorld).invert());
    own.radius *= WHOLE_BODY;
    mesh.boundingSphere = own;
  }
}

/** How much farther than at rest a clip may carry a body (falling, leaping, wings spread). */
const WHOLE_BODY = 3.5;

export class AnimationSystem {
  private readonly actors = new Map<string, ActorAnimEntry>();
  private readonly actorList: ActorAnimEntry[] = [];

  registerActor(
    id: string,
    root: THREE.Object3D,
    clips?: readonly THREE.AnimationClip[],
    rig?: ProceduralRigParts,
  ): void {
    this.unregisterActor(id);
    atRest(root);
    if (clips?.length) roundWholeBody(root);

    const hasClips = Boolean(clips && clips.length > 0);
    const mixer = hasClips ? new THREE.AnimationMixer(root) : null;
    const clipActions = mixer && clips ? mapClipsToActions(mixer, clips) : {};
    const rawClips = new Map<string, THREE.AnimationClip>();
    const rawClipsLower = new Map<string, THREE.AnimationClip>();
    if (clips) {
      for (let i = 0; i < clips.length; i += 1) {
        const clip = clips[i];
        rawClips.set(clip.name, clip);
        const lower = clip.name.toLowerCase();
        if (!rawClipsLower.has(lower)) {
          rawClipsLower.set(lower, clip);
        }
      }
    }

    const body = rig ? rig.bodyPivot : root;
    const weapon = rig?.weaponPivot;
    const cape = rig?.capeMesh;

    const entry: ActorAnimEntry = {
      id,
      root,
      mixer,
      clipActions,
      rawClips,
      rawClipsLower,
      subtreeBoneNames: new Map(),
      upperBodyActions: new Map(),
      activeMixerAction: null,
      activeClipState: null,
      upperBodyAction: null,
      upperBodyElapsed: 0,
      upperBodyDuration: 0,
      blend: null,
      idleFor: 0,
      rig: rig ?? null,

      baseBodyX: body.position.x,
      baseBodyY: body.position.y,
      baseBodyZ: body.position.z,
      baseBodyRotX: body.rotation.x,
      baseBodyRotY: body.rotation.y,
      baseBodyRotZ: body.rotation.z,

      baseWeaponX: weapon ? weapon.position.x : 0,
      baseWeaponY: weapon ? weapon.position.y : 0,
      baseWeaponZ: weapon ? weapon.position.z : 0,
      baseWeaponRotX: weapon ? weapon.rotation.x : 0,
      baseWeaponRotY: weapon ? weapon.rotation.y : 0,
      baseWeaponRotZ: weapon ? weapon.rotation.z : 0,

      baseCapeRotX: cape ? cape.rotation.x : 0,

      locomotion: 'idle',
      pace: 0,
      hair: null,
      speedNorm: 0,
      guarding: false,
      parry: false,
      guardAgain: false,
      action: null,
      actionClip: null,
      actionElapsed: 0,
      actionDuration: 0.4,
      phase: 0,
      dead: false,
    };

    const parry = rawClips.get(PARRY_CLIP);
    if (mixer && parry) {
      const action = mixer.clipAction(parry);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      clipActions.block = action;
      entry.parry = true;
      const bare = rawClips.has(BARE_GUARD) ? null : makeBareGuard(root, rawClips);
      if (bare) rawClips.set(BARE_GUARD, bare);
    }

    this.actors.set(id, entry);
    this.actorList.push(entry);

    if (mixer) {
      this.syncMixerClip(entry, 'idle', false);
    }
  }

  unregisterActor(id: string): void {
    const entry = this.actors.get(id);
    if (!entry) {
      return;
    }
    this.actors.delete(id);
    const idx = this.actorList.indexOf(entry);
    if (idx >= 0) {
      this.actorList.splice(idx, 1);
    }
    this.clearUpperBody(entry);
    this.endBlend(entry);
    entry.upperBodyActions.clear();
    entry.subtreeBoneNames.clear();
    entry.rawClips.clear();
    entry.rawClipsLower.clear();
    if (entry.mixer) {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.root);
    }
  }

  setLocomotion(id: string, state: LocomotionAnimState, normalizedSpeed = 0, blendSec?: number): void {
    const entry = this.actors.get(id);
    if (!entry || entry.dead) {
      return;
    }
    entry.locomotion = state;
    entry.locomotionBlend = blendSec;
    entry.speedNorm = normalizedSpeed;
  }

  /** Whether a creature walks and runs with one and the same clip of the original (spiders, some mages). */
  oneGait(id: string): boolean {
    const clips = this.actors.get(id)?.clipActions;
    const name = (state: 'walk' | 'run') => (clips?.[state]?.getClip().userData as { source?: string } | undefined)?.source;
    return name('walk') !== undefined && name('walk') === name('run');
  }

  /** How fast a creature's walking and running clips go (EnemyAI's stride, 0x101131f0); 0: at the clip's own pace. */
  setPace(id: string, tempo: number): void {
    const entry = this.actors.get(id);
    if (entry) entry.pace = tempo;
  }

  /** `how`: 'low' crouched (her crouched block), 'bare' standing with empty hands (BareGuard.ts). */
  setGuarding(id: string, guarding: boolean, how: 'blade' | 'low' | 'bare' = 'blade'): void {
    const entry = this.actors.get(id);
    if (!entry || entry.dead) {
      return;
    }
    if (guarding && !entry.guarding && entry.activeClipState === 'block') entry.guardAgain = true;
    if (guarding && entry.parry && entry.mixer) {
      const source = (how !== 'blade' && this.resolveSourceClip(entry, how === 'low' ? LOW_GUARD_CLIP : BARE_GUARD)) || this.resolveSourceClip(entry, PARRY_CLIP);
      if (source && entry.clipActions.block?.getClip() !== source) {
        const action = entry.mixer.clipAction(source);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        entry.clipActions.block = action;
        if (entry.activeClipState === 'block') entry.guardAgain = true;
      }
    }
    entry.guarding = guarding;
  }

  getClipDuration(id: string, state: AnimState | string): number | null {
    const entry = this.actors.get(id);
    if (!entry) {
      return null;
    }
    const mapped = entry.clipActions[state as AnimState];
    if (mapped) {
      return mapped.getClip().duration;
    }
    return this.resolveSourceClip(entry, state)?.duration ?? null;
  }

  /** How far a looping clip is (0..1), or null while it does not play. */
  clipShare(id: string, state: AnimState | string): number | null {
    const entry = this.actors.get(id);
    const action = entry?.clipActions[state as AnimState];
    if (!entry || !action || entry.activeClipState !== state || !action.isRunning()) return null;
    return (action.time / Math.max(0.01, action.getClip().duration)) % 1;
  }

  /** How a creature's attack clip strikes (exporter: "swing"): 0 across, 1 from above, 2 a thrust. */
  clipSwing(id: string, state: AnimState | string): number {
    const entry = this.actors.get(id);
    const clip = entry ? entry.clipActions[state as AnimState]?.getClip() ?? this.resolveSourceClip(entry, state) : null;
    return Number((clip?.userData as { swing?: number } | undefined)?.swing) || 0;
  }

  /** The way a clip carries the body (exporter: "travel", [[s, x, z (m)], ...] in the model's axes, ahead = -z). */
  clipTravel(id: string, state: AnimState | string): ReadonlyArray<readonly [number, number, number]> | null {
    const entry = this.actors.get(id);
    if (!entry) return null;
    const clip = entry.clipActions[state as AnimState]?.getClip() ?? this.resolveSourceClip(entry, state);
    const way = (clip?.userData as { travel?: ReadonlyArray<readonly [number, number, number]> } | undefined)?.travel;
    return Array.isArray(way) && way.length > 1 ? way : null;
  }

  /** How far ahead of the body's start these joints ("j_07_...") get in the course of a clip, its own way included (m). */
  clipReach(id: string, state: AnimState | string, channels: readonly number[], held?: { object: THREE.Object3D; points: readonly THREE.Vector3[] }): number {
    const entry = this.actors.get(id);
    const clip = entry ? entry.clipActions[state as AnimState]?.getClip() ?? this.resolveSourceClip(entry, state) : null;
    if (!entry || !clip) return 0;
    const joints: THREE.Object3D[] = [];
    entry.root.traverse((o) => {
      const m = /^j_(\d+)_/.exec(o.name);
      if (m && channels.includes(Number(m[1]))) joints.push(o);
    });
    const bones: THREE.Object3D[] = [];
    entry.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o); });
    const shown = new Float32Array(bones.length * 7);
    readPose(bones, shown);
    const way = this.clipTravel(id, state);
    const mixer = new THREE.AnimationMixer(entry.root);
    mixer.clipAction(clip).play();
    let reach = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i <= 24; i += 1) {
      const t = (clip.duration * i) / 24.001;
      mixer.setTime(t);
      entry.root.updateMatrixWorld(true);
      const ahead = way ? -travelAt(way, t)[1] : 0;
      for (const j of joints) reach = Math.max(reach, ahead - entry.root.worldToLocal(j.getWorldPosition(p)).z);
      for (const q of held?.points ?? []) {
        const at = held ? entry.root.worldToLocal(held.object.localToWorld(p.copy(q))) : p;
        if (at.y > 0.1 && at.y < 1.7 && Math.abs(at.x) < 0.6) reach = Math.max(reach, ahead - at.z); // where it could meet her, standing in front
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(entry.root);
    writePose(bones, shown);
    entry.root.updateMatrixWorld(true);
    return reach;
  }

  /**
   * When a clip strikes, as shares of its length: 0x100fe770 looks at the striking joints every 1/30 s. A strike begins when one is faster (against the body)
   * than 3.5 LU/s and ends when it is slower than 2 LU/s and the body does not leap; 1/30 s before and 0.1 s after belong to it. Only then a blow hurts, once each.
   */
  clipStrikes(id: string, state: AnimState | string, channels: readonly number[]): [number, number][] {
    const entry = this.actors.get(id);
    const clip = entry ? entry.clipActions[state as AnimState]?.getClip() ?? this.resolveSourceClip(entry, state) : null;
    const out: [number, number][] = [];
    if (!entry || !clip || clip.duration <= 0) return out;
    const joints = channels.map((c) => { let j: THREE.Object3D | null = null; entry.root.traverse((o) => { if (Number(/^j_(\d+)_/.exec(o.name)?.[1]) === c) j ??= o; }); return j as THREE.Object3D | null; });
    const bones: THREE.Object3D[] = [];
    entry.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o); });
    if (bones.length === 0) return out;
    const shown = new Float32Array(bones.length * 7);
    readPose(bones, shown);
    const way = this.clipTravel(id, state);
    const mixer = new THREE.AnimationMixer(entry.root);
    mixer.clipAction(clip).play();
    const step = 1 / 30, LU = 4, count = Math.ceil(clip.duration / step - 1e-3) - 1; // the last look is before its end
    const at = (t: number): THREE.Vector3[] => {
      mixer.setTime(Math.min(t, clip.duration * 0.9999));
      entry.root.updateMatrixWorld(true);
      const body = entry.root.worldToLocal(bones[0].getWorldPosition(new THREE.Vector3()));
      const moved = body.clone();
      if (way) { const w = travelAt(way, t); moved.x += w[0]; moved.z += w[1]; }
      return [moved, ...joints.map((j) => (j ? entry.root.worldToLocal(j.getWorldPosition(new THREE.Vector3())).sub(body) : new THREE.Vector3()))];
    };
    const poses = Array.from({ length: count + 1 }, (_, i) => at(i * step));
    for (let j = 1; j <= joints.length; j += 1) {
      let since = -1;
      for (let i = 1; i <= count; i += 1) {
        const speed = poses[i][j].distanceTo(poses[i - 1][j]) / step / LU;
        if (speed > 3.5 && since < 0) since = (i - 1) * step;
        const calm = speed < 2 && poses[i][0].distanceTo(poses[i - 1][0]) / LU < 1 / 30;
        if (since >= 0 && (calm || i === count)) {
          out.push([since / clip.duration, (i * step + 0.1) / clip.duration]);
          since = -1;
        }
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(entry.root);
    writePose(bones, shown);
    entry.root.updateMatrixWorld(true);
    return out;
  }

  /** `clip`: the clip to show, when it is not the one mapped to the action (a two-handed weapon's swing). */
  playAction(id: string, action: ActionAnimState, durationSec = 0.4, clip?: string, exact = false): void {
    const entry = this.actors.get(id);
    if (!entry) {
      return;
    }
    if (entry.dead && action !== 'death') {
      return;
    }

    // Full-body priority actions (death, dodge, hit, lunge, land, standing attacks) cancel any upper-body overlay.
    this.clearUpperBody(entry);

    entry.action = action;
    entry.actionClip = null;
    const named = clip && entry.mixer ? this.resolveSourceClip(entry, clip) : null;
    if (named && entry.mixer) {
      entry.actionClip = entry.mixer.clipAction(named);
      entry.actionClip.setLoop(THREE.LoopOnce, 1);
      entry.actionClip.clampWhenFinished = true;
    }
    entry.actionElapsed = 0;
    entry.actionDuration = Math.max(0.05, durationSec);
    entry.actionExact = exact;
    if (action === 'death') {
      entry.dead = true;
      entry.guarding = false;
    }

    if (entry.mixer) {
      this.syncMixerClip(entry, action, true);
    }
  }

  /**
   * One of her own moves, once, in `seconds` (its recorded length if left out); `reverse` plays it from its end. The last
   * pose stays for `tail` seconds, so the next step of a chain (a ladder) follows without a frame of something else.
   * Returns false when the model has no such clip. `blend` below 0: cut, for a model that is put elsewhere in the same step.
   */
  playMove(id: string, clip: string, seconds?: number, reverse = false, tail = 0.05, blend = 0): boolean {
    const entry = this.actors.get(id);
    const source = entry?.mixer && !entry.dead ? this.resolveSourceClip(entry, clip) : null;
    if (!entry || !source) return false;
    const length = seconds ?? source.duration;
    this.playAction(id, 'dodge', length, clip);
    if (blend > 0 && entry.blend?.pending) entry.blend.seconds = blend; // a slow change of pose
    if (blend < 0) this.endBlend(entry);
    const action = entry.activeMixerAction;
    if (action) {
      action.timeScale = (source.duration / Math.max(0.05, length)) * (reverse ? -1 : 1);
      if (reverse) action.time = source.duration;
    }
    entry.actionDuration = length + tail;
    return true;
  }

  /** Holds a one-off move at this second of its clip; call it every picture to lead the clip by hand. */
  holdMove(id: string, clip: string, second: number): boolean {
    const entry = this.actors.get(id);
    const source = entry?.mixer && !entry.dead ? this.resolveSourceClip(entry, clip) : null;
    if (!entry || !source) return false;
    if (entry.action !== 'dodge' || entry.activeMixerAction?.getClip() !== source) {
      if (!this.playMove(id, clip, 600, false, 0.05, 0.05)) return false;
    }
    const action = entry.activeMixerAction;
    if (!action) return false;
    action.timeScale = 0;
    action.time = Math.max(0, Math.min(source.duration - 1e-3, second));
    return true;
  }

  /**
   * While a pose is held still her hair keeps moving (owner: "rynns hair isn't moving during ds animation"): the hair joints alone go on with another of
   * her own clips, from the clip's rest. Asked for again at every step; it ends by itself a moment after the last call.
   */
  swayHair(id: string, clip: string, seconds: number): void {
    const entry = this.actors.get(id);
    if (!entry) return;
    if (!entry.hair) {
      const source = this.resolveSourceClip(entry, clip);
      const parts: { bone: THREE.Object3D; at: { evaluate(t: number): ArrayLike<number> }; rest: THREE.Quaternion; pose: THREE.Quaternion; shown: THREE.Quaternion }[] = [];
      for (const track of source?.tracks ?? []) {
        const [name, what] = track.name.split('.');
        if (what !== 'quaternion' || !/hair/i.test(name)) continue;
        const bone = entry.root.getObjectByName(name);
        const at = (track as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant();
        // The middle of the clip's way counts as its rest: the held pose stays the hair's middle.
        if (bone) parts.push({ bone, at, rest: new THREE.Quaternion().fromArray(at.evaluate((source?.duration ?? 0) / 2)).invert(), pose: new THREE.Quaternion(), shown: new THREE.Quaternion(0, 0, 0, 0) });
      }
      entry.hair = { parts, length: source?.duration ?? 1, second: 0, until: 0, share: 0 };
    }
    entry.hair.second = seconds % entry.hair.length;
    entry.hair.until = 0.1;
  }

  private stepHair(entry: ActorAnimEntry, dt: number): void {
    const h = entry.hair;
    if (!h || (h.until <= 0 && h.share <= 0)) return;
    h.until -= dt;
    h.share = Math.min(1, Math.max(0, h.share + (h.until > 0 ? dt : -dt) * 2.5));
    for (const p of h.parts) {
      _bq.fromArray(p.at.evaluate(h.second)).premultiply(p.rest); // how far from the rest
      // The mixer writes a joint only when its clip's value changes: while a pose is held ours is still there, and must not be added to itself (her hair spun round).
      const own = p.bone.quaternion;
      if (own.x === p.shown.x && own.y === p.shown.y && own.z === p.shown.z && own.w === p.shown.w) own.copy(p.pose);
      p.pose.copy(own);
      p.shown.copy(own.multiply(_bq2.identity().slerp(_bq, h.share)));
    }
  }

  /** The model's clip that came from this one of the original (a way point's animation), or null. */
  clipFrom(id: string, source: string): string | null {
    const wanted = source.toLowerCase();
    for (const clip of this.actors.get(id)?.rawClips.values() ?? []) {
      if (String((clip.userData as { source?: string } | undefined)?.source ?? '').toLowerCase() === wanted) return clip.name;
    }
    return null;
  }

  /** A creature's own clips instead of its kind's: `own` = our clip name -> the original's name of the clip. */
  ownClips(id: string, own: Readonly<Record<string, string>>): void {
    const entry = this.actors.get(id);
    if (!entry?.mixer) return;
    for (const [name, source] of Object.entries(own)) {
      const from = this.clipFrom(id, source);
      const found = from && entry.rawClips.get(from);
      if (!found) continue;
      const clip = found.clone(); // its own action: the same clip can run at a way point too
      clip.name = name;
      entry.rawClips.set(name, clip);
      const before = entry.clipActions[name as AnimState];
      if (!before) continue;
      const action = entry.mixer.clipAction(clip);
      action.setLoop(before.loop, before.repetitions);
      action.clampWhenFinished = before.clampWhenFinished;
      entry.clipActions[name as AnimState] = action;
    }
  }

  /** Runs a clip over and over until endMove or another move; asked for every step it just goes on. */
  loopMove(id: string, clip: string, blend = 0.25): boolean {
    const entry = this.actors.get(id);
    const source = entry?.mixer && !entry.dead ? this.resolveSourceClip(entry, clip) : null;
    if (!entry || !source) return false;
    if (entry.action === 'dodge' && entry.activeMixerAction?.getClip() === source && entry.actionDuration === Infinity) return true;
    if (!this.playMove(id, clip, source.duration, false, 0.05, blend)) return false;
    entry.actionDuration = Infinity;
    if (entry.activeMixerAction) {
      entry.activeMixerAction.setLoop(THREE.LoopRepeat, Infinity);
      entry.activeMixerAction.clampWhenFinished = false;
    }
    return true;
  }

  /** Ends a swing early, whole-body or arms only. */
  endSwing(id: string): void {
    const entry = this.actors.get(id);
    if (!entry || entry.dead) return;
    entry.action = null;
    this.clearUpperBody(entry);
  }

  /** Ends a one-off move early; `cut`: straight into its idle pose. */
  endMove(id: string, cut = false): void {
    const entry = this.actors.get(id);
    if (!entry || entry.action !== 'dodge') return;
    entry.action = null;
    if (!cut || !entry.mixer) return;
    entry.locomotion = 'idle';
    this.syncMixerClip(entry, 'idle', true);
    this.endBlend(entry);
  }

  /**
   * Plays `clip` only on the bone subtree rooted at `rootJoint` (default `j_01_upperbody`),
   * leaving the base locomotion clip driving the legs. Automatically blends out and cleans up
   * after `seconds` (or clip end). Fails gracefully if the actor, clip, or joint is missing.
   */
  playUpperBody(
    entityId: string,
    clip: string,
    seconds: number,
    rootJoint = UPPER_BODY_DEFAULT_JOINT,
    exact = false,
  ): void {
    const entry = this.actors.get(entityId);
    if (!entry || entry.dead || !entry.mixer || !clip || !Number.isFinite(seconds) || seconds <= 0) {
      return;
    }

    const sourceClip = this.resolveSourceClip(entry, clip);
    if (!sourceClip) {
      return;
    }

    const nextAction = this.getUpperBodyAction(entry, sourceClip, rootJoint);
    if (!nextAction) {
      return;
    }

    const clipDur = Math.max(0.05, nextAction.getClip().duration);
    const reqDur = Math.max(0.05, seconds);
    const timeScale = clipDur > reqDur || exact ? Math.min(2.5, clipDur / reqDur) : 1;
    const totalDuration = Math.min(reqDur, clipDur / timeScale);


    this.changeClips(entry, UPPER_BODY_BLEND_IN, () => {
      if (entry.upperBodyAction && entry.upperBodyAction !== nextAction) {
        entry.upperBodyAction.stop();
      }
      nextAction.reset();
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
      nextAction.timeScale = timeScale;
      nextAction.setEffectiveWeight(UPPER_BODY_PEAK_WEIGHT);
      nextAction.play();
    });

    entry.upperBodyAction = nextAction;
    entry.upperBodyElapsed = 0;
    entry.upperBodyDuration = totalDuration;
  }
  private readonly looks = new Map<string, Look>();

  /**
   * What Rynn's upper body does besides her clips, asked for every step (0x10084100, 0x100b1af0, 0x100b1e70). `pitch`: the view, down is positive: her
   * torso follows it whole, with a bow one and a half times, her neck half of it without one. `bow`: "Archer Medium" (crouched "Archer Low") stands on
   * its first picture, the bow drawn; standing it is her whole pose, moving only from the torso up, which then keeps one direction, 0.4 rad aside.
   */
  setLook(id: string, pitch: number, bow: { clip: string; moving: boolean } | null): void {
    const entry = this.actors.get(id);
    if (!entry || !entry.mixer || entry.dead) return;
    let look = this.looks.get(id);
    if (!look) {
      const find = (name: string): THREE.Object3D | null => entry.root.getObjectByName(name) ?? null;
      this.looks.set(id, (look = { entry, torso: find(TORSO_JOINT), neck: find('j_04_neck'), turn: new THREE.Quaternion(), aimed: false, saved: [new THREE.Quaternion(), new THREE.Quaternion()], bent: false, pitch: 0, eased: 0, bow: null, action: null, at: 0, rate: 0, fresh: 0 }));
    }
    if (look.entry !== entry) {
      this.looks.delete(id);
      this.setLook(id, pitch, bow);
      return;
    }
    look.pitch = pitch;
    look.fresh = LOOK_FRESH_S;
    this.holdBow(look, bow);
  }

  /** The arrow has gone: the clip runs once through, over `seconds`, and ends drawn again. */
  drawBow(id: string, seconds: number): void {
    const look = this.looks.get(id);
    if (!look?.action) return;
    look.rate = look.action.getClip().duration / Math.max(0.05, seconds);
    look.at = 0;
    look.action.time = 0;
    look.action.timeScale = look.rate;
  }

  /** Whether the bow is drawn and still (not just being loaded again). */
  holdsDrawn(id: string): boolean {
    const look = this.looks.get(id);
    return !!look?.action && look.rate === 0;
  }

  /**
   * In the view along the bow: her torso turns until the line from the string hand to the bow hand points along `dir` (a unit vector). `share` 0 to 1.
   * Undone before the clips are mixed again, like the rest of her look.
   */
  aimAlong(id: string, string: THREE.Object3D, bow: THREE.Object3D, dir: THREE.Vector3, share: number): void {
    const look = this.looks.get(id), torso = look?.torso;
    if (!look || !torso?.parent) return;
    if (!look.bent) {
      look.saved[0].copy(torso.quaternion);
      if (look.neck) look.saved[1].copy(look.neck.quaternion);
      look.bent = true;
    }
    if (this.holdsDrawn(id)) {
      torso.updateWorldMatrix(true, true);
      _aimFrom.setFromMatrixPosition(string.matrixWorld);
      _aimTo.setFromMatrixPosition(bow.matrixWorld).sub(_aimFrom);
      if (_aimTo.lengthSq() < 1e-4) return;
      torso.parent.getWorldQuaternion(_bq2);
      look.turn.setFromUnitVectors(_aimTo.normalize(), dir).multiply(_bq2).premultiply(_bq2.invert());
    }
    if (look.aimed && !this.holdsDrawn(id)) return; // (the clips stand still: turned already)
    look.aimed = true;
    torso.quaternion.premultiply(_bq.identity().slerp(look.turn, share));
    torso.updateWorldMatrix(false, true);
  }

  private holdBow(look: Look, bow: { clip: string; moving: boolean } | null): void {
    const entry = look.entry, own = look.action !== null && entry.upperBodyAction === look.action;
    const source = bow ? this.resolveSourceClip(entry, bow.clip) ?? this.resolveSourceClip(entry, 'bow') : null;
    const next = source && bow ? this.getUpperBodyAction(entry, source, bow.moving ? TORSO_JOINT : 'j_00_wrynn') : null;
    look.bow = next ? bow : null;
    if (!next) {
      if (own) this.clearUpperBody(entry, 0.3);
      look.action = null;
      look.rate = 0;
      return;
    }
    if (own) look.at = look.action!.time;
    if (look.rate > 0 && look.at >= next.getClip().duration - 1e-3) {
      look.at = 0;
      look.rate = 0;
      if (own) {
        look.action!.reset().play();
        look.action!.timeScale = 0;
      }
    }
    if (own && look.action === next) return;
    const old = entry.upperBodyAction;
    this.changeClips(entry, 0.2, () => {
      if (old && old !== next) old.stop();
      next.reset();
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.time = Math.min(look.at, next.getClip().duration);
      next.timeScale = look.rate;
      next.setEffectiveWeight(UPPER_BODY_PEAK_WEIGHT);
      next.play();
    });
    look.action = next;
    entry.upperBodyAction = next;
    entry.upperBodyElapsed = 0;
    entry.upperBodyDuration = Infinity;
  }

  /** Before the clips are mixed: her joints as the clips left them (three.js writes a joint only when its clip changes it). */
  private unbend(look: Look): void {
    if (!look.bent) return;
    look.bent = false;
    look.aimed = false;
    look.torso?.quaternion.copy(look.saved[0]);
    look.neck?.quaternion.copy(look.saved[1]);
  }

  private bend(look: Look, dt: number): void {
    look.fresh -= dt;
    if (look.fresh <= 0 && look.action) this.holdBow(look, null);
    // Something else begins or ends (a scene, a roll): she straightens up in a moment, not at once.
    const goal = look.fresh > 0 ? look.pitch : 0;
    look.eased = Math.abs(goal - look.eased) < 0.002 ? goal : look.eased + (goal - look.eased) * (1 - Math.exp(-18 * dt));
    const { torso, neck, bow } = look, pitch = look.eased;
    if (!torso || !neck || (pitch === 0 && !bow?.moving)) return;
    look.saved[0].copy(torso.quaternion);
    look.saved[1].copy(neck.quaternion);
    look.bent = true;
    if (bow?.moving) {
      _bq.identity();
      const model = look.entry.root.getObjectByName('j_00_wrynn')?.parent ?? null;
      for (let up = torso.parent; up && up !== model; up = up.parent) _bq.premultiply(up.quaternion);
      torso.quaternion.copy(_bq.invert()).multiply(_bq2.setFromAxisAngle(_yAxis, -0.4)).multiply(_bq2.setFromAxisAngle(_xAxis, -0.017 - 1.5 * pitch));
    } else {
      torso.quaternion.multiply(_bq2.setFromAxisAngle(_xAxis, (bow ? -1.5 : -1) * pitch));
      if (!bow) neck.quaternion.multiply(_bq2.setFromAxisAngle(_xAxis, -0.5 * pitch));
    }
  }

  private readonly frozen = new Set<string>();

  /** Ice holds an actor in its pose. */
  setFrozen(entityId: string, frozen: boolean): void {
    if (frozen) this.frozen.add(entityId);
    else this.frozen.delete(entityId);
  }

  /** The model of an actor. */
  rootOf(id: string): THREE.Object3D | null {
    return this.actors.get(id)?.root ?? null;
  }

  /** The upper-body clip an actor is playing now (its file name), or null. */
  getUpperBodyClip(entityId: string): string | null {
    return this.actors.get(entityId)?.upperBodyAction?.getClip().name ?? null;
  }

  /** Ends any active upper-body overlay; the arms move on to the other clips' pose (over `fadeOutSec`, if given). */
  stopUpperBody(entityId: string, fadeOutSec = 0): void {
    const entry = this.actors.get(entityId);
    if (!entry) {
      return;
    }

    this.clearUpperBody(entry, fadeOutSec > 0 ? fadeOutSec : UPPER_BODY_BLEND_OUT);
  }
  /** Show an actor already dead: the death clip on its last frame, without playing it (corpses placed by the level). */
  poseDead(id: string): void {
    const entry = this.actors.get(id);
    if (!entry) {
      return;
    }
    this.playAction(id, 'death', 0.05);
    const action = entry.activeMixerAction;
    if (entry.mixer && action) {
      this.endBlend(entry);
      for (const other of Object.values(entry.clipActions)) {
        if (other && other !== action) {
          other.stop();
        }
      }
      action.time = action.getClip().duration;
      entry.mixer.update(0);
    }
  }

  update(dt: number): void {
    const count = this.actorList.length;
    for (let i = 0; i < count; i += 1) {
      const entry = this.actorList[i];
      if (!entry.root.visible) {
        this.endBlend(entry); // nobody saw the old pose
        continue;
      }
      if (this.frozen.has(entry.id) && !entry.dead) continue; // ice holds the pose

      if (entry.action !== null) {
        entry.actionElapsed += dt;
        if (entry.action !== 'death' && entry.actionElapsed >= entry.actionDuration) {
          entry.action = null;
          entry.actionElapsed = 0;
        }
      }

      let effectiveState: AnimState = entry.action
        ? entry.action
        : entry.guarding
          ? 'block'
          : this.isLoweringGuard(entry)
            ? 'block'
            : entry.locomotion;
      if (effectiveState === 'idle' && entry.activeClipState !== null && entry.activeClipState !== 'idle') {
        entry.idleFor += dt;
        if (entry.idleFor < IDLE_DELAY) effectiveState = entry.activeClipState;
      } else {
        entry.idleFor = 0;
      }

      if (entry.mixer) {
        effectiveState = this.stepRoundInGuard(entry, effectiveState);
        this.syncMixerClip(entry, effectiveState, effectiveState === 'block' && entry.guardAgain);
        entry.guardAgain = false;
        if (entry.guardBack && effectiveState === 'block' && entry.activeMixerAction) entry.activeMixerAction.time = entry.guardBack; // still up: not raised again
        entry.guardBack = 0;
        if (effectiveState === 'block' && entry.parry && entry.activeMixerAction) {
          const block = entry.activeMixerAction;
          const hold = block.getClip().name === PARRY_CLIP ? PARRY_HOLD_S : block.getClip().name === BARE_GUARD ? BARE_GUARD_HOLD_S : LOW_GUARD_HOLD_S;
          block.timeScale = !entry.guarding ? 1 : block.time >= hold ? 0 : GUARD_RAISE_RATE;
        }
        this.updateUpperBody(entry, dt);
        this.updateMixer(entry, dt);
        this.stepHair(entry, dt);
        continue;
      }

      if (entry.rig) {
        this.applyProceduralPose(entry, effectiveState, dt);
      }
    }
  }

  /**
   * Turning on the spot with the guard up: the legs step round as in her turn clips, the arms hold the guard (owner: "while blocking with hands, moving
   * camera doesn't move her feet").
   */
  private stepRoundInGuard(entry: ActorAnimEntry, state: AnimState): AnimState {
    const block = entry.clipActions.block?.getClip();
    const turns = state === 'block' && entry.guarding && entry.parry && block && (entry.locomotion === 'turn_l' || entry.locomotion === 'turn_r');
    const hold = !block ? 0 : block.name === PARRY_CLIP ? PARRY_HOLD_S : block.name === BARE_GUARD ? BARE_GUARD_HOLD_S : LOW_GUARD_HOLD_S;
    if (turns && (entry.guardArms || (entry.activeClipState === 'block' && (entry.activeMixerAction?.time ?? 0) >= hold))) {
      if (!entry.guardArms) {
        const arms = this.getUpperBodyAction(entry, block, UPPER_BODY_DEFAULT_JOINT);
        if (!arms) return state;
        this.changeClips(entry, LOCOMOTION_BLEND, () => {
          arms.reset();
          arms.setLoop(THREE.LoopOnce, 1);
          arms.clampWhenFinished = true;
          arms.time = hold;
          arms.timeScale = 0;
          arms.setEffectiveWeight(UPPER_BODY_PEAK_WEIGHT);
          arms.play();
        });
        entry.guardArms = arms;
      }
      return entry.locomotion as AnimState;
    }
    if (entry.guardArms) {
      const arms = entry.guardArms;
      this.changeClips(entry, state === 'block' ? LOCOMOTION_BLEND : ONE_SHOT_BLEND, () => arms.stop());
      entry.guardArms = null;
      if (state === 'block') entry.guardBack = hold;
    }
    return state;
  }

  /** The block was let go while she stands: the blade goes down as recorded. Any move or action ends it. */
  private isLoweringGuard(entry: ActorAnimEntry): boolean {
    const block = entry.activeMixerAction;
    return entry.parry && !entry.dead && entry.activeClipState === 'block' && entry.locomotion === 'idle' &&
      block !== null && block.time < block.getClip().duration - 0.01;
  }

  clear(): void {
    for (let i = 0; i < this.actorList.length; i += 1) {
      const entry = this.actorList[i];
      this.clearUpperBody(entry);
      entry.upperBodyActions.clear();
      entry.subtreeBoneNames.clear();
      entry.rawClips.clear();
      entry.rawClipsLower.clear();
      if (entry.mixer) {
        entry.mixer.stopAllAction();
        entry.mixer.uncacheRoot(entry.root);
      }
    }
    this.actorList.length = 0;
    this.actors.clear();
  }

  dispose(): void {
    this.clear();
  }

  private clearUpperBody(entry: ActorAnimEntry, blendSec = UPPER_BODY_BLEND_OUT): void {
    const action = entry.upperBodyAction;
    if (action) {
      this.changeClips(entry, blendSec, () => action.stop());
      entry.upperBodyAction = null;
    }
    entry.upperBodyElapsed = 0;
    entry.upperBodyDuration = 0;
  }

  /** Runs `change` (starting and stopping clips) so that the shown pose moves on smoothly from where it is. */
  private changeClips(entry: ActorAnimEntry, blendSec: number, change: () => void): void {
    if (!entry.mixer || !entry.activeMixerAction) {
      change(); // the first clip: nothing shown yet
      return;
    }
    if (!entry.blend) {
      const bones: THREE.Object3D[] = [];
      entry.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o); });
      const size = bones.length * 7;
      entry.blend = {
        bones, shown: new Float32Array(size), raw: new Float32Array(size), offset: new Float32Array(size),
        rawSaved: false, pending: false, elapsed: 0, seconds: 0,
      };
    }
    const b = entry.blend;
    readPose(b.bones, b.shown);
    if (b.rawSaved) writePose(b.bones, b.raw); // stopping a clip lets three.js put bones back: on the clips' own pose
    change();
    readPose(b.bones, b.raw);
    writePose(b.bones, b.shown);
    b.rawSaved = true;
    b.seconds = b.pending ? Math.max(b.seconds, blendSec) : blendSec;
    b.pending = true;
  }

  private endBlend(entry: ActorAnimEntry): void {
    const b = entry.blend;
    if (!b) return;
    if (b.rawSaved) writePose(b.bones, b.raw);
    b.rawSaved = false;
    b.pending = false;
    b.seconds = 0;
  }

  /** The clips' pose for this frame, plus what is left of the difference to the pose before the last change. */
  private updateMixer(entry: ActorAnimEntry, dt: number): void {
    const b = entry.blend;
    if (b?.rawSaved) {
      writePose(b.bones, b.raw);
      b.rawSaved = false;
    }
    const look = this.looks.get(entry.id);
    if (look?.entry === entry) this.unbend(look);
    entry.mixer?.update(dt);
    if (look?.entry === entry) this.bend(look, dt);
    if (!b || b.seconds <= 0) return;

    const { bones, raw, offset, shown } = b;
    readPose(bones, raw);
    if (b.pending) {
      b.pending = false;
      b.elapsed = 0;
      let far = 0;
      for (let k = 0; k < raw.length; k += 7) {
        for (let a = 0; a < 3; a += 1) offset[k + a] = shown[k + a] - raw[k + a];
        _bq.fromArray(shown, k + 3).multiply(_bq2.fromArray(raw, k + 3).invert()).toArray(offset, k + 3);
        far = Math.max(far, 2 * Math.acos(Math.min(1, Math.abs(offset[k + 6]))));
      }
      // The farther a joint has to go, the longer it takes: at one fixed time her legs leapt on landing out of a cartwheel.
      // (Not into a blow: that has to be there at once.)
      if (!/^(attack|lunge|hit)/.test(entry.activeClipState ?? '')) b.seconds = Math.max(b.seconds, Math.min(BLEND_LONGEST, far / BLEND_TURN));
    }
    b.elapsed += dt;
    const u = b.elapsed / b.seconds;
    if (u >= 1) {
      b.seconds = 0;
      return;
    }
    const left = 1 - u * u * (3 - 2 * u);
    for (let i = 0, k = 0; i < bones.length; i += 1, k += 7) {
      const p = bones[i].position;
      p.set(p.x + offset[k] * left, p.y + offset[k + 1] * left, p.z + offset[k + 2] * left);
      bones[i].quaternion.premultiply(_bq.slerpQuaternions(_identity, _bq2.fromArray(offset, k + 3), left));
    }
    b.rawSaved = true;
  }
  private resolveSourceClip(entry: ActorAnimEntry, clipName: string): THREE.AnimationClip | null {
    const exact = entry.rawClips.get(clipName);
    if (exact) {
      return exact;
    }
    const mapped = entry.clipActions[clipName as AnimState];
    if (mapped) {
      return mapped.getClip();
    }
    return entry.rawClipsLower.get(clipName.toLowerCase()) ?? null;
  }

  private resolveSubtreeBones(entry: ActorAnimEntry, rootJoint: string): SubtreeBoneInfo | null {
    if (entry.subtreeBoneNames.has(rootJoint)) {
      return entry.subtreeBoneNames.get(rootJoint) ?? null;
    }

    let joint = entry.root.getObjectByName(rootJoint);
    if (!joint) {
      const targetLower = rootJoint.toLowerCase();
      entry.root.traverse((obj) => {
        if (!joint && obj.name.toLowerCase() === targetLower) {
          joint = obj;
        }
      });
    }

    if (!joint) {
      entry.subtreeBoneNames.set(rootJoint, null);
      return null;
    }

    const bones = new Set<string>();
    const sigNames: string[] = [];
    joint.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        if (obj.name) {
          bones.add(obj.name);
          bones.add(THREE.PropertyBinding.sanitizeNodeName(obj.name));
        }
        bones.add(obj.uuid);
        sigNames.push(obj.name || obj.uuid);
      }
    });

    if (bones.size === 0) {
      entry.subtreeBoneNames.set(rootJoint, null);
      return null;
    }

    const info: SubtreeBoneInfo = { bones, sig: sigNames.join('|') };
    entry.subtreeBoneNames.set(rootJoint, info);
    return info;
  }

  private getUpperBodyAction(
    entry: ActorAnimEntry,
    sourceClip: THREE.AnimationClip,
    rootJoint: string,
  ): THREE.AnimationAction | null {
    const mixer = entry.mixer;
    if (!mixer) {
      return null;
    }

    const actionKey = `${sourceClip.uuid}#${rootJoint}`;
    if (entry.upperBodyActions.has(actionKey)) {
      return entry.upperBodyActions.get(actionKey) ?? null;
    }

    const subtree = this.resolveSubtreeBones(entry, rootJoint);
    if (!subtree) {
      entry.upperBodyActions.set(actionKey, null);
      return null;
    }

    let perClipCache = filteredClipCache.get(sourceClip);
    if (!perClipCache) {
      perClipCache = new Map();
      filteredClipCache.set(sourceClip, perClipCache);
    }

    const cacheKey = `${rootJoint}\0${subtree.sig}`;
    let filteredClip = perClipCache.get(cacheKey);
    if (filteredClip === undefined) {
      const tracks = sourceClip.tracks.filter((track) => {
        const nodeName = THREE.PropertyBinding.parseTrackName(track.name).nodeName ?? '';
        return nodeName !== '' && subtree.bones.has(nodeName);
      });
      filteredClip =
        tracks.length > 0
          ? new THREE.AnimationClip(`${sourceClip.name}#${rootJoint}`, sourceClip.duration, tracks)
          : null;
      perClipCache.set(cacheKey, filteredClip);
    }

    if (!filteredClip) {
      entry.upperBodyActions.set(actionKey, null);
      return null;
    }

    const action = mixer.clipAction(filteredClip);
    entry.upperBodyActions.set(actionKey, action);
    return action;
  }

  private updateUpperBody(entry: ActorAnimEntry, dt: number): void {
    if (!entry.upperBodyAction) {
      return;
    }
    entry.upperBodyElapsed += dt;
    // Let go a little before the clip ends, so the arms are back in step when it would have.
    if (entry.upperBodyElapsed >= entry.upperBodyDuration - Math.min(UPPER_BODY_BLEND_OUT, entry.upperBodyDuration * 0.3)) {
      this.clearUpperBody(entry);
    }
  }
  private syncMixerClip(entry: ActorAnimEntry, desiredState: AnimState, forceRestart: boolean): void {
    const mixer = entry.mixer;
    if (!mixer) {
      return;
    }

    if (!forceRestart && entry.action === null && entry.activeMixerAction && entry.activeClipState === desiredState &&
        ONE_SHOT_STATES.has(desiredState)) {
      return; // the action is over and its last frame stays for a moment (IDLE_DELAY): whatever clip it was
    }

    let nextAction = entry.action === desiredState && entry.actionClip ? entry.actionClip : entry.clipActions[desiredState];
    if (!nextAction && desiredState === 'lunge') {
      nextAction = entry.clipActions.attack_1;
    } else if (!nextAction && (desiredState === 'attack_2' || desiredState === 'attack_3')) {
      nextAction = entry.clipActions.attack_1;
    } else if (!nextAction && desiredState === 'run') {
      nextAction = entry.clipActions.walk;
    } else if (!nextAction && DIRECT_LOCOMOTION.has(desiredState)) {
      nextAction = desiredState === 'turn_l' || desiredState === 'turn_r' || desiredState === 'stance'
        ? entry.clipActions.idle
        : entry.clipActions.run ?? entry.clipActions.walk; // older bundles without the clip
    } else if (!nextAction && (desiredState === 'jump' || desiredState === 'fall')) {
      nextAction = entry.clipActions.fall ?? entry.clipActions.idle;
    } else if (!nextAction && desiredState === 'swim') {
      nextAction = entry.clipActions.walk ?? entry.clipActions.idle;
    } else if (!nextAction) {
      nextAction = entry.clipActions.idle;
    }

    if (!nextAction) {
      return;
    }

    if (!forceRestart && entry.activeMixerAction === nextAction && entry.activeClipState === desiredState) {
      if (entry.pace > 0 && (desiredState === 'walk' || desiredState === 'run')) nextAction.timeScale = entry.pace;
      if (desiredState === 'climb') {
        nextAction.timeScale = entry.speedNorm; // hands and feet move only while she climbs; backwards going down
      } else if (desiredState === 'waddle') {
        nextAction.timeScale = entry.speedNorm < 0 ? -1 : 1;
      }
      return;
    }

    const next = nextAction;
    const prev = entry.activeMixerAction;
    // Walk and run are recorded in step: changing pace keeps the stride instead of starting it over.
    const keepsStride = prev !== null && prev !== next && !forceRestart &&
      (desiredState === 'walk' || desiredState === 'run') && (entry.activeClipState === 'walk' || entry.activeClipState === 'run');
    const stride = keepsStride ? prev.time / prev.getClip().duration : 0;
    this.changeClips(entry, ONE_SHOT_STATES.has(desiredState) || (desiredState === 'block' && entry.parry) ? ONE_SHOT_BLEND
      : desiredState === entry.locomotion ? entry.locomotionBlend ?? LOCOMOTION_BLEND : LOCOMOTION_BLEND, () => {
      if (prev && prev !== next) prev.stop();
      next.reset();
      next.time = stride * next.getClip().duration;
      // One-shot clips are fitted to the gameplay duration, but never slower than recorded or over 2.5x.
      next.timeScale =
        ONE_SHOT_STATES.has(desiredState) && desiredState !== 'death'
          ? Math.min(2.5, Math.max(entry.actionExact ? 0.4 : 1, next.getClip().duration / entry.actionDuration)) // (a heavy weapon's swing is slower than recorded)
          : 1;
      // Always at full weight: three.js fills missing weight with the bind pose (the T-pose bug).
      next.setEffectiveWeight(1);
      next.play();
    });
    entry.activeMixerAction = nextAction;
    entry.activeClipState = desiredState;
  }

  private applyProceduralPose(entry: ActorAnimEntry, state: AnimState, dt: number): void {
    const rig = entry.rig;
    if (!rig) {
      return;
    }

    const body = rig.bodyPivot;
    const weapon = rig.weaponPivot;
    const cape = rig.capeMesh;

    let bodyX = entry.baseBodyX;
    let bodyY = entry.baseBodyY;
    let bodyZ = entry.baseBodyZ;
    let bodyRotX = entry.baseBodyRotX;
    let bodyRotY = entry.baseBodyRotY;
    let bodyRotZ = entry.baseBodyRotZ;

    let weaponX = entry.baseWeaponX;
    let weaponY = entry.baseWeaponY;
    let weaponZ = entry.baseWeaponZ;
    let weaponRotX = entry.baseWeaponRotX;
    let weaponRotY = entry.baseWeaponRotY;
    let weaponRotZ = entry.baseWeaponRotZ;

    let capeRotX = entry.baseCapeRotX;

    if (state === 'idle') {
      entry.phase += dt * 2.1;
      bodyY += Math.sin(entry.phase) * 0.018;
      weaponRotX += Math.sin(entry.phase) * 0.03;
      capeRotX += Math.sin(entry.phase * 0.8) * 0.03;
    } else if (state === 'walk' || state === 'run') {
      const rate = state === 'run' ? 11.5 : 7.8;
      const amp = state === 'run' ? 0.072 : 0.04;
      const spd = Math.max(0.35, Math.min(1.2, entry.speedNorm > 0 ? entry.speedNorm : state === 'run' ? 1 : 0.65));
      entry.phase += dt * rate * spd;
      bodyY += Math.abs(Math.sin(entry.phase)) * amp;
      bodyRotX += (state === 'run' ? 0.14 : 0.07) * spd;
      bodyRotZ += Math.sin(entry.phase) * (state === 'run' ? 0.055 : 0.035);
      weaponRotX += Math.sin(entry.phase) * 0.14;
      capeRotX += (state === 'run' ? 0.42 : 0.24) + Math.sin(entry.phase * 1.1) * 0.08;
    } else if (state === 'swim') {
      const spd = Math.max(0.4, entry.speedNorm);
      entry.phase += dt * (2.6 + spd * 2.4);
      bodyRotX -= 0.42;
      bodyY += Math.sin(entry.phase) * 0.065;
      bodyRotZ += Math.sin(entry.phase * 0.7) * 0.06;
      capeRotX += 0.48 + Math.sin(entry.phase * 1.3) * 0.12;
    } else if (state === 'block') {
      entry.phase += dt * 2.0;
      bodyRotY -= 0.3;
      bodyRotX += 0.06;
      bodyY += Math.sin(entry.phase) * 0.012;
      weaponX -= 0.16;
      weaponY += 0.18;
      weaponZ -= 0.12;
      weaponRotX -= 0.78;
      weaponRotY += 0.55;
      weaponRotZ += 1.05;
      capeRotX += 0.16;
    } else if (state === 'dodge') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      bodyRotX -= t * Math.PI * 2;
      bodyY += Math.sin(t * Math.PI) * 0.2;
      capeRotX += 0.55;
    } else if (state === 'attack_1') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      const swing = Math.sin(t * Math.PI);
      const sweep = t < 0.2 ? -1.1 * (t / 0.2) : -1.1 + 2.55 * ((t - 0.2) / 0.8);
      bodyRotY += sweep * 0.26;
      bodyRotX += swing * 0.14;
      bodyZ -= swing * 0.12;
      weaponRotX -= 0.55 * swing;
      weaponRotY += sweep;
      weaponRotZ -= 0.95 * swing;
      capeRotX += 0.28 * swing;
    } else if (state === 'attack_2') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      const swing = Math.sin(t * Math.PI);
      const sweep = t < 0.2 ? 1.15 * (t / 0.2) : 1.15 - 2.6 * ((t - 0.2) / 0.8);
      bodyRotY += sweep * 0.28;
      bodyRotX += swing * 0.16;
      bodyZ -= swing * 0.14;
      weaponRotX -= 0.65 * swing;
      weaponRotY += sweep;
      weaponRotZ += 1.0 * swing;
      capeRotX += 0.32 * swing;
    } else if (state === 'attack_3') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      const windup = t < 0.32 ? t / 0.32 : 1;
      const slam = t < 0.32 ? 0 : Math.min(1, (t - 0.32) / 0.42);
      const cleave = windup * -1.35 + slam * 2.45;
      bodyRotX += -0.18 * windup + 0.42 * slam;
      bodyY += 0.1 * windup * (1 - slam);
      bodyZ -= 0.22 * slam;
      weaponRotX += cleave;
      weaponY += 0.28 * windup * (1 - slam);
      capeRotX += 0.45 * slam;
    } else if (state === 'hit') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      const recoil = Math.sin(t * Math.PI) * (1 - t * 0.3);
      bodyRotX -= recoil * 0.36;
      bodyZ += recoil * 0.22;
      weaponRotZ += recoil * 0.32;
      capeRotX -= recoil * 0.15;
    } else if (state === 'lunge') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      if (t < 0.35) {
        const u = t / 0.35;
        bodyRotX -= u * 0.22;
        bodyZ += u * 0.16;
        weaponRotX -= u * 0.45;
      } else {
        const u = Math.sin(((t - 0.35) / 0.65) * Math.PI);
        bodyRotX += u * 0.3;
        bodyZ -= u * 0.45;
        weaponRotX += u * 0.85;
      }
    } else if (state === 'death') {
      const t = Math.min(1, entry.actionElapsed / entry.actionDuration);
      const ease = 1 - (1 - t) * (1 - t);
      bodyRotX += ease * Math.PI * 0.48;
      bodyY -= ease * 0.52;
      weaponRotZ += ease * 0.9;
    }

    body.position.set(bodyX, bodyY, bodyZ);
    body.rotation.set(bodyRotX, bodyRotY, bodyRotZ);
    if (weapon) {
      weapon.position.set(weaponX, weaponY, weaponZ);
      weapon.rotation.set(weaponRotX, weaponRotY, weaponRotZ);
    }
    if (cape) {
      cape.rotation.x = capeRotX;
    }
  }
}

/** Each copy of a skinned model has a joint texture of its own on the graphics card; about 200 stayed behind per level. three.js makes it anew if it is drawn again. */
export function freeSkeletons(root: THREE.Object3D): void {
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton?.dispose();
  });
}
