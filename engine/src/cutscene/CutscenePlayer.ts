import * as THREE from 'three';
import { turnShare } from './KeyPath';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { EventBus } from '../core/EventBus';
import type {
  CutsceneData,
  LevelIntro,
  SpawnTransform,
} from '../core/types';
import type { ScenePlayer } from './ScenePlayer';

export type CutsceneCompleteCallback = (
  finalCamPos: THREE.Vector3,
  finalCamQuat: THREE.Quaternion,
  skipped: boolean,
) => void;

/** Time of the camera's last cut (two keys 1 ms apart) up to `t`; the start of the scene counts as one. */
function lastCut(track: CutsceneData, t: number): number {
  const frames = track.keyframes;
  for (let i = frames.length - 1; i > 0; i -= 1) {
    const p = frames[i - 1].position, q = frames[i].position, gap = frames[i].time - frames[i - 1].time;
    // (metres within a picture's time is a cut too: Volcano 9.1 at 12.33 s)
    if (frames[i].time <= t && (gap < 0.005 || (gap < 0.034 && Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 1))) return frames[i].time;
  }
  return 0;
}

export class CutscenePlayer {
  private readonly root: HTMLElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assetProvider: IAssetProvider;
  private readonly eventBus: EventBus;

  private activeKind: 'none' | 'video' | 'camera' = 'none';
  private activeTrack: CutsceneData | null = null;
  private activeElapsed = 0;
  private baseFov = 60;
  private onComplete: CutsceneCompleteCallback | null = null;

  private videoEl: HTMLVideoElement | null = null;
  private readonly barTop: HTMLDivElement;
  private readonly barBottom: HTMLDivElement;
  private readonly skipHint: HTMLDivElement;
  /** Who speaks and the first words of the line, for scenes with actors. */
  readonly caption: HTMLDivElement;
  private actors: ScenePlayer | null = null;

