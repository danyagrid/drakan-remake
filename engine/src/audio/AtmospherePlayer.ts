import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { Vec3Tuple } from '../core/types';
import type { MusicPlayerHandle } from './MusicPlayer';

/** Schema emitted by `pipeline/exporter/scene.py` (`levels/<level_id>/atmosphere.json`). */
export interface AtmosphereSoundSpec {
  node: number;
  class: string;
  position: Vec3Tuple;
  files: string[];
  playMode?: number | string | null;
  period: number;
  periodDeviation: number;
  location?: number | string | null;
  triggered: boolean;
}

export interface AtmosphereReverbSpec {
  node: number;
  name: string;
  position: Vec3Tuple;
  preset: number | string;
  volume: number;
  decaySeconds: number;
  damping: number;
  localized: boolean;
}

export interface AtmosphereAmbientTransitionSpec {
  node: number;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  slot: number;
  scale: Vec3Tuple;
  front: string | null;
  back: string | null;
}

export interface AtmosphereCurrentSpec {
  node: number;
  class: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  speed: number;
  usage?: number | string | null;
  next: number[];
}

export interface AtmosphereMusicZoneSpec {
  node: number;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
  songs: [number, number];
  fadeIn: [number, number];
  fadeOut: [number, number];
  initialState?: number | string | null;
}

export interface AtmosphereData {
  sounds: AtmosphereSoundSpec[];
  lights?: unknown[];
  reverb: AtmosphereReverbSpec[];
  ambientTransitions: AtmosphereAmbientTransitionSpec[];
  currents: AtmosphereCurrentSpec[];
  music: AtmosphereMusicZoneSpec[];
  sky?: unknown | null;
  layers?: unknown[];
}

export interface ActiveMusicZone {
  node: number;
  songId: number;
  fadeInSec: number;
  fadeOutSec: number;
}

export interface AtmospherePlayerOptions {
  /** Optional shared AudioContext provider (e.g. `() => audioManager.getContext()`). */
  getContext?: () => AudioContext | null;
  /** Optional MusicPlayer instance notified when entering a music zone. */
  musicPlayer?: MusicPlayerHandle | null;
  /** Optional callback fired whenever the active music zone changes. */
  onMusicZoneChange?: (zone: ActiveMusicZone | null) => void;
  /** Initial atmosphere volume in [0, 1] (default 0.7). */
  initialVolume?: number;
  /** Initial mute state (default false). */
  muted?: boolean;
}

export interface AtmospherePlayerHandle {
  readonly levelId: string;
  readonly loaded: boolean;
  loadLevel(levelId: string): Promise<boolean>;
  unloadLevel(): void;
  update(
    dt: number,
    listenerPos: Readonly<THREE.Vector3>,
    listenerForward?: Readonly<THREE.Vector3>,
    listenerUp?: Readonly<THREE.Vector3>,
  ): void;
  triggerSoundNode(nodeId: number): void;
  sampleCurrentAt(position: Readonly<THREE.Vector3>, outVelocity: THREE.Vector3): boolean;
  getActiveMusicZone(): Readonly<ActiveMusicZone> | null;
  setVolume(volume: number): void;
  getVolume(): number;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  dispose(): void;
}

interface SoundRuntime {
  spec: AtmosphereSoundSpec;
  isLoop: boolean;
  timer: number;
  active: boolean;
  loading: boolean;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  panner: PannerNode | null;
}

interface AmbientSlotRuntime {
  slot: number;
  currentPath: string;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
}

interface CurrentRuntime {
  spec: AtmosphereCurrentSpec;
  dirX: number;
  dirY: number;
  dirZ: number;
  radiusSq: number;
}

