import { actionKeyName as k } from '../core/KeyBindings';

/** Flight HUD hint, with the player's own keys, so key hints remain defined in one place. */
export const flightHudHint = (): string =>
  `${k('jump')} up · ${k('down')} down · ${k('walk')} faster · LMB RMB breath · ${k('weapon')} power · ${k('use')} land`;

const moveKeys = (): string => ['forward', 'left', 'back', 'right'].map(k).join(' ');

/**
 * The keys of the PC version, in one place: the F1 overlay and the menu's Options screen both show this list.
 * Keep it in step with Engine.handleHotkey, OnFootMode, FlightMode and CombatSystem when a key changes.
 */
export const keyGroups = (): readonly { title: string; keys: readonly [string, string][] }[] => [
  {
    title: 'On foot',
    keys: [
      [moveKeys(), 'Move (running is the default)'],
      [k('walk'), 'Walk quietly'],
      ['Mouse', 'Look around'],
      ['Left mouse', 'Attack'],
      ['Right mouse', 'Block'],
      [k('jump'), 'Jump · swim up'],
      [`${k('jump')} + ${k('left')} / ${k('right')}`, 'Cartwheel'],
      [`${k('jump')} + ${k('back')}`, 'Flip backward'],
      [`${k('walk')} + ${k('jump')}`, 'Flip forward, turning round'],
      [`${k('dodge')} / Ctrl`, 'Dodge'],
      [k('down'), 'Crouch (hold) · swim down (in water)'],
      [`${k('down')} + ${moveKeys()}`, 'Roll · with the walk key: duck-walk'],
      [`Tap ${k('forward')}, then attack`, 'Thrust'],
      [`Tap ${k('left')} or ${k('right')}, ${k('forward')}, then attack`, 'Turning cut'],
      [`Tap ${k('forward')}, ${k('back')}, then attack`, 'Spinning cut'],
      [`Tap ${k('back')}, ${k('forward')}, then attack`, 'Half-turn swing'],
      [`Tap ${k('jump')}, ${k('down')}, then attack`, 'Leaping cut'],
      [k('use'), 'Use · pick up · open · ride Arokh'],
      [['weapon1', 'weapon2', 'weapon3'].map(k).join(' / '), 'Your first three weapons'],
      [k('weapon4'), 'The other weapons in turn'],
      [`${k('weapon')} / wheel`, 'Cycle weapon / unarmed'],
      [`${k('potion')} / H`, 'Drink a health potion'],
      [k('arrows'), 'Next arrows (bow)'],
      [`${k('item')} / ${k('useitem')}`, 'Choose / use a crystal or magic potion'],
      [k('power'), 'Power of a magic blade'],
      [k('arokh'), 'Call Arokh'],
    ],
  },
  {
    title: 'On Arokh',
    keys: [
      [moveKeys(), 'Fly · steer'],
      ['Mouse', 'Aim'],
      ['Left mouse', 'Breathe: main shot of the chosen power'],
      ['Right mouse', 'Breathe: second shot (fire: the flame breath)'],
      [k('weapon'), 'Next power, once Arokh has found more crystals'],
      [k('jump'), 'Take off · climb'],
      [`${k('down')} / Ctrl`, 'Descend (use the first in Firefox)'],
      [k('walk'), 'Fly faster'],
      [k('use'), 'Land · dismount'],
    ],
  },
  {
    title: 'Game',
    keys: [
      ['Esc / L', 'Menu: save, load, chapters'],
      [k('quicksave'), 'Quick save'],
      [k('quickload'), 'Quick load'],
      [k('worldmap'), 'Parchment Map & Objectives'],
      [k('mute'), 'Sound on / off'],
      [`Tab / ${k('goals')}`, 'Objectives HUD toggle'],
      ['F1', 'This list'],
      ['Esc / Space', 'Skip a scene'],
      ['R', 'Continue after death'],
      ['F7 / Shift+F7', 'Cycle Rynn / Arokh skins (also in Options)'],
      [`${k('quieter')} / ${k('louder')}`, 'Volume (also in Options)'],
      ['F3', 'Debug info'],
    ],
  },
  {
    title: 'Cheats',
    keys: [
      ['F2', 'God mode (no damage)'],
      ['F4', 'Next ladder or door'],
      ['F6', 'Fly / no-clip (WASD, Space, C)'],
      ['F8', 'Skip scenes'],
    ],
  },
];

/** The legend as plain DOM (no innerHTML), styled by retro.css. */
export function renderKeyLegend(extra: readonly { title: string; keys: readonly [string, string][] }[] = []): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'key-legend';
  const filteredExtra = extra.filter(
    (group) =>
      !/cheat/i.test(group.title) &&
      !group.keys.some(([key]) => key === 'F2' || key === 'F4' || key === 'F6' || key === 'F8'),
  );
  for (const group of [...keyGroups(), ...filteredExtra]) {
    const section = document.createElement('section');
    section.append(Object.assign(document.createElement('h3'), { textContent: group.title }));
    const list = document.createElement('dl');
    for (const [key, what] of group.keys) {
      list.append(
        Object.assign(document.createElement('dt'), { textContent: key }),
        Object.assign(document.createElement('dd'), { textContent: what }),
      );
    }
    section.append(list);
    box.appendChild(section);
  }
  return box;
}

/** F1 overlay in the game. */
export class KeyLegendOverlay {
  private readonly el: HTMLDivElement;
  private readonly fill: () => void;

  constructor(parent: HTMLElement, extra: readonly { title: string; keys: readonly [string, string][] }[] = []) {
    this.el = document.createElement('div');
    this.el.className = 'key-legend-overlay';
    this.el.hidden = true;
    this.fill = () => {
      const title = Object.assign(document.createElement('h2'), { textContent: 'Keys' });
      const hint = Object.assign(document.createElement('p'), { textContent: 'F1 or Esc to close' });
      this.el.replaceChildren(title, renderKeyLegend(extra), hint);
    };
    this.fill();
    this.el.addEventListener('click', () => this.hide());
    parent.appendChild(this.el);
  }

  isOpen(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (this.el.hidden) this.fill(); // the keys may have changed
    this.el.hidden = !this.el.hidden;
  }

  hide(): void {
    this.el.hidden = true;
  }

  dispose(): void {
    this.el.remove();
  }
}
