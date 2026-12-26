import { changeSettings, DIFFICULTIES, DIFFICULTY_ORDER, getSettings, TITLE_WORDS_MAX } from '../core/GameSettings';
import pkg from '../../package.json';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { AudioManager } from '../audio/AudioManager';
import type { QualityPreset } from '../core/types';
import { MANUAL_SLOTS, type SaveSlotId, type SaveSystem } from '../gameplay/SaveSystem';
import { getCurrentQualityPreset } from '../render/QualityManager';
import { SKIN_CATALOG, type SkinTarget } from '../render/SkinCatalog';
import { loadSkinChoice } from '../render/Skins';
import { KEY_ACTIONS, actionKeyName, bindKey, resetKeys } from '../core/KeyBindings';
import { renderKeyLegend } from './KeyLegend';
import { MenuCrystals, type CrystalMenuData } from './MenuCrystals';
import './dragon.css';

const GAME_VERSION = `v${pkg.version}`;

interface MenuButton {
  id: string;
  label: string;
  center: [number, number];
  diameter: number;
  hoverSemitones: number;
}

interface MenuData {
  picture: string;
  size: [number, number];
  colors: { idle: string; hover: string };
  buttons: MenuButton[];
  sounds: Record<string, string>;
  introLevel: string;
  firstLevel: string;
  maps: Record<string, { map: string }>;
  music?: number;
  creditsMusic?: number;
  credits?: string | null;
}

interface Credits {
  frame: [number, number];
  /** Pixels below the frame's top at which the page starts, and pixels a second it climbs. */
  start: number;
  speed: number;
  parts: Array<{ pictures?: string[]; text?: string }>;
}

/** What the player chose: a level to start, a saved game to load, or null to go on playing. */
export type MenuChoice = { level: string } | { load: SaveSlotId } | null;

const levelName = (id: string): string => id.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
const slotName = (slot: SaveSlotId): string =>
  slot === 'auto' ? 'Autosave' : slot === 'quick' ? 'Quick save' : `Slot ${slot.slice(5)}`;
const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
};

/**
 * The original main menu. New Game starts the first level, Load Game lists saved games and every chapter,
 * Save Game (only while a game runs) writes one of six slots, Quit goes back to the game. Escape goes back.
 */
export class MainMenu {
  private readonly el = document.createElement('div');
  private data: MenuData | null = null;
  private levels: readonly string[] = [];
  private choose: ((choice: MenuChoice) => void) | null = null;
  /** Set while a game runs: writes the running game into a slot, false when the browser refused. */
  private saveGame: ((slot: SaveSlotId) => boolean) | null = null;
  private openedAt = 0;
  /** The action whose new key is being chosen in Options. */
  private waitingForKey: string | null = null;

  private keepScroll(draw: () => void): void {
    const at = this.el.querySelector('.options-panel')?.scrollTop ?? 0;
    draw();
    const panel = this.el.querySelector('.options-panel');
    if (panel) panel.scrollTop = at;
  }

  private readonly onKeyBound = (e: KeyboardEvent): void => {
    if (this.choose) {
      e.stopPropagation();
      if (this.waitingForKey) {
        const action = this.waitingForKey;
        this.waitingForKey = null;
        e.preventDefault();
        if (e.code !== 'Escape') bindKey(action, e.code);
        this.keepScroll(() => this.showKeys());
        return;
      }
      // The Escape that ended pointer lock and opened the menu must not close it again at once.
      if (e.code === 'Escape' && performance.now() - this.openedAt > 300) {
        this.back();
      }
    }
  };

  constructor(
    private readonly assets: IAssetProvider,
    private readonly audio: AudioManager,
    private readonly saves: SaveSystem,
  ) {
    this.el.className = 'main-menu';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    window.addEventListener('keydown', this.onKeyBound, true);
  }

  /** False when the bundle has no menu; the engine then starts the default level as before. */
  async load(levels: readonly string[]): Promise<boolean> {
    this.levels = levels;
    this.data = (await this.assets.exists('menu/menu.json')) ? await this.assets.loadJson<MenuData>('menu/menu.json') : null;
    return this.data !== null;
  }

  private readonly pictures = new Map<string, string>();