const LOOP_ACTIVATE_DIST_SQ = 28 * 28;
const LOOP_STOP_DIST_SQ = 34 * 34;
const ONESHOT_MAX_DIST_SQ = 30 * 30;
const SOUND_CHECK_INTERVAL_SEC = 0.2;
const DEFAULT_ZONE_HALF_EXTENT = 4.0;
const MAX_ACTIVE_LOOPS = 12;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function stopLoopNodes(
  source: AudioBufferSourceNode | null,
  gain: GainNode | null,
  panner: PannerNode | null = null,
): void {
  if (source) {
    try {
      source.stop();
    } catch {
      // Already ended.
    }
    try {
      source.disconnect();
    } catch {
      // Ignore.
    }
  }
  if (gain) {
    try {
      gain.disconnect();
    } catch {
      // Ignore.
    }
  }
  if (panner) {
    try {
      panner.disconnect();
    } catch {
      // Ignore.
    }
  }
}

/**
 * Lazy per-level Web Audio 3D atmosphere, ambient transition, current-query, and music-zone player
 * matching `levels/<level_id>/atmosphere.json` from `pipeline/exporter/scene.py`.
 * Clears all level-scoped audio buffers cleanly on `unloadLevel()` / level switches.
 */
export function createAtmospherePlayer(
  assets: IAssetProvider,
  options: AtmospherePlayerOptions = {},
): AtmospherePlayerHandle {
  const getExternalContext = options.getContext ?? null;
  const musicPlayer = options.musicPlayer ?? null;
  const onMusicZoneChange = options.onMusicZoneChange ?? null;

  let ownedCtx: AudioContext | null = null;
  let boundCtx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let volume = clamp01(options.initialVolume ?? 0.7);
  let muted = Boolean(options.muted);
  let disposed = false;

  let activeLevelId = '';
  let loaded = false;
  let loadSeq = 0;
  let checkTimer = 0;
  let activeLoopCount = 0;

  let data: AtmosphereData | null = null;
  const soundRuntimes: SoundRuntime[] = [];
  const soundByNode = new Map<number, SoundRuntime>();
  const ambientSlots = new Map<number, AmbientSlotRuntime>();
  const currentRuntimes: CurrentRuntime[] = [];
  const bufferCache = new Map<string, AudioBuffer | null>();
  const bufferInflight = new Map<string, Promise<AudioBuffer | null>>();

  let hasActiveZone = false;
  const _activeZone: ActiveMusicZone = { node: -1, songId: 0, fadeInSec: 1.2, fadeOutSec: 1.0 };

  // Pre-allocated scratch math objects (zero allocations inside update() / sampleCurrentAt()).
  const _delta = new THREE.Vector3();
  const _local = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _quat = new THREE.Quaternion();
  const _invQuat = new THREE.Quaternion();
  const _dir = new THREE.Vector3();

  const syncMasterGain = (): void => {
    if (!masterGain || !boundCtx) {
      return;
    }
    const target = muted ? 0 : volume;
    try {
      masterGain.gain.setTargetAtTime(target, boundCtx.currentTime, 0.05);
    } catch {
      masterGain.gain.value = target;
    }
  };

  const ensureAudioGraph = (): AudioContext | null => {
    if (disposed || typeof window === 'undefined') {
      return null;
    }
    let ctx: AudioContext | null = null;
    if (getExternalContext) {
      ctx = getExternalContext();
    } else {
      if (!ownedCtx) {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtxCtor) {
          return null;
        }
        try {
          ownedCtx = new AudioCtxCtor();
        } catch {
          return null;
        }
      }
      ctx = ownedCtx;
    }

    if (!ctx) {
      return null;
    }

    if (boundCtx !== ctx) {
      boundCtx = ctx;
      try {
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : volume;
        masterGain.connect(ctx.destination);
      } catch {
        masterGain = null;
        return null;
      }
    }
    return ctx;
  };

  const loadBuffer = (path: string, ctx: AudioContext, levelToken: number): Promise<AudioBuffer | null> => {
    if (bufferCache.has(path)) {
      return Promise.resolve(bufferCache.get(path) ?? null);
    }
    const inflight = bufferInflight.get(path);
    if (inflight) {
      return inflight;
    }
    const task = assets
      .loadAudioBuffer(path, ctx)
      .catch(() => null)
      .then((buf) => {
        bufferInflight.delete(path);
        if (!disposed && loadSeq === levelToken) {
          bufferCache.set(path, buf);
        }
        return buf;
      });
    bufferInflight.set(path, task);
    return task;
  };

  const stopSoundRuntime = (rt: SoundRuntime): void => {
    if (!rt.active) {
      return;
    }
    rt.active = false;
    activeLoopCount = Math.max(0, activeLoopCount - 1);
    stopLoopNodes(rt.source, rt.gain, rt.panner);
    rt.source = null;
    rt.gain = null;
    rt.panner = null;
  };

  const startLoopSound = (rt: SoundRuntime): void => {
    if (rt.active || rt.loading || activeLoopCount >= MAX_ACTIVE_LOOPS || !rt.spec.files.length) {
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx || !masterGain || ctx.state !== 'running') {
      return;
    }
    const path = rt.spec.files[0];
    const token = loadSeq;
    rt.loading = true;
    void loadBuffer(path, ctx, token).then((buffer) => {
      rt.loading = false;
      if (!buffer || disposed || token !== loadSeq || !masterGain || rt.active) {
        return;
      }
      if (activeLoopCount >= MAX_ACTIVE_LOOPS) {
        return;
      }
      try {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.65, ctx.currentTime + 0.35);

        let panner: PannerNode | null = null;
        if (typeof ctx.createPanner === 'function') {
          panner = ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'inverse';
          panner.refDistance = 3;
          panner.maxDistance = 32;
          panner.rolloffFactor = 1.2;
          panner.positionX.value = rt.spec.position[0];
          panner.positionY.value = rt.spec.position[1];
          panner.positionZ.value = rt.spec.position[2];
          source.connect(gain);
          gain.connect(panner);
          panner.connect(masterGain);
        } else {
          source.connect(gain);
          gain.connect(masterGain);
        }

        source.start();
        rt.source = source;
        rt.gain = gain;
        rt.panner = panner;
        rt.active = true;
        activeLoopCount += 1;
      } catch {
        // Ignore node setup failures on constrained browsers.
      }
    });
  };

  const playOneShotSound = (rt: SoundRuntime): void => {
    if (!rt.spec.files.length) {
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx || !masterGain || ctx.state !== 'running' || muted) {
      return;
    }
    const idx =
      rt.spec.files.length === 1 ? 0 : Math.floor(Math.random() * rt.spec.files.length);
    const path = rt.spec.files[idx];
    const token = loadSeq;
    void loadBuffer(path, ctx, token).then((buffer) => {
      if (!buffer || disposed || token !== loadSeq || !masterGain || muted) {
        return;
      }
      try {
        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const gain = ctx.createGain();
        gain.gain.value = 0.65;

        if (typeof ctx.createPanner === 'function') {
          const panner = ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'inverse';
          panner.refDistance = 3;
          panner.maxDistance = 32;
          panner.rolloffFactor = 1.2;
          panner.positionX.value = rt.spec.position[0];
          panner.positionY.value = rt.spec.position[1];
          panner.positionZ.value = rt.spec.position[2];
          source.connect(gain);
          gain.connect(panner);
          panner.connect(masterGain);
          source.onended = () => stopLoopNodes(null, gain, panner);
        } else {
          source.connect(gain);
          gain.connect(masterGain);
          source.onended = () => stopLoopNodes(null, gain);
        }
        source.start();
      } catch {
        // Silent fallback on playback error.
      }
    });
  };

  const triggerSoundNode = (nodeId: number): void => {
    const rt = soundByNode.get(nodeId);
    if (!rt) {
      return;
    }
    if (rt.isLoop) {
      startLoopSound(rt);
    } else {
      playOneShotSound(rt);
    }
  };

  const switchAmbientSlot = (slot: number, path: string): void => {
    let entry = ambientSlots.get(slot);
    if (entry && entry.currentPath === path) {
      return;
    }
    if (entry) {
      stopLoopNodes(entry.source, entry.gain);
      entry.source = null;
      entry.gain = null;
      entry.currentPath = path;
    } else {
      entry = { slot, currentPath: path, source: null, gain: null };
      ambientSlots.set(slot, entry);
    }

    const ctx = ensureAudioGraph();
    if (!ctx || !masterGain || ctx.state !== 'running') {
      return;
    }
    const token = loadSeq;
    const slotEntry = entry;
    void loadBuffer(path, ctx, token).then((buffer) => {
      if (!buffer || disposed || token !== loadSeq || !masterGain || slotEntry.currentPath !== path) {
        return;
      }
      try {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.45, ctx.currentTime + 0.8);
        source.connect(gain);
        gain.connect(masterGain);
        source.start();
        slotEntry.source = source;
        slotEntry.gain = gain;
      } catch {
        // Silent fallback.
      }
    });
  };

  const unloadLevel = (): void => {
    loadSeq += 1;
    for (let i = 0; i < soundRuntimes.length; i += 1) {
      stopSoundRuntime(soundRuntimes[i]);
    }
    soundRuntimes.length = 0;
    soundByNode.clear();

    for (const slotEntry of ambientSlots.values()) {
      stopLoopNodes(slotEntry.source, slotEntry.gain);
    }
    ambientSlots.clear();
    currentRuntimes.length = 0;
    bufferCache.clear();
    bufferInflight.clear();

    activeLoopCount = 0;
    data = null;
    loaded = false;
    activeLevelId = '';
    hasActiveZone = false;
    _activeZone.node = -1;
    _activeZone.songId = 0;
  };

  const buildCurrentRuntimes = (currents: readonly AtmosphereCurrentSpec[]): void => {
    currentRuntimes.length = 0;
    for (let i = 0; i < currents.length; i += 1) {
      const spec = currents[i];
      _dir.set(0, 0, -1);
      if (spec.next && spec.next.length > 0) {
        const nextSpec = currents.find((c) => c.node === spec.next[0]);
        if (nextSpec) {
          _dir.set(
            nextSpec.position[0] - spec.position[0],
            nextSpec.position[1] - spec.position[1],
            nextSpec.position[2] - spec.position[2],
          );
        }
      } else {
        _euler.set(spec.rotation[0] || 0, spec.rotation[1] || 0, spec.rotation[2] || 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _dir.applyQuaternion(_quat);
      }

      if (_dir.lengthSq() > 1e-6) {
        _dir.normalize();
      } else {
        _dir.set(0, 0, -1);
      }
      const radius = Math.max(4, Math.abs(spec.speed) * 1.5);
      currentRuntimes.push({
        spec,
        dirX: _dir.x,
        dirY: _dir.y,
        dirZ: _dir.z,
        radiusSq: radius * radius,
      });
    }
  };

  const loadLevel = async (levelId: string): Promise<boolean> => {
    unloadLevel();
    if (disposed || !levelId) {
      return false;
    }
    const token = loadSeq;
    const path = `levels/${levelId}/atmosphere.json`;
    const doc = await assets.loadJson<AtmosphereData>(path).catch(() => null);
    if (disposed || token !== loadSeq || !doc) {
      return false;
    }

    activeLevelId = levelId;
    data = doc;
    loaded = true;
    checkTimer = SOUND_CHECK_INTERVAL_SEC;

    const sounds = Array.isArray(doc.sounds) ? doc.sounds : [];
    for (let i = 0; i < sounds.length; i += 1) {
      const spec = sounds[i];
      if (!spec || !Array.isArray(spec.files) || spec.files.length === 0) {
        continue;
      }
      const isLoop = !spec.triggered && (spec.period <= 0 || !Number.isFinite(spec.period));
      const initialTimer = isLoop
        ? 0
        : Math.max(0.5, spec.period + (Math.random() * 2 - 1) * (spec.periodDeviation || 0));
      const rt: SoundRuntime = {
        spec,
        isLoop,
        timer: initialTimer,
        active: false,
        loading: false,
        source: null,
        gain: null,
        panner: null,
      };
      soundRuntimes.push(rt);
      soundByNode.set(spec.node, rt);
    }

    if (Array.isArray(doc.currents) && doc.currents.length > 0) {
      buildCurrentRuntimes(doc.currents);
    }

    return true;
  };

  const syncListener = (
    ctx: AudioContext,
    pos: Readonly<THREE.Vector3>,
    forward?: Readonly<THREE.Vector3>,
    up?: Readonly<THREE.Vector3>,
  ): void => {
    const listener = ctx.listener;
    if (!listener) {
      return;
    }
    if ('positionX' in listener && listener.positionX) {
      listener.positionX.value = pos.x;
      listener.positionY.value = pos.y;
      listener.positionZ.value = pos.z;
      if (forward) {
        listener.forwardX.value = forward.x;
        listener.forwardY.value = forward.y;
        listener.forwardZ.value = forward.z;
      }
      if (up) {
        listener.upX.value = up.x;
        listener.upY.value = up.y;
        listener.upZ.value = up.z;
      }
    } else if ('setPosition' in listener) {
      const legacy = listener as AudioListener & {
        setPosition(x: number, y: number, z: number): void;
        setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
      };
      legacy.setPosition(pos.x, pos.y, pos.z);
      if (forward && up) {
        legacy.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    }
  };

  const isInsideOrientedBox = (
    pos: Readonly<THREE.Vector3>,
    center: Vec3Tuple,
    rotation: Vec3Tuple,
    scale: Vec3Tuple,
  ): boolean => {
    _delta.set(pos.x - center[0], pos.y - center[1], pos.z - center[2]);
    _euler.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0, 'YXZ');
    _invQuat.setFromEuler(_euler).invert();
    _local.copy(_delta).applyQuaternion(_invQuat);

    const hx = Math.max(DEFAULT_ZONE_HALF_EXTENT, Math.abs(scale[0] || 1) * DEFAULT_ZONE_HALF_EXTENT);
    const hy = Math.max(DEFAULT_ZONE_HALF_EXTENT, Math.abs(scale[1] || 1) * DEFAULT_ZONE_HALF_EXTENT);
    const hz = Math.max(DEFAULT_ZONE_HALF_EXTENT, Math.abs(scale[2] || 1) * DEFAULT_ZONE_HALF_EXTENT);
    return Math.abs(_local.x) <= hx && Math.abs(_local.y) <= hy && Math.abs(_local.z) <= hz;
  };

  const update = (
    dt: number,
    listenerPos: Readonly<THREE.Vector3>,
    listenerForward?: Readonly<THREE.Vector3>,
    listenerUp?: Readonly<THREE.Vector3>,
  ): void => {
    if (disposed || !loaded || !data || dt <= 0) {
      return;
    }

    const ctx = boundCtx;
    if (ctx && ctx.state === 'running') {
      syncListener(ctx, listenerPos, listenerForward, listenerUp);
    }

    // Advance periodic sound countdowns each frame (zero allocations).
    for (let i = 0; i < soundRuntimes.length; i += 1) {
      const rt = soundRuntimes[i];
      if (rt.isLoop || rt.spec.triggered) {
        continue;
      }
      rt.timer -= dt;
      if (rt.timer <= 0) {
        rt.timer = Math.max(
          0.5,
          rt.spec.period + (Math.random() * 2 - 1) * (rt.spec.periodDeviation || 0),
        );
        const dx = listenerPos.x - rt.spec.position[0];
        const dy = listenerPos.y - rt.spec.position[1];
        const dz = listenerPos.z - rt.spec.position[2];
        if (dx * dx + dy * dy + dz * dz <= ONESHOT_MAX_DIST_SQ) {
          playOneShotSound(rt);
        }
      }
    }

    // Throttle proximity checks for looping 3D sounds, ambient transitions, and music zones.
    checkTimer += dt;
    if (checkTimer < SOUND_CHECK_INTERVAL_SEC) {
      return;
    }
    checkTimer = 0;

    for (let i = 0; i < soundRuntimes.length; i += 1) {
      const rt = soundRuntimes[i];
      if (!rt.isLoop) {
        continue;
      }
      const dx = listenerPos.x - rt.spec.position[0];
      const dy = listenerPos.y - rt.spec.position[1];
      const dz = listenerPos.z - rt.spec.position[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      if (!rt.active && distSq <= LOOP_ACTIVATE_DIST_SQ) {
        startLoopSound(rt);
      } else if (rt.active && distSq >= LOOP_STOP_DIST_SQ) {
        stopSoundRuntime(rt);
      }
    }

    const transitions = data.ambientTransitions;
    if (Array.isArray(transitions)) {
      for (let i = 0; i < transitions.length; i += 1) {
        const tr = transitions[i];
        if (!isInsideOrientedBox(listenerPos, tr.position, tr.rotation, tr.scale)) {
          continue;
        }
        const chosen = _local.z >= 0 ? tr.front : tr.back;
        if (chosen) {
          switchAmbientSlot(tr.slot, chosen);
        }
      }
    }

    const zones = data.music;
    if (Array.isArray(zones)) {
      for (let i = 0; i < zones.length; i += 1) {
        const z = zones[i];
        if (!isInsideOrientedBox(listenerPos, z.position, z.rotation, z.scale)) {
          continue;
        }
        const songId = z.songs[0] > 0 ? z.songs[0] : z.songs[1];
        if (songId <= 0) {
          continue;
        }
        if (!hasActiveZone || _activeZone.node !== z.node || _activeZone.songId !== songId) {
          hasActiveZone = true;
          _activeZone.node = z.node;
          _activeZone.songId = songId;
          _activeZone.fadeInSec = z.songs[0] > 0 ? z.fadeIn[0] : z.fadeIn[1];
          _activeZone.fadeOutSec = z.songs[0] > 0 ? z.fadeOut[0] : z.fadeOut[1];
          if (musicPlayer) {
            void musicPlayer.playSong(songId, _activeZone.fadeInSec, _activeZone.fadeOutSec);
          }
          onMusicZoneChange?.(_activeZone);
        }
        break;
      }
    }
  };

  const sampleCurrentAt = (
    position: Readonly<THREE.Vector3>,
    outVelocity: THREE.Vector3,
  ): boolean => {
    outVelocity.set(0, 0, 0);
    if (!loaded || currentRuntimes.length === 0) {
      return false;
    }
    let hit = false;
    for (let i = 0; i < currentRuntimes.length; i += 1) {
      const c = currentRuntimes[i];
      const dx = position.x - c.spec.position[0];
      const dy = position.y - c.spec.position[1];
      const dz = position.z - c.spec.position[2];
      if (dx * dx + dy * dy + dz * dz <= c.radiusSq) {
        outVelocity.x += c.dirX * c.spec.speed;
        outVelocity.y += c.dirY * c.spec.speed;
        outVelocity.z += c.dirZ * c.spec.speed;
        hit = true;
      }
    }
    return hit;
  };

  const handleUserGesture = (): void => {
    if (disposed) {
      return;
    }
    const ctx = ensureAudioGraph();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  };

  const onVisibilityBound = (): void => {
    if (!ownedCtx) {
      return;
    }
    const op = document.hidden ? ownedCtx.suspend() : ownedCtx.resume();
    void op.catch(() => undefined);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('keydown', handleUserGesture, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityBound);
  }

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', handleUserGesture);
      window.removeEventListener('keydown', handleUserGesture);
      document.removeEventListener('visibilitychange', onVisibilityBound);
    }
    unloadLevel();
    try {
      masterGain?.disconnect();
    } catch {
      // Ignore.
    }
    masterGain = null;
    boundCtx = null;
    if (ownedCtx) {
      const ctx = ownedCtx;
      ownedCtx = null;
      void ctx.close().catch(() => undefined);
    }
  };

  return {
    get levelId(): string {
      return activeLevelId;
    },
    get loaded(): boolean {
      return loaded;
    },
    loadLevel,
    unloadLevel,
    update,
    triggerSoundNode,
    sampleCurrentAt,
    getActiveMusicZone(): Readonly<ActiveMusicZone> | null {
      return hasActiveZone ? _activeZone : null;
    },
    setVolume(next: number): void {
      volume = clamp01(next);
      syncMasterGain();
    },
    getVolume(): number {
      return volume;
    },
    setMuted(next: boolean): void {
      muted = next;
      syncMasterGain();
    },
    isMuted(): boolean {
      return muted;
    },
    dispose,
  };
}
