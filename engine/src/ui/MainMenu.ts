import pkg from '../../package.json';
import type { IAssetProvider } from '../assets/IAssetProvider';
import type { AudioManager } from '../audio/AudioManager';
import type { QualityPreset } from '../core/types';
import { MANUAL_SLOTS, type SaveSlotId, type SaveSystem } from '../gameplay/SaveSystem';
import { getCurrentQualityPreset } from '../render/QualityManager';
import { SKIN_CATALOG, type SkinTarget } from '../render/SkinCatalog';
import { loadSkinChoice } from '../render/Skins';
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
  private forwardingQualityKey = false;
  private readonly onKeyBound = (e: KeyboardEvent): void => {
    if (this.forwardingQualityKey) {
      return;
    }
    if (this.choose) {
      e.stopPropagation();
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
  async open(saveGame: ((slot: SaveSlotId) => boolean) | null): Promise<MenuChoice> {
    this.saveGame = saveGame;
    this.openedAt = performance.now();
    this.el.hidden = false;
    await this.showMain();
    return new Promise((resolve) => {
      this.choose = (choice) => {
        this.choose = null;
        this.close();
        resolve(choice);
      };
    });
  }

  close(): void {
    this.dropCrystals();
    this.el.hidden = true;
    this.el.replaceChildren();
  }

  private inList = false;
  private crystals: MenuCrystals | null = null;

  private dropCrystals(): void {
    this.crystals?.dispose();
    this.crystals = null;
  }

  private back(): void {
    this.sound('exit_sound');
    if (this.inList) {
      void this.showMain();
    } else if (this.saveGame) {
      this.choose?.(null);
    }
  }

  private sound(name: string, semitones = 0, volume = 0.7): void {
    const path = this.data?.sounds[name];
    if (path) {
      this.audio.playFile(path, volume, 2 ** (semitones / 12));
    }
  }

  private works(id: string): boolean {
    if (id === 'new_game' || id === 'load' || id === 'options' || id === 'quit') {
      return true;
    }
    return id === 'save' && this.saveGame !== null;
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
        btn.addEventListener('pointerenter', () => this.sound('hover_sound_looped', b.hoverSemitones, 0.35));
        btn.addEventListener('click', () => {
          this.sound('main_gui_button_click_sound');
          if (b.id === 'new_game') {
            this.choose?.({ level: data.firstLevel });
          } else if (b.id === 'save') {
            void this.showSave();
          } else if (b.id === 'quit') {
            this.showQuitOverlay();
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
    if (this.onQuality) {
      this.onQuality(preset);
      return;
    }
    const code = preset === 'potato' ? 'Digit0' : preset === 'low' ? 'Digit1' : preset === 'medium' ? 'Digit2' : 'Digit3';
    this.forwardingQualityKey = true;
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    } finally {
      this.forwardingQualityKey = false;
    }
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

  /** Options: graphics quality, looks for Rynn and Arokh, then the key list (also F1). */
  private showKeys(): void {
    const list = this.list('Options');
    list.classList.add('options-panel');

    // Graphics quality selector (Potato / Low / Med / High).
    this.optionsSectionHeader(list, 'Graphics Quality', 'Keys 0 / 1 / 2 / 3');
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
