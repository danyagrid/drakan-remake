import * as THREE from 'three';
import type { IAssetProvider } from '../../assets/IAssetProvider';
import type { RaycastHit } from '../../core/types';
import type { CollisionWorld } from '../../world/CollisionWorld';

export type FireballOwner = 'player' | 'enemy';

export interface FireballHitHandler {
  /** Return true when something solid to the fireball is at this point. */
  touches(point: THREE.Vector3, owner: FireballOwner): boolean;
  explode(point: THREE.Vector3, owner: FireballOwner, damage: number): void;
}

/** One part of fx/fx.json, written by pipeline/exporter/fx.py from the retail effect classes. */
interface FxPart {
  sheet?: string;
  frames?: number;
  fps?: number;
  width?: number;
  height?: number;
  flat?: boolean;
  upSpeed?: number;
  initialScale?: number;
  maximumScale?: number;
  growthRate?: number;
  shrinkFadeRate?: number;
  windSpeed?: number;
  rotationDegPerSecond?: number;
  count?: number;
  scatter?: number;
  pickOne?: boolean;
  spawnEvery?: number;
  life?: number;
  fade?: number;
  startScale?: number;
  scaleLimit?: number;
  color?: string;
  intensity?: number;
  radius?: number;
  alpha?: number;
  seconds?: number;
  fullWithin?: number;
  upTo?: number;
}

interface FxDoc {
  fireball?: {
    topSpeed?: { value: number };
    acceleration?: { value: number };
    accelerationTime?: { value: number };
    launchPitchNotes?: { value: number };
    sounds?: { launch?: string; impact?: string };
    burn?: { damagePerSecond: number; seconds: number; sound?: string } | null;
    parts?: Record<string, FxPart>;
    impact?: string[];
  };
}

/** A sprite sheet: one texture per sprite so each can show its own frame. */
interface Sheet {
  texture: THREE.Texture;
  part: FxPart;
  additive: boolean;
}

interface Puff {
  sprite: THREE.Sprite | null;
  mesh: THREE.Mesh | null;
  sheet: Sheet | null;
  velocity: THREE.Vector3;
  age: number;
  /** Seconds the animation runs; the puff goes away after it. */
  span: number;
  size: number;
  scale: number;
  /** Trail sprites fade over the last `fade` seconds and grow between two scales. */
  fade: number;
  growTo: number;
  spin: number;
  /** Scale per second set by the caller (flame stream), or 0: the sheet's own growth rate. */
  growRate: number;
  /** A flame that will meet a wall: at this age, and the wall's normal there. */
  wallAt: number;
  wall: THREE.Vector3 | null;
}

interface Ball {
  sprite: THREE.Sprite;
  texture: THREE.Texture | null;
  velocity: THREE.Vector3;
  direction: THREE.Vector3;
  speed: number;
  topSpeed: number;
  owner: FireballOwner;
  damage: number;
  life: number;
  age: number;
  trailGap: number;
  /** Seconds since impact for the fallback burst, or -1 while flying. */
  burst: number;
}

const BALL_POOL = 32;
const PUFF_POOL = 320;
const BURST_SECONDS = 0.45;
/** Seconds between two puffs of the flame stream. */
const STREAM_PUFF_EVERY = 0.02;

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, '#fff7d0');
  g.addColorStop(0.3, '#ffb03a');
  g.addColorStop(0.65, '#c23a08');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function showFrame(texture: THREE.Texture, frames: number, frame: number): void {
  texture.offset.x = Math.min(frames - 1, Math.max(0, Math.floor(frame))) / frames;
}

/**
 * Pooled fireballs of Arokh and of enemy dragons, drawn with the retail effect sprites when the bundle has fx/fx.json:
 * an animated ball with its light, a flame trail behind it and, on impact, a flat blast ring, four fire bursts,
 * a smoke cloud and a short flash of the screen. Without fx.json a plain glow is drawn as before.
 */