  // Pooled temporaries for zero-allocation keyframe interpolation.
  private readonly _posA = new THREE.Vector3();
  private readonly _posB = new THREE.Vector3();
  private readonly _lookA = new THREE.Vector3();
  private readonly _lookB = new THREE.Vector3();
  private readonly _interpPos = new THREE.Vector3();
  private readonly _interpLook = new THREE.Vector3();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);
  /** Collision ray (from, unit direction, max distance) → distance to the first wall, or Infinity. */
  private wallProbe: ((from: THREE.Vector3, dir: THREE.Vector3, max: number) => number) | null = null;
  private camPull = Infinity;
  private readonly _camDir = new THREE.Vector3();

  /** Lets scene cameras stay in front of walls (the original's paths were made for its own clipping). */
  setWallProbe(probe: (from: THREE.Vector3, dir: THREE.Vector3, max: number) => number): void {
    this.wallProbe = probe;
  }

  /**
   * The camera keeps its original path and target, but where a wall lies between the target and the camera it moves
   * in along that line to just in front of the wall; it eases back out once the way is clear.
   */
  private keepCameraOutOfWalls(dt: number): void {
    if (!this.wallProbe) {
      return;
    }
    this._camDir.subVectors(this._interpPos, this._interpLook);
    const full = this._camDir.length();
    if (full < 0.6) {
      return;
    }
    this._camDir.divideScalar(full);
    const MARGIN = 0.35;
    const START = 0.5; // a target inside a wall or a model's collision must not pull the camera onto it
    this._camOrigin.copy(this._interpLook).addScaledVector(this._camDir, START);
    const hit = this.wallProbe(this._camOrigin, this._camDir, full - START);
    // A surface within a metre past that is the subject's own ground or wall: pulling onto it would be a jump cut.
    const allowed = Number.isFinite(hit) && hit > 1 ? START + hit - MARGIN : Infinity;
    if (allowed < this.camPull) {
      this.camPull = allowed; // in at once: never show the inside of a wall
    } else if (Number.isFinite(this.camPull)) {
      this.camPull = Math.min(allowed, this.camPull + Math.max(1, this.camPull) * 3 * dt);
    }
    if (this.camPull < full) {
      this._interpPos.copy(this._interpLook).addScaledVector(this._camDir, this.camPull);
    } else {
      this.camPull = Infinity;
    }
  }

  private readonly _camOrigin = new THREE.Vector3();
  private readonly _lookMat = new THREE.Matrix4();
  private readonly _finalQuat = new THREE.Quaternion();

  constructor(
    root: HTMLElement,
    camera: THREE.PerspectiveCamera,
    assetProvider: IAssetProvider,
    eventBus: EventBus,
  ) {
    this.root = root;
    this.camera = camera;
    this.assetProvider = assetProvider;
    this.eventBus = eventBus;
    this.baseFov = camera.fov;

    this.barTop = document.createElement('div');
    this.barTop.className = 'cutscene-bar-top';

    this.barBottom = document.createElement('div');
    this.barBottom.className = 'cutscene-bar-bottom';

    this.skipHint = document.createElement('div');
    this.skipHint.className = 'cutscene-skip-hint';
    this.skipHint.textContent = 'ESC / SPACE — Skip';

    this.root.appendChild(this.barTop);
    this.root.appendChild(this.barBottom);
    this.root.appendChild(this.skipHint);

    this.caption = document.createElement('div');
    this.caption.className = 'cutscene-caption';
    this.caption.hidden = true;
    this.root.appendChild(this.caption);
  }

  /** An in-level scene: its camera track plus actors, voices and captions (NPC meetings and the like). */
  /** onAbort: the scene was stopped from outside (another level or save loads) and will never complete. */
  playScene(track: CutsceneData, actors: ScenePlayer, onComplete: CutsceneCompleteCallback, onAbort: (() => void) | null = null): void {
    this.stopInternal(false, false);
    this.onAbort = onAbort;
    this.onComplete = onComplete;
    this.actors = actors;
    this.startCameraTrack(track);
  }

  private onAbort: (() => void) | null = null;

  /** Ends whatever plays without completing it. */
  abort(): void {
    this.stopInternal(false, false);
  }

  private sceneTime = 0;

  /** The second of the scene that is on. */
  getTime(): number {
    return this.sceneTime;
  }

  isPlaying(): boolean {
    return this.activeKind !== 'none';
  }

  canSkip(): boolean {
    if (this.activeKind === 'video') {
      return true;
    }
    if (this.activeKind === 'camera' && this.activeTrack) {
      return this.activeTrack.skippable !== false;
    }
    return false;
  }

  async playIntro(
    intro: LevelIntro | undefined,
    spawn: SpawnTransform,
    fallbackStrategy: string,
    onComplete: CutsceneCompleteCallback,
  ): Promise<void> {
    this.stopInternal(false, false);
    this.onComplete = onComplete;

    // Priority 1: HTML5 <video> if declared and present in any asset layer.
    if (intro?.video) {
      const videoUrl = await this.assetProvider.resolveUrl(intro.video);
      if (videoUrl) {
        const started = await this.startVideo(videoUrl, intro, spawn, fallbackStrategy);
        if (started) {
          return;
        }
      }
    }

    // Priority 2: Declared cutscene.json camera track.
    if (intro?.cutscene) {
      const track = await this.assetProvider.loadJson<CutsceneData>(intro.cutscene);
      if (track && Array.isArray(track.keyframes) && track.keyframes.length >= 2) {
        this.startCameraTrack(track);
        return;
      }
    }

    // Priority 3: Procedural establishing camera flythrough when fallback permits.
    if (fallbackStrategy === 'camera_json') {
      this.startCameraTrack(this.buildFallbackTrack(spawn));
      return;
    }

    this.finish(false);
  }

  skip(): void {
    if (!this.isPlaying() || !this.canSkip()) {
      return;
    }
    this.finish(true);
  }

  update(dt: number): void {
    if (this.activeKind !== 'camera' || !this.activeTrack) {
      return;
    }

    this.activeElapsed += dt;
    const track = this.activeTrack;
    const duration = Math.max(0.01, track.duration);
    const t = Math.min(duration, this.activeElapsed);

    if (track.keyframes.length >= 2) {
      this.evaluateTrack(track, t, dt);
    }
    this.sceneTime = t;
    this.actors?.update(t, dt, t - lastCut(track, t));

    if (this.activeElapsed >= duration) {
      this.finish(false);
    }
  }

  dispose(): void {
    this.stopInternal(false, false);
    this.root.replaceChildren();
  }

  private async startVideo(
    url: string,
    intro: LevelIntro | undefined,
    spawn: SpawnTransform,
    fallbackStrategy: string,
  ): Promise<boolean> {
    this.cleanupVideo();

    const video = document.createElement('video');
    video.className = 'cutscene-video';
    video.src = url;
    video.playsInline = true;
    video.autoplay = true;
    video.controls = false;
    this.videoEl = video;
    this.root.insertBefore(video, this.barTop);

    const handleEnded = (): void => {
      if (this.videoEl === video) {
        this.finish(false);
      }
    };

    const handleError = (): void => {
      if (this.videoEl !== video) {
        return;
      }
      console.warn(`[Cutscene] Video playback failed for "${url}", falling back to camera track.`);
      this.cleanupVideo();
      void this.fallbackAfterVideoFailure(intro, spawn, fallbackStrategy);
    };

    video.addEventListener('ended', handleEnded, { once: true });
    video.addEventListener('error', handleError, { once: true });

    this.activeKind = 'video';
    this.barTop.style.display = 'none';
    this.barBottom.style.display = 'none';
    this.skipHint.style.display = 'block';
    this.root.classList.add('active');
    this.eventBus.emit('cutscene:start', { kind: 'video' });

    try {
      await video.play();
      return true;
    } catch {
      // Retry muted to satisfy strict autoplay policies.
      try {
        video.muted = true;
        await video.play();
        return true;
      } catch {
        this.cleanupVideo();
        this.activeKind = 'none';
        this.root.classList.remove('active');
        return false;
      }
    }
  }

  private async fallbackAfterVideoFailure(
    intro: LevelIntro | undefined,
    spawn: SpawnTransform,
    fallbackStrategy: string,
  ): Promise<void> {
    if (intro?.cutscene) {
      const track = await this.assetProvider.loadJson<CutsceneData>(intro.cutscene);
      if (track && Array.isArray(track.keyframes) && track.keyframes.length >= 2) {
        this.startCameraTrack(track);
        return;
      }
    }
    if (fallbackStrategy === 'camera_json') {
      this.startCameraTrack(this.buildFallbackTrack(spawn));
      return;
    }
    this.finish(false);
  }

  private startCameraTrack(track: CutsceneData): void {
    this.cleanupVideo();
    this.activeKind = 'camera';
    this.activeTrack = track;
    this.activeElapsed = 0;
    this.barTop.style.display = 'block';
    this.barBottom.style.display = 'block';
    this.skipHint.style.display = track.skippable !== false ? 'block' : 'none';
    this.root.classList.add('active');
    if (track.keyframes.length >= 2) {
      this.camPull = Infinity;
      this.evaluateTrack(track, 0, 0);
    }
    this.eventBus.emit('cutscene:start', { kind: 'camera' });
  }

  private buildFallbackTrack(spawn: SpawnTransform): CutsceneData {
    const sx = spawn.position[0];
    const sy = spawn.position[1];
    const sz = spawn.position[2];
    const sinY = Math.sin(spawn.rotationY);
    const cosY = Math.cos(spawn.rotationY);

    return {
      id: 'fallback_intro',
      duration: 3.5,
      skippable: true,
      keyframes: [
        {
          time: 0.0,
          position: [sx + cosY * 7.5 + sinY * 8.0, sy + 6.2, sz - sinY * 7.5 + cosY * 8.0],
          lookAt: [sx - sinY * 2.0, sy + 1.2, sz - cosY * 2.0],
          fov: 56,
        },
        {
          time: 3.5,
          position: [sx + sinY * 4.2, sy + 2.6, sz + cosY * 4.2],
          lookAt: [sx, sy + 1.45, sz],
          fov: this.baseFov,
        },
      ],
    };
  }

  private evaluateTrack(track: CutsceneData, t: number, dt: number): void {
    const frames = track.keyframes;
    let i0 = 0;
    let i1 = frames.length - 1;
    for (let i = 0; i < frames.length - 1; i += 1) {
      if (t >= frames[i].time && t <= frames[i + 1].time) {
        i0 = i;
        i1 = i + 1;
        break;
      }
    }

    const k0 = frames[i0] as SceneCameraKey;
    const k1 = frames[i1] as SceneCameraKey;
    const span = Math.max(1e-5, k1.time - k0.time);
    const rawU = Math.max(0, Math.min(1, (t - k0.time) / span));
    // An original scene camera (keys with the original rotation) moves as its keys say: linear, or a spline through its
    // neighbours; cuts are two keys 1 ms apart. Only the made-up level intro flights ease in and out.
    const original = !!k0.rotation && !!k1.rotation;
    const u = original ? rawU : rawU * rawU * (3 - 2 * rawU);

    this._posA.set(k0.position[0], k0.position[1], k0.position[2]);
    this._posB.set(k1.position[0], k1.position[1], k1.position[2]);
    if (original && (k1.curve === 'spline' || k1.curve === 'spline_in')) {
      const p0 = (frames[Math.max(0, i0 - 1)] as SceneCameraKey).position;
      // The neighbour behind is the next key itself: before a cut it is not the same place held until the cut (1 ms before it). After the last
      // key there is none: a straight line (drakan.exe 0x0042dac0, see KeyPath.ts).
      const held = frames[i1 + 2] && frames[i1 + 2].time - frames[i1 + 1].time < 0.0015, p3 = frames[held ? i1 + 2 : i1 + 1] as SceneCameraKey | undefined;
      if (p3 && !(i1 + 1 === frames.length - 1 && same(p3.position, k1.position))) catmullRom(this._interpPos, p0, k0.position, k1.position, p3.position, u);
      else this._interpPos.lerpVectors(this._posA, this._posB, u);
    } else {
      this._interpPos.lerpVectors(this._posA, this._posB, u);
    }
    this.camera.position.copy(this._interpPos);

    if (original) {
      // The original's own camera rotation (with its roll), not a look-at point with a forced upright view.
      _qa.set(...k0.rotation!);
      _qb.set(...k1.rotation!);
      this.camera.quaternion.slerpQuaternions(_qa, _qb, turnShare(k1.curve, u));
    } else {
      this._lookA.set(k0.lookAt[0], k0.lookAt[1], k0.lookAt[2]);
      this._lookB.set(k1.lookAt[0], k1.lookAt[1], k1.lookAt[2]);
      this._interpLook.lerpVectors(this._lookA, this._lookB, u);
      this.keepCameraOutOfWalls(dt); // made-up flights only: the original's paths were placed inside the map
      this.camera.position.copy(this._interpPos);
      this._lookMat.lookAt(this._interpPos, this._interpLook, this._worldUp);
      this._finalQuat.setFromRotationMatrix(this._lookMat);
      this.camera.quaternion.copy(this._finalQuat);
    }

    const nextFov = k0.fov + (k1.fov - k0.fov) * u;
    if (Math.abs(this.camera.fov - nextFov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private finish(skipped: boolean): void {
    const callback = this.onComplete;
    this.stopInternal(true, skipped);
    if (callback) {
      callback(this.camera.position, this.camera.quaternion, skipped);
    }
  }

  private stopInternal(emitEnd: boolean, skipped: boolean): void {
    const wasPlaying = this.activeKind !== 'none';
    const aborted = this.onComplete ? this.onAbort : null; // finish() takes onComplete first
    this.onAbort = null;
    this.cleanupVideo();
    this.activeKind = 'none';
    this.activeTrack = null;
    this.activeElapsed = 0;
    this.onComplete = null;
    this.actors?.dispose();
    this.actors = null;
    this.root.classList.remove('active');

    if (Math.abs(this.camera.fov - this.baseFov) > 0.05) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }

    if (emitEnd && wasPlaying) {
      this.eventBus.emit('cutscene:end', { skipped });
    }
    aborted?.();
  }

  private cleanupVideo(): void {
    if (!this.videoEl) {
      return;
    }
    this.videoEl.pause();
    this.videoEl.removeAttribute('src');
    this.videoEl.load();
    this.videoEl.remove();
    this.videoEl = null;
  }
}

/** A scene camera key as exported from the original: its rotation and how the camera reaches it. */
type SceneCameraKey = CutsceneData['keyframes'][number] & {
  rotation?: [number, number, number, number];
  curve?: 'linear' | 'spline' | 'spline_in';
};

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

/** Centripetal-free uniform Catmull-Rom between b and c (a and d the neighbours), u in 0..1. */
const same = (a: readonly number[], b: readonly number[]): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export function catmullRom(
  out: THREE.Vector3,
  a: readonly number[],
  b: readonly number[],
  c: readonly number[],
  d: readonly number[],
  u: number,
): void {
  const u2 = u * u;
  const u3 = u2 * u;
  const v = [0, 1, 2].map(
    (i) => 0.5 * (2 * b[i] + (-a[i] + c[i]) * u + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * u2 + (-a[i] + 3 * b[i] - 3 * c[i] + d[i]) * u3),
  );
  out.set(v[0], v[1], v[2]);
}
