import type { IAssetProvider } from '../assets/IAssetProvider';
import type { EventBus } from '../core/EventBus';
import { loudness, sideways, type SoundRecord } from './loudness';

export type SfxId =
  | 'sword_swing'
  | 'hit'
  | 'pickup'
  | 'door_open'
  | 'barrel_break'
  | 'splash'
  | 'block'
  | 'lever'
  | 'potion'
  | 'player_hurt'
  | 'death'
  | 'locked';

/** The original sound behind each short name; older bundles only have the short-named copies. */
const SFX_ORIGINAL: Record<SfxId, string> = {
  sword_swing: 'whoosh1', hit: 'flesh01', pickup: 'swordup_5', door_open: 'bigdooro_5', barrel_break: 'barrel_explode', splash: 'dive_into_water',
  block: 'sword01', lever: 'switchverb_1', potion: 'drink_5', player_hurt: 'hurt1', death: 'death_1', locked: 'its_locked_2',
};

type Place = Readonly<{ x: number; y: number; z: number }>;

/** A sound that is playing somewhere: its loudness follows its way to the listener. */
interface Placed {
  sent?: number; // the last level told to the browser, and when (its sound clock)
  sentAt?: number;
  sentSide?: number;
  left: GainNode;
  right: GainNode;
  gain: GainNode;
  path: string;
  at: Place;
  extra: number;
  loop: boolean;
}

/** Time constant of every change of volume, and how a loop starts and ends (s). */
const VOLUME_GLIDE_S = 0.12;
const LOOP_FADE_S = 0.15;

export class AudioManager {
  private readonly assetProvider: IAssetProvider;
  private readonly eventBus: EventBus;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private disposed = false;

  private records: Record<string, SoundRecord> = {};
  private readonly ear = { x: 0, y: 0, z: 0 };
  private readonly placed = new Set<Placed>();

  private readonly onUnlockBound: () => void;

