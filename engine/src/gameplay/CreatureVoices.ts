/**
 * What creatures sound like when nothing happens: Wartoks mumble, Scavengers snuffle, giants breathe, drones hum (class fields "Ambient Sounds",
 * "Ambient Sound Type", "... Period (s)", "... random deviation (s)", "Sound Probability (0-1)"). The rule is the original's (dragon.rfl 0x100f6590):
 *  type 0: one of the sounds runs in a loop as long as she is within its range, a new one is drawn each time she comes back;
 *  other types: every period plus or minus the deviation a roll against the probability; then one of the sounds, if she is within its range and 2 m.
 * Asleep or awake makes no difference; the dead are silent. For flying creatures the same rule is assumed (their own code was not read).
 */
import type * as THREE from 'three';

export interface Voice {
  id: string;
  position: THREE.Vector3;
  silent: boolean;
  fields: Record<string, unknown>;
}

export interface VoiceHooks {
  play(file: string, at: THREE.Vector3): void;
  /** Goes along with `at`; returns how to stop it. */
  loop(file: string, at: THREE.Vector3): () => void;
  /** How far away a sound can be heard (m; 0 = no limit). */
  range(file: string): number;
}

interface Mouth { files: string[]; loops: boolean; period: number; spread: number; chance: number; wait: number; stop: (() => void) | null; reach: number }

const BEYOND = 2;

export class CreatureVoices {
  private readonly mouths = new Map<string, Mouth | null>();

  constructor(private readonly hooks: VoiceHooks) {}

  clear(): void {
    for (const m of this.mouths.values()) m?.stop?.();
    this.mouths.clear();
  }

  step(dt: number, creatures: readonly Voice[], ear: THREE.Vector3): void {
    for (const c of creatures) {
      let m = this.mouths.get(c.id);
      if (m === undefined) this.mouths.set(c.id, (m = this.mouthOf(c.fields)));
      if (!m) continue;
      if (c.silent) {
        this.hush(m);
        continue;
      }
      const away = c.position.distanceTo(ear);
      if (m.loops) {
        if (m.stop) {
          if (m.reach > 0 && away >= m.reach + BEYOND) this.hush(m); // (a little further than it begins: at the very edge it stuttered)
        } else {
          const file = this.pick(m), reach = this.hooks.range(file);
          if (reach > 0 && away >= reach) continue;
          m.reach = reach;
          m.stop = this.hooks.loop(file, c.position);
        }
        continue;
      }
      m.wait -= dt;
      if (m.wait >= 0) continue;
      m.wait = m.period + (Math.random() * 2 - 1) * m.spread;
      if (Math.random() >= m.chance) continue;
      const file = this.pick(m), reach = this.hooks.range(file);
      if (reach <= 0 || away < reach + BEYOND) this.hooks.play(file, c.position);
    }
  }

  private hush(m: Mouth): void {
    m.stop?.();
    m.stop = null;
  }

  private pick(m: Mouth): string {
    return m.files[Math.floor(Math.random() * m.files.length)];
  }

  private mouthOf(f: Record<string, unknown>): Mouth | null {
    const raw = f['Ambient Sounds'];
    const files = (Array.isArray(raw) ? raw : [raw]).map((s) => (s as { sound?: string } | null | undefined)?.sound).filter((s): s is string => !!s);
    if (!files.length) return null;
    const n = (key: string, d: number): number => (typeof f[key] === 'number' ? (f[key] as number) : d);
    const spread = Math.abs(n('Ambient Sound Period random deviation (s)', n('Ambient Sound Period Deviation (2)', 0)));
    return { files, loops: n('Ambient Sound Type', 1) === 0, period: n('Ambient Sound Period (s)', 10), spread, chance: n('Sound Probability (0-1)', 0),
      wait: Math.random() * spread, stop: null, reach: 0 };
  }
}
