import type { IAssetProvider } from '../assets/IAssetProvider';

/** Entry in `music/index.json` emitted by `pipeline/exporter/music.py`. */
export interface MusicIndexEntry {
  id: number;
  name: string;
  file: string;
  duration: number;
  notes: number;
  channels: number;
  droppedNotes?: number;
}

export interface MusicIndexData {
  songs: MusicIndexEntry[];
}

export interface MusicSampleRegion {
  keys: [number, number];
  /** A new note on the same key cuts this region's sounding one (rgnh without "self non-exclusive"). */
  exclusive?: boolean;
  /** Key group: a new note of the group cuts every sounding note of it. */
  group?: number;
  file: string;
  rootKey: number;
  fineTuneCents: number;
  gainDb: number;
  loop: [number, number] | null;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  /** DLS region pan (-1 left .. 1 right), optional. */
  pan?: number;
  /** DLS LFO -> pitch: vibrato depth (cents), rate (Hz), start delay (s), optional. */
  vibratoCents?: number;
  vibratoHz?: number;
  vibratoDelay?: number;
}

export interface MusicChannelData {
  instrument: string;
  volume: number;
  pan: number;
  transpose: number;
  /** Pitch-bend range in semitones (RPN 0), optional, default 2. */
  bendRange?: number;
  regions: MusicSampleRegion[];
}

/** Song document `music/<id>_<name>.json` emitted by `pipeline/exporter/music.py`. */
export interface MusicSongData {
  id: number;
  name: string;
  duration: number;
  loop: [number, number];
  noteFormat?: string[];
  changeFormat?: string[];
  channels: Record<string, MusicChannelData>;
  changes: Array<[number, number, string, number]>;
  /** Every controller / pitch-bend curve: [time, duration, channel, what, from, to, shape], optional (newer export). */
  curves?: Array<[number, number, number, string, number, number, number]>;
  notes: Array<[number, number, number, number, number]>;
}

export interface MusicPlayerOptions {
  /** Optional shared AudioContext provider (e.g. `() => audioManager.getContext()`). */
  getContext?: () => AudioContext | null;
  /** Initial music bus volume in [0, 1] (default 0.55). */
  initialVolume?: number;
  /** Initial mute state (default false). */
  muted?: boolean;
}

export interface MusicPlayerHandle {
  readonly currentSongId: number;
  readonly isPlaying: boolean;
  playSong(songId: number, fadeInSec?: number, fadeOutSec?: number): Promise<boolean>;
  stop(fadeOutSec?: number): void;
  unloadLevel(): void;
  update(dt: number): void;
  setVolume(volume: number): void;
  getVolume(): number;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  dispose(): void;
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode | null;
  vibrato: OscillatorNode | null;
  vibratoGain: GainNode | null;
  channel: number;
  /** Key, start time and the region's key group: an exclusive region's new note cuts the old one (DLS level 1). */
  key: number;
  startTime: number;
  group: number;
  endTime: number;
  active: boolean;
}

/** Per-channel mixer: DirectMusic applies volume, expression and pan to notes that are already sounding. */
interface ChannelNodes {
  gain: GainNode;
  panner: StereoPannerNode | null;
}

/** [time, channel, what, value] in song seconds: volume / expression 0..1, pan -1..1, bend in cents. */
type MusicEvent = readonly [number, number, string, number];

interface DeckState {
  gainNode: GainNode | null;
  songId: number;
  song: MusicSongData | null;
  samples: Map<string, AudioBuffer | null>;
  playing: boolean;
  playhead: number;
  loopStart: number;
  loopEnd: number;
  noteCursor: number;
  changeCursor: number;
  fadeFrom: number;
  fadeTo: number;
  fadeElapsed: number;
  fadeDuration: number;
  stopWhenFaded: boolean;
  channelVol: Map<number, number>;
  channelPan: Map<number, number>;
  channelData: Map<number, MusicChannelData>;
  channelExpr: Map<number, number>;
  channelBend: Map<number, number>;
  channelNodes: Map<number, ChannelNodes>;
  events: ReadonlyArray<MusicEvent>;
  voices: ActiveVoice[];
  voiceCount: number;
}

