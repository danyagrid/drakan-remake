import type { FadeSpec } from './ScreenFader';
import { atRest, freeSkeletons } from '../render/AnimationSystem';
import * as THREE from 'three';
import { SeamSmoother } from './SeamSmoother';
import { FASTEST, LEAST_WAY, matchStrides, SLOWEST } from './Strides';
import { placeAt, turnAt } from './KeyPath';
import { keepBesideStill } from './WideShots';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { CutsceneKeyframe } from '../core/types';

/**
 * A clip's speed from the scene file. Speed 0 is a held pose (Rynn kneeling by Julian in 1.3 on "1_3k" for 25 s,
 * Arokh waiting in the awakening): the clip stays on its start frame. It used to be read as 1, so the pose clip
 * played through and Rynn stood up beside Julian. A missing speed is 1.
 */
function clipSpeed(c: { speed?: number }): number {
  return typeof c.speed === 'number' && Number.isFinite(c.speed) && c.speed >= 0 ? c.speed : 1;
}

/** One placed actor of an in-level scene (levels/<level>/cutscenes/<id>.json, see FORMAT_NOTES.md). */
interface SceneKey {
  time: number;
  curve: 'cut' | 'linear' | string;
  position: [number, number, number];
  rotation: [number, number, number, number];
}

interface SceneClip {
  time: number;
  clip: string;
  duration: number;
  speed: number;
  /** Where in the clip it starts, in seconds (the frame a held speed-0 pose shows). */
  startAt?: number;
  /** When the next clip was due, where that one waits for the camera's cut (syncToCuts): this one does not begin again after it. */
  givesWay?: number;
  /** When the scene itself asks for it, before cuts and strides move it; `ours`: put in by us (Strides), it takes no other channel with it. */
  asked?: number;
  ours?: boolean;
  /** His legs go with his path (Strides): how fast that is at which pace. */
  paced?: boolean;
  legs?: { goes: number; before: number; best: number; pace: number };
  /** The original's blend into this clip, in seconds (0: a hard switch). */
  blend?: number;
  /** The original animation's own flag: false plays once and holds the last frame (attacks, deaths). */
  loop?: boolean;
  /** The original's animation channel: 0 the body, higher ones lie over it. */
  channel?: number;
  /**
   * What the clip's root bone movement does on each axis (x, y, z of the model), as the original marks it: "mesh" moves
   * the body only, "accumulate" moves the actor itself (until its next key places it), "ignore" drops it.
   */
  rootMotion?: string[];
}

interface SceneSound {
  time: number;
  file: string;
  duration: number;
  volume: number;
  /** As loud wherever the camera is (flag 0x10 of the original's sound action). */
  everywhere?: boolean;
}

interface SceneEvent {
  time: number;
  visible?: boolean;
  ai?: boolean;
  /** This actor takes actor `attachTo` (its actorId; 0 lets go) into the node `joint` of its model. */
  attachTo?: number;
  channel?: number;
  joint?: string;
  /** A message to the level object this actor stands for (a fader, a timer...). */
  message?: number;
  /** The original's "music" action: this song starts (0: the music fades out), with its fade times in seconds. */
  music?: number;
  fadeIn?: number;
  fadeOut?: number;
}

interface SceneActorData {
  name: string;
  actorId?: number;
  /** The level object the actor stands for (one Julian, whatever scene shows him). */
  object?: number;
  /** Whether the level placed that object visible (the scene starts it so). */
  visibleAtStart?: boolean;
  /** The level entity id of that object, when the level has it (a door, a club, the Scavenger, Arokh). */
  entity?: string | null;
  class: string;
  model?: string;
  keys?: SceneKey[];
  clips?: SceneClip[];
  sounds?: SceneSound[];
  events?: SceneEvent[];
  /** Pose while no clip plays (never the bind pose): this clip, held at `time`. */
  rest?: { clip: string; time: number };
  /** The level object's scale (1.1's Wartok Chain 1 and Plate 1 are placed at 1.5); absent = 1. */
  scale?: [number, number, number];
  /** Where an actor without keys is placed (meters, Euler radians) until a holder takes it. */
  place?: { position: [number, number, number]; rotation: [number, number, number] };
}

export interface SceneData {
  id: string;
  /** The scene this one starts when it ends (the original's "Trigger 1.2" actors). */
  next?: string;
  name: string;
  duration: number;
  skippable: boolean;
  keyframes: CutsceneKeyframe[];
  actors: SceneActorData[];
}

interface LiveActor {
  /** A fader with a model fades it: since when, how, and since when it goes away again. */
  fade?: { spec: FadeSpec; from: number; out: number | null; materials: Array<{ material: THREE.Material; opacity: number }> };
  data: SceneActorData;
  root: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  actions: Map<string, THREE.AnimationAction>;
  nextClip: number;
  nextEvent: number;
  visible: boolean;
  /** The paused rest clip, until the first scene clip starts. */
  rest: THREE.AnimationAction | null;
  /** The actor that holds this one, and what this one holds per channel. */
  heldBy: LiveActor | null;
  holding: Map<number, LiveActor>;
  /** The channel each started clip plays on (the original layers them: 0 the body, higher ones over it). */
  channelOf: Map<THREE.AnimationAction, number>;
  /** When the scene itself asked for each clip on a higher channel (see `takeOver`). */
  askedOf: Map<THREE.AnimationAction, number>;
  /** Root motion: the model's root bone, the body clip and its axis modes, and the movement it added since the last key. */
  rootBone: THREE.Object3D | null;
  body: THREE.AnimationAction | null;
  bodyClip?: SceneClip;
  modesOf: Map<THREE.AnimationAction, string[]>;
  lastBody: THREE.AnimationAction | null;
  lastRoot: THREE.Vector3;
  lastTime: number;
  drift: THREE.Vector3;
  keyIndex: number;
  /** Channel overlays still blending in: their start (scene time) and blend seconds. */
  overlayIn: Map<THREE.AnimationAction, { start: number; seconds: number; over: boolean }>;
  /** How far the feet hang below the actor's origin when standing (0: not a person kept on the ground). */
  standFoot: number;
  /** Glides over pose jumps in the middle of a shot. */
  seams?: SeamSmoother;
  /** The share of earlier body poses still showing. */
  kept?: number;
  /** A prop big enough to stand on (floorAt). */
  deck?: boolean;
  /** Clips that gave way: each frozen in the pose it was last shown in, its share dying away (blendLeft). */
  leaving?: Map<THREE.AnimationAction, { from: number; start: number; seconds: number; bare?: boolean; root?: THREE.Vector3 }>;
  /** Horizontal speed the keys move the actor at right now (m/s; 0 between cut keys). */
  keySpeed?: number;
}

/**
 * A clip on a higher channel (Rynn's "1_1rynntalk": head and hair only) lies over the body clip of channel 0 and
 * wins on the bones it moves. three.js averages by weight, so the overlay weighs much more than the body.
 */
const OVERLAY_WEIGHT = 40;
/** The least time (s) a song fades when its scene is skipped. */
const SKIP_FADE = 0.6;



/** How a scene ends for one of its actors: seen or not, with its mind on or off (null: the scene never says). */
function endOf(a: SceneData['actors'][number]): { visible: boolean; ai: boolean | null } {
  let visible = a.visibleAtStart !== false;
  let ai: boolean | null = null;
  for (const e of a.events ?? []) {
    if (typeof e.visible === 'boolean') visible = e.visible;
    if (typeof e.ai === 'boolean') ai = e.ai;
  }
  return { visible, ai };
}