  /** A blob URL, so pictures also load in builds that carry their data inside the page. */
  private async picture(path: string): Promise<string | null> {
    const known = this.pictures.get(path);
    if (known) {
      return known;
    }
    const url = await this.assets.resolveUrl(path);
    const response = url ? await fetch(url) : null;
    if (!response?.ok) {
      return null;
    }
    const blobUrl = URL.createObjectURL(await response.blob());
    this.pictures.set(path, blobUrl);
    return blobUrl;
  }

  isOpen(): boolean {
    return !this.el.hidden;
  }

  /** Resolves with the player's choice; null when an already running game goes on. */
  async open(saveGame: ((slot: SaveSlotId) => boolean) | null, credits = false): Promise<MenuChoice> {
    this.saveGame = saveGame;
    this.openedAt = performance.now();
    this.el.hidden = false;
    if (!credits || !(await this.showCredits())) await this.showMain();
    return new Promise((resolve) => {
      this.choose = (choice) => {
        this.choose = null;
        this.close();
        resolve(choice);
      };
    });
  }

  close(): void {
    this.leaveCredits();
    this.dropCrystals();
    this.el.hidden = true;
    this.el.replaceChildren();
  }

  private inList = false;
  private crystals: MenuCrystals | null = null;

  private dropCrystals(): void {
    this.hum(null);
    this.crystals?.dispose();
    this.crystals = null;
  }

  private back(): void {
    this.sound('exit_sound');
    this.leaveCredits();
    if (this.inList) {
      void this.showMain();
    } else if (this.saveGame) {
      this.choose?.(null);
    }
  }

  private stopHum: (() => void) | null = null;

  private hum(semitones: number | null): void {
    this.stopHum?.();
    this.stopHum = null;
    const path = this.data?.sounds.hover_sound_looped;
    if (semitones !== null && path) this.stopHum = this.audio.playLoop(path, null, 2 ** (semitones / 12));
  }

  private sound(name: string, semitones = 0): void {
    const path = this.data?.sounds[name];
    if (path) {
      this.audio.playFile(path, null, 2 ** (semitones / 12));
    }
  }

  private works(id: string): boolean {
    if (id === 'new_game' || id === 'load' || id === 'options' || id === 'quit') {
      return true;
    }
    if (id === 'credits') return !!this.data?.credits;
    return id === 'save' && this.saveGame !== null;
  }

  /** Changes the song (the credits have their own, "Credits Music ID"); returns the one that played. */
  onMusic: ((song: number) => number) | null = null;
  private creditsFrame = 0;
  private songBefore: number | null = null;

  private leaveCredits(): void {
    if (!this.creditsFrame) return;
    cancelAnimationFrame(this.creditsFrame);
    this.creditsFrame = 0;
    if (this.songBefore !== null) this.onMusic?.(this.songBefore > 0 ? this.songBefore : this.data?.music ?? 0);
    this.songBefore = null;
  }

