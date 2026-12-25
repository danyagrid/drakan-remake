/**
 * What the player sets under Options, kept in localStorage ("drakan.settings"). Sound, music and violence are settings of
 * the original too, with its defaults (drakan.exe settings table: Sound Volume 100, Music Volume 60, Violence 2). The
 * original also stores a "Difficulty", but nothing in it ever reads it: what the levels do is ours (owner, 24 Dec 2026).
 */
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface GameSettings {
  /** 0-100. */
  sound: number;
  music: number;
  /** The original's "Gamma" times 100: 100 to 240, 120 unless changed. */
  gamma: number;
  /** 0 none, 1 blood, 2 blood and body parts. */
  violence: 0 | 1 | 2;
  difficulty: Difficulty;
  /** Our own, off by default: Rynn rises at the checkpoint (gameplay/SoulReturn.ts) instead of the menu after her death. */
  soulReturn: boolean;
  /** The start of the game: our logos before the title, who sits on the branch in it, and the words under him (empty: none). */
  openingLogos: boolean;
  titleGuest: 'geralt' | 'geralt_swords' | 'owl';
  titleWords: string;
}

/** Phone screens are smaller and used in daylight: brighter there unless the player sets it. */
const ON_PHONE = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export const DEFAULT_SETTINGS: Readonly<GameSettings> = { sound: 100, music: 60, gamma: ON_PHONE ? 160 : 120, violence: 2, difficulty: 'normal', soulReturn: false, openingLogos: true, titleGuest: 'geralt_swords', titleWords: 'Geralt Pictures Presents' };
export const TITLE_WORDS_MAX = 60;

/** What a difficulty changes: how much Rynn's wounds and her blows count. Normal is the original, untouched. */
export const DIFFICULTIES: Readonly<Record<Difficulty, { label: string; note: string; hurt: number; blows: number }>> = {
  easy: { label: 'Easy', note: 'Wounds count 60%, your blows 130%', hurt: 0.6, blows: 1.3 },
  normal: { label: 'Normal', note: 'The original values', hurt: 1, blows: 1 },
  hard: { label: 'Hard', note: 'Wounds count 150%, your blows 80%', hurt: 1.5, blows: 0.8 },
};

const STORAGE_KEY = 'drakan.settings';
const listeners = new Set<(s: Readonly<GameSettings>) => void>();
let current: GameSettings = read();

function read(): GameSettings {
  const out: GameSettings = { ...DEFAULT_SETTINGS };
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<GameSettings> | null;
    const level = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : d);
    out.sound = level(raw?.sound, out.sound);
    out.music = level(raw?.music, out.music);
    if (typeof raw?.gamma === 'number' && Number.isFinite(raw.gamma)) out.gamma = Math.max(100, Math.min(240, raw.gamma));
    if (raw?.violence === 0 || raw?.violence === 1 || raw?.violence === 2) out.violence = raw.violence;
    if (raw?.difficulty && raw.difficulty in DIFFICULTIES) out.difficulty = raw.difficulty;
    if (raw?.soulReturn === true) out.soulReturn = true;
    if (raw?.openingLogos === false) out.openingLogos = false;
    if (raw?.titleGuest === 'owl' || raw?.titleGuest === 'geralt' || raw?.titleGuest === 'geralt_swords') out.titleGuest = raw.titleGuest;
    if (typeof raw?.titleWords === 'string') out.titleWords = raw.titleWords.slice(0, TITLE_WORDS_MAX);
  } catch {
    // Private windows may refuse: the defaults then.
  }
  return out;
}

export function getSettings(): Readonly<GameSettings> {
  return current;
}

export function changeSettings(change: Partial<GameSettings>): void {
  current = { ...current, ...change };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // They then last until the page closes.
  }
  for (const f of listeners) f(current);
}

/** Calls `f` now and after every change; returns how to stop that. */
export function onSettings(f: (s: Readonly<GameSettings>) => void): () => void {
  listeners.add(f);
  f(current);
  return () => listeners.delete(f);
}