const LOOKAHEAD_SEC = 0.25;
/** The Microsoft software synthesizer's default port: 32 voices (a further note takes a voice). */
const MAX_ACTIVE_VOICES = 32;
/** Default synthesizer reverb: -10 dB mix, 1000 ms decay (to -60 dB). */
const ROOM_MIX = Math.pow(10, -10 / 20);
const ROOM_DECAY_SEC = 1.0;
const DEFAULT_FADE_IN_SEC = 1.2;
const DEFAULT_FADE_OUT_SEC = 1.0;
const MIN_EXP_GAIN = 0.0001;
const MIN_NOTE_HOLD = 0.02;
// DLS envelopes run to 96 dB below peak in their decay / release time; the exporter caps times at 40 s.
const MAX_RELEASE_SEC = 40.0;
const DB_RANGE = 96;
/** An exponential with time constant tau falls 8.686 dB per tau: 96 dB in time T means tau = T * DB_TAU. */
const DB_TAU = (20 * Math.LOG10E) / DB_RANGE;
const MAX_STEP_DT = 0.1;

/**
 * Impulse response of the music's room: decorrelated stereo noise falling 60 dB over ROOM_DECAY_SEC, passed through a
 * strong one-pole low-pass (the documented "high frequencies gone almost at once"), scaled so the wet signal carries
 * ROOM_MIX of an impulse's energy.
 */
