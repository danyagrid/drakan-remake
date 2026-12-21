/** Shared Flight HUD hint string so key hints remain defined in one place. */
export const FLIGHT_HUD_HINT = 'Space up · C down · Shift faster · LMB fireball · RMB flame · E land';

/**
 * The keys of the PC version, in one place: the F1 overlay and the menu's Options screen both show this list.
 * Keep it in step with Engine.handleHotkey, OnFootMode, FlightMode and CombatSystem when a key changes.
 */
export const KEY_GROUPS: readonly { title: string; keys: readonly [string, string][] }[] = [
  {
    title: 'On foot',
    keys: [
      ['W A S D', 'Move (running is the default)'],
      ['Shift', 'Walk quietly'],
      ['Mouse', 'Look around'],
      ['Left mouse', 'Attack'],
      ['Right mouse', 'Block'],
      ['Space', 'Jump · swim up'],
      ['Alt / C / Ctrl', 'Dodge (Alt or C recommended in Firefox)'],
      ['C', 'Swim down (in water)'],
      ['E', 'Use · pick up · open · ride Arokh'],
      ['V', 'Cycle weapon / unarmed'],
      ['Q / H', 'Drink a health potion'],
      ['T', 'Call Arokh'],
    ],
  },
  {
    title: 'On Arokh',
    keys: [
      ['W A S D', 'Fly · steer'],
      ['Mouse', 'Aim'],
      ['Left mouse', 'Fireball'],
      ['Right mouse', 'Flame breath (wiring next)'],
      ['Space', 'Take off · climb'],
      ['C / Ctrl', 'Descend (use C in Firefox)'],
      ['Shift', 'Fly faster'],
      ['E', 'Land · dismount'],
    ],
  },
  {
    title: 'Game',
    keys: [
      ['Esc / L', 'Menu: save, load, chapters'],
      ['F5', 'Quick save'],
      ['F9', 'Quick load'],
      ['Tab / J', 'Objectives'],
      ['F1', 'This list'],
      ['Esc / Space', 'Skip a scene'],
      ['R', 'Continue after death'],
      ['M', 'Sound on / off'],
      ['F7 / Shift+F7', 'Cycle Rynn / Arokh skins (also in Options)'],
      ['1 / 2 / 3', 'Quality: Low / Med / High (also in Options)'],
      ['F3', 'Debug info'],
    ],
  },
];

/** The legend as plain DOM (no innerHTML), styled by retro.css. */
export function renderKeyLegend(extra: readonly { title: string; keys: readonly [string, string][] }[] = []): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'key-legend';
  for (const group of [...KEY_GROUPS, ...extra]) {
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
    box.append(section);
  }
  return box;
}

/** F1 overlay in the game. */
export class KeyLegendOverlay {
  private readonly el: HTMLDivElement;

  constructor(parent: HTMLElement, extra: readonly { title: string; keys: readonly [string, string][] }[] = []) {
    this.el = document.createElement('div');
    this.el.className = 'key-legend-overlay';
    this.el.hidden = true;
    const title = Object.assign(document.createElement('h2'), { textContent: 'Keys' });
    const hint = Object.assign(document.createElement('p'), { textContent: 'F1 or Esc to close' });
    this.el.append(title, renderKeyLegend(extra), hint);
    this.el.addEventListener('click', () => this.hide());
    parent.appendChild(this.el);
  }

  isOpen(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    this.el.hidden = !this.el.hidden;
  }

  hide(): void {
    this.el.hidden = true;
  }

  dispose(): void {
    this.el.remove();
  }
}
