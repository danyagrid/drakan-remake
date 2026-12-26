import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { Vec3Tuple } from '../core/types';
import type { MusicPlayerHandle } from './MusicPlayer';

/** Schema emitted by `pipeline/exporter/scene.py` (`levels/<level_id>/atmosphere.json`). */
export interface AtmosphereSoundSpec {
  node: number;
  class: string;
  position: Vec3Tuple;
  /** The object's turn and size: it sounds from the nearest point of a box 2 m to each side times its size (export v39). */
  rotation?: Vec3Tuple;
  scale?: Vec3Tuple;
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
  /** Plays a sound of the level: from a place that may move, or everywhere (null). Returns what stops it. */
  play?: (path: string, at: Readonly<THREE.Vector3> | null, loop: boolean, ended: () => void) => () => void;
  /** How far a sound is heard, m. */
  range?: (path: string) => number;
  /** How loud a sound's own record makes it (0..1). */
  recordLevel?: (path: string) => number;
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
  loadLevel(levelId: string, resumeSong?: number | null, resumeAmbience?: Record<string, string> | null, resumeSounds?: readonly number[] | 'all'): Promise<boolean>;
  /** What plays in each slot of background noise, for the save. */
  ambience(): Record<string, string>;
  /** The level's song that begins with start() (the loading screen still shows), or 0. */
  readonly nextSong: number;
  /** Call it when the loading screen goes away. */
  start(): void;
  unloadLevel(): void;
  update(
    dt: number,
    listenerPos: Readonly<THREE.Vector3>,
    /** Where the zones (ambient transitions, music) are tested: the player; the listener when left out. */
    zonePos?: Readonly<THREE.Vector3>,
  ): void;
  /** A message for one of the level's sound objects: on starts those that wait for one, off stops them. */
  soundMessage(nodeId: number, on: boolean): void;
  /** The sound objects a message has started and none has stopped, for the save. */
  awakeSounds(): number[];
  sampleCurrentAt(position: Readonly<THREE.Vector3>, outVelocity: THREE.Vector3): boolean;
  getActiveMusicZone(): Readonly<ActiveMusicZone> | null;
  setVolume(volume: number): void;
  getVolume(): number;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  dispose(): void;
}

/** One sound object of the level (dragon.rfl 0x101554a0). */
interface SoundRuntime {
  spec: AtmosphereSoundSpec;
  /** Play Mode: 0 once, 1 a loop, 2 single sounds with silence between, 3 on a message, 4 a loop from a message on. */
  mode: number;
  /** World to local turn of its box, and the box's half sides. */
  turn: THREE.Quaternion;
  back: THREE.Quaternion;
  half: THREE.Vector3;
  /** Where it sounds from now. */
  at: THREE.Vector3;
  awake: boolean;
  timer: number;
  /** The sound drawn from its list; it keeps it until it was heard to its end. */
  file: string | null;
  stop: (() => void) | null;
  ended: boolean;
}

/** 0x10155b10: the box around a sound object reaches 1024 wu to each side, times its size. */
const SOUND_BOX_M = 2;