/**
 * Who stays where the last scene of a chain leaves them. In the original a scene moves the level's own objects, so everybody still seen
 * at its end is there afterwards. Creatures and things that are objects of ours are set there by the engine (keepSceneCreatures); the
 * others are the scene's figure itself. Arokh too, while his mind is off: chained in the Volcano he is nobody's to ride.
 * (Until 26 Dec 2026 a list of names decided: julian, villager, slave, tuiri, lady.)
 */
function stays(a: SceneData['actors'][number]): boolean {
  if (!a.model?.startsWith('models/cutscene/') || /^rynn$/i.test(a.class ?? '')) return false;
  const end = endOf(a);
  if (!end.visible) return false;
  return a.entity ? /^dragon$/i.test(a.class ?? '') && end.ai === false && !riddenAtEnd(a) : true;
}

/** The last thing Arokh's saddle (channel 19) was told: true: somebody sits in it, false: let go, null: nothing. */
function riddenAtEnd(a: SceneData['actors'][number]): boolean | null {
  const last = [...(a.events ?? [])].reverse().find((e) => typeof e.attachTo === 'number' && e.joint === 'channel_19');
  return last ? last.attachTo !== 0 : null;
}

// The original shows no subtitles (no subtitle or caption text in its files): scenes have voices only.

/** Plays the actors and voices of a scene; CutscenePlayer moves the camera along its keyframes. */
/** This copy's own materials, so that a fade leaves other copies of the model alone. */
function ownMaterials(root: THREE.Object3D): Array<{ material: THREE.Material; opacity: number }> {
  const out: Array<{ material: THREE.Material; opacity: number }> = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const own = (m: THREE.Material): THREE.Material => {
      const material = m.clone();
      out.push({ material, opacity: m.opacity });
      material.transparent = true;
      return material;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  });
  return out;
}

function showFade(f: NonNullable<LiveActor['fade']>, t: number): void {
  const into = f.spec.fadeIn > 0 ? Math.min(1, Math.max(0, (t - f.from) / f.spec.fadeIn)) : 1;
  const away = f.out === null || t < f.out ? 0 : f.spec.fadeOut > 0 ? Math.min(1, (t - f.out) / f.spec.fadeOut) : 1;
  for (const { material, opacity } of f.materials) material.opacity = opacity * into * (1 - away);
}

export interface SceneArokhEnd {
  position: [number, number, number];
  rotation: [number, number, number, number];
  visible: boolean;
  mindOff: boolean;
  /** Rynn sits on him (true), was set down (false), or the scene says nothing about it. */
  ridden: boolean | null;
}

export class ScenePlayer {
  private readonly actors: LiveActor[] = [];
  private readonly sounds: { at: number; sound: SceneSound; from: LiveActor | null }[] = [];
  private readonly stops: (() => void)[] = [];
  private nextSound = 0;
  private readonly group = new THREE.Group();

  private data: SceneData | null = null;

  /**
   * @param keepIn where friendly people visible at the end of the scene stay (null: everyone leaves with the scene).
   */
  constructor(
    private readonly scene: THREE.Scene,
    private readonly captionEl: HTMLElement,
    private readonly playVoice: (file: string, volume: number, at: THREE.Vector3 | null) => () => void,
    private readonly keepIn: THREE.Group | null = null,
    /** Height of the floor below a point (searching down a few metres), or null: keeps people on the ground. */
    private readonly groundAt: ((x: number, y: number, z: number) => number | null) | null = null,
    /** Delivers a scene's message to the level object an actor stands for. */
    private readonly sendMessage: ((objectId: number, msg: number, model: boolean) => FadeSpec | 'release' | undefined | void) | null = null,
    /** Plays a scene's music action (song 0: fade out). */
    private readonly playMusic: ((song: number, fadeIn: number, fadeOut: number) => void) | null = null,
  ) {}

  /** Where an actor of this class stands at the end of the scene: its last key. */
  static finalPose(data: SceneData, cls: string): { position: [number, number, number]; rotation: [number, number, number, number] } | null {
    const actor = data.actors.find((a) => a.class === cls && a.keys?.length);
    const last = actor?.keys?.[actor.keys.length - 1];
    return last ? { position: last.position, rotation: last.rotation } : null;
  }

  /** Where and how a scene leaves Arokh (null: he is not in it, or never moves). */
  static arokhEnd(data: SceneData): SceneArokhEnd | null {
    const a = data.actors.find((x) => /^dragon$/i.test(x.class ?? '') && x.entity);
    const pose = a ? ScenePlayer.finalPose({ ...data, actors: [a] }, a.class ?? '') : null;
    if (!a || !pose?.position || !pose.rotation) return null;
    const end = endOf(a);
    return { ...pose, visible: end.visible, mindOff: end.ai === false, ridden: riddenAtEnd(a) };
  }

  /** Does somebody stay in the level when this scene is over? */
  static leavesSomebody(data: SceneData): boolean {
    return data.actors.some(stays);
  }

  async load(assets: IAssetProvider, data: SceneData): Promise<void> {
    this.data = data;
    for (const a of data.actors) a.clips?.forEach((c, i) => { c.asked ??= c.time + i * 1e-6; });
    keepBesideStill(data.actors, data.keyframes, syncCutsToCamera(data), data.duration);
    this.group.name = `scene:${data.id}`;
    // Someone an earlier scene left standing who is in this scene too: this scene's own copy takes over (the original
    // has one object per person).
    if (this.keepIn) {
      const objects = new Set(data.actors.map((a) => a.object).filter((o): o is number => typeof o === 'number'));
      for (const kept of [...this.keepIn.children]) {
        if (objects.has(kept.userData.sceneObject as number)) {
          this.keepIn.remove(kept);
          freeSkeletons(kept);
        }
      }
    }
    for (const actor of data.actors) {
      let root: THREE.Object3D | null = null;
      let mixer: THREE.AnimationMixer | null = null;
      const actions = new Map<string, THREE.AnimationAction>();
      if (actor.model && (actor.keys?.length || actor.place)) {
        const gltf = await assets.loadGltf(actor.model);
        if (gltf) {
          root = SkeletonUtils.clone(gltf.scene);
          atRest(root); // the game may just hold this model in a pose
          root.visible = false;
          // Scene keys move the level object as the level scaled it (contract v1.4 optional `scale`).
          if (actor.scale) root.scale.set(...actor.scale);
          // Clips move the skeleton far from the object (root motion on the mesh: Rynn walks 2.3 m down the temple
          // stairs in "1_4down"), while each part's bounds stay at the bind pose. Culled by those stale bounds, single
          // parts vanished: her head in "Book 1B" at 2.1-3.0 s (owner: "while she is on the stairs, she misses her
          // head"). Same as the gameplay Rynn and Arokh: skinned parts are never frustum-culled.
          root.traverse((o) => {
            if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
          });
          this.group.add(root);
          if (gltf.animations.length) {
            mixer = new THREE.AnimationMixer(root);
            for (const clip of gltf.animations) {
              holdLastPose(clip);
              actions.set(clip.name, mixer.clipAction(clip));
            }
            if (ONGROUND.test(actor.class)) matchStrides(actor, root, new Map(gltf.animations.map((c) => [c.name, c])));
          }
          if (actor.place) {
            root.position.set(...actor.place.position);
            root.rotation.set(...actor.place.rotation);
          }
        }
      }
      const standFoot = root && ONGROUND.test(actor.class) ? footBelowOrigin(root) : 0;
      const rest = (actor.rest && actions.get(actor.rest.clip)) || null;
      if (rest && mixer && actor.rest) {
        rest.play();
        rest.paused = true;
        rest.time = actor.rest.time;
        mixer.update(0);
      }
      // As the level placed it (the original's actor is that object: Delon in 1.1 is there from the first frame). Older
      // exports without the flag: seen from the start unless the scene shows the actor later.
      const firstShow = (actor.events ?? []).find((e) => typeof e.visible === 'boolean');
      const visible = typeof actor.visibleAtStart === 'boolean'
        ? actor.visibleAtStart || (firstShow?.visible === true && firstShow.time <= 0)
        : !firstShow || firstShow.visible === false || firstShow.time <= 0;
      this.actors.push({
        data: actor, root, mixer, actions, nextClip: 0, nextEvent: 0, visible, rest, heldBy: null, holding: new Map(), channelOf: new Map(), askedOf: new Map(),
        rootBone: root ? findRootBone(root) : null, body: null, modesOf: new Map(), lastBody: null,
        lastRoot: new THREE.Vector3(), lastTime: 0, drift: new THREE.Vector3(), keyIndex: -1, overlayIn: new Map(), standFoot,
        deck: root !== null && standFoot === 0 && isDeck(root),
      });
      for (const s of actor.sounds ?? []) {
        this.sounds.push({ at: s.time, sound: s, from: s.everywhere ? null : this.actors[this.actors.length - 1] });
      }
    }
    this.sounds.sort((a, b) => a.at - b.at);
    // What people stand on moves first: a sailor posed before his ship found its place of the picture before (Volcano 9.1: 3 m down).
    this.actors.sort((a, b) => Number(b.deck ?? false) - Number(a.deck ?? false));
    this.scene.add(this.group);
  }

