import * as THREE from 'three';

/**
 * Our own addition, wished for by the owner (24 Dec 2026) and OFF unless chosen under Options: instead of the menu after
 * Rynn's death, a sequence like that of the Souls games, made of Drakan's own things. She falls as always; the lights
 * of the soul crystals (classes "Soul Flare 01/02") leave her body; the picture darkens; at the last checkpoint they
 * come back to her and she gets up (her death clip, backwards), ending in the potions' "Health FX Starburst".
 * FIRST DRAFT: every time, size and number here is ours, for the owner to change. Listed in pipeline/CREATIVE_ADDITIONS.md.
 */
export interface SoulReturnHooks {
  /** A light drawn along its way. */
  streak(cls: string, at: THREE.Vector3, width: number, length: number, life: number, color: THREE.Color, velocity: THREE.Vector3): void;
  sound(file: string, volume: number): void;
  /** Rynn's feet. */
  feet(out: THREE.Vector3): THREE.Vector3;
  /** Covers the picture in `seconds`, keeps it so for `hold` and clears it again in `clear`. */
  darken(seconds: number, hold: number, clear: number): void;
  words(which: 'fallen' | 'rising' | 'none', seconds: number): void;
  /** Puts her at the checkpoint, alive; false when the level has to start anew instead. */
  goBack(): boolean;
  /** Plays her death backwards in `seconds`; `locked` keeps keys and wounds away from her. */
  rise(seconds: number): void;
  locked(on: boolean): void;
}

type Phase = 'none' | 'falling' | 'leaving' | 'dark' | 'rising';

const LEAVING = 3.6;
/** The lights are alone for so long before the word covers the middle of the picture. */
const WORD_AFTER = 1.3;
const DARK = 0.7;
const RISING = 2.6;
const FLARES = ['soul_flare_01', 'soul_flare_02'] as const;

export class SoulReturn {
  private phase: Phase = 'none';
  private t = 0;
  private due = 0;
  private fall = 0;
  private readonly body = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly gold = new THREE.Color('#ffd98a');
  private readonly red = new THREE.Color('#ff7a4a');
  private readonly mixed = new THREE.Color();

  constructor(private readonly hooks: SoulReturnHooks) {}

  get classes(): readonly string[] {
    return [...FLARES, 'health_fx_starburst'];
  }

  isRunning(): boolean {
    return this.phase !== 'none';
  }

  /** She has died; her fall takes `seconds`. */
  begin(seconds: number): void {
    this.phase = 'falling';
    this.t = 0;
    this.due = 0;
    this.fall = seconds;
  }

  /** A level change, a loaded game or a new level start ends it at once. */
  cancel(): void {
    if (this.phase === 'none') return;
    const rising = this.phase === 'rising';
    this.phase = 'none';
    this.hooks.words('none', 0);
    if (rising) this.hooks.locked(false);
  }

  update(dt: number): void {
    if (this.phase === 'none') return;
    this.t += dt;
    switch (this.phase) {
      case 'falling':
        if (this.t >= this.fall) {
          this.next('leaving');
          this.hooks.sound('audio/original/crystalup_2.wav', 0.6);
        }
        break;
      case 'leaving':
        if (this.t >= WORD_AFTER && this.t - dt < WORD_AFTER) this.hooks.words('fallen', LEAVING - WORD_AFTER + DARK);
        this.lights(dt, 26 * (1 - this.t / LEAVING) + 4, false);
        if (this.t >= LEAVING) {
          this.next('dark');
          this.hooks.darken(DARK, 0.35, 1.1);
        }
        break;
      case 'dark':
        // The picture is covered a moment before she is moved.
        if (this.t >= DARK + 0.1) {
          if (!this.hooks.goBack()) {
            this.phase = 'none';
            this.hooks.words('none', 0);
            return;
          }
          this.next('rising');
          this.hooks.locked(true);
          this.hooks.rise(RISING);
          this.hooks.words('rising', RISING);
          this.hooks.sound('audio/original/crystalup_4.wav', 0.6);
        }
        break;
      case 'rising':
        this.lights(dt, this.t < RISING * 0.75 ? 34 : 0, true);
        if (this.t >= RISING) {
          this.hooks.feet(this.body);
          for (let i = 0; i < 14; i += 1) {
            this.v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(2.4);
            this.hooks.streak('health_fx_starburst', this.at.copy(this.body).setY(this.body.y + 1), 0.12, 0.5, 0.5, this.gold, this.v);
          }
          this.phase = 'none';
          this.hooks.locked(false);
        }
        break;
    }
  }

  private next(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
    this.due = 0;
  }

  /** Lights out of her lying body, or from around back into it. */
  private lights(dt: number, perSecond: number, home: boolean): void {
    this.hooks.feet(this.body);
    this.due += perSecond * dt;
    while (this.due >= 1) {
      this.due -= 1;
      const a = Math.random() * Math.PI * 2;
      const life = home ? 0.7 + Math.random() * 0.3 : 1.2 + Math.random() * 0.8;
      const r = home ? 1.4 + Math.random() * 1.2 : Math.random() * 0.7;
      this.at.set(this.body.x + Math.cos(a) * r, this.body.y + (home ? 0.4 + Math.random() * 2 : 0.15), this.body.z + Math.sin(a) * r);
      if (home) {
        const up = 0.2 + 0.9 * Math.min(1, this.t / RISING);
        this.v.set(this.body.x, this.body.y + up, this.body.z).sub(this.at).divideScalar(life);
      } else {
        this.v.set(Math.cos(a) * 0.25, 0.9 + Math.random() * 0.8, Math.sin(a) * 0.25);
      }
      this.mixed.copy(home ? this.red : this.gold).lerp(home ? this.gold : this.red, Math.random() * 0.6);
      this.hooks.streak(FLARES[Math.random() < 0.5 ? 0 : 1], this.at, 0.09 + Math.random() * 0.09, 0.3 + Math.random() * 0.3, life, this.mixed, this.v);
    }
  }
}
