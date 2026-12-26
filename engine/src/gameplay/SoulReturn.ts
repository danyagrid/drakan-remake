import * as THREE from 'three';

/**
 * Our own addition, wished for by the owner (24 Dec 2026) and OFF unless chosen under Options: instead of the menu after
 * Rynn's death, a sequence like that of the Souls games, made of Drakan's own things. She falls as always; the lights
 * of the soul crystals (classes "Soul Flare 01/02") leave her body; the picture darkens; at the last checkpoint they
 * come back to her: she lies there, stirs, gets to her knees and slowly stands up (owner, 25 Dec 2026), ending in the potions' "Health FX Starburst".
 * FIRST DRAFT: every time, size and number here is ours, for the owner to change. Listed in pipeline/CREATIVE_ADDITIONS.md.
 */
export interface SoulReturnHooks {
  /** A light drawn along its way. */
  streak(cls: string, at: THREE.Vector3, width: number, length: number, life: number, color: THREE.Color, velocity: THREE.Vector3): void;
  sound(file: string): void;
  /** Rynn's feet. */
  feet(out: THREE.Vector3): THREE.Vector3;
  /** Covers the picture in `seconds`, keeps it so for `hold` and clears it again in `clear`. */
  darken(seconds: number, hold: number, clear: number): void;
  words(which: 'fallen' | 'rising' | 'none', seconds: number): void;
  /** Puts her at the checkpoint, alive; false when the level has to start anew instead. */
  goBack(): boolean;
  /** Her pose at this second of the death clip while she gets up. */
  pose(clipSecond: number): void;
  /** From there to her usual stand. */
  upright(seconds: number): void;
  locked(on: boolean): void;
  /** The camera looks at her lying (1) or standing (0). */
  lookDown(share: number): void;
}

type Phase = 'none' | 'falling' | 'leaving' | 'dark' | 'rising';

const LEAVING = 3.6;
/** The lights are alone for so long before the word covers the middle of the picture. */
const WORD_AFTER = 1.3;
const DARK = 0.7;
/**
 * Getting up: the original's own death clip backwards and slowly, [second, second of the clip]. It goes from lying on her back over sitting
 * and a crouch to standing, so every pose is the original's and she never leaves the floor (the owner, 25 Dec 2026: "she jumps out of the
 * floor"; blending from lying to a kneeling pose lifted her hips to 0.75 m and down again). The pace is ours: heavy, slowest while she sits up, with a short rest in the crouch.
 */
const GETTING_UP: ReadonlyArray<[number, number]> = [
  [0, 2.1], [0.8, 2.0], [1.7, 1.45], [2.3, 0.7], [2.8, 0.46], [4.3, 0.3], [4.9, 0.25], [5.5, 0.21], [6.8, 0.09], [7.6, 0],
];
const ON_FEET = 7.6;
/** From the clip's first pose to her usual stand. */
const UPRIGHT = 0.7;
const RISING = ON_FEET + UPRIGHT;
/** The pace changes softly over this long, s. */
const PACE_SOFT = 0.5;

function clipSecond(t: number): number {
  const at = (x: number): number => {
    let k = 1;
    while (k < GETTING_UP.length - 1 && GETTING_UP[k][0] < x) k += 1;
    const [a, u] = GETTING_UP[k - 1], [b, v] = GETTING_UP[k];
    return u + (v - u) * Math.min(1, Math.max(0, (x - a) / (b - a)));
  };
  let sum = 0;
  for (let i = -4; i <= 4; i += 1) sum += at(t + (i / 8) * PACE_SOFT);
  return sum / 9;
}
/** She has sat up, she crouches, she straightens (s into getting up). */
const STEPS_OF_RISING = [0.05, 2.3, 4.9] as const;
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
    this.hooks.lookDown(0);
  }

  update(dt: number): void {
    if (this.phase === 'none') return;
    this.t += dt;
    switch (this.phase) {
      case 'falling':
        if (this.t >= this.fall) {
          this.next('leaving');
          this.hooks.sound('audio/original/crystalup_2.wav');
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
          this.riseNow();
        }
        break;
      case 'rising':
        if (this.t < ON_FEET) this.hooks.pose(clipSecond(this.t));
        else if (this.t - dt < ON_FEET) this.hooks.upright(UPRIGHT);
        {
          const u = Math.min(1, Math.max(0, (this.t - 1.3) / (RISING - 1.3)));
          this.hooks.lookDown(1 - u * u * (3 - 2 * u));
        }
        this.lights(dt, this.t < RISING * 0.7 ? 26 : 0, true);
        this.winding(dt);
        if (this.t >= RISING) {
          this.hooks.feet(this.body);
          this.burst(26, 1, 2.8);
          this.ring(22, 3.2);
          this.hooks.sound('audio/original/crystalup_2.wav');
          this.phase = 'none';
          this.hooks.locked(false);
        }
        break;
    }
  }

  /** She lies there and gets up; also after the level had to start anew. */
  riseNow(): void {
    this.next('rising');
    this.hooks.locked(true);
    this.hooks.lookDown(1);
    this.hooks.pose(clipSecond(0));
    this.hooks.words('rising', RISING);
    this.hooks.sound('audio/original/crystalup_4.wav');
  }

  private next(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
    this.due = 0;
  }

  /**
   * While she gets up (owner, 25 Dec 2026: "add effects while she goes up"): two lines of lights wind up round her, as high as she has got and
   * faster towards the end, and with every step of it (she sits, crouches, stands) a ring of light runs out over the ground.
   */
  private winding(dt: number): void {
    const share = Math.min(1, this.t / ON_FEET);
    const before = this.turn;
    this.turn += dt * (2.2 + 5 * share);
    const top = 0.35 + 1.45 * share * share * (3 - 2 * share);
    this.hooks.feet(this.body);
    for (let k = Math.ceil(before / 0.16); k * 0.16 <= this.turn; k += 1) {
      const a = k * 0.16;
      const u = ((k * 0.021) % 1);
      const r = 0.75 - 0.3 * u;
      for (const side of [0, Math.PI]) {
        this.at.set(this.body.x + Math.cos(a + side) * r, this.body.y + 0.05 + top * u, this.body.z + Math.sin(a + side) * r);
        this.v.set(-Math.sin(a + side) * 0.7, 0.35 + 0.5 * share, Math.cos(a + side) * 0.7);
        this.mixed.copy(side ? this.red : this.gold);
        this.hooks.streak(FLARES[side ? 1 : 0], this.at, 0.1, 0.35, 0.75, this.mixed, this.v);
      }
    }
    for (const when of STEPS_OF_RISING) {
      if (this.t < when || this.t - dt >= when) continue;
      this.ring(16, 1.6 + when * 0.15);
      this.burst(8, 0.5, 1.4);
    }
  }

  private turn = 0;

  /** Lights running out over the ground from where she is. */
  private ring(count: number, speed: number): void {
    this.hooks.feet(this.body);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      this.v.set(Math.cos(a) * speed, 0.12, Math.sin(a) * speed);
      this.at.set(this.body.x + Math.cos(a) * 0.25, this.body.y + 0.12, this.body.z + Math.sin(a) * 0.25);
      this.hooks.streak(FLARES[i % 2], this.at, 0.11, 0.55, 0.7, i % 2 ? this.red : this.gold, this.v);
    }
  }

  private burst(count: number, up: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      this.v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed);
      this.hooks.streak('health_fx_starburst', this.at.copy(this.body).setY(this.body.y + up), 0.13, 0.5, 0.55, this.gold, this.v);
    }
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
