import * as THREE from 'three';

/** jump: taking off; fall: in the air; climb: on a ladder (speed sign = up or down). */
export type LocomotionAnimState =
  | 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'fall' | 'climb'
  // Original controls: strafing (running / walking) and moving backward, Rynn's own clips.
  | 'gstrafe_l' | 'gstrafe_r' | 'wstrafe_l' | 'wstrafe_r' | 'backpedal'
  // Turning on the spot with the mouse: Rynn's "Turn Left" / "Turn Right" clips.
  | 'turn_l' | 'turn_r';
const DIRECT_LOCOMOTION = new Set(['gstrafe_l', 'gstrafe_r', 'wstrafe_l', 'wstrafe_r', 'backpedal', 'turn_l', 'turn_r']);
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

interface ActorAnimEntry {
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
  upperBodyBlendIn: number;
  upperBodyBlendOut: number;
  upperBodyCrossfadingIn: boolean;
  outgoingUpperAction: THREE.AnimationAction | null;
  outgoingUpperStartWeight: number;
  outgoingUpperElapsed: number;
  outgoingUpperDuration: number;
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
  guarding: boolean;
  action: ActionAnimState | null;
  actionElapsed: number;
  actionDuration: number;
  phase: number;
  dead: boolean;
  /** Feet put down since takeFootContacts was last called. */
  steps: number;
}

const UPPER_BODY_DEFAULT_JOINT = 'j_01_upperbody';
// Matches ScenePlayer OVERLAY_WEIGHT: Three.js averages simultaneous weights, so 40 gives ~97.6% dominance.
const UPPER_BODY_PEAK_WEIGHT = 40;
const UPPER_BODY_BLEND_IN = 0.06;
const UPPER_BODY_BLEND_OUT = 0.1;

// Leak-free cache of filtered upper-body AnimationClip copies keyed by source clip -> `${rootJoint}\0${boneSig}`.
const filteredClipCache = new WeakMap<THREE.AnimationClip, Map<string, THREE.AnimationClip | null>>();

function shareToOverlayWeight(share: number): number {
  if (share <= 0) {
    return 0;
  }
  if (share >= 1) {
    return UPPER_BODY_PEAK_WEIGHT;
  }
  const raw = share / (1 - share);
  return raw < UPPER_BODY_PEAK_WEIGHT ? raw : UPPER_BODY_PEAK_WEIGHT;
}

/** Moving on the ground: the states whose clips put feet down. */
const STEP_STATES = new Set<AnimState>(['walk', 'run', 'gstrafe_l', 'gstrafe_r', 'wstrafe_l', 'wstrafe_r', 'backpedal']);
const FOOT_JOINT = /^j_\d+_[lr]foot$/;
const CONTACT_SAMPLES = 60;
/** A foot is down once it is within this share of its lowest point in the clip (estimate). */
const CONTACT_SHARE = 0.15;
/** Clips whose feet lift less than this (metres) show no steps. */
const CONTACT_MIN_LIFT = 0.03;