function makeRoomImpulse(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * ROOM_DECAY_SEC));
  const buf = ctx.createBuffer(2, len, rate);
  let seed = 0x2545f491;
  const rnd = (): number => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return ((seed >>> 0) / 4294967296) * 2 - 1;
  };
  const cut = Math.exp((-2 * Math.PI * 1500) / rate); // one-pole low-pass around 1.5 kHz
  let energy = 0;
  for (let c = 0; c < 2; c += 1) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      lp = lp * cut + rnd() * (1 - cut);
      const v = lp * Math.pow(10, (-3 * i) / len);
      d[i] = v;
      energy += v * v;
    }
  }
  const scale = ROOM_MIX / Math.sqrt(energy / 2);
  for (let c = 0; c < 2; c += 1) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i += 1) d[i] *= scale;
  }
  return buf;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function findFirstNoteAtOrAfter(
  notes: ReadonlyArray<readonly [number, number, number, number, number]>,
  targetTime: number,
): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid][0] < targetTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function findFirstChangeAtOrAfter(
  changes: ReadonlyArray<readonly [number, number, string, number]>,
  targetTime: number,
): number {
  let lo = 0;
  let hi = changes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (changes[mid][0] < targetTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function createDeck(): DeckState {
  return {
    gainNode: null,
    songId: 0,
    song: null,
    samples: new Map(),
    playing: false,
    playhead: 0,
    loopStart: 0,
    loopEnd: 0,
    noteCursor: 0,
    changeCursor: 0,
    fadeFrom: 0,
    fadeTo: 0,
    fadeElapsed: 0,
    fadeDuration: 0,
    stopWhenFaded: false,
    channelVol: new Map(),
    channelPan: new Map(),
    channelData: new Map(),
    channelExpr: new Map(),
    channelBend: new Map(),
    channelNodes: new Map(),
    events: [],
    voices: [],
    voiceCount: 0,
  };
}

/** Events of a song: its full curve list when exported (every curve of the original is instant, shape 1), else the
 * older volume / pan change list. */
function songEvents(song: MusicSongData): MusicEvent[] {
  if (Array.isArray(song.curves) && song.curves.length) {
    return song.curves.map((c) => [c[0], c[2], c[3], c[5]] as const);
  }
  return song.changes.map((c) => [c[0], c[1], c[2], c[3]] as const);
}

function releaseVoiceNodes(v: ActiveVoice): void {
  try {
    v.source.disconnect();
    v.gain.disconnect();
    v.panner?.disconnect();
    v.vibrato?.stop();
    v.vibrato?.disconnect();
    v.vibratoGain?.disconnect();
  } catch {
    // Ignore already disconnected nodes.
  }
}

function channelGainValue(deck: DeckState, ch: number): number {
  const vol = deck.channelVol.get(ch) ?? clamp01(deck.channelData.get(ch)?.volume ?? 1);
  const expr = deck.channelExpr.get(ch) ?? 1;
  // DLS default connections: CC7 and CC11 attenuate with a concave (squared amplitude) curve.
  return vol * vol * expr * expr;
}

function stopDeckVoices(deck: DeckState): void {
  for (let i = 0; i < deck.voices.length; i += 1) {
    const v = deck.voices[i];
    if (!v.active) {
      continue;
    }
    v.active = false;
    try {
      v.source.stop();
    } catch {
      // Voice may have already ended.
    }
    releaseVoiceNodes(v);
  }
  deck.voices.length = 0;
  deck.voiceCount = 0;
}

function resetDeckChannels(deck: DeckState, song: MusicSongData, upToTime: number): void {
  deck.channelVol.clear();
  deck.channelPan.clear();
  deck.channelData.clear();
  deck.channelExpr.clear();
  deck.channelBend.clear();

  const keys = Object.keys(song.channels);
  for (let i = 0; i < keys.length; i += 1) {
    const chKey = keys[i];
    const chNum = Number(chKey);
    const ch = song.channels[chKey];
    if (!Number.isFinite(chNum) || !ch) {
      continue;
    }
    deck.channelData.set(chNum, ch);
    deck.channelVol.set(chNum, clamp01(ch.volume));
    deck.channelPan.set(chNum, Math.max(-1, Math.min(1, ch.pan)));
  }

  for (let i = 0; i < deck.events.length; i += 1) {
    const ev = deck.events[i];
    if (ev[0] >= upToTime) {
      break;
    }
    setChannelState(deck, ev[1], ev[2], ev[3]);
  }
  const t = deck.gainNode ? deck.gainNode.context.currentTime : 0;
  deck.channelNodes.forEach((nodes, ch) => {
    nodes.gain.gain.cancelScheduledValues(t);
    nodes.gain.gain.setValueAtTime(channelGainValue(deck, ch), t);
    if (nodes.panner) {
      nodes.panner.pan.cancelScheduledValues(t);
      nodes.panner.pan.setValueAtTime(deck.channelPan.get(ch) ?? 0, t);
    }
  });
}

function setChannelState(deck: DeckState, ch: number, what: string, value: number): void {
  if (what === 'volume') {
    deck.channelVol.set(ch, clamp01(value));
  } else if (what === 'expression') {
    deck.channelExpr.set(ch, clamp01(value));
  } else if (what === 'pan') {
    deck.channelPan.set(ch, Math.max(-1, Math.min(1, value)));
  } else if (what === 'bend') {
    deck.channelBend.set(ch, Number.isFinite(value) ? value : 0);
  }
}

function clearDeck(deck: DeckState): void {
  stopDeckVoices(deck);
  deck.playing = false;
  deck.songId = 0;
  deck.song = null;
  deck.samples.clear();
  deck.channelVol.clear();
  deck.channelPan.clear();
  deck.channelData.clear();
  deck.channelExpr.clear();
  deck.channelBend.clear();
  deck.channelNodes.forEach((n) => {
    try {
      n.gain.disconnect();
      n.panner?.disconnect();
    } catch {
      // Ignore.
    }
  });
  deck.channelNodes.clear();
  deck.events = [];
  deck.playhead = 0;
  deck.loopStart = 0;
  deck.loopEnd = 0;
  deck.noteCursor = 0;
  deck.changeCursor = 0;
  deck.fadeElapsed = 0;
  deck.fadeDuration = 0;
  deck.stopWhenFaded = false;
}

/**
 * Lazy, on-demand Web Audio player for DirectMusic/DLS exported songs (`music/index.json`).
 * Loads only the requested song and its referenced WAV samples, evicts prior songs when
 * crossfades finish or `unloadLevel()` runs, and silently no-ops in mock or `--no-audio` bundles.
 */
export function createMusicPlayer(
  assets: IAssetProvider,
  options: MusicPlayerOptions = {},
): MusicPlayerHandle {
  const getExternalContext = options.getContext ?? null;
  let ownedCtx: AudioContext | null = null;
  let boundCtx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let volume = clamp01(options.initialVolume ?? 0.55);
  let muted = Boolean(options.muted);
  let disposed = false;

  let indexPromise: Promise<MusicIndexData | null> | null = null;
  let indexCache: MusicIndexData | null = null;
  let indexUnavailable = false;

  const decks: [DeckState, DeckState] = [createDeck(), createDeck()];
  let activeDeckIdx = 0;
  let requestSeq = 0;
  let currentSongId = 0;

  // Pending song queued while browser autoplay policy holds AudioContext suspended.
  let pendingSongId = 0;
  let pendingFadeIn = DEFAULT_FADE_IN_SEC;
  let pendingFadeOut = DEFAULT_FADE_OUT_SEC;

  const syncMasterGain = (): void => {
    if (!masterGain || !boundCtx) {
      return;
    }
    const target = muted ? 0 : volume;
    try {
      masterGain.gain.setTargetAtTime(target, boundCtx.currentTime, 0.04);
    } catch {
      masterGain.gain.value = target;
    }
  };

  const ensureAudioGraph = (): AudioContext | null => {
    if (disposed || typeof window === 'undefined') {
      return null;
    }

    let ctx: AudioContext | null = null;
    if (ownedCtx) {
      ctx = ownedCtx;
    } else if (getExternalContext) {
      ctx = getExternalContext();
    } else {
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
        // The room of the original's music: Drakan opens DirectMusic's default software-synthesizer port, whose
        // reverb is on by default (Waves SimpleVerb). Its documented defaults: 1000 ms decay, high frequencies damped
        // almost at once, -10 dB mix. Our own room from those numbers (see makeRoomImpulse).
        const bus = ctx.createGain();
        // The original synthesizer renders at 22,050 Hz (drakan-refs runtime docs): nothing above 11 kHz sounds. Two
        // low-pass stages at that frequency give the same band in the shared context. (A context of its own at
        // 22,050 Hz was tried on 23 Dec: it started suspended and played pending songs on later clicks.)
        let busIn: AudioNode = bus;
        try {
          const lp1 = ctx.createBiquadFilter();
          const lp2 = ctx.createBiquadFilter();
          for (const f of [lp1, lp2]) {
            f.type = 'lowpass';
            f.frequency.value = Math.min(11025, ctx.sampleRate / 2 - 1);
            f.Q.value = 0.7071;
          }
          lp1.connect(lp2);
          lp2.connect(bus);
          busIn = lp1;
        } catch {
          busIn = bus;
        }
        const dry = ctx.createGain();
        dry.gain.value = Math.sqrt(1 - ROOM_MIX * ROOM_MIX);
        bus.connect(dry);
        dry.connect(masterGain);
        try {
          const room = ctx.createConvolver();
          room.normalize = false;
          room.buffer = makeRoomImpulse(ctx);
          const wet = ctx.createGain();
          wet.gain.value = 1;
          bus.connect(room);
          room.connect(wet);
          wet.connect(masterGain);
        } catch {
          dry.gain.value = 1; // no convolver: dry only
        }
        for (let i = 0; i < 2; i += 1) {
          const g = ctx.createGain();
          g.gain.value = 0;
          g.connect(busIn);
          decks[i].gainNode = g;
        }
      } catch {
        masterGain = null;
        return null;
      }
    }

    return ctx;
  };

  const beginDeckFade = (deck: DeckState, toGain: number, durationSec: number, stopAtEnd: boolean): void => {
    const dur = Math.max(0, durationSec);
    const currentGain = deck.gainNode ? deck.gainNode.gain.value : deck.fadeTo;
    deck.fadeFrom = currentGain;
    deck.fadeTo = clamp01(toGain);
    deck.fadeElapsed = 0;
    deck.fadeDuration = dur;
    deck.stopWhenFaded = stopAtEnd;
    if (dur <= 0 && deck.gainNode && boundCtx) {
      deck.gainNode.gain.setValueAtTime(deck.fadeTo, boundCtx.currentTime);
      if (stopAtEnd && deck.fadeTo <= 0.0001) {
        clearDeck(deck);
      }
    }
  };

  const loadIndex = async (): Promise<MusicIndexData | null> => {
    if (indexUnavailable) {
      return null;
    }
    if (indexCache) {
      return indexCache;
    }
    if (!indexPromise) {
      indexPromise = assets
        .exists('music/index.json')
        .then((ok) => (ok ? assets.loadJson<MusicIndexData>('music/index.json') : null))
        .then((data) => {
          if (data && Array.isArray(data.songs)) {
            indexCache = data;
            return data;
          }
          indexUnavailable = true;
          return null;
        })
        .catch(() => {
          indexUnavailable = true;
          return null;
        });
    }
    return indexPromise;
  };

  const stop = (fadeOutSec = DEFAULT_FADE_OUT_SEC): void => {
    requestSeq += 1;
    pendingSongId = 0;
    currentSongId = 0;
    for (let i = 0; i < 2; i += 1) {
      if (decks[i].playing) {
        beginDeckFade(decks[i], 0, fadeOutSec, true);
      } else {
        clearDeck(decks[i]);
      }
    }
  };

  const unloadLevel = (): void => {
    requestSeq += 1;
    pendingSongId = 0;
    currentSongId = 0;
    clearDeck(decks[0]);
    clearDeck(decks[1]);
  };

  const playSong = async (
    songId: number,
    fadeInSec = DEFAULT_FADE_IN_SEC,
    fadeOutSec = DEFAULT_FADE_OUT_SEC,
  ): Promise<boolean> => {
    if (disposed) {
      return false;
    }
    if (!Number.isFinite(songId) || songId <= 0) {
      stop(fadeOutSec);
      return false;
    }

    const activeDeck = decks[activeDeckIdx];
    if (currentSongId === songId && activeDeck.playing && !activeDeck.stopWhenFaded) {
      return true;
    }

    const ctx = ensureAudioGraph();
    if (!ctx) {
      pendingSongId = songId;
      pendingFadeIn = fadeInSec;
      pendingFadeOut = fadeOutSec;
      return false;
    }

    if (ctx.state === 'suspended') {
      pendingSongId = songId;
      pendingFadeIn = fadeInSec;
      pendingFadeOut = fadeOutSec;
      void ctx.resume().catch(() => undefined);
    }

    const seq = ++requestSeq;
    const index = await loadIndex();
    if (disposed || seq !== requestSeq || !index) {
      return false;
    }

    const entry = index.songs.find((s) => s.id === songId);
    if (!entry) {
      return false;
    }

    const song = await assets.loadJson<MusicSongData>(entry.file).catch(() => null);
    if (disposed || seq !== requestSeq || !song || !Array.isArray(song.notes) || !song.channels) {
      return false;
    }

    // Gather unique sample paths referenced strictly by this song.
    const uniqueFiles = new Set<string>();
    const chKeys = Object.keys(song.channels);
    for (let i = 0; i < chKeys.length; i += 1) {
      const ch = song.channels[chKeys[i]];
      if (!ch || !Array.isArray(ch.regions)) {
        continue;
      }
      for (let r = 0; r < ch.regions.length; r += 1) {
        if (ch.regions[r].file) {
          uniqueFiles.add(ch.regions[r].file);
        }
      }
    }

    const sampleMap = new Map<string, AudioBuffer | null>();
    let loadedCount = 0;
    const fileList = Array.from(uniqueFiles);
    await Promise.all(
      fileList.map(async (file) => {
        try {
          const buf = await assets.loadAudioBuffer(file, ctx);
          sampleMap.set(file, buf);
          if (buf) {
            loadedCount += 1;
          }
        } catch {
          sampleMap.set(file, null);
        }
      }),
    );

    if (disposed || seq !== requestSeq) {
      return false;
    }

    // Silent no-op when running with mock assets or `--no-audio` bundles.
    if (loadedCount === 0) {
      sampleMap.clear();
      return false;
    }

    const outgoing = decks[activeDeckIdx];
    const nextIdx = activeDeckIdx === 0 ? 1 : 0;
    const incoming = decks[nextIdx];

    clearDeck(incoming);
    incoming.songId = songId;
    incoming.song = song;
    incoming.samples = sampleMap;
    incoming.playing = true;
    incoming.playhead = 0;
    incoming.loopStart = Array.isArray(song.loop) && song.loop[0] >= 0 ? song.loop[0] : 0;
    incoming.loopEnd =
      Array.isArray(song.loop) && song.loop[1] > incoming.loopStart
        ? song.loop[1]
        : Math.max(song.duration || 0, incoming.loopStart + 1);
    incoming.noteCursor = 0;
    incoming.changeCursor = 0;
    incoming.events = songEvents(song);
    resetDeckChannels(incoming, song, 0);

    if (outgoing.playing) {
      beginDeckFade(outgoing, 0, fadeOutSec, true);
    }

    if (incoming.gainNode) {
      incoming.gainNode.gain.setValueAtTime(0, ctx.currentTime);
    }
    activeDeckIdx = nextIdx;
    currentSongId = songId;
    beginDeckFade(incoming, 1, fadeInSec, false);

    if (ctx.state === 'running') {
      pendingSongId = 0;
    }
    return true;
  };

  const pruneFinishedVoices = (deck: DeckState, now: number): void => {
    let write = 0;
    for (let i = 0; i < deck.voices.length; i += 1) {
      const v = deck.voices[i];
      if (!v.active || now >= v.endTime) {
        if (v.active) {
          v.active = false;
          releaseVoiceNodes(v);
        }
        continue;
      }
      deck.voices[write++] = v;
    }
    deck.voices.length = write;
    deck.voiceCount = write;
  };

  const channelNodesFor = (ctx: AudioContext, deck: DeckState, ch: number): ChannelNodes | null => {
    const have = deck.channelNodes.get(ch);
    if (have) return have;
    if (!deck.gainNode) return null;
    const gain = ctx.createGain();
    gain.gain.value = channelGainValue(deck, ch);
    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = deck.channelPan.get(ch) ?? 0;
      gain.connect(panner);
      panner.connect(deck.gainNode);
    } else {
      gain.connect(deck.gainNode);
    }
    const nodes = { gain, panner };
    deck.channelNodes.set(ch, nodes);
    return nodes;
  };

  /** A controller step reaches the channel at its time, also for notes already sounding (as in DirectMusic). */
  const applyEvent = (ctx: AudioContext, deck: DeckState, ev: MusicEvent, when: number): void => {
    const ch = ev[1];
    setChannelState(deck, ch, ev[2], ev[3]);
    const at = Math.max(ctx.currentTime, when);
    if (ev[2] === 'bend') {
      const cents = deck.channelBend.get(ch) ?? 0;
      for (let i = 0; i < deck.voices.length; i += 1) {
        const v = deck.voices[i];
        if (v.active && v.channel === ch) v.source.detune.setValueAtTime(cents, at);
      }
      return;
    }
    const nodes = deck.channelNodes.get(ch);
    if (!nodes) return;
    if (ev[2] === 'pan') nodes.panner?.pan.setValueAtTime(deck.channelPan.get(ch) ?? 0, at);
    else nodes.gain.gain.setValueAtTime(channelGainValue(deck, ch), at);
  };

  const scheduleDeckNote = (
    ctx: AudioContext,
    deck: DeckState,
    note: readonly [number, number, number, number, number],
    when: number,
  ): void => {
    if (!deck.gainNode) {
      return;
    }
    if (deck.voiceCount >= MAX_ACTIVE_VOICES) {
      // Voice stealing (the synthesizer takes the voice closest to its end) instead of dropping the new note.
      let oldest = -1;
      for (let i = 0; i < deck.voices.length; i += 1) {
        if (deck.voices[i].active && (oldest < 0 || deck.voices[i].endTime < deck.voices[oldest].endTime)) oldest = i;
      }
      if (oldest < 0) return;
      const v = deck.voices[oldest];
      v.active = false;
      try {
        v.source.stop();
      } catch {
        // Already ended.
      }
      releaseVoiceNodes(v);
      deck.voices.splice(oldest, 1);
      deck.voiceCount = deck.voices.length;
    }
    const chNum = note[2];
    const ch = deck.channelData.get(chNum);
    if (!ch || !ch.regions.length) {
      return;
    }

    const effectiveKey = note[3] + (ch.transpose || 0);
    let region: MusicSampleRegion | null = null;
    for (let i = 0; i < ch.regions.length; i += 1) {
      const reg = ch.regions[i];
      if (effectiveKey >= reg.keys[0] && effectiveKey <= reg.keys[1]) {
        region = reg;
        break;
      }
    }
    if (!region) {
      return;
    }

    const buffer = deck.samples.get(region.file);
    if (!buffer) {
      return;
    }

    // Channel volume / expression live on the channel's gain node (they change while notes sound), so a note that
    // starts on a silent channel still sounds once a later volume step opens it.
    const velNorm = clamp01(note[4] / 127);
    const peak = velNorm * velNorm * Math.pow(10, -Math.abs(region.gainDb || 0) / 20) * 0.45;
    if (peak <= 0.0002) {
      return;
    }
    const chanNodes = channelNodesFor(ctx, deck, chNum);
    if (!chanNodes) {
      return;
    }

    const startAt = Math.max(ctx.currentTime, when);
    const hold = Math.max(MIN_NOTE_HOLD, note[1]);
    const atk = Math.max(0.002, region.attack ?? 0.002);
    const dec = Math.max(0.01, region.decay ?? 0.01);
    // DLS sustain is given in 0.1 % of the envelope's 96 dB range (read as dB-linear, like the decay: inferred).
    const susLevel = region.sustain ?? 1;
    const sus = susLevel >= 1 ? 1 : Math.max(MIN_EXP_GAIN, Math.pow(10, (-(1 - susLevel) * DB_RANGE) / 20));
    const rel = Math.max(0.02, Math.min(MAX_RELEASE_SEC, region.release ?? 0.1));
    const stopAt = startAt + hold + rel + 0.02;
    const bendCents = deck.channelBend.get(chNum) ?? 0;

    // Exclusive regions and key groups: the older voice is taken away with a 15 ms fade (as the reference synthesizer).
    if (region.exclusive || region.group) {
      for (const v of deck.voices) {
        if (!v.active || v.channel !== chNum || v.startTime > startAt) continue;
        if ((region.exclusive && v.key === effectiveKey) || (region.group && v.group === region.group)) {
          try {
            v.gain.gain.cancelScheduledValues(startAt);
            v.gain.gain.setTargetAtTime(0, startAt, 0.005);
            v.source.stop(startAt + 0.02);
          } catch {
            // Already ended.
          }
          v.endTime = Math.min(v.endTime, startAt + 0.07);
        }
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.pow(
      2,
      (effectiveKey - region.rootKey + (region.fineTuneCents || 0) / 100) / 12,
    );

    if (region.loop && region.loop.length >= 2) {
      const loopStart = Math.max(0, region.loop[0]);
      const loopEnd = Math.min(buffer.duration, region.loop[1]);
      if (loopEnd > loopStart + 0.005) {
        source.loop = true;
        source.loopStart = loopStart;
        source.loopEnd = loopEnd;
      }
    }

    if (bendCents) source.detune.setValueAtTime(bendCents, startAt);

    // DLS envelope: linear attack, then decay and release fall linearly in dB (exponential in amplitude).
    const gain = ctx.createGain();
    const gParam = gain.gain;
    gParam.setValueAtTime(MIN_EXP_GAIN, startAt);
    gParam.linearRampToValueAtTime(peak, startAt + atk);
    if (sus < 1) {
      // DLS level 1 (as the reference synthesizer): the decay falls 96 dB per decay time, linearly in dB, and stops at
      // the sustain floor, which it reaches after decay x (1 - sustain). A key let go earlier releases from where the
      // decay stood then.
      const floorAt = dec * (1 - susLevel);
      const heldFor = Math.max(0, hold - atk);
      if (heldFor >= floorAt) {
        gParam.exponentialRampToValueAtTime(Math.max(MIN_EXP_GAIN, peak * sus), startAt + atk + floorAt);
      } else if (heldFor > 0) {
        const lvl = peak * Math.pow(10, (-DB_RANGE * (heldFor / dec)) / 20);
        gParam.exponentialRampToValueAtTime(Math.max(MIN_EXP_GAIN, lvl), startAt + hold);
      }
    }
    gParam.setTargetAtTime(0, Math.max(startAt + atk, startAt + hold), rel * DB_TAU);

    let vibrato: OscillatorNode | null = null;
    let vibratoGain: GainNode | null = null;
    if (region.vibratoCents && region.vibratoHz) {
      vibrato = ctx.createOscillator();
      vibrato.frequency.value = region.vibratoHz;
      vibratoGain = ctx.createGain();
      vibratoGain.gain.value = region.vibratoCents;
      vibrato.connect(vibratoGain);
      vibratoGain.connect(source.detune);
      vibrato.start(startAt + (region.vibratoDelay ?? 0));
      vibrato.stop(stopAt);
    }

    // Region pan (DLS articulation) per voice; the channel's own pan is on the channel node.
    let panner: StereoPannerNode | null = null;
    source.connect(gain);
    if (region.pan && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, region.pan));
      gain.connect(panner);
      panner.connect(chanNodes.gain);
    } else {
      gain.connect(chanNodes.gain);
    }

    source.start(startAt);
    source.stop(stopAt);
    deck.voices.push({ source, gain, panner, vibrato, vibratoGain, channel: chNum, key: effectiveKey, startTime: startAt, group: region.group ?? 0, endTime: stopAt + 0.05, active: true });
    deck.voiceCount += 1;
  };

  const stepDeck = (ctx: AudioContext, deck: DeckState, stepDt: number, now: number): void => {
    if (!deck.playing || !deck.song) {
      return;
    }

    if (deck.fadeDuration > 0 && deck.gainNode) {
      deck.fadeElapsed = Math.min(deck.fadeDuration, deck.fadeElapsed + stepDt);
      const t = deck.fadeElapsed / deck.fadeDuration;
      const g = deck.fadeFrom + (deck.fadeTo - deck.fadeFrom) * t;
      deck.gainNode.gain.setValueAtTime(clamp01(g), now);
      if (deck.fadeElapsed >= deck.fadeDuration) {
        deck.fadeDuration = 0;
        if (deck.stopWhenFaded && deck.fadeTo <= 0.0001) {
          clearDeck(deck);
          return;
        }
      }
    }

    pruneFinishedVoices(deck, now);

    if (ctx.state !== 'running') {
      return;
    }

    const song = deck.song;
    const prevHead = deck.playhead;
    const windowEnd = prevHead + LOOKAHEAD_SEC;
    const changes = deck.events;
    const notes = song.notes;

    // Events and notes in time order, so a note starts with the bend in force at its own time.
    for (;;) {
      const evT = deck.changeCursor < changes.length ? changes[deck.changeCursor][0] : Infinity;
      const noT = deck.noteCursor < notes.length ? notes[deck.noteCursor][0] : Infinity;
      if (Math.min(evT, noT) > windowEnd) break;
      if (evT <= noT) {
        const ev = changes[deck.changeCursor++];
        applyEvent(ctx, deck, ev, now + Math.max(0, ev[0] - prevHead));
      } else {
        const note = notes[deck.noteCursor++];
        const delta = note[0] - prevHead;
        if (delta < -0.05) {
          continue;
        }
        scheduleDeckNote(ctx, deck, note, now + Math.max(0, delta));
      }
    }

    deck.playhead += stepDt;
    if (deck.playhead >= deck.loopEnd) {
      const loopSpan = Math.max(0.1, deck.loopEnd - deck.loopStart);
      deck.playhead = deck.loopStart + ((deck.playhead - deck.loopStart) % loopSpan);
      resetDeckChannels(deck, song, deck.playhead);
      deck.noteCursor = findFirstNoteAtOrAfter(notes, deck.playhead);
      deck.changeCursor = findFirstChangeAtOrAfter(changes, deck.playhead);
    }
  };

  const update = (dt: number): void => {
    if (disposed || dt <= 0) {
      return;
    }
    const ctx = boundCtx;
    if (!ctx) {
      return;
    }
    const stepDt = dt > MAX_STEP_DT ? MAX_STEP_DT : dt;
    const now = ctx.currentTime;
    stepDeck(ctx, decks[0], stepDt, now);
    stepDeck(ctx, decks[1], stepDt, now);
  };

  const handleUserGesture = (): void => {
    if (disposed) {
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (pendingSongId > 0 && !disposed) {
            const id = pendingSongId;
            pendingSongId = 0;
            void playSong(id, pendingFadeIn, pendingFadeOut);
          }
        })
        .catch(() => undefined);
    } else if (pendingSongId > 0 && !decks[activeDeckIdx].playing) {
      const id = pendingSongId;
      pendingSongId = 0;
      void playSong(id, pendingFadeIn, pendingFadeOut);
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
    for (let i = 0; i < 2; i += 1) {
      try {
        decks[i].gainNode?.disconnect();
      } catch {
        // Ignore.
      }
      decks[i].gainNode = null;
    }
    try {
      masterGain?.disconnect();
    } catch {
      // Ignore.
    }
    masterGain = null;
    boundCtx = null;
    indexCache = null;
    indexPromise = null;
    if (ownedCtx) {
      const ctx = ownedCtx;
      ownedCtx = null;
      void ctx.close().catch(() => undefined);
    }
  };

  return {
    get currentSongId(): number {
      return currentSongId;
    },
    get isPlaying(): boolean {
      return decks[activeDeckIdx].playing;
    },
    playSong,
    stop,
    unloadLevel,
    update,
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
