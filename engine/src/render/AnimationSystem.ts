import * as THREE from 'three';

/** jump: taking off; fall: in the air; climb: on a ladder (speed sign = up or down). */
export type LocomotionAnimState = 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'fall' | 'climb';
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

interface ActorAnimEntry {
  id: string;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clipActions: Partial<Record<AnimState, THREE.AnimationAction>>;
  activeMixerAction: THREE.AnimationAction | null;
  activeClipState: AnimState | null;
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
}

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

    if (name === 'jump' || name === 'land') {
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
      action.clampWhenFinished = false;
      mapped.dodge = action;
    } else if (name.includes('hit') || name.includes('hurt') || name.includes('stagger')) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      mapped.hit = action;
    } else if (name.includes('lunge') || name.includes('bite')) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      mapped.lunge = action;
    } else if (name.includes('attack') || name.includes('swing') || name.includes('slash')) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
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

    const body = rig ? rig.bodyPivot : root;
    const weapon = rig?.weaponPivot;
    const cape = rig?.capeMesh;

    const entry: ActorAnimEntry = {
      id,
      root,
      mixer,
      clipActions,
      activeMixerAction: null,
      activeClipState: null,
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

  getClipDuration(id: string, state: AnimState): number | null {
    const entry = this.actors.get(id);
    const action = entry?.clipActions[state];
    return action ? action.getClip().duration : null;
  }

  playAction(id: string, action: ActionAnimState, durationSec = 0.4): void {
    const entry = this.actors.get(id);
    if (!entry) {
      return;
    }
    if (entry.dead && action !== 'death') {
      return;
    }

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
        entry.mixer.update(dt);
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
    nextAction.fadeIn(fadeSec).play();

    if (entry.activeMixerAction && entry.activeMixerAction !== nextAction) {
      entry.activeMixerAction.fadeOut(fadeSec);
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