  /** The original's credits (0x10136450): they climb and start over; a click stops and starts them, Escape leaves. */
  private async showCredits(): Promise<boolean> {
    const roll = this.data?.credits ? await this.assets.loadJson<Credits>(this.data.credits) : null;
    if (!roll) return false;
    this.dropCrystals();
    this.inList = true;
    const frame = document.createElement('div');
    frame.className = 'menu-credits';
    frame.style.setProperty('--w', String(roll.frame[0]));
    frame.style.setProperty('--h', String(roll.frame[1]));
    const page = document.createElement('div');
    for (const part of roll.parts) {
      const box = document.createElement('div');
      if (part.text !== undefined) {
        box.className = 'menu-credits-text';
        box.textContent = part.text;
      }
      for (const path of part.pictures ?? []) {
        const url = await this.picture(path);
        if (url) box.appendChild(Object.assign(new Image(), { src: url, alt: '' }));
      }
      page.appendChild(box);
    }
    frame.appendChild(page);
    const back = Object.assign(document.createElement('button'), { type: 'button', className: 'menu-credits-back', textContent: 'Back' });
    back.addEventListener('click', (e) => {
      e.stopPropagation();
      this.back();
    });
    this.el.replaceChildren(frame, back);
    let paused = false;
    frame.addEventListener('click', () => { paused = !paused; });
    let climbed = -roll.start;
    let last = performance.now();
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!paused) climbed += roll.speed * dt;
      const unit = frame.clientHeight / roll.frame[1];
      if (climbed * unit > page.offsetHeight) climbed = -roll.start;
      page.style.transform = `translateY(${-climbed * unit}px)`;
      this.creditsFrame = requestAnimationFrame(step);
    };
    this.creditsFrame = requestAnimationFrame(step);
    this.songBefore = this.data?.creditsMusic ? this.onMusic?.(this.data.creditsMusic) ?? null : null;
    return true;
  }

  private async showMain(): Promise<void> {
    const data = this.data;
    if (!data) {
      return;
    }
    this.inList = false;
    const board = document.createElement('div');
    board.className = 'main-menu-board';
    board.style.setProperty('--idle', data.colors.idle);
    board.style.setProperty('--hover', data.colors.hover);
    const url = await this.picture(data.picture);
    for (const b of data.buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const label = b.id === 'quit' && this.saveGame ? 'Quit / Back to Game' : b.label;
      btn.setAttribute('aria-label', label);
      btn.title = label;
      btn.style.left = `${((b.center[0] - b.diameter / 2) / data.size[0]) * 100}%`;
      btn.style.top = `${((b.center[1] - b.diameter / 2) / data.size[1]) * 100}%`;
      btn.style.width = `${(b.diameter / data.size[0]) * 100}%`;
      btn.style.height = `${(b.diameter / data.size[1]) * 100}%`;
      btn.addEventListener('pointerenter', () => this.crystals?.setHovered(b.id));
      btn.addEventListener('pointerleave', () => this.crystals?.setHovered(null));
      if (this.works(b.id)) {
        // The original's hum of a gem sounds for as long as the pointer is on it, each gem at its own pitch.
        btn.addEventListener('pointerenter', () => this.hum(b.hoverSemitones));
        btn.addEventListener('pointerleave', () => this.hum(null));
        btn.addEventListener('click', () => {
          this.sound('main_gui_button_click_sound');
          if (b.id === 'new_game') {
            this.showDifficulty(data.firstLevel);
          } else if (b.id === 'save') {
            void this.showSave();
          } else if (b.id === 'quit') {
            this.showQuitOverlay();
          } else if (b.id === 'credits') {
            void this.showCredits();
          } else if (b.id === 'options') {
            this.showKeys();
          } else {
            void this.showLoad();
          }
        });
      } else {
        btn.disabled = true;
        btn.title = b.id === 'save' ? 'Start a game first' : `${b.label} is not part of the remake yet`;
      }
      board.appendChild(btn);
    }
    // The spinning crystals go between the click areas and the picture, so they show through its holes.
    this.dropCrystals();
    const crystals = new MenuCrystals(data as unknown as CrystalMenuData);
    this.crystals = crystals;
    board.appendChild(crystals.canvas);
    if (url) {
      const img = new Image();
      img.src = url;
      img.alt = '';
      board.appendChild(img);
    }
    // A hint for the optional looks (Options gem, or F7 / Shift+F7 in the game); a click opens Options.
    const hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'menu-hint';
    hint.append(
      Object.assign(document.createElement('strong'), { textContent: 'Custom looks: ' }),
      '4 presets each for Rynn & Arokh · Options gem, or F7 / Shift+F7 in game',
    );
    hint.addEventListener('click', () => {
      this.sound('main_gui_button_click_sound');
      this.showKeys();
    });
    const versionBadge = Object.assign(document.createElement('span'), {
      className: 'menu-version',
      textContent: GAME_VERSION,
    });
    this.el.replaceChildren(board, hint, versionBadge);
    void crystals.load(this.assets, (id) => this.works(id)).then((ok) => {
      if (ok && this.crystals === crystals) {
        board.classList.add('with-crystals');
      }
    });
  }

  /** The original's page before a new game: "Select Level of Difficulty" (0x1013a900). */
  private showDifficulty(level: string): void {
    this.inList = true;
    this.dropCrystals();
    const card = document.createElement('div');
    card.className = 'menu-quit-card';
    const actions = document.createElement('div');
    actions.className = 'menu-quit-actions menu-difficulty';
    for (const id of DIFFICULTY_ORDER) {
      const btn = Object.assign(document.createElement('button'), { type: 'button' });
      btn.append(DIFFICULTIES[id].label, Object.assign(document.createElement('small'), { textContent: DIFFICULTIES[id].note }));
      if (getSettings().difficulty === id) btn.setAttribute('aria-current', 'true');
      btn.addEventListener('click', () => {
        this.sound('button_click_sound');
        changeSettings({ difficulty: id });
        this.choose?.({ level });
      });
      actions.appendChild(btn);
    }
    const back = Object.assign(document.createElement('button'), { type: 'button', className: 'minor', textContent: 'Back to Menu' });
    back.addEventListener('click', () => this.back());
    actions.appendChild(back);
    card.append(Object.assign(document.createElement('h2'), { textContent: 'Select Level of Difficulty' }), actions);
    this.el.replaceChildren(card);
    actions.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
  }

  private showQuitOverlay(): void {
    this.inList = true;
    this.dropCrystals();
    const card = document.createElement('div');
    card.className = 'menu-quit-card';
    const title = Object.assign(document.createElement('h2'), { textContent: 'Quit Game' });
    const msg = Object.assign(document.createElement('p'), {
      textContent: this.saveGame
        ? 'Drakan Remake runs inside your browser tab. Save your game in the menu, then close this tab to exit — or resume playing.'
        : 'Drakan Remake runs inside your browser tab. Close this tab or window to exit, or return to the title screen.',
    });
    const ver = Object.assign(document.createElement('small'), {
      className: 'menu-quit-version',
      textContent: `Drakan Remake ${GAME_VERSION}`,
    });
    const actions = document.createElement('div');
    actions.className = 'menu-quit-actions';
    if (this.saveGame) {
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.textContent = 'Resume Game';
      resumeBtn.addEventListener('click', () => {
        this.sound('button_click_sound');
        this.choose?.(null);
      });
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'minor';
      backBtn.textContent = 'Back to Menu';
      backBtn.addEventListener('click', () => {
        this.sound('exit_sound');
        void this.showMain();
      });
      actions.append(resumeBtn, backBtn);
    } else {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.textContent = 'Return to Title';
      backBtn.addEventListener('click', () => {
        this.sound('exit_sound');
        void this.showMain();
      });
      actions.appendChild(backBtn);
    }
    card.append(title, msg, ver, actions);
    this.el.replaceChildren(card);
  }

  private list(title: string): HTMLDivElement {
    this.inList = true;
    this.dropCrystals();
    const list = document.createElement('div');
    list.className = 'main-menu-levels';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'back';
    backBtn.textContent = `Back · ${title}`;
    backBtn.addEventListener('click', () => this.back());
    list.appendChild(backBtn);
    return list;
  }

  private heading(list: HTMLElement, text: string): void {
    list.appendChild(Object.assign(document.createElement('h3'), { className: 'menu-heading', textContent: text }));
  }

  private async card(levelId: string | null, title: string, note: string, onClick: () => void): Promise<HTMLButtonElement> {
    const map = levelId ? this.data?.maps[levelId]?.map : undefined;
    const url = map ? await this.picture(map) : null;
    const btn = document.createElement('button');
    btn.type = 'button';
    if (url) {
      btn.style.backgroundImage = `linear-gradient(transparent 40%, rgba(0, 0, 0, 0.88)), url("${url}")`;
    } else {
      btn.classList.add('empty');
    }
    const label = document.createElement('span');
    label.className = 'card-text';
    label.append(title);
    if (note) {
      label.append(Object.assign(document.createElement('small'), { textContent: note }));
    }
    btn.appendChild(label);
    btn.addEventListener('click', onClick);
    return btn;
  }

  private async showLoad(): Promise<void> {
    const list = this.list('Load Game');
    const saved = this.saves.list();
    if (saved.length > 0) {
      this.heading(list, 'Saved games');
      saved.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      for (const s of saved) {
        list.appendChild(
          await this.card(s.levelId, `${slotName(s.slot)} · ${levelName(s.levelId)}`, when(s.savedAt), () => {
            this.sound('button_click_sound');
            this.choose?.({ load: s.slot });
          }),
        );
      }
    }
    const progress = this.saves.getProgress();
    this.heading(list, 'Chapters');
    for (const id of this.levels) {
      if (id === this.data?.introLevel) {
        continue; // cameras only, nothing to walk on
      }
      const note = progress.finished.includes(id) ? 'Finished' : progress.reached.includes(id) ? 'Reached' : '';
      list.appendChild(
        await this.card(id, levelName(id), note, () => {
          this.sound('button_click_sound');
          this.choose?.({ level: id });
        }),
      );
    }
    this.el.replaceChildren(list);
  }

  private async showSave(message = ''): Promise<void> {
    const list = this.list('Save Game');
    if (message) {
      this.heading(list, message);
    }
    for (const slot of MANUAL_SLOTS) {
      const game = this.saves.read(slot);
      const used = this.saves.isUsed(slot);
      list.appendChild(
        await this.card(
          game?.levelId ?? null,
          game ? `${slotName(slot)} · ${levelName(game.levelId)}` : used ? `${slotName(slot)} · unreadable save` : `${slotName(slot)} · empty`,
          game ? `${when(game.savedAt)} · click to overwrite` : used ? 'from another version · kept unless you overwrite it' : 'click to save here',
          () => {
            this.sound('button_click_sound');
            const save = (): void => {
              const ok = this.saveGame?.(slot) ?? false;
              void this.showSave(ok ? `Saved in ${slotName(slot)}` : 'The browser did not allow saving here');
            };
            if (used) {
              // Like the original ("Overwrite '%s'?"): an existing save is only replaced after a second, explicit yes.
              const what = game ? `${slotName(slot)} · ${levelName(game.levelId)}` : `the unreadable save in ${slotName(slot)}`;
              this.confirm(`Overwrite ${what}?`, save, () => void this.showSave());
            } else {
              save();
            }
          },
        ),
      );
    }
    this.el.replaceChildren(list);
  }

  /** Called when a look is picked in Options (the engine puts it on Rynn or Arokh). */
  onSkin: ((target: SkinTarget, skin: string) => void) | null = null;
  /** Called when graphics quality is changed in Options (Wave 5 wires Engine.setQuality). */
  onQuality: ((preset: QualityPreset) => void) | null = null;
  /** Optional getter for current graphics quality (defaults to QualityManager's active preset). */
  getQuality: (() => QualityPreset) | null = null;

  private applyQualityChoice(preset: 'potato' | 'low' | 'medium' | 'high'): void {
    this.onQuality?.(preset);
  }

  private optionsSectionHeader(list: HTMLElement, title: string, badge: string): void {
    const row = document.createElement('div');
    row.className = 'options-section-head';
    const heading = document.createElement('h3');
    heading.className = 'menu-heading';
    heading.textContent = title;
    const pill = document.createElement('span');
    pill.className = 'options-hotkey-badge';
    pill.textContent = badge;
    row.append(heading, pill);
    list.appendChild(row);
  }

  /** Options: difficulty, blood, and the two volumes. */
  private showGameSettings(list: HTMLElement): void {
    const set = getSettings();
    const choices = (title: string, badge: string, options: Array<{ label: string; note: string; on: boolean; pick: () => void }>): void => {
      this.optionsSectionHeader(list, title, badge);
      const group = document.createElement('div');
      group.className = options.length === 3 ? 'options-quality-group options-three' : 'options-quality-group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', title);
      for (const o of options) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = o.on ? 'options-quality-btn selected' : 'options-quality-btn';
        btn.setAttribute('aria-pressed', String(o.on));
        const text = Object.assign(document.createElement('span'), { className: 'card-text' });
        text.append(o.on ? `\u25C6 ${o.label}` : o.label, Object.assign(document.createElement('small'), { textContent: o.note }));
        btn.appendChild(text);
        btn.addEventListener('click', () => {
          this.sound('button_click_sound');
          o.pick();
          this.keepScroll(() => this.showKeys());
        });
        group.appendChild(btn);
      }
      list.appendChild(group);
    };
    choices('Difficulty', 'Works at once', DIFFICULTY_ORDER.map((id) => ({
      label: DIFFICULTIES[id].label, note: DIFFICULTIES[id].note, on: set.difficulty === id, pick: () => changeSettings({ difficulty: id }) })));
    choices('Violence', 'As in the original', ([[0, 'None', 'No blood'], [1, 'Blood', 'Blood only'], [2, 'Full', 'Blood and body parts']] as const).map(([v, label, note]) => ({
      label, note, on: set.violence === v, pick: () => changeSettings({ violence: v }) })));
    choices('When Rynn Dies', 'Rising is our own addition', ([[false, 'Menu', 'Choose how to go on'], [true, 'Rise again', 'She rises at the last checkpoint']] as const).map(([v, label, note]) => ({
      label, note, on: set.soulReturn === v, pick: () => changeSettings({ soulReturn: v }) })));
    choices('Opening Logos', 'Seen at the next start', ([[true, 'On', 'Three logos, then the title'], [false, 'Off', 'Straight to the title']] as const).map(([v, label, note]) => ({
      label, note, on: set.openingLogos === v, pick: () => changeSettings({ openingLogos: v }) })));
    choices('On the Branch', 'In the title scene', ([['geralt_swords', 'Geralt, armed', 'With his two swords'], ['geralt', 'Geralt', 'The fluffy white rabbit'], ['owl', 'The owl', 'As in the original']] as const).map(([v, label, note]) => ({
      label, note, on: set.titleGuest === v, pick: () => changeSettings({ titleGuest: v }) })));
    this.optionsSectionHeader(list, 'Words in the Title Scene', 'Empty: none');
    const words = Object.assign(document.createElement('input'), { type: 'text', className: 'options-words', maxLength: TITLE_WORDS_MAX, value: set.titleWords });
    words.setAttribute('aria-label', 'Words in the title scene');
    words.addEventListener('input', () => changeSettings({ titleWords: words.value }));
    words.addEventListener('keydown', (e) => e.stopPropagation()); // letters typed here are no game keys
    list.appendChild(words);
    this.optionsSectionHeader(list, 'Volume and Brightness', `${actionKeyName('quieter')} / ${actionKeyName('louder')} in game`);
    const volumes = document.createElement('div');
    volumes.className = 'options-volumes';
    for (const [key, label, min, max] of [['sound', 'Sound', '0', '100'], ['music', 'Music', '0', '100'], ['gamma', 'Brightness', '100', '240']] as const) {
      const row = document.createElement('label');
      const value = Object.assign(document.createElement('output'), { textContent: `${Math.round(set[key])}` });
      const slider = Object.assign(document.createElement('input'), { type: 'range', min, max, step: '1', value: String(set[key]) });
      slider.addEventListener('input', () => {
        value.textContent = slider.value;
        changeSettings({ [key]: Number(slider.value) });
      });
      slider.addEventListener('change', () => { if (key === 'sound') this.sound('button_click_sound'); });
      row.append(Object.assign(document.createElement('span'), { textContent: label }), slider, value);
      volumes.appendChild(row);
    }
    list.appendChild(volumes);
  }

  /** Options: graphics quality, looks for Rynn and Arokh, then the key list (also F1). */
  private showKeys(): void {
    const list = this.list('Options');
    list.classList.add('options-panel');

    // Graphics quality selector (Potato / Low / Med / High).
    this.optionsSectionHeader(list, 'Graphics Quality', 'Fits your computer');
    const qualityGroup = document.createElement('div');
    qualityGroup.className = 'options-quality-group';
    qualityGroup.setAttribute('role', 'group');
    qualityGroup.setAttribute('aria-label', 'Graphics Quality');
    const currentQuality = this.getQuality ? this.getQuality() : getCurrentQualityPreset();
    const qualityOptions: ReadonlyArray<readonly ['potato' | 'low' | 'medium' | 'high', string, string]> = [
      ['potato', 'Potato', 'No graphics card'],
      ['low', 'Low', '60 FPS · No shadows'],
      ['medium', 'Med', 'Balanced shadows'],
      ['high', 'High', '2K soft shadows'],
    ];
    for (const [preset, label, desc] of qualityOptions) {
      const selected =
        currentQuality === preset || (preset === 'high' && currentQuality === 'ultra');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected ? 'options-quality-btn selected' : 'options-quality-btn';
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      const text = document.createElement('span');
      text.className = 'card-text';
      text.append(selected ? `\u25C6 ${label}` : label);
      text.append(Object.assign(document.createElement('small'), { textContent: desc }));
      btn.appendChild(text);
      btn.addEventListener('click', () => {
        this.sound('button_click_sound');
        this.applyQualityChoice(preset);
        this.showKeys();
      });
      qualityGroup.appendChild(btn);
    }
    list.appendChild(qualityGroup);

    this.showGameSettings(list);

    // Rynn and Arokh skin swatch cards.
    const chosen = loadSkinChoice();
    for (const [target, title, hotkey] of [
      ['rynn', 'Rynn', 'F7'],
      ['arokh', 'Arokh', 'Shift+F7'],
    ] as const) {
      this.optionsSectionHeader(list, `${title}'s look`, hotkey);
      const grid = document.createElement('div');
      grid.className = 'options-skin-grid';
      for (const skin of SKIN_CATALOG[target]) {
        const selected = chosen[target] === skin.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = selected ? 'empty skin-card selected' : 'empty skin-card';
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        const swatches = document.createElement('span');
        swatches.className = 'skin-swatches';
        swatches.setAttribute('aria-hidden', 'true');
        for (const hex of skin.swatch) {
          const chip = document.createElement('i');
          chip.style.backgroundColor = hex;
          swatches.appendChild(chip);
        }
        const text = document.createElement('span');
        text.className = 'card-text';
        text.append(selected ? `\u25C6 ${skin.label}` : skin.label);
        if (skin.subtitle) {
          text.append(Object.assign(document.createElement('small'), { textContent: skin.subtitle }));
        }
        btn.append(swatches, text);
        btn.addEventListener('click', () => {
          this.sound('button_click_sound');
          this.onSkin?.(target, skin.id);
          this.showKeys();
        });
        grid.appendChild(btn);
      }
      list.appendChild(grid);
    }

    // The player's own keys: press one, then the new key.
    this.optionsSectionHeader(list, 'Keys', 'Click, then press a key');
    const keys = document.createElement('div');
    keys.className = 'options-keys-grid';
    for (const action of KEY_ACTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const waiting = this.waitingForKey === action.id;
      btn.className = waiting ? 'empty options-key-btn waiting' : 'empty options-key-btn';
      btn.append(
        Object.assign(document.createElement('span'), { textContent: action.label }),
        Object.assign(document.createElement('kbd'), { textContent: waiting ? 'Press a key' : actionKeyName(action.id) }),
      );
      btn.addEventListener('click', () => {
        this.sound('button_click_sound');
        this.waitingForKey = waiting ? null : action.id;
        this.keepScroll(() => this.showKeys());
      });
      keys.appendChild(btn);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'empty options-key-btn';
    reset.append(Object.assign(document.createElement('span'), { textContent: 'Reset all keys' }));
    reset.addEventListener('click', () => {
      this.sound('button_click_sound');
      this.waitingForKey = null;
      resetKeys();
      this.keepScroll(() => this.showKeys());
    });
    keys.appendChild(reset);
    list.appendChild(keys);

    // Framed control legend.
    this.optionsSectionHeader(list, 'Controls', 'F1 in game');
    const legendCard = document.createElement('div');
    legendCard.className = 'options-legend-card';
    legendCard.appendChild(renderKeyLegend());
    list.appendChild(legendCard);
    this.el.replaceChildren(list);
  }

  private confirm(question: string, onYes: () => void, onNo: () => void): void {
    const list = this.list('Save Game');
    this.heading(list, question);
    for (const [text, action] of [['YES', onYes], ['NO', onNo]] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'empty';
      btn.append(Object.assign(document.createElement('span'), { className: 'card-text', textContent: text }));
      btn.addEventListener('click', () => {
        this.sound('button_click_sound');
        action();
      });
      list.appendChild(btn);
    }
    this.el.replaceChildren(list);
  }

  dispose(): void {
    this.dropCrystals();
    window.removeEventListener('keydown', this.onKeyBound, true);
    this.el.remove();
    for (const url of this.pictures.values()) {
      URL.revokeObjectURL(url);
    }
  }
}
