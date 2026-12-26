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
  /** Per file: the sound record's Volume in millibel (0 = full, -5000 = silent). */
  volumes?: number[];
  /** Per file: the sound record's Dropoff (0-30), read as the range in LU (1 LU = 4 m). */
  dropoffs?: number[];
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
  /** Local, scaled box of the class model in metres (scene.py). */
  box?: { min: Vec3Tuple; max: Vec3Tuple } | null;
}

export interface AtmosphereCurrentSpec {
  node: number;
  class: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  speed: number;
  usage?: number | string | null;
  next: number[];
  /** Local, scaled box of the class model ("Trigger Detector" unit cube) in metres (scene.py). */
  box?: { min: Vec3Tuple; max: Vec3Tuple } | null;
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
  /** Local, scaled box of the class model in metres (scene.py). */
  box?: { min: Vec3Tuple; max: Vec3Tuple } | null;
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
  water?: AtmosphereWaterSpec | null;
  /** Level Properties "Initial Music ID": the song when the level starts (0 = none). */
  initialMusic?: number;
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
  /** The game's sounds are held (menu open): a click must not wake them. */
  isHeld?: () => boolean;
  /** Optional MusicPlayer instance notified when entering a music zone. */
  musicPlayer?: MusicPlayerHandle | null;
  /** Optional callback fired whenever the active music zone changes. */
  onMusicZoneChange?: (zone: ActiveMusicZone | null) => void;
  /** Initial atmosphere volume in [0, 1] (default 0.7). */
  initialVolume?: number;
  /** Initial mute state (default false). */
  muted?: boolean;
}

export interface AtmosphereWaterSpec {
  filterColor: string;
  filterAlpha: number;
  loopSound: string | null;
}