/** Times (s) at which a foot comes down in a looping clip, read from the clip itself; null when it shows none. */
export function findFootContacts(root: THREE.Object3D, clip: THREE.AnimationClip): number[] | null {
  const feet: THREE.Object3D[] = [];
  const pose: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = [];
  root.traverse((o) => {
    if (FOOT_JOINT.test(o.name.toLowerCase())) feet.push(o);
    pose.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
  });
  if (feet.length === 0 || clip.duration <= 0) return null;

  // A mixer of its own on the same body; the pose is put back below, so the running animation is not disturbed.
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  const heights = feet.map(() => new Array<number>(CONTACT_SAMPLES).fill(0));
  const v = new THREE.Vector3();
  for (let i = 0; i < CONTACT_SAMPLES; i += 1) {
    action.time = (i / CONTACT_SAMPLES) * clip.duration;
    mixer.update(0);
    root.updateWorldMatrix(true, true);
    for (let f = 0; f < feet.length; f += 1) heights[f][i] = root.worldToLocal(feet[f].getWorldPosition(v)).y;
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  for (const [o, position, quaternion, scale] of pose) {
    o.position.copy(position);
    o.quaternion.copy(quaternion);
    o.scale.copy(scale);
  }
  root.updateWorldMatrix(true, true);

  const times: number[] = [];
  for (const h of heights) {
    const low = Math.min(...h);
    const lift = Math.max(...h) - low;
    if (lift < CONTACT_MIN_LIFT) continue;
    const down = low + lift * CONTACT_SHARE;
    let armed = false; // the foot must rise past half way before it can come down again
    for (let i = 0; i < CONTACT_SAMPLES * 2; i += 1) {
      const y = h[i % CONTACT_SAMPLES];
      if (y > low + lift * 0.5) armed = true;
      else if (armed && y <= down) {
        armed = false;
        if (i >= CONTACT_SAMPLES) times.push(((i - CONTACT_SAMPLES) / CONTACT_SAMPLES) * clip.duration);
      }
    }
  }
  return times.length > 0 ? times.sort((a, b) => a - b) : null;
}

/** Per clip: when its feet come down (null: it shows no steps). Read when first asked for, kept over respawns. */
const footContacts = new WeakMap<THREE.AnimationClip, number[] | null>();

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

  if (attackClips.length > 0) {
    mapped.attack_1 = mixer.clipAction(attackClips[0]);
    mapped.attack_2 = mixer.clipAction(attackClips[1 % attackClips.length]);
    mapped.attack_3 = mixer.clipAction(attackClips[2 % attackClips.length]);
  }

  return mapped;
}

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
      upperBodyBlendIn: 0,
      upperBodyBlendOut: 0,
      upperBodyCrossfadingIn: false,
      outgoingUpperAction: null,
      outgoingUpperStartWeight: 0,
      outgoingUpperElapsed: 0,
      outgoingUpperDuration: 0,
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
      speedNorm: 0,
      guarding: false,
      action: null,
      actionElapsed: 0,
      actionDuration: 0.4,
      phase: 0,
      dead: false,
      steps: 0,
    };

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
    this.clearUpperBodyImmediate(entry);
    entry.upperBodyActions.clear();
    entry.subtreeBoneNames.clear();
    entry.rawClips.clear();
    entry.rawClipsLower.clear();
    if (entry.mixer) {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.root);
    }
  }

  setLocomotion(id: string, state: LocomotionAnimState, normalizedSpeed = 0): void {
    const entry = this.actors.get(id);
    if (!entry || entry.dead) {
      return;
    }
    entry.locomotion = state;
    entry.speedNorm = normalizedSpeed;
  }

  setGuarding(id: string, guarding: boolean): void {
    const entry = this.actors.get(id);
    if (!entry || entry.dead) {
      return;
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

  playAction(id: string, action: ActionAnimState, durationSec = 0.4): void {
    const entry = this.actors.get(id);
    if (!entry) {
      return;
    }
    if (entry.dead && action !== 'death') {
      return;
    }

    // Full-body priority actions (death, dodge, hit, lunge, land, standing attacks) cancel any upper-body overlay.
    this.clearUpperBodyImmediate(entry);

    entry.action = action;
    entry.actionElapsed = 0;
    entry.actionDuration = Math.max(0.05, durationSec);
    if (action === 'death') {
      entry.dead = true;
      entry.guarding = false;
    }

    if (entry.mixer) {
      this.syncMixerClip(entry, action, true);
    }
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
    const timeScale = clipDur > reqDur ? Math.min(2.5, clipDur / reqDur) : 1;
    const totalDuration = Math.min(reqDur, clipDur / timeScale);
    const blendIn = Math.min(UPPER_BODY_BLEND_IN, totalDuration * 0.25);
    const blendOut = Math.min(UPPER_BODY_BLEND_OUT, totalDuration * 0.3);

    // Stop any previously fading outgoing overlay first so weights never stack across rapid swings.
    if (entry.outgoingUpperAction) {
      entry.outgoingUpperAction.stopFading();
      entry.outgoingUpperAction.stop();
      entry.outgoingUpperAction.setEffectiveWeight(0);
      entry.outgoingUpperAction = null;
    }

    if (entry.upperBodyAction && entry.upperBodyAction !== nextAction) {
      if (entry.upperBodyAction.isRunning()) {
        entry.outgoingUpperAction = entry.upperBodyAction;
        entry.outgoingUpperStartWeight = entry.upperBodyAction.getEffectiveWeight();
        entry.outgoingUpperElapsed = 0;
        entry.outgoingUpperDuration = Math.max(0.02, blendIn);
        entry.upperBodyCrossfadingIn = true;
      } else {
        entry.upperBodyAction.stopFading();
        entry.upperBodyAction.stop();
        entry.upperBodyAction.setEffectiveWeight(0);
        entry.upperBodyCrossfadingIn = false;
      }
    } else {
      entry.upperBodyCrossfadingIn = false;
    }

    nextAction.stopFading();
    nextAction.reset();
    nextAction.setLoop(THREE.LoopOnce, 1);
    nextAction.clampWhenFinished = true;
    nextAction.timeScale = timeScale;
    nextAction.setEffectiveWeight(blendIn > 0 ? 0 : UPPER_BODY_PEAK_WEIGHT);
    nextAction.play();

    entry.upperBodyAction = nextAction;
    entry.upperBodyElapsed = 0;
    entry.upperBodyDuration = totalDuration;
    entry.upperBodyBlendIn = blendIn;
    entry.upperBodyBlendOut = blendOut;
  }

  /** Cancels any active upper-body overlay immediately (default) or fades it out over `fadeOutSec`. */
  stopUpperBody(entityId: string, fadeOutSec = 0): void {
    const entry = this.actors.get(entityId);
    if (!entry) {
      return;
    }

    if (fadeOutSec > 0 && entry.upperBodyAction && entry.upperBodyAction.isRunning()) {
      if (entry.outgoingUpperAction) {
        entry.outgoingUpperAction.stopFading();
        entry.outgoingUpperAction.stop();
        entry.outgoingUpperAction.setEffectiveWeight(0);
        entry.outgoingUpperAction = null;
      }
      entry.upperBodyDuration = entry.upperBodyElapsed + fadeOutSec;
      entry.upperBodyBlendOut = fadeOutSec;
      entry.upperBodyBlendIn = 0;
      entry.upperBodyCrossfadingIn = false;
      return;
    }

    this.clearUpperBodyImmediate(entry);
  }

  /**
   * Feet put down since the last call, from the clip that is playing. Null when that clip shows no steps (or no clip
   * plays, or an attack or dodge covers it): the caller then has to time its footsteps itself.
   */
  takeFootContacts(id: string): number | null {
    const entry = this.actors.get(id);
    if (!entry) return null;
    const steps = entry.steps;
    entry.steps = 0;
    const action = entry.activeMixerAction;
    if (!entry.mixer || !action || !entry.activeClipState || !STEP_STATES.has(entry.activeClipState)) return null;
    const clip = action.getClip();
    let times = footContacts.get(clip);
    if (times === undefined) {
      times = findFootContacts(entry.root, clip);
      footContacts.set(clip, times);
    }
    return times === null ? null : steps;
  }

  private countSteps(entry: ActorAnimEntry, action: THREE.AnimationAction, from: number): void {
    if (!entry.activeClipState || !STEP_STATES.has(entry.activeClipState)) return;
    const times = footContacts.get(action.getClip());
    if (!times) return;
    const to = action.time;
    for (const t of times) {
      // to < from: the clip has started over.
      if (to >= from ? t > from && t <= to : t > from || t <= to) entry.steps += 1;
    }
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
      action.stopFading();
      action.setEffectiveWeight(1);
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
        continue;
      }

      if (entry.action !== null) {
        entry.actionElapsed += dt;
        if (entry.action !== 'death' && entry.actionElapsed >= entry.actionDuration) {
          entry.action = null;
          entry.actionElapsed = 0;
        }
      }

      const effectiveState: AnimState = entry.action
        ? entry.action
        : entry.guarding
          ? 'block'
          : entry.locomotion;

      if (entry.mixer) {
        this.syncMixerClip(entry, effectiveState, false);
        this.updateUpperBody(entry, dt);
        const moving = entry.activeMixerAction;
        const from = moving ? moving.time : 0;
        entry.mixer.update(dt);
        if (moving) this.countSteps(entry, moving, from);
        continue;
      }

      if (entry.rig) {
        this.applyProceduralPose(entry, effectiveState, dt);
      }
    }
  }

  clear(): void {
    for (let i = 0; i < this.actorList.length; i += 1) {
      const entry = this.actorList[i];
      this.clearUpperBodyImmediate(entry);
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

  private clearUpperBodyImmediate(entry: ActorAnimEntry): void {
    if (entry.upperBodyAction) {
      entry.upperBodyAction.stopFading();
      entry.upperBodyAction.stop();
      entry.upperBodyAction.setEffectiveWeight(0);
      entry.upperBodyAction = null;
    }
    if (entry.outgoingUpperAction) {
      entry.outgoingUpperAction.stopFading();
      entry.outgoingUpperAction.stop();
      entry.outgoingUpperAction.setEffectiveWeight(0);
      entry.outgoingUpperAction = null;
    }
    entry.upperBodyElapsed = 0;
    entry.upperBodyDuration = 0;
    entry.upperBodyBlendIn = 0;
    entry.upperBodyBlendOut = 0;
    entry.upperBodyCrossfadingIn = false;
    entry.outgoingUpperStartWeight = 0;
    entry.outgoingUpperElapsed = 0;
    entry.outgoingUpperDuration = 0;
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
    if (entry.outgoingUpperAction) {
      entry.outgoingUpperElapsed += dt;
      if (
        entry.outgoingUpperElapsed >= entry.outgoingUpperDuration ||
        !entry.outgoingUpperAction.isRunning()
      ) {
        entry.outgoingUpperAction.stopFading();
        entry.outgoingUpperAction.stop();
        entry.outgoingUpperAction.setEffectiveWeight(0);
        entry.outgoingUpperAction = null;
      } else {
        const u = entry.outgoingUpperElapsed / entry.outgoingUpperDuration;
        entry.outgoingUpperAction.setEffectiveWeight(entry.outgoingUpperStartWeight * (1 - u));
      }
    }

    const active = entry.upperBodyAction;
    if (!active) {
      return;
    }

    entry.upperBodyElapsed += dt;
    if (entry.upperBodyElapsed >= entry.upperBodyDuration || !active.isRunning()) {
      this.clearUpperBodyImmediate(entry);
      return;
    }

    const remaining = entry.upperBodyDuration - entry.upperBodyElapsed;
    let weight = UPPER_BODY_PEAK_WEIGHT;
    if (entry.upperBodyBlendIn > 0 && entry.upperBodyElapsed < entry.upperBodyBlendIn) {
      const share = entry.upperBodyElapsed / entry.upperBodyBlendIn;
      weight = entry.upperBodyCrossfadingIn
        ? UPPER_BODY_PEAK_WEIGHT * share
        : shareToOverlayWeight(share);
    } else if (entry.upperBodyBlendOut > 0 && remaining < entry.upperBodyBlendOut) {
      const share = remaining / entry.upperBodyBlendOut;
      weight = shareToOverlayWeight(share);
    }
    active.setEffectiveWeight(weight);
  }

  private syncMixerClip(entry: ActorAnimEntry, desiredState: AnimState, forceRestart: boolean): void {
    const mixer = entry.mixer;
    if (!mixer) {
      return;
    }

    let nextAction = entry.clipActions[desiredState];
    if (!nextAction && desiredState === 'lunge') {
      nextAction = entry.clipActions.attack_1;
    } else if (!nextAction && (desiredState === 'attack_2' || desiredState === 'attack_3')) {
      nextAction = entry.clipActions.attack_1;
    } else if (!nextAction && desiredState === 'run') {
      nextAction = entry.clipActions.walk;
    } else if (!nextAction && DIRECT_LOCOMOTION.has(desiredState)) {
      nextAction = desiredState === 'turn_l' || desiredState === 'turn_r'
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
      if (desiredState === 'climb') {
        nextAction.timeScale = entry.speedNorm; // hands and feet move only while she climbs; backwards going down
      }
      return;
    }

    const fadeSec = ONE_SHOT_STATES.has(desiredState) ? 0.08 : 0.16;
    nextAction.reset();
    // One-shot clips are fitted to the gameplay duration, but never slower than recorded or over 2.5x.
    nextAction.timeScale =
      ONE_SHOT_STATES.has(desiredState) && desiredState !== 'death'
        ? Math.min(2.5, Math.max(1, nextAction.getClip().duration / entry.actionDuration))
        : 1;
    // Fade only over a clip that still applies a pose. A first clip, a clip that has already switched itself off, or a
    // state that maps to the clip already playing (turn -> idle, run -> walk) faded in from weight 0 over nothing, and
    // three.js fills the missing weight with the bind pose (the T-pose bug: 999 frames over 39 characters measured).
    const prev = entry.activeMixerAction;
    const prevLive = !!prev && prev !== nextAction && prev.enabled && prev.isScheduled() && prev.getEffectiveWeight() > 0.05;
    if (prevLive && prev) {
      nextAction.fadeIn(fadeSec).play();
      prev.fadeOut(fadeSec);
    } else {
      nextAction.stopFading();
      nextAction.setEffectiveWeight(1);
      nextAction.play();
      if (prev && prev !== nextAction) prev.stop();
    }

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
