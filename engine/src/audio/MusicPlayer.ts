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
  file: string;
  rootKey: number;
  fineTuneCents: number;
  gainDb: number;
  loop: [number, number] | null;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
}

export interface MusicChannelData {
  instrument: string;
  volume: number;
  pan: number;
  transpose: number;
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
  endTime: number;
  active: boolean;
}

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
  voices: ActiveVoice[];
  voiceCount: number;
}

const LOOKAHEAD_SEC = 0.25;
const MAX_ACTIVE_VOICES = 48;
const DEFAULT_FADE_IN_SEC = 1.2;
const DEFAULT_FADE_OUT_SEC = 1.0;
const MIN_EXP_GAIN = 0.0001;
const MIN_NOTE_HOLD = 0.02;
const MAX_RELEASE_SEC = 2.0;
const MAX_STEP_DT = 0.1;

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
    voices: [],
    voiceCount: 0,
  };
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
    try {
      v.source.disconnect();
      v.gain.disconnect();
      v.panner?.disconnect();
    } catch {
      // Ignore disconnect errors during cleanup.
    }
  }
  deck.voices.length = 0;
  deck.voiceCount = 0;
}

function resetDeckChannels(deck: DeckState, song: MusicSongData, upToTime: number): void {
  deck.channelVol.clear();
  deck.channelPan.clear();
  deck.channelData.clear();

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

  for (let i = 0; i < song.changes.length; i += 1) {
    const change = song.changes[i];
    if (change[0] >= upToTime) {
      break;
    }
    const chNum = change[1];
    if (change[2] === 'volume') {
      deck.channelVol.set(chNum, clamp01(change[3]));
    } else if (change[2] === 'pan') {
      deck.channelPan.set(chNum, Math.max(-1, Math.min(1, change[3])));
    }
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
        for (let i = 0; i < 2; i += 1) {
          const g = ctx.createGain();
          g.gain.value = 0;
          g.connect(masterGain);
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
          try {
            v.source.disconnect();
            v.gain.disconnect();
            v.panner?.disconnect();
          } catch {
            // Ignore already disconnected nodes.
          }
        }
        continue;
      }
      deck.voices[write++] = v;
    }
    deck.voices.length = write;
    deck.voiceCount = write;
  };

  const scheduleDeckNote = (
    ctx: AudioContext,
    deck: DeckState,
    note: readonly [number, number, number, number, number],
    when: number,
  ): void => {
    if (!deck.gainNode || deck.voiceCount >= MAX_ACTIVE_VOICES) {
      return;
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

    const velNorm = clamp01(note[4] / 127);
    const chVol = deck.channelVol.get(chNum) ?? clamp01(ch.volume);
    const peak =
      velNorm *
      velNorm *
      chVol *
      chVol *
      Math.pow(10, -Math.abs(region.gainDb || 0) / 20) *
      0.45;
    if (peak <= 0.0002) {
      return;
    }

    const startAt = Math.max(ctx.currentTime, when);
    const hold = Math.max(MIN_NOTE_HOLD, note[1]);
    const atk = Math.max(0.002, region.attack ?? 0.002);
    const dec = Math.max(0.01, region.decay ?? 0.01);
    const sus = Math.max(MIN_EXP_GAIN, Math.min(1, region.sustain ?? 1));
    const rel = Math.max(0.02, Math.min(MAX_RELEASE_SEC, region.release ?? 0.1));
    const stopAt = startAt + hold + rel + 0.02;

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

    const gain = ctx.createGain();
    const gParam = gain.gain;
    gParam.setValueAtTime(MIN_EXP_GAIN, startAt);
    gParam.linearRampToValueAtTime(peak, startAt + atk);
    gParam.linearRampToValueAtTime(Math.max(MIN_EXP_GAIN, peak * sus), startAt + atk + dec);
    gParam.setValueAtTime(Math.max(MIN_EXP_GAIN, peak * sus), startAt + hold);
    gParam.linearRampToValueAtTime(0, startAt + hold + rel);

    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = deck.channelPan.get(chNum) ?? Math.max(-1, Math.min(1, ch.pan));
      source.connect(gain);
      gain.connect(panner);
      panner.connect(deck.gainNode);
    } else {
      source.connect(gain);
      gain.connect(deck.gainNode);
    }

    source.start(startAt);
    source.stop(stopAt);
    deck.voices.push({ source, gain, panner, endTime: stopAt + 0.05, active: true });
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
    const changes = song.changes;
    const notes = song.notes;

    while (deck.changeCursor < changes.length && changes[deck.changeCursor][0] <= windowEnd) {
      const chg = changes[deck.changeCursor++];
      if (chg[2] === 'volume') {
        deck.channelVol.set(chg[1], clamp01(chg[3]));
      } else if (chg[2] === 'pan') {
        deck.channelPan.set(chg[1], Math.max(-1, Math.min(1, chg[3])));
      }
    }

    while (deck.noteCursor < notes.length && notes[deck.noteCursor][0] <= windowEnd) {
      const note = notes[deck.noteCursor++];
      const delta = note[0] - prevHead;
      if (delta < -0.05) {
        continue;
      }
      scheduleDeckNote(ctx, deck, note, now + Math.max(0, delta));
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
