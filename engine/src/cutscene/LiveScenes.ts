import * as THREE from 'three';
import { catmullRom } from './CutscenePlayer';
import type { SceneData } from './ScenePlayer';

type SceneActor = SceneData['actors'][number];
type SceneKey = NonNullable<SceneActor['keys']>[number];

export interface LiveSceneHooks {
  /** The level object `entity` is at this place now (null rotation: it turns as it likes); null: the scene lets go of it. */
  lead(entity: string, position: THREE.Vector3 | null, rotation: THREE.Quaternion | null): void;
  /** Arokh flies the scene's way with this clip; null: he is himself again, where he is. False: Rynn rides him, he stays hers. */
  leadArokh(position: THREE.Vector3 | null, yaw: number, clip: string): boolean;
  message(objectId: number, message: number): void;
  playSound(file: string, volume: number, at: { x: number; y: number; z: number } | null): void;
}

interface Running {
  data: SceneData;
  t: number;
  sent: Set<object>;
  /** Actors that a newer scene has taken over. */
  lost: Set<SceneActor>;
}

/**
 * Scenes without a camera of their own. In the original every scene ("sequence") moves the level's own objects, and only one that
 * holds camera keys takes the picture over; the others run while the game goes on (their run state is "keep"). Arokh lands beside Rynn
 * in the Grotto (58) and the Volcano (370, 371), platforms and lifts carry her (381, 117), lights lead the way.
 * Inferred: a new scene that moves the same object takes it over; after the last key an object stays where the key put it.
 */
export class LiveScenes {
  private running: Running[] = [];
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _r = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();

  constructor(private readonly hooks: LiveSceneHooks) {}

  /** `from`: a loaded game goes on in the middle of it (what came before has been said and done). */
  start(data: SceneData, from = 0): void {
    this.running = this.running.filter((r) => r.data.id !== data.id);
    for (const r of this.running) {
      for (const a of r.data.actors) if (data.actors.some((b) => b.object !== null && b.object !== undefined && b.object === a.object)) r.lost.add(a);
    }
    const sent = new Set<object>();
    for (const a of data.actors) for (const e of [...(a.sounds ?? []), ...(a.events ?? [])]) if (from > 0 && e.time <= from) sent.add(e);
    this.running.push({ data, t: from, sent, lost: new Set() });
  }

  isRunning(id: string): boolean {
    return this.running.some((r) => r.data.id === id);
  }

  clear(): void {
    this.running = [];
  }

  /** The scenes under way and how far they are (saved). */
  getState(): Array<[string, number]> {
    return this.running.map((r) => [r.data.id, r.t]);
  }

  fixedUpdate(dt: number): void {
    for (const r of this.running.slice()) {
      r.t += dt;
      const over = r.t >= r.data.duration;
      for (const a of r.data.actors) {
        if (r.lost.has(a)) continue;
        for (const s of a.sounds ?? []) {
          if (s.time <= r.t && !r.sent.has(s)) {
            r.sent.add(s);
            if (s.time > r.t - 0.5) this.hooks.playSound(s.file, s.volume, s.everywhere ? null : this.placeOf(a, r.t));
          }
        }
        for (const e of a.events ?? []) {
          if (typeof e.message !== 'number' || e.time > r.t || r.sent.has(e)) continue;
          r.sent.add(e);
          if (typeof a.object === 'number') this.hooks.message(a.object, e.message);
        }
        this.move(a, r.t, over);
      }
      if (over) this.running = this.running.filter((x) => x !== r);
    }
  }

  private move(a: SceneActor, t: number, over: boolean): void {
    // Some keys turn only, or move only (their other half is "not set" in the original's flags).
    const keys = (a.keys ?? []).filter((k) => k.position);
    if (!keys.length || !a.entity || t < keys[0].time) return;
    const turned = this.poseAt(keys, t);
    if (/^dragon$/i.test(a.class ?? '')) {
      const clip = [...(a.clips ?? [])].reverse().find((c) => c.time <= t)?.clip ?? 'fly';
      const yaw = this._e.setFromQuaternion(this._q, 'YXZ').y;
      const his = this.hooks.leadArokh(this._p, yaw, clip);
      if (over && his) this.hooks.leadArokh(null, yaw, clip);
      return;
    }
    this.hooks.lead(a.entity, this._p, turned ? this._q : null);
    if (over) this.hooks.lead(a.entity, null, null);
  }

  /** Where an actor is heard: on its way, else where it lies; one without either (the camera) is heard as it is. */
  private placeOf(a: SceneActor, t: number): THREE.Vector3 | null {
    const keys = (a.keys ?? []).filter((k) => k.position);
    if (/camera/i.test(a.class ?? a.name ?? '')) return null;
    if (keys.length) {
      this.poseAt(keys, t);
      return this._p.clone();
    }
    return a.place ? new THREE.Vector3(...a.place.position) : null;
  }

  /** -> whether the keys turn it at all; the pose is in _p and _q. */
  private poseAt(keys: SceneKey[], t: number): boolean {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].time <= t) i += 1;
    const k0 = keys[i];
    const k1 = keys[Math.min(i + 1, keys.length - 1)];
    const u = k1 === k0 || k1.curve === 'cut' ? 0 : Math.min(1, Math.max(0, (t - k0.time) / Math.max(1e-4, k1.time - k0.time)));
    if (k1.curve === 'spline' || k1.curve === 'spline_in') {
      catmullRom(this._p, keys[Math.max(0, i - 1)].position, k0.position, k1.position, keys[Math.min(keys.length - 1, i + 2)].position, u);
    } else {
      this._p.set(...k0.position).lerp(new THREE.Vector3(...k1.position), u);
    }
    if (!k0.rotation) return false;
    this._q.set(...k0.rotation);
    if (k1.rotation) this._q.slerp(this._r.set(...k1.rotation), u);
    return true;
  }
}