  /** `sinceCut`: seconds since the camera last cut (a pose may switch at once there). */
  update(t: number, dt: number, sinceCut = 0): void {
    while (this.nextSound < this.sounds.length && this.sounds[this.nextSound].at <= t) {
      const s = this.sounds[this.nextSound++];
      this.stops.push(this.playVoice(s.sound.file, s.sound.volume, s.from ? this.heardAt(s.from) : null));
    }
    for (const a of this.actors) {
      a.seams?.restore();
      const keyBefore = a.keyIndex;
      this.updateActor(a, t, dt);
      if (a.deck) a.root?.updateMatrixWorld(true); // whoever stands on it is posed next
      if (a.root) this.heard.get(a)?.setFromMatrixPosition(a.root.matrixWorld);
      if (!a.root || !a.mixer) continue;
      a.seams ??= new SeamSmoother(a.root);
      a.seams.moves = !a.heldBy;
      const key = a.data.keys?.[a.keyIndex];
      a.seams.apply(dt, a.root.visible, key?.curve === 'cut' && jumpOf(a.data.keys!, a.keyIndex) > FAR_KEY && t - key.time < dt ? 0 : sinceCut, a.actions, a.keyIndex !== keyBefore);
    }
  }

  private readonly heard = new Map<LiveActor, THREE.Vector3>();

  /** Where an actor's sounds come from; the place goes along with it. The camera and unplaced actors: right here (null). */
  private heardAt(a: LiveActor): THREE.Vector3 | null {
    const known = this.heard.get(a);
    if (known) return known;
    const place = new THREE.Vector3();
    if (a.root) a.root.getWorldPosition(place);
    else if (a.data.place && !/camera/i.test(a.data.class ?? a.data.name)) place.set(...a.data.place.position);
    else return null;
    this.heard.set(a, place);
    return place;
  }

