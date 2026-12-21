import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { CutsceneKeyframe } from '../core/types';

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
}

interface SceneSound {
  time: number;
  file: string;
  duration: number;
  volume: number;
}

interface SceneEvent {
  time: number;
  visible?: boolean;
  /** This actor takes actor `attachTo` (its actorId; 0 lets go) into the node `joint` of its model. */
  attachTo?: number;
  channel?: number;
  joint?: string;
}

interface SceneActorData {
  name: string;
  actorId?: number;
  class: string;
  model?: string;
  keys?: SceneKey[];
  clips?: SceneClip[];
  sounds?: SceneSound[];
  events?: SceneEvent[];
  /** Pose while no clip plays (never the bind pose): this clip, held at `time`. */
  rest?: { clip: string; time: number };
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
}

interface Caption {
  from: number;
  to: number;
  speaker: string;
  text: string;
}

/** Friendly people who stay where the last scene of a chain leaves them (Julian in Ruined Village, the slaves...). */
const STAYS = /julian|villager|slave|tuiri|lady/i;

/** Actor names that are part of the scene's machinery, not people who speak. */
const SILENT = /roar|effect|timer|camera|sound|particles/i;

/**
 * The game has no subtitle text: each voice file is named after the first words of its line
 * ("02_hail_form_one_once_known_as"). The caption shows those words, so the player knows who speaks.
 */