interface AmbientVoice {
  level: number;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  loading: boolean;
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

const DEFAULT_ZONE_HALF_EXTENT = 4.0;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function stopLoopNodes(
  source: AudioBufferSourceNode | null,
  gain: GainNode | null,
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
  /** Messages that came before the level's sounds were read. */
  const early: Array<[number, boolean]> = [];

  let data: AtmosphereData | null = null;
  const soundRuntimes: SoundRuntime[] = [];
  const soundByNode = new Map<number, SoundRuntime>();
  const ambientSlots = new Map<number, Map<string, AmbientVoice>>();
  /** The transitions she stood in at the last test, with how far she was to the back (0..1). */
  const crossing = new Map<number, number>();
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

  const silence = (rt: SoundRuntime): void => {
    rt.stop?.();
    rt.stop = null;
  };

  const drawSilence = (rt: SoundRuntime): number => Math.max(0, rt.spec.period + (Math.random() * 2 - 1) * (rt.spec.periodDeviation || 0));

  /** 0x10155900: where the object is heard from: the nearest point of its box (Location 0), the player (1), everywhere (2). */
  const placeSound = (rt: SoundRuntime, ear: Readonly<THREE.Vector3>, player: Readonly<THREE.Vector3>): void => {
    const location = Number(rt.spec.location ?? 0);
    if (location === 1) rt.at.copy(player);
    else if (location === 2) rt.at.copy(ear);
    else {
      const p = rt.spec.position;
      rt.at.set(ear.x - p[0], ear.y - p[1], ear.z - p[2]).applyQuaternion(rt.back);
      rt.at.set(
        Math.max(-rt.half.x, Math.min(rt.half.x, rt.at.x)), Math.max(-rt.half.y, Math.min(rt.half.y, rt.at.y)), Math.max(-rt.half.z, Math.min(rt.half.z, rt.at.z)),
      ).applyQuaternion(rt.turn);
      rt.at.set(rt.at.x + p[0], rt.at.y + p[1], rt.at.z + p[2]);
    }
  };

  /** One step of a sound object, as 0x101555d0 does it. */
  const stepSound = (rt: SoundRuntime, dt: number, ear: Readonly<THREE.Vector3>, player: Readonly<THREE.Vector3>): void => {
    if (!rt.awake || !options.play) return;
    const loops = rt.mode === 1 || rt.mode === 4;
    placeSound(rt, ear, player);
    if (rt.stop) {
      if (!rt.ended) {
        // A loop out of earshot is taken away; it comes back with the same sound.
        if (loops && rt.file && rt.at.distanceTo(ear) > (options.range?.(rt.file) ?? 0)) silence(rt);
        return;
      }
      rt.stop = null;
      rt.file = null;
      if (rt.mode === 0 || rt.mode === 3 || rt.mode === 4) {
        rt.awake = false;
        return;
      }
    }
    if (rt.mode === 2) {
      rt.timer -= dt;
      if (rt.timer > 0) return;
      rt.timer = drawSilence(rt);
    }
    rt.file ??= rt.spec.files[Math.floor(Math.random() * rt.spec.files.length)];
    if (rt.at.distanceTo(ear) > (options.range?.(rt.file) ?? 0)) return;
    rt.ended = false;
    rt.stop = options.play(rt.file, Number(rt.spec.location ?? 0) === 2 ? null : rt.at, loops, () => { rt.ended = true; });
  };

  /** A message for a sound object (0x10155a00): only those that wait for one listen. */
  const soundMessage = (nodeId: number, on: boolean): void => {
    if (!loaded) return void early.push([nodeId, on]);
    const rt = soundByNode.get(nodeId);
    if (!rt || (rt.mode !== 3 && rt.mode !== 4)) return;
    rt.awake = on;
    if (on) return;
    silence(rt);
    rt.file = null;
  };

  const awakeSounds = (): number[] => soundRuntimes.filter((rt) => rt.awake && (rt.mode === 3 || rt.mode === 4)).map((rt) => rt.spec.node);

  /**
   * One slot of background noise plays up to two files (0x10154690): inside a transition both, by how far she is between its two sides, elsewhere
   * the louder one alone at full loudness (0x10154e20). What cannot sound yet (the sound clock sleeps) begins as soon as it can.
   */
  const setAmbientSlot = (slot: number, want: Record<string, number>): void => {
    let voices = ambientSlots.get(slot);
    if (!voices) ambientSlots.set(slot, (voices = new Map()));
    for (const [path, voice] of voices) {
      if (path in want) continue;
      stopLoopNodes(voice.source, voice.gain);
      voice.source = voice.gain = null;
      voices.delete(path);
    }
    for (const path in want) {
      let voice = voices.get(path);
      if (!voice) voices.set(path, (voice = { level: 0, source: null, gain: null, loading: false }));
      if (voice.level === want[path]) continue;
      voice.level = want[path];
      if (voice.gain && boundCtx) voice.gain.gain.setTargetAtTime(voice.level * (options.recordLevel?.(path) ?? 1), boundCtx.currentTime, 0.05);
    }
  };

  const keepAmbience = (): void => {
    for (const voices of ambientSlots.values()) {
      for (const [path, voice] of voices) {
        if (voice.source || voice.loading) continue;
        const ctx = ensureAudioGraph();
        if (!ctx || !masterGain || ctx.state !== 'running') return;
        const token = loadSeq;
        voice.loading = true;
        void loadBuffer(path, ctx, token).then((buffer) => {
          if (!buffer) return; // (stays "loading": a file that is not there is asked for once)
          voice.loading = false;
          if (disposed || token !== loadSeq || !masterGain || voices.get(path) !== voice) return;
          try {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0, ctx.currentTime);
            gain.gain.setTargetAtTime(voice.level * (options.recordLevel?.(path) ?? 1), ctx.currentTime, 0.1);
            source.connect(gain);
            gain.connect(masterGain);
            source.start();
            voice.source = source;
            voice.gain = gain;
          } catch {
            // Silent fallback.
          }
        });
      }
    }
  };