  private updateActor(a: LiveActor, t: number, dt: number): void {
    const events = a.data.events ?? [];
    while (a.nextEvent < events.length && events[a.nextEvent].time <= t) {
      const e = events[a.nextEvent++];
      if (typeof e.visible === 'boolean') {
        a.visible = e.visible;
      }
      if (typeof e.attachTo === 'number') {
        this.attach(a, e);
      }
      if (typeof e.message === 'number' && typeof a.data.object === 'number' && dt > 0 && !this.sent.has(e)) {
        this.sent.add(e);
        const fade = this.sendMessage?.(a.data.object, e.message, Boolean(a.data.model)); // not while a skipped scene is wound to its end (dt 0)
        if (a.root && fade === 'release' && a.fade) a.fade.out = t;
        else if (a.root && fade && fade !== 'release') a.fade = { spec: fade, from: t, out: fade.hold >= 0 ? t + fade.fadeIn + fade.hold : null, materials: ownMaterials(a.root) };
      }
      if (typeof e.music === 'number' && dt > 0 && !this.sent.has(e)) {
        this.sent.add(e);
        this.playMusic?.(e.music, e.fadeIn ?? 0, e.fadeOut ?? 0);
      }
    }
    if (a.fade) showFade(a.fade, t);
    const keys = a.data.keys ?? [];
    if (!a.root) {
      return;
    }
    if (a.heldBy || !keys.length) {
      // Held by another actor (it moves with the holder's hand), or lying where the level placed it.
      a.root.visible = a.visible && (a.heldBy !== null || a.data.place !== undefined);
      this.playClips(a, t, dt);
      return;
    }
    // Before its first key the actor is not placed yet.
    // Something a fader brings in is there from then on, also before it first moves (the title's letters: seen from 7.48 s, first key 9.84 s).
    a.root.visible = a.visible && (t >= keys[0].time || a.fade !== undefined);
    if (!a.root.visible) {
      return;
    }
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].time <= t) {
      i += 1;
    }
    if (i !== a.keyIndex) {
      // A key places the actor: movement its clips added since the last key ends here (the original's keys are absolute).
      a.keyIndex = i;
      a.drift.set(0, 0, 0);
    }
    const k0 = keys[i];
    const k1 = keys[Math.min(i + 1, keys.length - 1)];
    // A "cut" key is a jump: hold the previous pose until its time comes.
    const long = Math.max(1e-4, k1.time - k0.time), goes = k1 !== k0 && k1.curve !== 'cut', u = goes ? Math.min(1, (t - k0.time) / long) : 0;
    placeAt(a.root.position, keys, i, u);
    a.keySpeed = 0;
    if (goes && u < 1) {
      const du = Math.min(0.01, 1 - u);
      placeAt(_v1, keys, i, u + du).sub(a.root.position);
      a.keySpeed = Math.hypot(_v1.x, _v1.z) / (du * long);
    }
    turnAt(a.root.quaternion, k0, k1, u);
    this.playClips(a, t, dt);
    // On the way to a key the key alone says where he is; between cuts the clip carries him, up and down too. No floor is asked: the scene
    // figures' class has "Snap Mode" 0 in the original (dragon.rfl 0x1002a530), and its data fits the ground to a centimetre. Ours lifted and
    // lowered them by a rule of its own: 1.2a's victim sank and hopped (owner, 26 Dec 2026).
    if (goes) a.drift.set(0, 0, 0);
    a.root.position.add(a.drift);
  }

  /**
   * The floor below a point: the level's, or a prop of the scene (the ship's deck in the Volcano's 9.1), whichever is higher. A deck
   * right under the feet wins over ground that the moving prop sails through. Only the scene checks ask: no figure is moved by it.
   */
  floorAt(x: number, y: number, z: number): number | null {
    let ground = this.groundAt ? this.groundAt(x, y, z) : null;
    for (const a of this.actors) {
      if (!a.deck || !a.root?.visible) continue;
      _ray.set(_v4.set(x, y, z), _down);
      _ray.far = 15;
      const hit = _ray.intersectObject(a.root, true).find((h) => (h.face ? _v5.copy(h.face.normal).transformDirection(h.object.matrixWorld).y : 0) > 0.5);
      if (hit && y - hit.point.y < 1.5) return hit.point.y;
      if (hit && (ground === null || hit.point.y > ground)) ground = hit.point.y;
    }
    return ground;
  }

  /**
   * A clip gives way to the next one on its channel. The original keeps one clip per channel (drakan.exe 0x004167d0): the old one is gone
   * at once, and the body moves from the pose it was last shown in to the new clip. Ours went on playing under the blend, and a clip
   * that had just ended began again: the sailor on the ship (Volcano 9.1) sat down and stood up twice (owner: "animations repeat").
   */
  private leave(a: LiveActor, old: THREE.AnimationAction, start: number, seconds: number): void {
    const from = old.getEffectiveWeight();
    // It stopped where the new clip began; one that ends just then holds its last frame, not its first.
    old.paused = true;
    a.overlayIn.delete(old);
    (a.leaving ??= new Map()).set(old, { from, start, seconds, root: a.rootBone?.position.clone() });
  }

  /**
   * A new clip takes every channel below its own with it (drakan.exe 0x004167d0 hands it down through 0x00416a10; scenes never set the flag that
   * would stop it, 0x0042ce90): with a new body clip the head stops talking. Ours left the old head clip on: in 1.1 Rynn's head went on with the
   * talk of 13.6 s through the whole fight (owner, 26 Dec 2026: "rynns head is broken in the first cutscene").
   */
  private takeOver(a: LiveActor, c: SceneClip, channel: number, fade: number): void {
    if (c.ours) return;
    const top = channel > 0 ? a.root?.getObjectByName(`channel_${channel}`)?.parent : a.root;
    if (!top) return;
    for (const [other, on] of a.channelOf) {
      if (on === 0 || on === channel || a.leaving?.has(other) || !other.isScheduled() || (a.askedOf.get(other) ?? 0) > (c.asked ?? c.time)) continue;
      let joint = a.root?.getObjectByName(`channel_${on}`)?.parent ?? null;
      while (joint && joint !== top) joint = joint.parent;
      if (!joint) continue;
      if (fade > 0) {
        this.leave(a, other, c.time, fade);
        const f = a.leaving?.get(other);
        if (f) f.bare = true;
      } else {
        other.stop();
        a.overlayIn.delete(other);
      }
    }
  }

  private playClips(a: LiveActor, t: number, dt: number): void {
    const clips = a.data.clips ?? [];
    while (a.mixer && a.nextClip < clips.length && clips[a.nextClip].time <= t) {
      const c = clips[a.nextClip++];
      const channel = c.channel ?? 0;
      const next = channel > 0 ? this.channelAction(a, c.clip, channel) : a.actions.get(c.clip);
      if (next) {
        // The original's own blend time; a bit of fade stays on a hard switch out of the held rest pose only.
        const fade = Math.max(0, Math.min(2, c.blend ?? 0.2));
        const weight = channel > 0 ? OVERLAY_WEIGHT : 1;
        this.takeOver(a, c, channel, fade);
        if (channel > 0) a.askedOf.set(next, c.asked ?? c.time);
        // Never blend with the bind pose (the T-pose): a fade-in needs another clip to fade from.
        if (next.isRunning() && next !== a.rest && next.getEffectiveWeight() > 0.5 && a.channelOf.get(next) === channel) {
          // Asked again while it plays: a hard switch (blend 0) starts it over, a blended one just carries on (a
          // rewind there is the stutter of a walk or a talk starting over mid-step).
          // Its rounds are counted anew: with those of the first request 1.2a's Wartock Plate1 stood still in his run after 17 of them and slid
          // on for 4 s (owner, 26 Dec 2026: "the big wartok is still gliding").
          (next as unknown as { _loopCount: number })._loopCount = 0;
          if (!(c.blend && c.blend > 0)) next.time = 0;
          setRounds(a, next, c, channel, !this.repeats(c));
          if (channel === 0) a.bodyClip = c;
          next.setEffectiveTimeScale(clipSpeed(c));
          continue;
        }
        // Only the clip on the same channel gives way; the other channels keep playing (the body under a talking head).
        let fading = false;
        for (const other of a.actions.values()) {
          // isScheduled, not isRunning: a finished one-off holds its last frame paused, and three.js still applies
          // it at full weight, so it must give way too (Rynn's "walk2ready" stayed half of her pose for the rest of 1.1,
          // and her spinning fall at 55 s flipped 180 degrees a frame where it crossed that held pose).
          if (other !== next && other !== a.rest && other.isScheduled() && other.getEffectiveWeight() > 0 && (a.channelOf.get(other) ?? 0) === channel) {
            if (fade > 0) this.leave(a, other, c.time, fade);
            else {
              other.stop();
              a.leaving?.delete(other);
            }
            fading = true;
          }
        }
        // The clip already plays on another channel (Rynn's walk asked again on channel 2 while it is her body):
        // three.js has one action per clip, so it stays where it is instead of leaving the body empty.
        if (next.isRunning() && next !== a.rest && next.getEffectiveWeight() > 0.5) {
          continue;
        }
        a.channelOf.set(next, channel);
        a.leaving?.delete(next);
        // The original animation's loop flag; one action per clip is shared by the channels, so it is set every time.
        const once = !this.repeats(c);
        setRounds(a, next, c, channel, once);
        next.reset().setEffectiveTimeScale(clipSpeed(c)).setEffectiveWeight(weight).play();
        // Started where the clip would be by now: a clip that begins between two frames is not late by up to a frame
        // (33 ms at 30 fps, 17 ms at 60), so scenes play the same at every frame rate.
        // The mixer advances it by dt right after this, so it is set dt back (or held until its start, within this frame).
        const late = Math.max(0, t - c.time) * clipSpeed(c);
        const ahead = dt * clipSpeed(c);
        if (clipSpeed(c) === 0) {
          next.time = Math.min(c.startAt ?? 0, next.getClip().duration); // a held pose: its start frame, not played
        } else if (late >= ahead) {
          const at = late - ahead;
          next.time = once ? Math.min(at, next.getClip().duration) : at % Math.max(1e-6, next.getClip().duration);
        } else if (a.mixer) {
          next.startAt(a.mixer.time + (ahead - late) / (c.speed || 1));
        }
        if (channel === 0) {
          // The clip it replaces travelled on until this clip's start time, part of the way into this frame.
          if (a.body && a.body !== next && a.lastBody === a.body) this.creditTravel(a, a.body, Math.max(0, Math.min(dt, c.time - (t - dt))));
          a.body = next;
          a.bodyClip = c;
          a.modesOf.set(next, c.rootMotion ?? []);
        }
        if (channel > 0) {
          // A one-off overlay lets the body clip under it show again when it ends.
          next.clampWhenFinished = false;
          // Blended in over the original's own blend time like a body clip (Rynn's "walkstrafel" over her stair walk
          // in 680 snapped her upper body 17 degrees in one frame at full weight). three.js averages by weight, so the
          // share f of the overlay needs the weight f / (1 - f): a plain fade to 40 is half-way after 1 % of the time.
          if (fade > 0) {
            a.overlayIn.set(next, { start: c.time, seconds: fade, over: fading });
            next.setEffectiveWeight(0);
          }
          continue; // the held rest pose or the body clip stays under it
        }
        if (a.rest && a.rest !== next) {
          // Blend out of the held rest pose instead of out of the bind pose.
          if (fade > 0) this.leave(a, a.rest, c.time, fade);
          else a.rest.stop();
        }
        a.rest = null;
      }
    }
    for (const [action, f] of a.overlayIn) {
      const share = 1 - blendLeft(t - f.start, f.seconds);
      // isScheduled, not isRunning: it begins within this frame (startAt) and a held one has speed 0; both counted as over
      // and stayed at weight 0, so nearly every blended head or neck clip never showed.
      const plays = action.isScheduled() && !action.paused;
      if (share >= 1 || !plays) {
        if (plays) action.setEffectiveWeight(OVERLAY_WEIGHT);
        a.overlayIn.delete(action);
      } else {
        // Over an overlay that gives way the two share its weight; over the body, see OVERLAY_WEIGHT.
        action.setEffectiveWeight(f.over ? OVERLAY_WEIGHT * share : Math.min(OVERLAY_WEIGHT, share / (1 - share)));
      }
    }
    let kept = 0;
    for (const [action, f] of a.leaving ?? []) {
      const left = blendLeft(t - f.start, f.seconds);
      if (left <= 0) {
        action.setEffectiveWeight(0);
        action.stop();
        a.leaving?.delete(action);
        continue;
      }
      // Nothing follows it on its own channel: its share over the clip below is `left` (see OVERLAY_WEIGHT).
      action.setEffectiveWeight(f.bare ? Math.min(f.from, left / Math.max(1e-6, 1 - left)) : f.from * left);
      if ((a.channelOf.get(action) ?? 0) === 0) kept += f.from * left;
    }
    a.kept = kept;
    if (a.body && a.body.enabled) a.body.setEffectiveWeight(Math.max(0, 1 - kept));
    // The legs go with the path at every moment, not on the average of the whole clip (see Strides).
    const legs = a.bodyClip?.paced ? a.bodyClip.legs : undefined;
    if (a.body && a.bodyClip && legs) a.body.setEffectiveTimeScale((a.keySpeed ?? 0) > LEAST_WAY ? Math.max(SLOWEST, Math.min(FASTEST, (legs.pace / legs.goes) * (a.keySpeed ?? 0))) : clipSpeed(a.bodyClip));
    a.mixer?.update(dt);
    this.moveByClip(a);
  }

  /**
   * The original's root motion modes for the body clip, per axis: "mesh" leaves the root bone's movement on the body,
   * "ignore" takes it off, "accumulate" takes it off the body and moves the actor by it instead (Rynn's slow walk in
   * the temple, a dying Heuge falling back). Without this, a clip's travel shows on the body only and snaps back when
   * the next clip starts, and "ignore" clips (Rynn on the temple stairs) move the body on top of the keys.
   */
  /** Root travel of `body` over the next `seconds` of scene time from where it was last sampled, added to the drift. */
  private creditTravel(a: LiveActor, body: THREE.AnimationAction, seconds: number): void {
    const bone = a.rootBone;
    const modes = a.modesOf.get(body) ?? [];
    if (!bone || !a.root || seconds <= 0 || !modes.includes('accumulate') || a.heldBy || !(a.data.keys?.length)) return;
    const length = body.getClip().duration;
    let to = a.lastTime + seconds * body.getEffectiveTimeScale();
    if (body.loop === THREE.LoopOnce) to = Math.min(to, length);
    if (to > length) {
      _v3.subVectors(sampleRoot(body, bone, length, _v2), a.lastRoot).add(sampleRoot(body, bone, to % length, _v2)).sub(sampleRoot(body, bone, 0, _v2));
    } else {
      _v3.subVectors(sampleRoot(body, bone, to, _v2), a.lastRoot);
    }
    if (modes[0] !== 'accumulate') _v3.x = 0;
    if (modes[1] !== 'accumulate') _v3.y = 0;
    if (modes[2] !== 'accumulate') _v3.z = 0;
    a.drift.add(_v3.multiply(a.root.scale).applyQuaternion(a.root.quaternion));
  }

  private moveByClip(a: LiveActor): void {
    const bone = a.rootBone, body = a.body;
    if (!bone || !a.root) return;
    if (body && rootTrackOf(body, bone)) {
      const modes = a.modesOf.get(body) ?? [], now = sampleRoot(body, bone, body.time, _v0), length = body.getClip().duration;
      if (a.lastBody !== body) _v1.subVectors(now, sampleRoot(body, bone, 0, _v2));
      else if (body.time >= a.lastTime - 1e-6) _v1.subVectors(now, a.lastRoot);
      else _v1.subVectors(sampleRoot(body, bone, length, _v2), a.lastRoot).add(now).sub(sampleRoot(body, bone, 0, _v2));
      // The one place we leave the original (owner: "your Wartoks are flying"): 1.2a's Heuge Y4 runs on "1_2c", which ends half a metre higher than it
      // begins, 26 times over, and climbs into the air there too. A run that repeats keeps its height.
      if (modes[1] === 'accumulate' && body.loop !== THREE.LoopOnce) {
        _v3.subVectors(sampleRoot(body, bone, length, _v2), sampleRoot(body, bone, 0, _v3));
        const far = Math.hypot(_v3.x, _v3.z);
        if (far > RUNS && _v3.y > 0 && _v3.y < 0.3 * far) _v1.y -= (_v3.y * (body.time - (a.lastBody === body ? a.lastTime : 0) + (a.lastBody === body && body.time < a.lastTime - 1e-6 ? length : 0))) / length;
      }
      a.lastRoot.copy(now);
      a.lastTime = body.time;
      const own = Math.max(0, 1 - (a.kept ?? 0));
      for (let k = 0; k < 3; k += 1) {
        const axis = AXES[k], mode = modes[k] ?? 'mesh';
        if (mode !== 'accumulate') _v1[axis] = 0;
        let at = mode === 'mesh' ? now[axis] * own : 0;
        for (const [action, f] of a.leaving ?? []) if (f.root && (a.channelOf.get(action) ?? 0) === 0) at += f.root[axis] * action.getEffectiveWeight();
        bone.position[axis] = at;
      }
      if (!a.heldBy && a.data.keys?.length) a.drift.add(_v1.multiply(a.root.scale).applyQuaternion(a.root.quaternion));
    }
    a.lastBody = body;
  }

  /**
   * The action that plays a clip on a higher channel: the original plays it only on the bones from that channel's
   * joint down (OpenDrakan documents the same), so Rynn's "talking3" on channel 2 (her neck) moves her head while she
   * sits, and "1_1rynntalk" no longer moves her whole body from the root. Made once per clip and channel; a model
   * without channel nodes plays the whole clip as before.
   */
  private channelAction(a: LiveActor, name: string, channel: number): THREE.AnimationAction | undefined {
    const key = `${name}#${channel}`;
    const known = a.actions.get(key);
    if (known || !a.mixer || !a.root) return known ?? a.actions.get(name);
    const whole = a.actions.get(name);
    const joint = a.root.getObjectByName(`channel_${channel}`)?.parent;
    if (!whole || !joint || !(joint as THREE.Bone).isBone) return whole;
    const bones = new Set<string>();
    joint.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones.add(o.name);
    });
    const clip = whole.getClip();
    const tracks = clip.tracks.filter((t) => bones.has(THREE.PropertyBinding.parseTrackName(t.name).nodeName ?? ''));
    const action = a.mixer.clipAction(new THREE.AnimationClip(key, clip.duration, tracks));
    a.actions.set(key, action);
    return action;
  }

  /**
   * Whether a clip repeats until the next clip on its channel replaces it: the original's own flag (the animation's
   * header, bit 0 "play once"; OpenDrakan reads it the same way). Scene authors start the next clip right when a
   * one-off move ends (the Heuges' death fall 2.60 s, their lying clip 2.60 s later), so gestures do not repeat; long
   * slots repeat, which keeps the background moving (guards, villagers, the cart man), as in the gameplay video. In
   * place: travel in "accumulate" clips carries on (see applyRootMotion) instead of snapping back.
   */
  private repeats(c: SceneClip): boolean {
    return c.loop !== false;
  }

  /** The original's "attach" action: `holder` takes another actor into a node of its model, or lets go (0). */
  private attach(holder: LiveActor, e: SceneEvent): void {
    const channel = e.channel ?? 0;
    const old = holder.holding.get(channel);
    if (old?.root) {
      this.group.attach(old.root); // let go where it is
      old.heldBy = null;
    }
    holder.holding.delete(channel);
    const held = e.attachTo ? this.actors.find((x) => x.data.actorId === e.attachTo) : undefined;
    const node = e.joint ? holder.root?.getObjectByName(e.joint) : undefined;
    if (!held?.root || !node) {
      return;
    }
    held.heldBy?.holding.delete(channel);
    node.add(held.root);
    held.root.position.set(0, 0, 0);
    held.root.quaternion.identity();
    held.heldBy = holder;
    holder.holding.set(channel, held);
  }

  /** Messages already delivered to the level (each event once). */
  private readonly sent = new Set<object>();

  /**
   * The scene's messages to level objects that have not gone out yet, in time order: a skipped scene still changes
   * the level as the whole scene would (Ruined Village: skipping "Book 1A" must still open the temple floor).
   */
  static pendingMessages(data: SceneData, sent?: Set<object>): Array<{ object: number; message: number; time: number; model: boolean }> {
    const out: Array<{ object: number; message: number; time: number; model: boolean }> = [];
    for (const a of data.actors) {
      if (typeof a.object !== 'number') continue;
      for (const e of a.events ?? []) {
        if (typeof e.message === 'number' && e.time <= data.duration + 0.05 && !sent?.has(e)) {
          sent?.add(e);
          out.push({ object: a.object, message: e.message, time: e.time, model: Boolean(a.model) });
        }
      }
    }
    return out.sort((x, y) => x.time - y.time);
  }

  /** The figure of an actor of this class that the scene shows. */
  figureOf(cls: RegExp): THREE.Object3D | null {
    return this.actors.find((a) => cls.test(a.data.class ?? '') && a.root)?.root ?? null;
  }

  dispose(): void {
    for (const a of this.actors) a.seams?.restore();
    if (this.data && this.sendMessage) {
      for (const m of ScenePlayer.pendingMessages(this.data, this.sent)) this.sendMessage(m.object, m.message, m.model);
    }
    // A skipped scene leaves the music as its last music action would have (each action once).
    if (this.data && this.playMusic) {
      let last: SceneEvent | null = null;
      for (const a of this.data.actors) {
        for (const e of a.events ?? []) {
          if (typeof e.music === 'number' && e.time <= this.data.duration + 0.05 && (!last || e.time >= last.time)) last = e;
        }
      }
      if (last && !this.sent.has(last)) {
        this.sent.add(last);
        // Of its fades only what would still be running after the scene's last picture, and enough not to click.
        const left = (fade: number): number => Math.min(fade, Math.max(SKIP_FADE, fade - (this.data as SceneData).duration + last.time));
        this.playMusic(last.music as number, left(last.fadeIn ?? 0), left(last.fadeOut ?? 0));
      }
    }
    if (this.keepIn && this.data) {
      const end = this.data.duration;
      for (const a of this.actors) {
        if (!a.root || !stays(a.data)) {
          continue;
        }
        // Also when skipped: play events and keys to the end, and hold the last clip on its last frame.
        this.updateActor(a, end + 1, 0);
        if (!a.root.visible) {
          continue;
        }
        const clips = a.data.clips ?? [];
        const last = clips.length ? a.actions.get(clips[clips.length - 1].clip) : undefined;
        if (a.mixer && last && clips[clips.length - 1].loop) {
          a.root.userData.mixer = a.mixer; // a clip that repeats goes on (the engine moves it): he breathes in his chains
        } else if (a.mixer && last) {
          a.mixer.stopAllAction();
          last.reset().play();
          last.time = last.getClip().duration * 0.999;
          a.mixer.update(0);
        }
        a.root.userData.sceneObject = a.data.object;
        a.root.userData.keptPose = true;
        this.keepIn.attach(a.root);
      }
    }
    for (const stop of this.stops) {
      stop();
    }
    this.stops.length = 0;
    for (const a of this.actors) {
      // Stopping an action puts the bones back in the bind pose (the T-pose): who stays keeps their last pose.
      if (a.root?.userData.keptPose) continue;
      a.mixer?.stopAllAction();
      if (a.root) freeSkeletons(a.root);
    }
    this.scene.remove(this.group);
    this.captionEl.textContent = '';
    this.captionEl.hidden = true;
  }
}

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

