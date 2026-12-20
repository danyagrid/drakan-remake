import type { AssetSourceInfo, ModeDebugInfo, QualityPreset } from '../core/types';
import type { RenderStats } from '../render/RendererManager';

const DEBUG_REFRESH_INTERVAL = 1 / 12;

export class HudManager {
  private readonly root: HTMLElement;
  private readonly badgeEl: HTMLDivElement;
  private readonly badgeSourceEl: HTMLSpanElement;
  private readonly badgeLevelEl: HTMLSpanElement;
  private readonly debugEl: HTMLDivElement;
  private readonly oxygenEl: HTMLDivElement;
  private readonly oxygenFillEl: HTMLDivElement;
  private readonly oxygenValueEl: HTMLSpanElement;
  private readonly toastEl: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;

  private debugVisible = false;
  private debugRefreshTimer = 0;
  private toastTimer = 0;
  private oxygenVisible = false;
  private promptVisible = true;

  constructor(root: HTMLElement) {
    this.root = root;

    this.badgeEl = document.createElement('div');
    this.badgeEl.className = 'hud-badge';
    this.badgeEl.dataset.mode = 'mock';

    const dot = document.createElement('span');
    dot.className = 'hud-badge-dot';

    this.badgeSourceEl = document.createElement('span');
    this.badgeSourceEl.className = 'hud-badge-source';
    this.badgeSourceEl.textContent = 'LOADING';

    const sep = document.createElement('span');
    sep.className = 'hud-badge-sep';
    sep.textContent = '•';

    this.badgeLevelEl = document.createElement('span');
    this.badgeLevelEl.className = 'hud-badge-level';
    this.badgeLevelEl.textContent = '';

    this.badgeEl.append(dot, this.badgeSourceEl, sep, this.badgeLevelEl);

    this.debugEl = document.createElement('div');
    this.debugEl.className = 'hud-debug hidden';

    this.oxygenEl = document.createElement('div');
    this.oxygenEl.className = 'hud-oxygen hidden';

    const oxyHeader = document.createElement('div');
    oxyHeader.className = 'hud-oxygen-header';
    const oxyLabel = document.createElement('span');
    oxyLabel.textContent = 'OXYGEN';
    this.oxygenValueEl = document.createElement('span');
    this.oxygenValueEl.textContent = '100%';
    oxyHeader.append(oxyLabel, this.oxygenValueEl);

    const oxyTrack = document.createElement('div');
    oxyTrack.className = 'hud-oxygen-track';
    this.oxygenFillEl = document.createElement('div');
    this.oxygenFillEl.className = 'hud-oxygen-fill';
    oxyTrack.appendChild(this.oxygenFillEl);

    this.oxygenEl.append(oxyHeader, oxyTrack);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'hud-prompt hidden';
    this.promptEl.textContent =
      'Click viewport to capture mouse  •  WASD move  •  Shift run  •  Space jump  •  Alt/Ctrl dodge  •  1/2/3 quality  •  F3 debug';

    this.root.append(this.badgeEl, this.debugEl, this.oxygenEl, this.toastEl, this.promptEl);
  }

  setSourceInfo(source: AssetSourceInfo, levelDisplayName: string): void {
    this.badgeEl.dataset.mode = source.mode === 'REAL EXPORT' ? 'real' : 'mock';
    this.badgeSourceEl.textContent = source.label;
    this.badgeLevelEl.textContent = levelDisplayName;
  }

  toggleDebug(): boolean {
    this.debugVisible = !this.debugVisible;
    this.debugEl.classList.toggle('hidden', !this.debugVisible);
    if (this.debugVisible) {
      this.debugRefreshTimer = DEBUG_REFRESH_INTERVAL;
    }
    return this.debugVisible;
  }

  showToast(message: string, durationSec = 1.6): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    this.toastTimer = durationSec;
  }

  update(
    dt: number,
    fps: number,
    frameTimeMs: number,
    renderStats: RenderStats,
    quality: QualityPreset,
    modeDebug: ModeDebugInfo,
    showPointerPrompt: boolean,
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastTimer = 0;
        this.toastEl.classList.remove('visible');
      }
    }

    if (showPointerPrompt !== this.promptVisible) {
      this.promptVisible = showPointerPrompt;
      this.promptEl.classList.toggle('hidden', !showPointerPrompt);
    }

    const shouldShowOxygen = modeDebug.submerged && modeDebug.maxOxygen > 0;
    if (shouldShowOxygen !== this.oxygenVisible) {
      this.oxygenVisible = shouldShowOxygen;
      this.oxygenEl.classList.toggle('hidden', !shouldShowOxygen);
    }
    if (shouldShowOxygen) {
      const ratio = Math.max(0, Math.min(1, modeDebug.oxygen / modeDebug.maxOxygen));
      const pct = Math.round(ratio * 100);
      this.oxygenFillEl.style.width = `${pct}%`;
      this.oxygenValueEl.textContent = `${modeDebug.oxygen.toFixed(1)}s`;
      this.oxygenEl.classList.toggle('low', ratio < 0.25);
    }

    if (!this.debugVisible) {
      return;
    }

    this.debugRefreshTimer += dt;
    if (this.debugRefreshTimer < DEBUG_REFRESH_INTERVAL) {
      return;
    }
    this.debugRefreshTimer = 0;

    const stateLabel = modeDebug.inWater
      ? modeDebug.submerged
        ? 'swim_underwater'
        : 'swim_surface'
      : modeDebug.grounded
        ? modeDebug.locomotionState
        : 'air';

    this.debugEl.textContent = [
      `FPS       : ${fps.toFixed(1)} (${frameTimeMs.toFixed(2)} ms)`,
      `Draws     : ${renderStats.drawCalls}`,
      `Triangles : ${renderStats.triangles.toLocaleString()}`,
      `Quality   : ${quality.toUpperCase()} (DPR ${renderStats.dpr.toFixed(2)})`,
      `Mode      : ${modeDebug.modeId}`,
      `State     : ${stateLabel}`,
      `Grounded  : ${modeDebug.grounded ? 'yes' : 'no'} | Water: ${modeDebug.inWater ? 'yes' : 'no'}`,
      `Pos XYZ   : ${modeDebug.x.toFixed(2)}, ${modeDebug.y.toFixed(2)}, ${modeDebug.z.toFixed(2)}`,
      `Speed     : ${modeDebug.speed.toFixed(2)} m/s`,
    ].join('\n');
  }

  dispose(): void {
    this.root.replaceChildren();
  }
}