  /** What the slots play, for the save (the original saves the whole table: 0x10016a80, 0x10017990). */
  const ambience = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [slot, voices] of ambientSlots) {
      let best = '', level = -1;
      for (const [path, voice] of voices) if (voice.level > level) [best, level] = [path, voice.level];
      if (best) out[slot] = best;
    }
    return out;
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
    for (const rt of soundRuntimes) silence(rt);
    early.length = 0;
    soundRuntimes.length = 0;
    soundByNode.clear();

    for (const voices of ambientSlots.values()) {
      for (const voice of voices.values()) stopLoopNodes(voice.source, voice.gain);
    }
    ambientSlots.clear();
    crossing.clear();
    currentRuntimes.length = 0;
    homeCurrent = null;
    bufferCache.clear();
    bufferInflight.clear();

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

  const loadLevel = async (levelId: string, resumeSong: number | null = null, resumeAmbience: Record<string, string> | null = null, resumeSounds: readonly number[] | 'all' = []): Promise<boolean> => {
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

    const sounds = Array.isArray(doc.sounds) ? doc.sounds : [];
    for (let i = 0; i < sounds.length; i += 1) {
      const spec = sounds[i];
      if (!spec || !Array.isArray(spec.files) || spec.files.length === 0) {
        continue;
      }
      const mode = Number(spec.playMode ?? 1);
      const turn = new THREE.Quaternion().setFromEuler(_euler.set(...(spec.rotation ?? [0, 0, 0]), 'XYZ'));
      const size = spec.scale ?? [1, 1, 1];
      const rt: SoundRuntime = {
        spec, mode, turn, back: turn.clone().invert(), half: new THREE.Vector3(Math.abs(size[0]), Math.abs(size[1]), Math.abs(size[2])).multiplyScalar(SOUND_BOX_M), at: new THREE.Vector3(),
        awake: (mode !== 3 && mode !== 4) || (resumeSounds === 'all' ? mode === 4 : resumeSounds.includes(spec.node)),
        timer: 0, file: null, stop: null, ended: false,
      };
      if (mode === 2) rt.timer = drawSilence(rt);
      soundRuntimes.push(rt);
      soundByNode.set(spec.node, rt);
    }

    for (const [node, on] of early.splice(0)) soundMessage(node, on);

    if (Array.isArray(doc.currents) && doc.currents.length > 0) {
      buildCurrentRuntimes(doc.currents);
    }

    // A loaded game goes on with the song that played when it was saved, not with the level's first one.
    resumed = resumeSong !== null;
    for (const slot in resumeAmbience ?? {}) setAmbientSlot(Number(slot), { [resumeAmbience![slot]]: 1 });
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
    /** Where the zones (ambient transitions, music) are tested: the player; the listener when left out. */
    zonePos?: Readonly<THREE.Vector3>,
  ): void => {
    if (disposed || !loaded || !data || dt <= 0) {
      return;
    }

    for (const rt of soundRuntimes) stepSound(rt, dt, listenerPos, zonePos ?? listenerPos);

    // Zones are thin (0.8 m and up): test her way since the last frame in short pieces, so neither a run through one nor
    // the side she leaves it on is missed. A jump of more than 5 m is a teleport: only the new place counts.
    const here = zonePos ?? listenerPos;
    const way = zoneFrom.distanceTo(here);
    const pieces = way > 0.2 && way < 5 ? Math.ceil(way / 0.2) : 1;
    for (let i = 1; i < pieces; i += 1) {
      testZones(zoneAt.lerpVectors(zoneFrom, here, i / pieces));
    }
    testZones(here);
    keepAmbience();
    zoneFrom.copy(here);

  };

  /** Ambient transitions and music zones at one point of her way. */
  const testZones = (at: Readonly<THREE.Vector3>): void => {
    if (!data) return;
    const transitions = data.ambientTransitions;
    if (Array.isArray(transitions)) {
      for (let i = 0; i < transitions.length; i += 1) {
        const tr = transitions[i];
        if (!isInsideOrientedBox(at, tr.position, tr.rotation, tr.scale, tr.box)) {
          const left = crossing.get(i);
          if (left !== undefined) {
            crossing.delete(i);
            const kept = left <= 0.5 ? tr.front : tr.back;
            setAmbientSlot(tr.slot, kept ? { [kept]: 1 } : {});
          }
          continue;
        }
        // Front is the local -z side (checked at the temple door: inside interior_1, outside the wind). Between the sides the two share the
        // loudness as the cosine and the sine of a quarter turn (0x10154c60).
        const half = tr.box ? Math.max(0.01, tr.box.max[2]) : Math.max(1, Math.abs(tr.scale[2] || 1)) * DEFAULT_ZONE_HALF_EXTENT;
        const u = Math.min(1, Math.max(0, (_local.z / half + 1) / 2));
        crossing.set(i, u);
        const want: Record<string, number> = {};
        if (tr.front) want[tr.front] = tr.front === tr.back ? 1 : Math.cos((u * Math.PI) / 2);
        if (tr.back && tr.back !== tr.front) want[tr.back] = Math.sin((u * Math.PI) / 2);
        setAmbientSlot(tr.slot, want);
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
    ambience,
    get nextSong(): number {
      return waitingSong;
    },
    loadLevel,
    start,
    unloadLevel,
    update,
    soundMessage,
    awakeSounds,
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