/** Scene actor classes that walk on the ground (not Arokh, who flies and lands, nor objects). */
const ONGROUND = /rynn|delon|julian|heuge|huege|wartok|wartock|villager|slave|knight|scavenger|orc_/i;

/** How far the lowest bone lies below the model's origin in its bind pose (standing). */
function footBelowOrigin(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const origin = root.getWorldPosition(new THREE.Vector3()).y;
  let low = Infinity;
  const p = new THREE.Vector3();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      low = Math.min(low, o.getWorldPosition(p).y);
    }
  });
  return Number.isFinite(low) ? Math.max(0, origin - low) : 0;
}

/** The model's root joint (j_00_...): the first bone whose parent is no bone. */
function findRootBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && !(o.parent as THREE.Bone | null)?.isBone) {
      found = o;
    }
  });
  return found;
}

const AXES = ['x', 'y', 'z'] as const;
const RUNS = 1; // m a round: a clip that carries him over the ground
const rootTracks = new WeakMap<THREE.AnimationClip, THREE.Interpolant | null>();

/** How often the clip goes round, and that a one-off holds its last frame. */
function setRounds(a: LiveActor, next: THREE.AnimationAction, c: SceneClip, channel: number, once: boolean): void {
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once; // a one-off holds its last frame instead of starting over
  if (c.paced) return; // his legs go with the path: how many rounds that makes is not known before
  const rounds = c.givesWay === undefined || once || clipSpeed(c) <= 0 ? 0 : ((c.givesWay - c.time) * clipSpeed(c)) / Math.max(1e-6, next.getClip().duration);
  if (rounds > 0.02) {
    const whole = Math.floor(rounds + 1e-3), more = ((rounds - whole) * next.getClip().duration) / clipSpeed(c);
    next.setLoop(THREE.LoopRepeat, whole >= 1 && more < SHORT_RESTART ? whole : whole + 1);
    next.clampWhenFinished = true;
  } else if (!once && clipSpeed(c) > 0 && c.givesWay === undefined && startsWithALeap(next.getClip())) {
    // It would begin again for a few pictures only before the next one takes over: it holds its last picture instead.
    const after = (a.data.clips ?? []).find((o) => o.time > c.time && (o.channel ?? 0) === channel);
    const length = next.getClip().duration / clipSpeed(c), turns = after ? (after.time - c.time) / length : 0, whole = Math.floor(turns + 1e-3);
    if (whole >= 1 && (turns - whole) * length < SHORT_RESTART) {
      next.setLoop(THREE.LoopRepeat, whole);
      next.clampWhenFinished = true;
    }
  }
}

