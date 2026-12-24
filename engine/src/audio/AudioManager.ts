import type { IAssetProvider } from '../assets/IAssetProvider';
import type { EventBus } from '../core/EventBus';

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

const SFX_CANDIDATES: Record<SfxId, readonly string[]> = {
  sword_swing: ['audio/sword_swing.wav', 'audio/sword_swing.ogg'],
  hit: ['audio/hit.wav', 'audio/hit.ogg'],
  pickup: ['audio/pickup.wav', 'audio/pickup.ogg'],
  door_open: ['audio/door_open.wav', 'audio/door_open.ogg'],
  barrel_break: ['audio/barrel_break.wav', 'audio/barrel_break.ogg'],
  splash: ['audio/splash.wav', 'audio/splash.ogg'],
  block: ['audio/block.wav', 'audio/block.ogg'],
  lever: ['audio/lever.wav', 'audio/lever.ogg'],
  potion: ['audio/potion.wav', 'audio/potion.ogg'],
  player_hurt: ['audio/player_hurt.wav', 'audio/player_hurt.ogg'],
  death: ['audio/death.wav', 'audio/death.ogg'],
  locked: ['audio/locked.wav', 'audio/locked.ogg'],
};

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

  private readonly buffers = new Map<SfxId, AudioBuffer | null>();
  private readonly inflight = new Map<SfxId, Promise<AudioBuffer | null>>();
  private readonly warnedMissing = new Set<SfxId>();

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

  play(id: SfxId, volume = 0.8, pitchJitter = 0.06): void {
    if (this.disposed || this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay restriction; will resume on next user interaction.
      });
    }

    if (this.buffers.has(id)) {
      const cached = this.buffers.get(id);
      if (cached) {
        this.triggerBuffer(ctx, cached, volume, pitchJitter);
      }
      return;
    }

    void this.loadSfx(id, ctx).then((buffer) => {
      if (buffer && !this.disposed && !this.muted && this.ctx === ctx) {
        this.triggerBuffer(ctx, buffer, volume, pitchJitter);
      }
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('pointerdown', this.onUnlockBound);
    window.removeEventListener('keydown', this.onUnlockBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    this.buffers.clear();
    this.inflight.clear();
    this.warnedMissing.clear();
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
      const change = document.hidden ? this.ctx.suspend() : this.ctx.resume();
      void change.catch(() => undefined);
    }
  };

  private handleUserGesture(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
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

  /** Play any sound of the bundle by its path. */
  playFile(path: string, volume = 0.8, rate = 1): void {
    const ctx = this.disposed || this.muted ? null : this.ensureContext();
    if (!ctx) {
      return;
    }
    let loading = this.files.get(path);
    if (!loading) {
      loading = this.assetProvider.loadAudioBuffer(path, ctx).catch(() => null);
      this.files.set(path, loading);
    }
    void loading.then((buffer) => {
      if (buffer && !this.disposed && !this.muted && this.ctx === ctx) {
        this.triggerBuffer(ctx, buffer, volume, 0, rate); // as recorded: no random pitch
      }
    });
  }

  private loadSfx(id: SfxId, ctx: AudioContext): Promise<AudioBuffer | null> {
    const existing = this.inflight.get(id);
    if (existing) {
      return existing;
    }

    const candidates = SFX_CANDIDATES[id];
    const promise = (async (): Promise<AudioBuffer | null> => {
      for (let i = 0; i < candidates.length; i += 1) {
        const path = candidates[i];
        const url = await this.assetProvider.resolveUrl(path);
        if (!url) {
          continue;
        }
        const buffer = await this.assetProvider.loadAudioBuffer(path, ctx);
        if (buffer) {
          this.buffers.set(id, buffer);
          this.inflight.delete(id);
          return buffer;
        }
      }

      this.buffers.set(id, null);
      this.inflight.delete(id);
      if (!this.warnedMissing.has(id)) {
        this.warnedMissing.add(id);
        console.warn(`[Audio] Optional SFX "${id}" missing (.wav/.ogg); using silent fallback.`);
      }
      return null;
    })();

    this.inflight.set(id, promise);
    return promise;
  }

  private triggerBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    volume: number,
    pitchJitter: number,
    rate = 1,
  ): void {
    if (!this.masterGain) {
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    if (pitchJitter > 0) {
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
    }

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1.5, volume));

    source.connect(gain);
    gain.connect(this.masterGain);
    source.start();
    this.lastSource = source;
    this.lastGain = gain;
  }

  private lastSource: AudioBufferSourceNode | null = null;
  private lastGain: GainNode | null = null;

  /** A looping file (the under-water loop); the returned function stops it. */
  playLoop(path: string, volume = 0.8, rate = 1): () => void {
    const stop = this.playVoice(path, volume, true, rate);
    return stop;
  }

  /** Like playFile, but the returned function stops the sound (used for voice lines of a skipped scene). */
  playVoice(path: string, volume = 1, loop = false, rate = 1): () => void {
    let stopped = false;
    let node: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    // A loop also starts while the sound is off: it is there when the sound comes back.
    const ctx = this.disposed || (this.muted && !loop) ? null : this.ensureContext();
    if (ctx) {
      let loading = this.files.get(path);
      if (!loading) {
        loading = this.assetProvider.loadAudioBuffer(path, ctx).catch(() => null);
        this.files.set(path, loading);
      }
      void loading.then((buffer) => {
        if (buffer && !stopped && !this.disposed && (loop || !this.muted) && this.ctx === ctx) {
          this.triggerBuffer(ctx, buffer, volume, 0, rate);
          node = this.lastSource;
          gain = this.lastGain;
          if (node && loop) {
            node.loop = true;
            gain?.gain.setValueAtTime(0, ctx.currentTime);
            gain?.gain.linearRampToValueAtTime(Math.min(1.5, volume), ctx.currentTime + LOOP_FADE_S);
          }
        }
      });
    }
    return () => {
      stopped = true;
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