  constructor(assetProvider: IAssetProvider, eventBus: EventBus) {
    this.assetProvider = assetProvider;
    this.eventBus = eventBus;
    this.onUnlockBound = this.handleUserGesture.bind(this);
    window.addEventListener('pointerdown', this.onUnlockBound, { passive: true });
    window.addEventListener('keydown', this.onUnlockBound, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibilityBound);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) {
      return;
    }
    this.muted = muted;
    this.syncGain();
    this.eventBus.emit('audio:muted', { muted: this.muted });
  }

  private volume = 1;

  /** 0-1; the change is a short glide, never a jump. */
  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncGain();
  }

  private syncGain(): void {
    if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, VOLUME_GLIDE_S);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Returns the shared AudioContext (creating it lazily if allowed), or null if disposed/unavailable. */
  getContext(): AudioContext | null {
    return this.disposed ? null : this.ensureContext();
  }

  /** Volume and range of every original sound (audio/original.json). */
  setRecords(records: Record<string, SoundRecord>): void {
    this.records = records;
  }

  private readonly rightward = { x: 1, y: 0, z: 0 };

  /** The listener (the camera, and where its right is), every frame: sounds that have a place get louder and quieter with the way to it. */
  listen(ear: Place, rightward?: Place): void {
    if (rightward) [this.rightward.x, this.rightward.y, this.rightward.z] = [rightward.x, rightward.y, rightward.z];
    this.ear.x = ear.x;
    this.ear.y = ear.y;
    this.ear.z = ear.z;
    if (this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const p of this.placed) {
      // Only a change, and one for each moment of the sound clock: the browser keeps every change it is told until its clock has passed it. Told one
      // for every sound and picture, a page whose clock lagged behind collected so many that it stopped answering (25 Dec 2026).
      const level = this.levelOf(p.path, p.at, p.extra);
      const side = this.sideOf(p.at);
      if (p.sentAt === now || (Math.abs(level - (p.sent ?? -1)) < 0.0005 && Math.abs(side - (p.sentSide ?? 0)) < 10)) continue;
      p.sentSide = side;
      p.left.gain.setTargetAtTime(side > 0 ? 10 ** (-side / 2000) : 1, now, 0.02);
      p.right.gain.setTargetAtTime(side < 0 ? 10 ** (side / 2000) : 1, now, 0.02);
      p.sent = level;
      p.sentAt = now;
      p.gain.gain.setTargetAtTime(level, now, p.loop ? LOOP_FADE_S / 3 : 0.01);
    }
  }

  /** How far away this sound can be heard (m; 0 = everywhere). */
  range(path: string): number {
    return (this.records[path]?.dropoff ?? 0) * 4; // level units
  }

  /** The bundle's record of a sound: its volume, range and length. */
  record(path: string): SoundRecord | undefined {
    return this.records[path];
  }

  private sideOf(at: Place): number {
    return sideways(at.x - this.ear.x, at.y - this.ear.y, at.z - this.ear.z, this.rightward);
  }

  private levelOf(path: string, at: Place | null, extra: number): number {
    return loudness(this.records[path], at ? Math.hypot(at.x - this.ear.x, at.y - this.ear.y, at.z - this.ear.z) : 0, extra);
  }

  play(id: SfxId, at: Place | null = null): void {
    const path = `audio/original/${SFX_ORIGINAL[id]}.wav`;
    this.playFile(this.records[path] ? path : `audio/${id}.wav`, at);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('pointerdown', this.onUnlockBound);
    window.removeEventListener('keydown', this.onUnlockBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    this.placed.clear();
    this.masterGain = null;
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  /** Phones keep playing sound from a hidden app unless the context is suspended. */
  private readonly onVisibilityBound = (): void => {
    if (this.ctx) {
      const change = document.hidden || this.held ? this.ctx.suspend() : this.ctx.resume();
      void change.catch(() => undefined);
    }
  };

  private held = false;

  isHeld(): boolean {
    return this.held;
  }

  /** The menu is open: every sound stops where it is and goes on from there afterwards. */
  hold(on: boolean): void {
    if (this.held === on) return;
    this.held = on;
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined);
  }

  /** May sound be heard now? Browsers keep a page silent until its player has clicked or pressed a key. */
  async sounding(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => undefined), new Promise((done) => setTimeout(done, 400))]);
    return ctx.state === 'running';
  }

  /** Fetches a sound that has to come on the dot. */
  prepare(path: string): void {
    const ctx = this.ensureContext();
    if (ctx && !this.files.has(path)) this.files.set(path, this.assetProvider.loadAudioBuffer(path, ctx).catch(() => null));
  }

  private handleUserGesture(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended' && !this.held) {
      void ctx.resume().catch(() => {
        // Ignore resume rejection.
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (this.disposed || typeof window === 'undefined') {
      return null;
    }
    const AudioCtxCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) {
      return null;
    }
    try {
      const ctx = new AudioCtxCtor();
      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : this.volume;
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = gain;
      return ctx;
    } catch {
      return null;
    }
  }

  private readonly files = new Map<string, Promise<AudioBuffer | null>>();

  /** Seconds this file lasts; null when it cannot be read. */
  async lengthOf(path: string): Promise<number | null> {
    return (await this.files.get(path))?.duration ?? null;
  }

  /** Play any sound of the bundle once, as loud as the original does: at a place, or right here (null). `extra`: see loudness.ts. */
  playFile(path: string, at: Place | null = null, rate = 1, extra = 0): void {
    this.start(path, at && { x: at.x, y: at.y, z: at.z }, false, rate, extra);
  }

  /** Loop a sound until the returned function is called. A place given as an object may move on: the sound goes with it. */
  playLoop(path: string, at: Place | null = null, rate = 1): () => void {
    return this.start(path, at, true, rate, 0);
  }

  /** Like playFile, but the returned function stops the sound (voice lines of a skipped scene), and it goes along with `at`. */
  playVoice(path: string, at: Place | null = null, extra = 0): () => void {
    return this.start(path, at, false, 1, extra);
  }

  /** A sound the level itself placed: `at` may move, and `ended` tells when a single one is over (or cannot be heard at all). */
  playPlaced(path: string, at: Place | null, loop: boolean, ended: () => void): () => void {
    return this.start(path, at, loop, 1, 0, ended);
  }

  private waiting: Array<() => void> | null = null;
  /** While a loading screen is up every new sound waits for its end. */
  setWaiting(waiting: boolean): void {
    if (waiting === (this.waiting !== null)) return;
    const held = this.waiting ?? [];
    this.waiting = waiting ? [] : null;
    for (const go of held) go();
  }

  private start(path: string, at: Place | null, loop: boolean, rate: number, extra: number, ended?: () => void): () => void {
    if (this.waiting) { // the level is not seen yet: it sounds when the loading screen is gone
      let stop: (() => void) | null = null, gone = false;
      this.waiting.push(() => { if (!gone) stop = this.start(path, at, loop, rate, extra, ended); });
      return () => { gone = true; stop?.(); };
    }
    let stopped = false;
    let node: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let placed: Placed | null = null;
    // A loop also starts while the sound is off: it is there when the sound comes back.
    const ctx = this.disposed || (this.muted && !loop) ? null : this.ensureContext();
    if (!ctx && !loop) ended?.();
    if (ctx) {
      let loading = this.files.get(path);
      if (!loading) {
        loading = this.assetProvider.loadAudioBuffer(path, ctx).catch(() => null);
        this.files.set(path, loading);
      }
      void loading.then((buffer) => {
        if (!buffer || stopped || this.disposed || (this.muted && !loop) || this.ctx !== ctx || !this.masterGain) {
          if (!stopped && !loop) ended?.();
          return;
        }
        const level = this.levelOf(path, at, extra);
        if (level <= 0 && !loop && !at) return void ended?.();
        node = ctx.createBufferSource();
        node.buffer = buffer;
        node.playbackRate.value = rate;
        node.loop = loop;
        gain = ctx.createGain();
        gain.gain.value = loop ? 0 : level;
        if (loop) gain.gain.setTargetAtTime(level, ctx.currentTime, LOOP_FADE_S / 3);
        node.connect(gain);
        if (at) {
          const ears = ctx.createChannelMerger(2), left = ctx.createGain(), right = ctx.createGain(), side = this.sideOf(at);
          left.gain.value = side > 0 ? 10 ** (-side / 2000) : 1;
          right.gain.value = side < 0 ? 10 ** (side / 2000) : 1;
          gain.connect(left).connect(ears, 0, 0);
          gain.connect(right).connect(ears, 0, 1);
          ears.connect(this.masterGain);
          const p: Placed = { gain, left, right, path, at, extra, loop, sentSide: side };
          placed = p;
          this.placed.add(p);
          node.onended = () => {
            this.placed.delete(p);
            ears.disconnect();
            if (!stopped) ended?.();
          };
        } else {
          gain.connect(this.masterGain);
          if (ended) node.onended = () => { if (!stopped) ended(); };
        }
        node.start();
      });
    }
    return () => {
      stopped = true;
      if (placed) this.placed.delete(placed);
      try {
        if (loop && node && gain && this.ctx) {
          const t = this.ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(0, t, LOOP_FADE_S / 3);
          node.stop(t + LOOP_FADE_S);
          return;
        }
        node?.stop();
      } catch {
        // already ended
      }
    };
  }
}
