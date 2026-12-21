import pkg from '../../package.json';
import type { IAssetProvider } from '../assets/IAssetProvider';

const GAME_VERSION = `v${pkg.version}`;

const LOADING_TIPS: readonly string[] = [
  'Tip: Press Alt or C to dodge sideways or backward during melee combat.',
  'Tip: Press T to summon Arokh once you have awakened him.',
  'Tip: Press F7 (or Shift+F7) to cycle Rynn and Arokh looks anytime.',
  'Tip: Press F1 to view the full keyboard and mouse control legend.',
];

function formatLevelName(id: string): string {
  return id.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/**
 * Full-screen chapter loading overlay displaying original level/loading artwork
 * via IAssetProvider (with graceful dark fallback in mock mode) and live progress.
 */
export class LoadingScreen {
  private readonly root: HTMLDivElement;
  private readonly artEl: HTMLImageElement;
  private readonly vignetteEl: HTMLDivElement;
  private readonly versionEl: HTMLSpanElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly stageEl: HTMLSpanElement;
  private readonly pctEl: HTMLSpanElement;
  private readonly barFillEl: HTMLDivElement;
  private readonly tipEl: HTMLParagraphElement;

  private readonly pictures = new Map<string, string>();
  private hideTimer = 0;
  private requestSeq = 0;
  private tipIndex = 0;
  private disposed = false;

  constructor(private readonly assets: IAssetProvider) {
    this.root = document.createElement('div');
    this.root.className = 'loading-screen hidden';
    this.root.setAttribute('aria-live', 'polite');

    this.artEl = document.createElement('img');
    this.artEl.className = 'loading-art hidden';
    this.artEl.alt = '';

    this.vignetteEl = document.createElement('div');
    this.vignetteEl.className = 'loading-vignette';

    const content = document.createElement('div');
    content.className = 'loading-content';

    this.versionEl = document.createElement('span');
    this.versionEl.className = 'loading-version';
    this.versionEl.textContent = GAME_VERSION;

    this.titleEl = document.createElement('h1');
    this.titleEl.className = 'loading-title';
    this.titleEl.textContent = 'DRAKAN';

    const progressWrap = document.createElement('div');
    progressWrap.className = 'loading-progress-wrap';

    const metaRow = document.createElement('div');
    metaRow.className = 'loading-meta';

    this.stageEl = document.createElement('span');
    this.stageEl.className = 'loading-stage';
    this.stageEl.textContent = 'Preparing...';

    this.pctEl = document.createElement('span');
    this.pctEl.className = 'loading-pct';
    this.pctEl.textContent = '0%';

    metaRow.append(this.stageEl, this.pctEl);

    const track = document.createElement('div');
    track.className = 'loading-bar-track';

    this.barFillEl = document.createElement('div');
    this.barFillEl.className = 'loading-bar-fill';
    track.appendChild(this.barFillEl);

    progressWrap.append(metaRow, track);

    this.tipEl = document.createElement('p');
    this.tipEl.className = 'loading-tip';
    this.tipEl.textContent = LOADING_TIPS[0];

    content.append(this.versionEl, this.titleEl, progressWrap, this.tipEl);
    this.root.append(this.artEl, this.vignetteEl, content);
    document.body.appendChild(this.root);
  }

  show(levelId: string, displayName?: string): void {
    if (this.disposed) {
      return;
    }
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.titleEl.textContent = (displayName && displayName.trim()) || formatLevelName(levelId);
    this.tipEl.textContent = LOADING_TIPS[this.tipIndex % LOADING_TIPS.length];
    this.tipIndex += 1;
    this.setProgress(0, 'Preparing...');
    this.root.classList.remove('fading', 'hidden');
    void this.loadArtwork(levelId);
  }

  setTitle(displayName: string): void {
    if (!this.disposed && displayName.trim()) {
      this.titleEl.textContent = displayName.trim();
    }
  }

  setProgress(percent: number, stage: string): void {
    if (this.disposed) {
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    this.barFillEl.style.width = `${clamped}%`;
    this.pctEl.textContent = `${clamped}%`;
    this.stageEl.textContent = stage;
  }

  hide(): void {
    if (this.disposed || this.root.classList.contains('hidden')) {
      return;
    }
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.setProgress(100, 'Ready');
    this.root.classList.add('fading');
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = 0;
      if (!this.disposed) {
        this.root.classList.add('hidden');
        this.root.classList.remove('fading');
      }
    }, 220);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    for (const blobUrl of this.pictures.values()) {
      URL.revokeObjectURL(blobUrl);
    }
    this.pictures.clear();
    this.root.remove();
  }

  private async loadArtwork(levelId: string): Promise<void> {
    const seq = ++this.requestSeq;
    const candidates = [
      levelId ? `menu/maps/${levelId}.png` : '',
      'menu/loading/1400.png',
    ].filter(Boolean);

    for (const path of candidates) {
      const blobUrl = await this.picture(path);
      if (this.disposed || seq !== this.requestSeq) {
        return;
      }
      if (blobUrl) {
        this.artEl.src = blobUrl;
        this.artEl.classList.remove('hidden');
        return;
      }
    }

    if (!this.disposed && seq === this.requestSeq) {
      this.artEl.removeAttribute('src');
      this.artEl.classList.add('hidden');
    }
  }

  private async picture(path: string): Promise<string | null> {
    const known = this.pictures.get(path);
    if (known) {
      return known;
    }
    try {
      const url = await this.assets.resolveUrl(path);
      if (!url) {
        return null;
      }
      const response = await fetch(url);
      if (!response.ok) {
        return null;
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      this.pictures.set(path, blobUrl);
      return blobUrl;
    } catch {
      return null;
    }
  }
}
