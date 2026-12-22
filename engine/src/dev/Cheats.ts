/**
 * Developer cheats for quick testing. Only on in dev builds (npm run dev) or with ?cheats in the address,
 * so the normal game is unchanged. `&god` as well starts with god mode on. They change nothing outside the running game (no saves, no files).
 */

export const CHEAT_KEYS: readonly [string, string][] = [
  ['F2', 'God mode (no damage)'],
  ['F4', 'Jump to the next ladder or door'],
  ['F6', 'Fly / no-clip (WASD, Space up, C down)'],
  ['F8', 'Skip all scenes'],
];

export function cheatsAllowed(): boolean {
  return import.meta.env.DEV || new URLSearchParams(location.search).has('cheats');
}

export interface CheatTargets {
  setGodMode(on: boolean): void;
  setNoClip(on: boolean): void;
  /** Points worth testing (ladders, doors), metres; Rynn is put next to them. */
  testPoints(): { label: string; position: [number, number, number] }[];
  teleport(position: [number, number, number]): void;
  setSkipScenes(on: boolean): void;
  notify(text: string): void;
}

export class Cheats {
  private god = false;
  private noClip = false;
  private skipScenes = false;
  private next = 0;

  constructor(private readonly targets: CheatTargets) {
    // `&god` in the address starts with god mode on (no damage from anything), for test sessions.
    if (new URLSearchParams(location.search).has('god')) {
      this.god = true;
      targets.setGodMode(true);
    }
  }

  /** -> true if the key was a cheat key. */
  handleKey(code: string): boolean {
    const t = this.targets;
    switch (code) {
      case 'F2':
        this.god = !this.god;
        t.setGodMode(this.god);
        t.notify(`God mode ${this.god ? 'on' : 'off'}`);
        return true;
      case 'F6':
        this.noClip = !this.noClip;
        t.setNoClip(this.noClip);
        t.notify(`Fly mode ${this.noClip ? 'on' : 'off'}`);
        return true;
      case 'F4': {
        const points = t.testPoints();
        if (points.length === 0) {
          t.notify('No ladders or doors here');
          return true;
        }
        const p = points[this.next % points.length];
        this.next += 1;
        t.teleport(p.position);
        t.notify(`${p.label} (${((this.next - 1) % points.length) + 1}/${points.length})`);
        return true;
      }
      case 'F8':
        this.skipScenes = !this.skipScenes;
        t.setSkipScenes(this.skipScenes);
        t.notify(`Skip scenes ${this.skipScenes ? 'on' : 'off'}`);
        return true;
      default:
        return false;
    }
  }
}