export class Fireballs {
  private readonly group = new THREE.Group();
  private readonly balls: Ball[] = [];
  private readonly puffs: Puff[] = [];
  private readonly light = new THREE.PointLight('#ff8a2a', 0, 26, 1.6);
  private readonly glow = glowTexture();
  private readonly flashDiv: HTMLDivElement;
  private flashLeft = 0;
  private flashPeak = 0;
  private flashSeconds = 0.5;
  private readonly _dir = new THREE.Vector3();
  private readonly _p = new THREE.Vector3();
  private readonly _hit: RaycastHit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  private readonly sheets = new Map<string, Sheet>();
  private fx: NonNullable<FxDoc['fireball']> | null = null;
  private lightPower = 60;
  private camera: THREE.Camera | null = null;
  private streamGap = 0;
  private playSound: ((path: string, at: THREE.Vector3, rate: number) => void) | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly collision: CollisionWorld,
    private readonly handler: FireballHitHandler,
  ) {
    for (let i = 0; i < BALL_POOL; i += 1) {
      const material = new THREE.SpriteMaterial({ map: this.glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      this.group.add(sprite);
      this.balls.push({
        sprite, texture: null, velocity: new THREE.Vector3(), direction: new THREE.Vector3(), speed: 0, topSpeed: 0,
        owner: 'player', damage: 0, life: 0, age: 0, trailGap: 0, burst: -1,
      });
    }
    this.group.add(this.light);
    scene.add(this.group);
    this.flashDiv = document.createElement('div');
    this.flashDiv.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:5;';
    document.body.appendChild(this.flashDiv);
  }

  /** Reads fx/fx.json and its sheets. Safe to call more than once; keeps the plain glow when the files are missing. */
  async load(assets: IAssetProvider, camera: THREE.Camera, playSound: (path: string, at: THREE.Vector3, rate: number) => void): Promise<void> {
    this.camera = camera;
    this.playSound = playSound;
    if (this.fx || this.puffs.length > 0) {
      return;
    }
    const doc = await assets.loadJson<FxDoc>('fx/fx.json');
    const fx = doc?.fireball;
    if (!fx?.parts) {
      return;
    }
    const loader = new THREE.TextureLoader();
    for (const [key, part] of Object.entries(fx.parts)) {
      if (!part.sheet || !part.frames) {
        continue;
      }
      const url = await assets.resolveUrl(part.sheet);
      if (!url) {
        continue;
      }
      try {
        // A blob URL also works in builds that carry the bundle inside the page.
        const blob = await (await fetch(url)).blob();
        const blobUrl = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/png' }));
        const texture = await loader.loadAsync(blobUrl);
        URL.revokeObjectURL(blobUrl);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.LinearFilter;
        texture.repeat.set(1 / part.frames, 1);
        this.sheets.set(key, { texture, part, additive: !key.includes('smoke') });
      } catch {
        // Leave this part out.
      }
    }
    const ball = this.sheets.get('ball');
    if (!ball) {
      return;
    }
    this.fx = fx;
    const light = fx.parts.light;
    if (light?.color) {
      this.light.color.set(light.color);
      this.light.distance = (light.radius ?? 12) * 2;
      this.lightPower = 20 * (light.intensity ?? 3);
    }
    for (const b of this.balls) {
      b.texture = ball.texture.clone();
      b.sprite.material.map = b.texture;
      b.sprite.material.needsUpdate = true;
    }
    const flash = fx.parts.flash;
    if (flash?.color) {
      this.flashDiv.style.background = flash.color;
      this.flashSeconds = flash.seconds ?? 0.5;
    }
    for (let i = 0; i < PUFF_POOL; i += 1) {
      this.puffs.push({
        wallAt: Infinity, wall: null, sprite: null, mesh: null, sheet: null, velocity: new THREE.Vector3(), age: 0, span: 0, size: 1, scale: 1,
        fade: 0, growTo: 0, spin: 0, growRate: 0,
      });
    }
  }

  /** Burning values of the breath, for the damage that keeps going after a hit. */
  getBurn(): { damagePerSecond: number; seconds: number; sound?: string } | null {
    return this.fx?.burn ?? null;
  }

  /** A small flame on something that burns after a hit. */
  smallFire(at: THREE.Vector3, size = 1.1): void {
    const sheet = this.sheets.get('fire_explosion');
    if (!sheet) {
      return;
    }
    const puff = this.spawn(sheet, at, size, (sheet.part.frames ?? 20) / (sheet.part.fps ?? 30));
    if (puff) {
      puff.velocity.set(0, 0.8, 0);
      puff.growTo = 1.4;
      if (puff.sprite) {
        puff.sprite.material.rotation = Math.random() * Math.PI * 2;
      }
    }
  }

  private readonly _lick = new THREE.Vector3();

  /**
   * One step of a flame stream (Arokh's breath): fire puffs leave `from` along `direction` at `speed` and burn out
   * after `length` metres or at the first wall. Returns how far the stream reaches this step.
   */
  stream(from: THREE.Vector3, direction: THREE.Vector3, dt: number, speed: number, length: number): number {
    this.collision.raycast(from, direction, length, this._hit);
    const reach = this._hit.hit ? Math.max(0.5, this._hit.distance) : length;
    const sheet = this.sheets.get('trail') ?? this.sheets.get('fire_explosion'); // the trail's flame lick reads as a stream
    this.streamGap -= dt;
    if (!sheet) {
      return reach;
    }
    const life = reach / speed;
    for (; this.streamGap <= 0; this.streamGap += STREAM_PUFF_EVERY) {
      // Start a little ahead of the jaw (spread over this step so the stream has no gaps), then fly and widen.
      this._p.copy(from).addScaledVector(direction, 0.4 + Math.random() * speed * dt);
      const puff = this.spawn(sheet, this._p, 1, life);
      if (!puff) {
        break;
      }
      const spread = speed * 0.06;
      puff.velocity.copy(direction).multiplyScalar(speed);
      puff.velocity.x += (Math.random() * 2 - 1) * spread;
      puff.velocity.y += (Math.random() * 2 - 1) * spread + 0.6;
      puff.velocity.z += (Math.random() * 2 - 1) * spread;
      puff.size = 1.6;
      puff.scale = 0.3;
      puff.growTo = 0.3 + reach * 0.1; // about 3.7 m wide at the end of a full 20 m stream
      puff.growRate = (puff.growTo - puff.scale) / Math.max(0.05, life);
      puff.fade = life * 0.35;
      puff.spin = (Math.random() * 2 - 1) * 4;
      // Each lick meets walls by itself (owner, 25 Dec 2026: "make the flame collide if it touches a wall"): there it stops and spreads over the wall.
      const fast = puff.velocity.length();
      const way = this._lick.copy(puff.velocity).divideScalar(fast);
      this.collision.raycast(this._p.copy(from), way, length + 1, this._hit);
      puff.span = Math.max(0.05, length / speed);
      if (this._hit.hit) {
        puff.wallAt = Math.max(0, this._hit.distance - 0.4 - (puff.sprite?.position.distanceTo(from) ?? 0)) / fast;
        (puff.wall ??= new THREE.Vector3()).copy(this._hit.normal);
      }
      if (puff.sprite) {
        puff.sprite.material.rotation = Math.random() * Math.PI * 2;
      }
    }
    this.light.position.copy(from).addScaledVector(direction, reach * 0.5);
    this.light.intensity = Math.max(this.light.intensity, this.lightPower * 0.6);
    return reach;
  }

  /** `carried`: the speed of who breathes it; what of it lies along its way it keeps (0x100cb3f0). */
  launch(from: THREE.Vector3, direction: THREE.Vector3, speed: number, life: number, damage: number, owner: FireballOwner, carried: THREE.Vector3 | null = null): void {
    const ball = this.balls.find((b) => !b.sprite.visible);
    if (!ball) {
      return;
    }
    ball.sprite.visible = true;
    ball.sprite.position.copy(from);
    ball.sprite.material.opacity = 1;
    ball.sprite.material.rotation = Math.random() * Math.PI * 2;
    ball.direction.copy(direction).normalize();
    ball.topSpeed = speed;
    // The retail ball begins with its shooter's speed and is pushed for its acceleration period only (0x100cc8a0): it does not get to its top speed.
    ball.speed = this.fx ? THREE.MathUtils.clamp(carried ? carried.dot(ball.direction) : 0, -speed, speed) : speed;
    ball.velocity.copy(ball.direction).multiplyScalar(ball.speed);
    ball.owner = owner;
    ball.damage = damage;
    ball.life = life;
    ball.age = 0;
    ball.trailGap = 0;
    ball.burst = -1;
    const part = this.fx?.parts?.ball;
    ball.sprite.scale.setScalar(part?.width ?? 1.5);
    if (this.playSound) {
      // The retail launch sound is shifted by up to launchPitchNotes semitones either way.
      const notes = this.fx?.launchPitchNotes?.value ?? 0;
      const rate = 2 ** (((Math.random() * 2 - 1) * notes) / 12);
      const sound = this.fx?.sounds?.launch ?? 'audio/original/newfireball_8.wav';
      this.playSound(sound, ball.sprite.position, rate);
    }
  }

  /** Every ball in the air, whoever breathed it. */
  forEachFlying(visit: (position: THREE.Vector3) => void): void {
    for (const b of this.balls) if (b.sprite.visible && b.burst < 0) visit(b.sprite.position);
  }

  /** Every ball of Rynn's and Arokh's that is in the air. */
  forEachOwn(visit: (position: THREE.Vector3, velocity: THREE.Vector3) => void): void {
    for (const b of this.balls) if (b.sprite.visible && b.owner === 'player' && b.burst < 0) visit(b.sprite.position, b.velocity);
  }

  fixedUpdate(dt: number): void {
    const accel = this.fx?.acceleration?.value ?? 0;
    const pushed = this.fx?.accelerationTime?.value ?? 0.1;
    let brightest: Ball | null = null;
    for (const ball of this.balls) {
      if (!ball.sprite.visible) {
        continue;
      }
      const pos = ball.sprite.position;
      if (ball.burst >= 0) {
        ball.burst += dt;
        const u = ball.burst / BURST_SECONDS;
        ball.sprite.scale.setScalar(1.5 + 6 * Math.sqrt(Math.min(1, u)));
        ball.sprite.material.opacity = Math.max(0, 1 - u);
        ball.sprite.visible = u < 1;
      } else {
        ball.age += dt;
        if (ball.speed < ball.topSpeed && ball.age - dt < pushed - 1e-6) {
          ball.speed = Math.min(ball.topSpeed, ball.speed + accel * dt * (ball.speed < 0 ? 1 : 1 - ball.speed / ball.topSpeed));
          ball.velocity.copy(ball.direction).multiplyScalar(ball.speed);
        }
        const speed = Math.max(1e-6, ball.speed);
        this._dir.copy(ball.direction);
        this.collision.raycast(pos, this._dir, speed * dt, this._hit);
        const wall = this._hit.hit;
        ball.life -= dt;
        const step = wall ? Math.max(0, this._hit.distance - 0.3) : speed * dt;
        pos.addScaledVector(this._dir, step);
        this.leaveTrail(ball, step);
        if (ball.texture) {
          const part = this.fx?.parts?.ball;
          showFrame(ball.texture, part?.frames ?? 1, ball.age * (part?.fps ?? 10) % (part?.frames ?? 1));
        }
        if (wall || ball.life <= 0 || this.handler.touches(pos, ball.owner)) {
          this.handler.explode(pos, ball.owner, ball.damage);
          if (this.fx) {
            this.impact(pos, wall ? this._hit.normal : null);
            ball.sprite.visible = false;
          } else {
            ball.burst = 0;
          }
        }
      }
      if (ball.sprite.visible && (!brightest || ball.burst >= 0)) {
        brightest = ball;
      }
    }
    // One light for the newest impact or shot: more lights would cost every material in view.
    this.light.intensity = brightest ? this.lightPower * brightest.sprite.material.opacity : this.light.intensity * 0.85;
    if (brightest) {
      this.light.position.copy(brightest.sprite.position);
    }
    this.updatePuffs(dt);
    if (this.flashLeft > 0) {
      this.flashLeft = Math.max(0, this.flashLeft - dt);
      this.flashDiv.style.opacity = String(this.flashPeak * (this.flashLeft / this.flashSeconds));
    }
  }

  private leaveTrail(ball: Ball, step: number): void {
    const trail = this.sheets.get('trail');
    if (!trail) {
      return;
    }
    // The retail links overlap by 70 %, so they read as one flame; half the spawn length comes close to that.
    const every = Math.max(0.25, (trail.part.spawnEvery ?? 1) * 0.5);
    ball.trailGap += step;
    while (ball.trailGap >= every) {
      ball.trailGap -= every;
      this._p.copy(ball.sprite.position).addScaledVector(ball.direction, -ball.trailGap);
      const size = trail.part.width ?? 4;
      const life = (trail.part.life ?? 0.1) + (trail.part.fade ?? 0.2);
      const puff = this.spawn(trail, this._p, size, life);
      if (puff) {
        puff.scale = trail.part.startScale ?? 0.1;
        puff.growTo = trail.part.scaleLimit ?? 0.3;
        puff.fade = trail.part.fade ?? 0.2;
      }
    }
  }

  private impact(point: THREE.Vector3, normal: THREE.Vector3 | null): void {
    const fx = this.fx;
    if (!fx) {
      return;
    }
    // A generator with several sprites and "pick one" spawns exactly one of them.
    const choices = (fx.impact ?? []).filter((k) => this.sheets.get(k)?.part.pickOne);
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    for (const key of fx.impact ?? []) {
      const sheet = this.sheets.get(key);
      if (!sheet || (sheet.part.pickOne && key !== chosen)) {
        continue;
      }
      const part = sheet.part;
      const count = part.count ?? 1;
      const span = (part.frames ?? 1) / (part.fps ?? 30);
      for (let i = 0; i < count; i += 1) {
        const puff = this.spawn(sheet, point, part.width ?? 3, span, part.flat ? normal : undefined);
        if (!puff) {
          break;
        }
        const scatter = part.scatter ?? 0;
        puff.velocity.set((Math.random() * 2 - 1) * scatter, (Math.random() * 2 - 1) * scatter + (part.upSpeed ?? 0), (Math.random() * 2 - 1) * scatter);
        puff.velocity.y += part.windSpeed ?? 0;
        puff.scale = part.initialScale ?? 1;
        puff.growTo = part.maximumScale ?? 1;
        puff.spin = THREE.MathUtils.degToRad(part.rotationDegPerSecond ?? 0) * (Math.random() < 0.5 ? -1 : 1);
        puff.fade = part.shrinkFadeRate ? Math.min(span, 1 / part.shrinkFadeRate) * 0.5 : 0;
        if (puff.sprite) {
          puff.sprite.material.rotation = Math.random() * Math.PI * 2;
        }
      }
    }
    const flash = fx.parts?.flash;
    if (flash && this.camera) {
      const far = this.camera.position.distanceTo(point);
      const full = flash.fullWithin ?? 6;
      const upTo = flash.upTo ?? 12;
      const k = far <= full ? 1 : Math.max(0, 1 - (far - full) / Math.max(0.01, upTo - full));
      if (k > 0) {
        this.flashPeak = Math.max(this.flashLeft > 0 ? this.flashPeak : 0, (flash.alpha ?? 0.15) * k);
        this.flashLeft = this.flashSeconds;
      }
    }
    this.light.position.copy(point);
    this.light.intensity = this.lightPower * 1.5;
  }

  private spawn(sheet: Sheet, at: THREE.Vector3, size: number, span: number, flatNormal?: THREE.Vector3 | null): Puff | null {
    const puff = this.puffs.find((p) => p.sheet === null);
    if (!puff) {
      return null;
    }
    const flat = flatNormal !== undefined;
    if (flat) {
      if (!puff.mesh) {
        const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
        puff.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
        this.group.add(puff.mesh);
      }
      const m = puff.mesh.material as THREE.MeshBasicMaterial;
      this.bind(m, sheet);
      puff.mesh.visible = true;
      puff.mesh.position.copy(at);
      // Lie on what was hit; in the open air the ring lies level.
      this._p.copy(flatNormal ?? THREE.Object3D.DEFAULT_UP).normalize();
      puff.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this._p);
      puff.mesh.position.addScaledVector(this._p, 0.15);
    } else {
      if (!puff.sprite) {
        puff.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
        this.group.add(puff.sprite);
      }
      this.bind(puff.sprite.material, sheet);
      puff.sprite.visible = true;
      puff.sprite.position.copy(at);
      puff.sprite.material.rotation = 0;
    }
    puff.sheet = sheet;
    puff.velocity.set(0, 0, 0);
    puff.age = 0;
    puff.span = span;
    puff.size = size;
    puff.scale = 1;
    puff.growTo = 1;
    puff.fade = 0;
    puff.spin = 0;
    puff.growRate = 0;
    puff.wallAt = Infinity;
    this.applyLook(puff, flat);
    return puff;
  }

  private bind(material: THREE.SpriteMaterial | THREE.MeshBasicMaterial, sheet: Sheet): void {
    const current = material.map;
    if (!current || current.image !== sheet.texture.image) {
      current?.dispose();
      material.map = sheet.texture.clone();
      material.blending = sheet.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      material.needsUpdate = true;
    }
    material.opacity = 1;
  }

  private applyLook(puff: Puff, flat: boolean): void {
    const sheet = puff.sheet as Sheet;
    const part = sheet.part;
    const object = flat ? puff.mesh : puff.sprite;
    if (!object) {
      return;
    }
    const material = object.material as THREE.SpriteMaterial | THREE.MeshBasicMaterial;
    const frames = part.frames ?? 1;
    if (material.map) {
      showFrame(material.map, frames, (puff.age / Math.max(0.001, puff.span)) * frames);
    }
    object.scale.setScalar(puff.size * puff.scale);
    const left = puff.span - puff.age;
    material.opacity = puff.fade > 0 && left < puff.fade ? Math.max(0, left / puff.fade) : 1;
  }

  private updatePuffs(dt: number): void {
    for (const puff of this.puffs) {
      if (!puff.sheet) {
        continue;
      }
      puff.age += dt;
      const flat = puff.mesh !== null && puff.mesh.visible;
      if (puff.age >= puff.span) {
        puff.sheet = null;
        if (puff.sprite) {
          puff.sprite.visible = false;
        }
        if (puff.mesh) {
          puff.mesh.visible = false;
        }
        continue;
      }
      const part = puff.sheet.part;
      const rate = puff.growRate || (part.growthRate ?? (puff.growTo - puff.scale) / Math.max(0.001, puff.span - puff.age + dt));
      puff.scale = Math.min(puff.growTo, puff.scale + rate * dt);
      if (puff.sprite && puff.sprite.visible) {
        if (puff.age >= puff.wallAt && puff.wall) {
          // Along the wall, outward from where it struck, slower and soon gone.
          const v = puff.velocity;
          const fast = v.length();
          v.addScaledVector(puff.wall, -v.dot(puff.wall));
          v.x += (Math.random() * 2 - 1) * fast * 0.3;
          v.y += (Math.random() * 2 - 1) * fast * 0.3;
          v.z += (Math.random() * 2 - 1) * fast * 0.3;
          v.addScaledVector(puff.wall, -v.dot(puff.wall)).setLength(fast * 0.22).addScaledVector(puff.wall, 0.4);
          puff.wallAt = Infinity;
          puff.span = Math.min(puff.span, puff.age + 0.32);
          puff.fade = 0.25;
          puff.growTo = Math.max(puff.scale, Math.min(puff.growTo, puff.scale + 0.5));
        }
        puff.sprite.position.addScaledVector(puff.velocity, dt);
        puff.sprite.material.rotation += puff.spin * dt;
      }
      this.applyLook(puff, flat);
    }
  }

  clear(): void {
    for (const ball of this.balls) {
      ball.sprite.visible = false;
    }
    for (const puff of this.puffs) {
      puff.sheet = null;
      if (puff.sprite) {
        puff.sprite.visible = false;
      }
      if (puff.mesh) {
        puff.mesh.visible = false;
      }
    }
    this.light.intensity = 0;
    this.flashLeft = 0;
    this.flashDiv.style.opacity = '0';
  }

  dispose(): void {
    this.group.removeFromParent();
    this.flashDiv.remove();
    this.glow.dispose();
    for (const ball of this.balls) {
      ball.texture?.dispose();
      ball.sprite.material.dispose();
    }
    for (const puff of this.puffs) {
      puff.sprite?.material.map?.dispose();
      puff.sprite?.material.dispose();
      if (puff.mesh) {
        (puff.mesh.material as THREE.MeshBasicMaterial).map?.dispose();
        (puff.mesh.material as THREE.MeshBasicMaterial).dispose();
        puff.mesh.geometry.dispose();
      }
    }
    for (const sheet of this.sheets.values()) {
      sheet.texture.dispose();
    }
  }
}