/** Whether the clip moves the root bone at all. */
function rootTrackOf(action: THREE.AnimationAction, bone: THREE.Object3D): boolean {
  sampleRoot(action, bone, 0, _v2);
  return Boolean(rootTracks.get(action.getClip()));
}

/** The clip's own root bone position at a time (not the blended pose), into `out`. */
function sampleRoot(action: THREE.AnimationAction, bone: THREE.Object3D | null, time: number, out: THREE.Vector3): THREE.Vector3 {
  const clip = action.getClip();
  let interp = rootTracks.get(clip);
  if (interp === undefined) {
    const track = bone ? clip.tracks.find((tr) => tr.name === `${bone.name}.position`) : undefined;
    // createInterpolant exists on every KeyframeTrack; three's type definitions leave it out.
    interp = track ? (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() : null;
    rootTracks.set(clip, interp);
  }
  if (!interp) {
    return out.set(0, 0, 0);
  }
  const v = interp.evaluate(Math.max(0, Math.min(time, clip.duration)));
  return out.set(v[0], v[1], v[2]);
}

/**
 * The original shows an actor's jump (a `cut` key) and a camera cut close to it in the same frame: in 1.1 at 39.78 s
 * Huege Y1's cut key comes 44 ms before the camera's, and the video goes straight from the close-up to the next shot
 * with no frame of him jumped. Played as keyed, our 60 fps showed him jump 0.9 m in the close-up for 2-3 frames. An
 * actor cut key within CUT_SYNC of a camera cut therefore takes the camera cut's time (never past the actor's next key
 * or before its previous one). Changes only the loaded copy; applying it twice changes nothing.
 * All of an actor's cut keys in that window go (owner's retest: Rynn stood in the wrong place for a frame, sometimes:
 * in 1.3 her keys at 10.404 and 10.418 s straddle the cut at 10.41 s; only the first moved, so the second jump came a
 * frame after the cut whenever a frame boundary fell between). The later keys win: the earlier ones are dropped (they
 * held for a few ms). A clip that starts with no blend within CUT_CLIP_NEAR of a moved key starts with it (awakening
 * 107.650 s: "1_6y" moved her body a frame before the cut at 107.656 s).
 */
const CUT_SYNC = 0.12; // s (1.1, 19.77 s: Rynn's key came 0.103 s after the cut and she hopped 8 cm aside in view)
const CUT_SYNC_FAR = 0.3; // s: the same for a jump of over FAR_JUMP metres (nobody means to show one in the middle of a shot)
const FAR_JUMP = 0.5;
const FAR_KEY = 1.8; // m: a key jump up to this in the middle of a shot is glided over (SeamSmoother)
const CUT_CLIP_NEAR = 0.02; // s: a no-blend clip this close to a moved cut key belongs to the same jump
const SHORT_RESTART = 0.12; // s: a round of a clip shorter than this before the next clip is not begun
const LEAP = 0.1; // rad between a clip's last and first pose: less than this and starting over is not seen
const leaps = new WeakMap<THREE.AnimationClip, boolean>();
/** Does the clip end in another pose than it starts with? */
function startsWithALeap(clip: THREE.AnimationClip): boolean {
  let leap = leaps.get(clip);
  if (leap === undefined) {
    leap = clip.tracks.some((t) => {
      const v = t.values, n = v.length;
      if (!t.name.endsWith('.quaternion') || n < 8) return false;
      return 2 * Math.acos(Math.min(1, Math.abs(v[0] * v[n - 4] + v[1] * v[n - 3] + v[2] * v[n - 2] + v[3] * v[n - 1]))) > LEAP;
    });
    leaps.set(clip, leap);
  }
  return leap;
}
const NEXT_SHOT_CLIP = 0.5; // s: a no-blend clip begun this long before a cut that also moves the actor belongs to the next shot
const CUT_CLIP_SYNC = 0.12; // s: a no-blend body clip this close to a camera cut starts with the cut (Rynn hopped 1.3 m mounting Arokh)
function jumpOf(keys: SceneKey[], i: number): number {
  if (i === 0) return 0;
  const a = keys[i - 1].position, b = keys[i].position;
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}
const SHORTEST_SHOT = 0.034; // s: one picture of the original
const EVENT_SYNC = 0.1; // s: showing, hiding, taking or letting go this close to a cut goes with it

/**
 * A "shot" shorter than a picture is a slip of whoever set the keys: 1.1 cuts at 54.932 s (8 cm) and again at 54.941 s. Whether a picture fell
 * between the two was chance, and then Rynn stood in her next place in the old shot for one frame (owner: "rynn still hops in the first
 * cutscene"). The next shot begins where the slip did.
 */
function dropSlips(data: SceneData, cams: SceneData['actors']): void {
  const frames = data.keyframes;
  let start = -1; // first key of the shot that is on
  for (let i = 1; i < frames.length; i += 1) {
    if (frames[i].time - frames[i - 1].time >= 0.005) continue;
    if (start > 0 && frames[i].time - frames[start].time < SHORTEST_SHOT) {
      frames[i].time = frames[start].time;
      frames.splice(start, i - start);
      i = start;
    }
    start = i;
  }
  for (const c of cams) {
    const keys = c.keys ?? [];
    for (let i = keys.length - 2; i > 0; i -= 1) {
      if (keys[i].curve !== 'cut' || keys[i + 1].curve !== 'cut' || keys[i + 1].time - keys[i].time >= SHORTEST_SHOT) continue;
      keys[i + 1].time = keys[i].time;
      keys.splice(i, 1);
    }
  }
}

/** Gives back when the camera cuts. */
function syncCutsToCamera(data: SceneData): number[] {
  const cams = data.actors.filter((a) => a.class === 'camera');
  dropSlips(data, cams);
  // A camera that travels metres within a picture's time cuts too (Volcano 9.1, 12.323 to 12.33 s, keyed "linear").
  const cuts = cams.flatMap((c) => (c.keys ?? []).filter((k, i, all) => k.curve === 'cut'
    || (i > 0 && k.time - all[i - 1].time < 0.034 && k.position && all[i - 1].position && jumpOf(all, i) > 1)).map((k) => k.time));
  if (!cuts.length) return cuts;
  for (const a of data.actors) {
    // 1.2a, 46.25 s: the Wartok let go of the man on his spear 26 ms before the cut, and he dropped 2 m in view.
    const events = a.class === 'camera' ? [] : a.events ?? [];
    for (const e of events) {
      if (e.time <= 0 || (typeof e.visible !== 'boolean' && typeof e.attachTo !== 'number')) continue;
      const c = cuts.reduce((x, y) => (Math.abs(y - e.time) < Math.abs(x - e.time) ? y : x));
      if (Math.abs(c - e.time) <= EVENT_SYNC) e.time = c;
    }
    events.sort((x, y) => x.time - y.time);
  }
  for (const a of data.actors) {
    if (a.class === 'camera' || !a.keys) continue;
    const moved: Array<[number, number]> = []; // [old time, new time]
    for (const c of cuts) {
      const near = a.keys.map((_, i) => i).filter((i) => a.keys![i].curve === 'cut' && Math.abs(a.keys![i].time - c) <= (jumpOf(a.keys!, i) > FAR_JUMP ? CUT_SYNC_FAR : CUT_SYNC)
        && cuts.every((o) => Math.abs(a.keys![i].time - c) <= Math.abs(a.keys![i].time - o)));
      if (!near.length) continue;
      const first = near[0], last = near[near.length - 1];
      const prev = first > 0 ? a.keys[first - 1].time : -Infinity;
      const next = last + 1 < a.keys.length ? a.keys[last + 1].time : Infinity;
      if (!(c > prev && c < next)) continue;
      for (const i of near) moved.push([a.keys[i].time, c]);
      a.keys[last].time = c;
      if (near.length > 1) a.keys.splice(first, near.length - 1);
    }
    if (!a.clips) continue;
    for (const clip of a.clips) {
      if ((clip.channel ?? 0) !== 0) continue;
      const cut = cuts.find((c) => Math.abs(clip.time - c) <= CUT_CLIP_SYNC);
      if ((clip.blend ?? 0) > 0.01) {
        // A new shot shows the new pose at once. Blended on from the old one, Rynn stood 0.23 m deep in the ground in 1.1 (39.82 s: her
        // key had already lowered her for the lunge) and sprang up out of it.
        if (cut === undefined || cut < 0.05) continue;
        clip.blend = 0;
      }
      // His next shot's clip, begun a little before the cut that also moves him: it is not for this shot (1.2a, 34.28 s: the dead
      // prisoner stood up in view). It starts with the cut, as far on as it would have been.
      const next = moved.find(([old, to]) => to - clip.time > CUT_CLIP_SYNC && to - clip.time <= NEXT_SHOT_CLIP && old >= clip.time);
      if (next && (clip.blend ?? 0) <= 0.01 && !a.clips.some((o) => o !== clip && (o.channel ?? 0) === 0 && o.time > clip.time && o.time <= next[1])) {
        clip.startAt = (clip.startAt ?? 0) + (next[1] - clip.time) * (clip.speed ?? 1);
        clip.time = next[1];
        continue;
      }
      const hit = moved.find(([old]) => Math.abs(clip.time - old) <= CUT_CLIP_NEAR) ?? (cut !== undefined ? [clip.time, cut] : undefined);
      if (!hit || clip.time === hit[1]) continue;
      // Keep the clip order on its channel: never past the next clip's start or before the previous one's.
      const same = a.clips.filter((o) => (o.channel ?? 0) === 0 && o !== clip);
      const before = Math.max(-Infinity, ...same.filter((o) => o.time < clip.time).map((o) => o.time));
      const after = Math.min(Infinity, ...same.filter((o) => o.time > clip.time).map((o) => o.time));
      if (hit[1] > before && hit[1] < after) {
        // The one it replaces must not start over while it waits: 1.1's "1_1drawsword" ended 0.05 s before the cut, began again, and Rynn rose
        // 5 cm for two pictures (owner: "rynn still jumps in the very first cutscene"). It holds its last picture.
        const old = same.find((o) => o.time === before);
        if (old && hit[1] > clip.time) old.givesWay = clip.time;
        clip.time = hit[1];
      }
    }
  }
  return cuts;
}

const _ray = new THREE.Raycaster();
const _down = new THREE.Vector3(0, -1, 0);
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();

/**
 * The last key of a clip is where it starts over. The original steps from key to key (0x00417f90: the last key at or before the time),
 * so a move that ends elsewhere holds its last pose; ours slid back to the first one within the last key's time ("wpsit2stand": he
 * stood, and sat down again in 0.03 s). Only where that last step is a jump; a walk closes smoothly and keeps its key.
 */
function holdLastPose(clip: THREE.AnimationClip): void {
  if (clip.userData.lastHeld) return;
  clip.userData.lastHeld = true;
  const jumps = clip.tracks.some((t) => {
    const n = t.times.length, k = t.getValueSize();
    if (n < 4 || t.times[n - 1] - t.times[n - 2] > 0.07) return false;
    const step = (i: number): number => {
      let d = 0, dot = 0;
      for (let c = 0; c < k; c += 1) {
        const p = t.values[(i - 1) * k + c], q = t.values[i * k + c];
        d += (q - p) ** 2;
        dot += p * q;
      }
      return k === 4 ? 2 * Math.acos(Math.min(1, Math.abs(dot))) : t.name.endsWith('.position') ? Math.sqrt(d) : 0;
    };
    const last = step(n - 1);
    return last > (k === 4 ? 0.5 : 0.1) && last > 3 * Math.max(step(n - 2), step(n - 3));
  });
  if (!jumps) return;
  for (const t of clip.tracks) {
    const n = t.times.length, k = t.getValueSize();
    if (n < 2 || t.times[n - 1] - t.times[n - 2] > 0.07) continue;
    for (let c = 0; c < k; c += 1) t.values[(n - 1) * k + c] = t.values[(n - 2) * k + c];
  }
}

/** A scene prop people can stand on: no skeleton, at least 4 m long and 2 m wide. */
function isDeck(root: THREE.Object3D): boolean {
  let skinned = false;
  root.traverse((o) => { skinned ||= (o as THREE.SkinnedMesh).isSkinnedMesh === true; });
  if (skinned) return false;
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return Math.max(size.x, size.z) > 4 && Math.min(size.x, size.z) > 2;
}

/**
 * How much of the pose before a blend is still there. In the original every picture takes the shown pose towards the new clip by
 * (0.1 + 0.9 u)^2, u being how far the blend time has run (0x00416cf0, 0x00417f90). That depends on the picture rate: 30 a second here
 * (our choice), so it looks the same at any rate.
 */
function blendLeft(t: number, seconds: number): number {
  const u = t / Math.max(1e-4, seconds);
  if (u >= 1) return 0;
  if (u <= 0) return 1;
  return Math.exp(((30 * seconds) / 0.9) * (blendSum(0.9 * u + 0.1) - blendSum(0.1)));
}

/** Integral of ln(1 - s^2): the pictures' shares multiplied up. */
function blendSum(s: number): number {
  return (1 + s) * Math.log(1 + s) - (1 - s) * Math.log(1 - s) - 2 * s;
}