export interface AtmospherePlayerHandle {
  readonly levelId: string;
  readonly loaded: boolean;
  /** The game-wide Water Properties (under-water camera filter and loop), or null. */
  readonly water: AtmosphereWaterSpec | null;
  /** The level's layers with their light (world/PlaceLight.ts). */
  readonly layers: readonly unknown[];
  loadLevel(levelId: string, resumeSong?: number | null): Promise<boolean>;
  /** Call it when the loading screen goes away. */
  start(): void;
  unloadLevel(): void;
  update(
    dt: number,
    listenerPos: Readonly<THREE.Vector3>,
    listenerForward?: Readonly<THREE.Vector3>,
    listenerUp?: Readonly<THREE.Vector3>,
    /** Where the zones (ambient transitions, music) are tested: the player; the listener when left out. */
    zonePos?: Readonly<THREE.Vector3>,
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
  /** Linear gain from the record's millibel volume. */
  level: number;
  /** Audible range in metres (Dropoff in LU x 4); the sound is silent beyond it. */
  range: number;
  /** At the effect site (Location 0) rather than at the player or camera. */
  positional: boolean;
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

/** How far her body reaches from its middle, when she touches a current's box. */
const CURRENT_BODY_M = 0.35;

interface CurrentRuntime {
  spec: AtmosphereCurrentSpec;
  dirX: number;
  dirY: number;
  dirZ: number;
  /** World -> local rotation of the box. */
  inv: THREE.Quaternion;
}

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
  let homeCurrent: CurrentRuntime | null = null;
  /** A loaded game brought its song: the zone she stands in does not start another one. */
  let resumed = false;
  /** The level's first song, until the level is seen; and whether it is. */
  let waitingSong = 0;
  let shown = false;
  const bufferCache = new Map<string, AudioBuffer | null>();
  const bufferInflight = new Map<string, Promise<AudioBuffer | null>>();

  let hasActiveZone = false;
  /** Music zone and side she is in now (index x 2 + side), -1 outside all. */
  let insideZone = -1;
  const zoneFrom = new THREE.Vector3(1e9, 1e9, 1e9);
  const zoneAt = new THREE.Vector3();
  const _activeZone: ActiveMusicZone = { node: -1, songId: 0, fadeInSec: 1.2, fadeOutSec: 1.0 };

  // Pre-allocated scratch math objects (zero allocations inside update() / sampleCurrentAt()).
  const _delta = new THREE.Vector3();
  const _local = new THREE.Vector3();
  /** The exporter writes every rotation for R = Rx Ry Rz (export_level.py euler_xyz), three.js's own default. */
  const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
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
        gain.gain.linearRampToValueAtTime(rt.level, ctx.currentTime + 0.35);

        let panner: PannerNode | null = null;
        if (rt.positional && typeof ctx.createPanner === 'function') {
          panner = ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'linear';
          panner.refDistance = 1;
          panner.maxDistance = rt.range;
          panner.rolloffFactor = 1;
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
        gain.gain.value = rt.level;

        if (rt.positional && typeof ctx.createPanner === 'function') {
          const panner = ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'linear';
          panner.refDistance = 1;
          panner.maxDistance = rt.range;
          panner.rolloffFactor = 1;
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

  /** The loading screen is gone: only now the level is heard. */
  const start = (): void => {
    shown = true;
    if (waitingSong > 0 && musicPlayer) void musicPlayer.playSong(waitingSong, 0, 0);
    waitingSong = 0;
  };

  const unloadLevel = (): void => {
    loadSeq += 1;
    waitingSong = 0;
    shown = false;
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
    homeCurrent = null;
    bufferCache.clear();
    bufferInflight.clear();

    activeLoopCount = 0;
    data = null;
    loaded = false;
    activeLevelId = '';
    hasActiveZone = false;
    insideZone = -1;
    zoneFrom.set(1e9, 1e9, 1e9);
    _activeZone.node = -1;
    _activeZone.songId = 0;
  };

  const buildCurrentRuntimes = (currents: readonly AtmosphereCurrentSpec[]): void => {
    currentRuntimes.length = 0;
    homeCurrent = null;
    for (let i = 0; i < currents.length; i += 1) {
      const spec = currents[i];
      if (!spec.box) {
        continue; // no volume: never acts
      }
      // The water flows along the box's local -z (its long axis; downhill in 9 of 12 neighbour pairs of Level 1,
      // and the same front side as the ambient transitions).
      _euler.set(spec.rotation[0] || 0, spec.rotation[1] || 0, spec.rotation[2] || 0, 'XYZ');
      _quat.setFromEuler(_euler);
      _dir.set(0, 0, -1).applyQuaternion(_quat);
      currentRuntimes.push({
        spec,
        dirX: _dir.x,
        dirY: _dir.y,
        dirZ: _dir.z,
        inv: _quat.clone().invert(),
      });
    }
  };

  const loadLevel = async (levelId: string, resumeSong: number | null = null): Promise<boolean> => {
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
      // Play Mode (original Sound Effect class): 0 Once, 1 Looping, 2 Intermittent, 3 Triggered, 4 Looping and
      // Triggered. Triggered plays come from LevelLogicSystem (a message), so mode 3 has nothing to do here.
      const mode = Number(spec.playMode ?? 1);
      if (mode === 3) {
        continue;
      }
      const isLoop = mode === 1 || mode === 4;
      const initialTimer = isLoop || mode === 0
        ? 0
        : Math.max(0.5, spec.period + (Math.random() * 2 - 1) * (spec.periodDeviation || 0));
      const mb = Number(spec.volumes?.[0] ?? 0);
      const drop = Number(spec.dropoffs?.[0] ?? 0);
      const rt: SoundRuntime = {
        spec,
        isLoop,
        level: Math.pow(10, Math.min(0, mb) / 2000),
        range: drop > 0 ? drop * 4 : 32,
        positional: Number(spec.location ?? 0) === 0,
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

    // A loaded game goes on with the song that played when it was saved, not with the level's first one.
    resumed = resumeSong !== null;
    const startSong = resumeSong ?? Number(doc.initialMusic ?? 0);
    if (startSong > 0) {
      hasActiveZone = true;
      _activeZone.node = -1;
      _activeZone.songId = startSong;
      // Not yet: the level is still loading, and its song was heard under the loading screen (owner). start() plays it.
      waitingSong = startSong;
      if (shown) start(); // (the file came later than the level)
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
    box?: { min: Vec3Tuple; max: Vec3Tuple } | null,
  ): boolean => {
    _delta.set(pos.x - center[0], pos.y - center[1], pos.z - center[2]);
    _euler.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0, 'XYZ');
    _invQuat.setFromEuler(_euler).invert();
    _local.copy(_delta).applyQuaternion(_invQuat);
    if (box) {
      // The class model's own box (exported, already scaled).
      return _local.x >= box.min[0] && _local.x <= box.max[0] && _local.y >= box.min[1] && _local.y <= box.max[1]
        && _local.z >= box.min[2] && _local.z <= box.max[2];
    }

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
    /** Where the zones (ambient transitions, music) are tested: the player; the listener when left out. */
    zonePos?: Readonly<THREE.Vector3>,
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
      if (rt.isLoop || rt.timer === Infinity) {
        continue;
      }
      rt.timer -= dt;
      if (rt.timer <= 0) {
        const dx = listenerPos.x - rt.spec.position[0];
        const dy = listenerPos.y - rt.spec.position[1];
        const dz = listenerPos.z - rt.spec.position[2];
        const inRange = !rt.positional || dx * dx + dy * dy + dz * dz <= rt.range * rt.range;
        if (Number(rt.spec.playMode) === 0) {
          // Once: the first time it can be heard.
          if (inRange) {
            playOneShotSound(rt);
            rt.timer = Infinity;
          }
          continue;
        }
        rt.timer = Math.max(
          0.5,
          rt.spec.period + (Math.random() * 2 - 1) * (rt.spec.periodDeviation || 0),
        );
        if (inRange) {
          playOneShotSound(rt);
        }
      }
    }

    // Zones are thin (0.8 m and up): test her way since the last frame in short pieces, so neither a run through one nor
    // the side she leaves it on is missed. A jump of more than 5 m is a teleport: only the new place counts.
    const here = zonePos ?? listenerPos;
    const way = zoneFrom.distanceTo(here);
    const pieces = way > 0.2 && way < 5 ? Math.ceil(way / 0.2) : 1;
    for (let i = 1; i < pieces; i += 1) {
      testZones(zoneAt.lerpVectors(zoneFrom, here, i / pieces));
    }
    testZones(here);
    zoneFrom.copy(here);

    // Throttle proximity checks for looping 3D sounds.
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
      const distSq = rt.positional ? dx * dx + dy * dy + dz * dz : 0;
      const stopAt = rt.range + 4;
      if (!rt.active && distSq <= rt.range * rt.range) {
        startLoopSound(rt);
      } else if (rt.active && distSq >= stopAt * stopAt) {
        stopSoundRuntime(rt);
      }
    }
  };

  /** Ambient transitions and music zones at one point of her way. */
  const testZones = (at: Readonly<THREE.Vector3>): void => {
    if (!data) return;
    const transitions = data.ambientTransitions;
    if (Array.isArray(transitions)) {
      for (let i = 0; i < transitions.length; i += 1) {
        const tr = transitions[i];
        if (!isInsideOrientedBox(at, tr.position, tr.rotation, tr.scale, tr.box)) {
          continue;
        }
        // Front is the local -z side (checked at the temple door: inside interior_1, outside the wind).
        const chosen = _local.z < 0 ? tr.front : tr.back;
        if (chosen) {
          switchAmbientSlot(tr.slot, chosen);
        }
      }
    }

    const zones = data.music;
    if (!Array.isArray(zones)) return;
    for (let i = 0; i < zones.length; i += 1) {
      const z = zones[i];
      if (!isInsideOrientedBox(at, z.position, z.rotation, z.scale, z.box)) {
        continue;
      }
      // Like the ambient transitions: Music 1 on the front (local -z) side, Music 2 on the back; 0 = none (the
      // music fades out). The choice holds after leaving the zone, until another zone changes it.
      const side = _local.z < 0 ? 0 : 1;
      const inside = i * 2 + side;
      if (inside === insideZone) return;
      insideZone = inside;
      if (resumed) {
        // Loaded inside this zone: the song saved with the game plays already.
        resumed = false;
        return;
      }
      // Acts on every entry or change of side, not only when its song differs from the last zone's: a scene may have
      // changed or stopped the music since (Ruined Village: scene 1.3 fades it out, the first zone brings song 8 back).
      // The player itself ignores a song that is already playing.
      const songId = z.songs[side] > 0 ? z.songs[side] : 0;
      hasActiveZone = true;
      _activeZone.node = z.node;
      _activeZone.songId = songId;
      _activeZone.fadeInSec = z.fadeIn[side];
      _activeZone.fadeOutSec = z.fadeOut[side];
      if (musicPlayer) {
        if (songId > 0) {
          void musicPlayer.playSong(songId, _activeZone.fadeInSec, _activeZone.fadeOutSec);
        } else {
          musicPlayer.stop(_activeZone.fadeOutSec);
        }
      }
      onMusicZoneChange?.(_activeZone);
      return;
    }
    insideZone = -1;
    resumed = false;
  };
  const sampleCurrentAt = (
    position: Readonly<THREE.Vector3>,
    outVelocity: THREE.Vector3,
  ): boolean => {
    outVelocity.set(0, 0, 0);
    if (!loaded || currentRuntimes.length === 0) {
      return false;
    }
    // The original's rule (dragon.rfl 0x10064530): touching one current's box makes it hers and her "home". While she
    // touches several, the last one that is not her home acts, so a chain of boxes hands her on down the river; the home
    // changes only once she touches a single box again. No adding up.
    let best: CurrentRuntime | null = null;
    let touched = 0;
    for (let i = 0; i < currentRuntimes.length; i += 1) {
      const c = currentRuntimes[i];
      const b = c.spec.box!;
      _delta.set(position.x - c.spec.position[0], position.y - c.spec.position[1], position.z - c.spec.position[2]);
      _local.copy(_delta).applyQuaternion(c.inv);
      if (_local.x >= b.min[0] - CURRENT_BODY_M && _local.x <= b.max[0] + CURRENT_BODY_M
        && _local.y >= b.min[1] - CURRENT_BODY_M && _local.y <= b.max[1] + CURRENT_BODY_M
        && _local.z >= b.min[2] - CURRENT_BODY_M && _local.z <= b.max[2] + CURRENT_BODY_M) {
        touched += 1;
        if (!best || c !== homeCurrent) best = c;
      }
    }
    if (touched === 1) homeCurrent = best;
    if (!best) return false;
    outVelocity.set(best.dirX * best.spec.speed, best.dirY * best.spec.speed, best.dirZ * best.spec.speed);
    return true;
  };

  const handleUserGesture = (): void => {
    if (disposed) {
      return;
    }
    const ctx = ensureAudioGraph();
    if (ctx && ctx.state === 'suspended' && !options.isHeld?.()) {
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
    get layers(): readonly unknown[] {
      return data?.layers ?? [];
    },
    get water(): AtmosphereWaterSpec | null {
      return data?.water ?? null;
    },
    loadLevel,
    start,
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
