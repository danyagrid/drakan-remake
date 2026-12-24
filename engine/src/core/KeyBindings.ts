/**
 * The player's own keys. The game code asks for the standard key of an action (KeyE for "use"); a key press is
 * translated here from the key the player chose. Kept in localStorage under "drakan.keys" (key codes only).
 */
export interface KeyAction {
  id: string;
  label: string;
  /** The code the game code asks for, and the default key. */
  code: string;
}

/** Owner's defaults (23 Dec 2026): WASD to move, E to interact, I for the inventory. */
export const KEY_ACTIONS: readonly KeyAction[] = [
  { id: 'forward', label: 'Forward', code: 'KeyW' },
  { id: 'back', label: 'Back', code: 'KeyS' },
  { id: 'left', label: 'Left', code: 'KeyA' },
  { id: 'right', label: 'Right', code: 'KeyD' },
  { id: 'use', label: 'Interact', code: 'KeyE' },
  { id: 'inventory', label: 'Inventory', code: 'KeyI' },
  { id: 'jump', label: 'Jump · climb', code: 'Space' },
  { id: 'dodge', label: 'Dodge', code: 'AltLeft' },
  { id: 'walk', label: 'Walk · fly faster', code: 'ShiftLeft' },
  { id: 'down', label: 'Crouch · swim or fly down', code: 'KeyC' },
  { id: 'weapon1', label: 'First weapon', code: 'Digit1' },
  { id: 'weapon2', label: 'Second weapon', code: 'Digit2' },
  { id: 'weapon3', label: 'Third weapon', code: 'Digit3' },
  { id: 'weapon4', label: 'The other weapons in turn', code: 'Digit4' },
  { id: 'weapon', label: 'Next weapon', code: 'KeyV' },
  { id: 'potion', label: 'Health potion', code: 'KeyQ' },
  { id: 'arrows', label: 'Next arrows', code: 'KeyB' },
  { id: 'item', label: 'Next crystal or potion', code: 'KeyX' },
  { id: 'useitem', label: 'Use crystal or potion', code: 'KeyF' },
  { id: 'power', label: 'Power of a magic blade', code: 'KeyG' },
  { id: 'arokh', label: 'Call Arokh', code: 'KeyT' },
  { id: 'goals', label: 'Objectives', code: 'KeyJ' },
  { id: 'worldmap', label: 'Map', code: 'KeyM' },
  { id: 'mute', label: 'Sound on / off', code: 'KeyN' },
  { id: 'quieter', label: 'Quieter', code: 'Minus' },
  { id: 'louder', label: 'Louder', code: 'Equal' },
  { id: 'quicksave', label: 'Quick save', code: 'F5' },
  { id: 'quickload', label: 'Quick load', code: 'F9' },
];

const STORAGE_KEY = 'drakan.keys';
/** Keys that always keep their meaning: the way out of menus and scenes, and the key list. */
const FIXED = new Set(['Escape', 'F1']);

let chosen: Record<string, string> = load();
let toStandard = build();
const listeners = new Set<() => void>();

function load(): Record<string, string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, unknown> | null;
    const out: Record<string, string> = {};
    for (const a of KEY_ACTIONS) {
      const code = raw?.[a.id];
      if (typeof code === 'string' && code && !FIXED.has(code)) out[a.id] = code;
    }
    return out;
  } catch {
    return {};
  }
}

function build(): Map<string, string> {
  const map = new Map<string, string>();
  // A default key whose action moved elsewhere does nothing any more, unless another action took it.
  for (const a of KEY_ACTIONS) if (keyOf(a.id) !== a.code) map.set(a.code, '');
  for (const a of KEY_ACTIONS) map.set(keyOf(a.id), a.code);
  return map;
}

function changed(): void {
  toStandard = build();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(chosen));
  } catch {
    // Private windows may refuse: the keys then last until the page closes.
  }
  for (const f of listeners) f();
}

/** The key an action is on now. */
export function keyOf(actionId: string): string {
  return chosen[actionId] ?? KEY_ACTIONS.find((a) => a.id === actionId)?.code ?? '';
}

/** Puts an action on a key; an action that was on it gets the old key in exchange. False for a fixed key. */
export function bindKey(actionId: string, code: string): boolean {
  if (!code || FIXED.has(code) || !KEY_ACTIONS.some((a) => a.id === actionId)) return false;
  const before = keyOf(actionId);
  const other = KEY_ACTIONS.find((a) => a.id !== actionId && keyOf(a.id) === code);
  if (other) chosen[other.id] = before;
  chosen[actionId] = code;
  changed();
  return true;
}

export function resetKeys(): void {
  chosen = {};
  changed();
}

/** The standard code of a real key press ('' when the key does nothing). Touch buttons and scripts send standard codes. */
export function standardCode(e: KeyboardEvent): string {
  return e.isTrusted ? toStandard.get(e.code) ?? e.code : e.code;
}

export function onKeysChanged(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

const NAMES: Record<string, string> = {
  Space: 'Space', AltLeft: 'Alt', AltRight: 'Right Alt', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl',
  ControlRight: 'Right Ctrl', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', CapsLock: 'Caps Lock',
};

/** How a key is written on screen. */
export function keyName(code: string): string {
  return NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

export function actionKeyName(actionId: string): string {
  return keyName(keyOf(actionId));
}