export function captionFromFile(file: string): string {
  const base = file.split('/').pop()?.replace(/\.wav$/i, '') ?? '';
  const words = base.replace(/^\d+[a-z]?_/, '').replace(/_/g, ' ').trim();
  if (!words) {
    return '';
  }
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}…`;
}

/** Plays the actors, voices and captions of a scene; CutscenePlayer moves the camera along its keyframes. */
export class ScenePlayer {
  private readonly actors: LiveActor[] = [];
  private readonly sounds: { at: number; file: string; volume: number }[] = [];
  private readonly captions: Caption[] = [];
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
    private readonly playVoice: (file: string, volume: number) => () => void,
    private readonly keepIn: THREE.Group | null = null,
  ) {}

  /** Where an actor of this class stands at the end of the scene: its last key. */
  static finalPose(data: SceneData, cls: string): { position: [number, number, number]; rotation: [number, number, number, number] } | null {
    const actor = data.actors.find((a) => a.class === cls && a.keys?.length);
    const last = actor?.keys?.[actor.keys.length - 1];
    return last ? { position: last.position, rotation: last.rotation } : null;
  }

  async load(assets: IAssetProvider, data: SceneData): Promise<void> {
    this.data = data;
    this.group.name = `scene:${data.id}`;
    for (const actor of data.actors) {
      let root: THREE.Object3D | null = null;
      let mixer: THREE.AnimationMixer | null = null;
      const actions = new Map<string, THREE.AnimationAction>();
      if (actor.model && (actor.keys?.length || actor.place)) {
        const gltf = await assets.loadGltf(actor.model);
        if (gltf) {
          root = SkeletonUtils.clone(gltf.scene);
          root.visible = false;
          this.group.add(root);
          if (gltf.animations.length) {
            mixer = new THREE.AnimationMixer(root);
            for (const clip of gltf.animations) {
              actions.set(clip.name, mixer.clipAction(clip));
            }
          }
          if (actor.place) {
            root.position.set(...actor.place.position);
            root.rotation.set(...actor.place.rotation);
          }
        }
      }
      const rest = (actor.rest && actions.get(actor.rest.clip)) || null;
      if (rest && mixer && actor.rest) {
        rest.play();
        rest.paused = true;
        rest.time = actor.rest.time;
        mixer.update(0);
      }
      // Seen from the start unless the scene shows the actor later (its first visibility event is "visible").
      const firstShow = (actor.events ?? []).find((e) => typeof e.visible === 'boolean');
      const visible = !firstShow || firstShow.visible === false || firstShow.time <= 0;
      this.actors.push({ data: actor, root, mixer, actions, nextClip: 0, nextEvent: 0, visible, rest, heldBy: null, holding: new Map() });
      for (const s of actor.sounds ?? []) {
        this.sounds.push({ at: s.time, file: s.file, volume: s.volume });
        const text = SILENT.test(actor.name) || !/^\d/.test(s.file.split('/').pop() ?? '') ? '' : captionFromFile(s.file);
        if (text) {
          this.captions.push({ from: s.time, to: s.time + Math.max(2, s.duration), speaker: actor.name, text });
        }
      }
    }
    this.sounds.sort((a, b) => a.at - b.at);
    this.scene.add(this.group);
  }

  update(t: number, dt: number): void {
    while (this.nextSound < this.sounds.length && this.sounds[this.nextSound].at <= t) {
      const s = this.sounds[this.nextSound++];
      this.stops.push(this.playVoice(s.file, s.volume));
    }
    for (const a of this.actors) {
      this.updateActor(a, t, dt);
    }
    const caption = this.captions.find((c) => t >= c.from && t < c.to);
    const text = caption ? `${caption.speaker}: ${caption.text}` : '';
    if (this.captionEl.textContent !== text) {
      this.captionEl.textContent = text;
      this.captionEl.hidden = !text;
    }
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
    }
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
    a.root.visible = a.visible && t >= keys[0].time;
    if (!a.root.visible) {
      return;
    }
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].time <= t) {
      i += 1;
    }
    const k0 = keys[i];
    const k1 = keys[Math.min(i + 1, keys.length - 1)];
    // A "cut" key is a jump: hold the previous pose until its time comes.
    const u = k1 === k0 || k1.curve === 'cut' ? 0 : Math.min(1, (t - k0.time) / Math.max(1e-4, k1.time - k0.time));
    a.root.position.set(
      k0.position[0] + (k1.position[0] - k0.position[0]) * u,
      k0.position[1] + (k1.position[1] - k0.position[1]) * u,
      k0.position[2] + (k1.position[2] - k0.position[2]) * u,
    );
    _q0.set(...k0.rotation);
    _q1.set(...k1.rotation);
    a.root.quaternion.slerpQuaternions(_q0, _q1, u);
    this.playClips(a, t, dt);
  }

  private playClips(a: LiveActor, t: number, dt: number): void {
    const clips = a.data.clips ?? [];
    while (a.mixer && a.nextClip < clips.length && clips[a.nextClip].time <= t) {
      const c = clips[a.nextClip++];
      const next = a.actions.get(c.clip);
      if (next) {
        // Never blend with the bind pose (the T-pose): a fade-in needs another clip to fade from.
        if (next.isRunning() && next !== a.rest && next.getEffectiveWeight() > 0.5) {
          next.time = 0; // the clip it already plays starts again: rewind it, no fade from zero
          next.setEffectiveTimeScale(c.speed || 1);
          continue;
        }
        let fading = false;
        for (const other of a.actions.values()) {
          if (other !== next && other !== a.rest && other.isRunning() && other.getEffectiveWeight() > 0) {
            other.fadeOut(0.2);
            fading = true;
          }
        }
        next.reset().setEffectiveTimeScale(c.speed || 1).setEffectiveWeight(1).play();
        if (a.rest && a.rest !== next) {
          // Blend out of the held rest pose instead of out of the bind pose.
          a.rest.paused = false;
          a.rest.crossFadeTo(next, 0.2, false);
        } else if (fading) {
          next.fadeIn(0.2);
        }
        a.rest = null;
      }
    }
    a.mixer?.update(dt);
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

  dispose(): void {
    if (this.keepIn && this.data) {
      const end = this.data.duration;
      for (const a of this.actors) {
        if (!a.root || !STAYS.test(`${a.data.class} ${a.data.name}`)) {
          continue;
        }
        // Also when skipped: play events and keys to the end, and hold the last clip on its last frame.
        this.updateActor(a, end + 1, 0);
        if (!a.root.visible) {
          continue;
        }
        const clips = a.data.clips ?? [];
        const last = clips.length ? a.actions.get(clips[clips.length - 1].clip) : undefined;
        if (a.mixer && last) {
          a.mixer.stopAllAction();
          last.reset().play();
          last.time = last.getClip().duration * 0.999;
          a.mixer.update(0);
        }
        this.keepIn.attach(a.root);
      }
    }
    for (const stop of this.stops) {
      stop();
    }
    this.stops.length = 0;
    for (const a of this.actors) {
      a.mixer?.stopAllAction();
    }
    this.scene.remove(this.group);
    this.captionEl.textContent = '';
    this.captionEl.hidden = true;
  }
}

const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
