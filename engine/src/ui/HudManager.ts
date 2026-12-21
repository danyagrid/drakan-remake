import pkg from '../../package.json';
import type {
  AssetSourceInfo,
  InteractPromptState,
  InventorySnapshot,
  ModeDebugInfo,
  ObjectiveItem,
  QualityPreset,
} from '../core/types';
import type { RenderStats } from '../render/RendererManager';

const GAME_VERSION = `v${pkg.version}`;
const DEBUG_REFRESH_INTERVAL = 1 / 12;

export class HudManager {
  private readonly root: HTMLElement;
  private readonly vignetteEl: HTMLDivElement;
  private readonly badgeEl: HTMLDivElement;
  private readonly badgeSourceEl: HTMLSpanElement;
  private readonly badgeLevelEl: HTMLSpanElement;
  private readonly objectivesEl: HTMLDivElement;
  private readonly objectivesListEl: HTMLUListElement;
  private readonly debugEl: HTMLDivElement;

  private readonly statusClusterEl: HTMLDivElement;
  private readonly hpOrbEl: HTMLDivElement;
  private readonly hpFillEl: HTMLDivElement;
  private readonly hpValueEl: HTMLSpanElement;
  private readonly armorPillEl: HTMLDivElement;

  private readonly gearPanelEl: HTMLDivElement;
  private readonly weaponNameEl: HTMLSpanElement;
  private readonly blockTagEl: HTMLSpanElement;
  private readonly redPotionCountEl: HTMLSpanElement;
  private readonly bluePotionCountEl: HTMLSpanElement;
  private readonly muteTagEl: HTMLSpanElement;
  private readonly keysRowEl: HTMLDivElement;

  private readonly interactEl: HTMLDivElement;
  private readonly interactKeyEl: HTMLSpanElement;
  private readonly interactTextEl: HTMLSpanElement;

  private readonly oxygenEl: HTMLDivElement;
  private readonly oxygenFillEl: HTMLDivElement;
  private readonly oxygenValueEl: HTMLSpanElement;
  private readonly toastEl: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;

  private readonly deathOverlayEl: HTMLDivElement;
  private readonly restartBtnEl: HTMLButtonElement;
  private onRestart: (() => void) | null = null;

  private debugVisible = false;
  private objectivesVisible = true;
  private debugRefreshTimer = 0;
  private toastTimer = 0;
  private vignetteTimer = 0;
  private vignetteDuration = 0.28;
  private vignetteKind: 'damage' | 'block' = 'damage';

  // Cached last-rendered values for zero DOM churn on idle frames.
  private sourceMode: AssetSourceInfo['mode'] = 'MOCK MODE';
  private bundleRevision = 0;
  private lastOxygenVisible = false;
  private lastPromptVisible = false;
  private lastHp = -1;
  private lastMaxHp = -1;
  private lastArmor = -1;
  private lastBlocking = false;
  private lastWeaponLabel = 'Unarmed';
  private lastMuted = false;
  private lastInteractVisible = false;
  private lastInteractKey = '';
  private lastInteractText = '';
  private lastDead = false;

  constructor(root: HTMLElement) {
    this.root = root;

    this.vignetteEl = document.createElement('div');
    this.vignetteEl.className = 'hud-vignette';

    // Top-left source badge.
    this.badgeEl = document.createElement('div');
    this.badgeEl.className = 'hud-badge';
    this.badgeEl.dataset.mode = 'mock';

    const dot = document.createElement('span');
    dot.className = 'hud-badge-dot';

    this.badgeSourceEl = document.createElement('span');
    this.badgeSourceEl.className = 'hud-badge-source';
    this.badgeSourceEl.textContent = GAME_VERSION;

    const sep = document.createElement('span');
    sep.className = 'hud-badge-sep';
    sep.textContent = '•';

    this.badgeLevelEl = document.createElement('span');
    this.badgeLevelEl.className = 'hud-badge-level';
    this.badgeLevelEl.textContent = '';

    this.badgeEl.append(dot, this.badgeSourceEl, sep, this.badgeLevelEl);

    // Compact collapsible objective tracker (top-left under source badge).
    this.objectivesEl = document.createElement('div');
    this.objectivesEl.className = 'hud-objectives';
    const objHeader = document.createElement('div');
    objHeader.className = 'hud-objectives-header';
    objHeader.textContent = 'OBJECTIVES [TAB / J]';
    this.objectivesListEl = document.createElement('ul');
    this.objectivesListEl.className = 'hud-objectives-list';
    this.objectivesEl.append(objHeader, this.objectivesListEl);

    // Top-right debug panel.
    this.debugEl = document.createElement('div');
    this.debugEl.className = 'hud-debug hidden';

    // Bottom-left classic Drakan-inspired red health orb + weapon/potion badge.
    this.statusClusterEl = document.createElement('div');
    this.statusClusterEl.className = 'hud-status-cluster';

    this.hpOrbEl = document.createElement('div');
    this.hpOrbEl.className = 'hud-health-orb';

    const orbLiquidMask = document.createElement('div');
    orbLiquidMask.className = 'hud-health-orb-mask';
    this.hpFillEl = document.createElement('div');
    this.hpFillEl.className = 'hud-health-orb-fill';
    orbLiquidMask.appendChild(this.hpFillEl);

    const orbSheen = document.createElement('div');
    orbSheen.className = 'hud-health-orb-sheen';

    const orbTextWrap = document.createElement('div');
    orbTextWrap.className = 'hud-health-orb-text';
    this.hpValueEl = document.createElement('span');
    this.hpValueEl.className = 'hud-health-orb-value';
    this.hpValueEl.textContent = '100';
    const hpSub = document.createElement('span');
    hpSub.className = 'hud-health-orb-label';
    hpSub.textContent = 'HP';
    orbTextWrap.append(this.hpValueEl, hpSub);

    this.armorPillEl = document.createElement('div');
    this.armorPillEl.className = 'hud-armor-pill hidden';
    this.armorPillEl.textContent = 'ARM 0';

    this.hpOrbEl.append(orbLiquidMask, orbSheen, orbTextWrap, this.armorPillEl);

    this.gearPanelEl = document.createElement('div');
    this.gearPanelEl.className = 'hud-gear-panel';

    const weaponRow = document.createElement('div');
    weaponRow.className = 'hud-gear-weapon-row';
    this.weaponNameEl = document.createElement('span');
    this.weaponNameEl.className = 'hud-weapon-name';
    this.weaponNameEl.textContent = 'Unarmed';
    this.blockTagEl = document.createElement('span');
    this.blockTagEl.className = 'hud-tag hud-tag-block hidden';
    this.blockTagEl.textContent = 'BLOCKING';
    weaponRow.append(this.weaponNameEl, this.blockTagEl);

    const potionsRow = document.createElement('div');
    potionsRow.className = 'hud-potions-row';

    const redChip = document.createElement('span');
    redChip.className = 'hud-potion-chip red';
    const redDot = document.createElement('span');
    redDot.className = 'hud-potion-dot';
    this.redPotionCountEl = document.createElement('span');
    this.redPotionCountEl.textContent = '0';
    redChip.append(redDot, this.redPotionCountEl);

    const blueChip = document.createElement('span');
    blueChip.className = 'hud-potion-chip blue';
    const blueDot = document.createElement('span');
    blueDot.className = 'hud-potion-dot';
    this.bluePotionCountEl = document.createElement('span');
    this.bluePotionCountEl.textContent = '0';
    blueChip.append(blueDot, this.bluePotionCountEl);

    const potHint = document.createElement('span');
    potHint.className = 'hud-potion-hint';
    potHint.textContent = '[Q/H]';

    this.muteTagEl = document.createElement('span');
    this.muteTagEl.className = 'hud-tag hud-tag-mute hidden';
    this.muteTagEl.textContent = '[M] MUTED';

    potionsRow.append(redChip, blueChip, potHint, this.muteTagEl);

    this.keysRowEl = document.createElement('div');
    this.keysRowEl.className = 'hud-keys-row hidden';

    this.gearPanelEl.append(weaponRow, potionsRow, this.keysRowEl);
    this.statusClusterEl.append(this.hpOrbEl, this.gearPanelEl);

    // [E] Interact prompt above oxygen bar.
    this.interactEl = document.createElement('div');
    this.interactEl.className = 'hud-interact hidden';
    this.interactKeyEl = document.createElement('span');
    this.interactKeyEl.className = 'hud-interact-key';
    this.interactKeyEl.textContent = 'E';
    this.interactTextEl = document.createElement('span');
    this.interactTextEl.className = 'hud-interact-text';
    this.interactEl.append(this.interactKeyEl, this.interactTextEl);

    // Underwater oxygen bar.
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

    // Toast notification.
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';

    // Controls prompt bar.
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'hud-prompt hidden';
    this.promptEl.textContent =
      'F1 all keys  •  Esc menu  •  LMB attack  •  RMB block  •  E use  •  Shift walk  •  T call Arokh  •  F5/F9 quick save/load';

    // Death / Respawn overlay.
    this.deathOverlayEl = document.createElement('div');
    this.deathOverlayEl.className = 'hud-death hidden';
    const deathCard = document.createElement('div');
    deathCard.className = 'hud-death-card';
    const deathTitle = document.createElement('h2');
    deathTitle.className = 'hud-death-title';
    deathTitle.textContent = 'YOU HAVE FALLEN';
    const deathSub = document.createElement('p');
    deathSub.className = 'hud-death-sub';
    deathSub.textContent = 'Continue nearby with everything you found, or start over.';
    const continueBtn = document.createElement('button');
    continueBtn.type = 'button';
    continueBtn.className = 'hud-death-button';
    continueBtn.textContent = 'Continue';
    continueBtn.addEventListener('click', () => this.onContinue?.());
    this.restartBtnEl = document.createElement('button');
    this.restartBtnEl.type = 'button';
    this.restartBtnEl.className = 'hud-death-button hud-death-button-minor';
    this.restartBtnEl.textContent = 'Restart level';
    this.restartBtnEl.addEventListener('click', () => {
      if (this.onRestart) {
        this.onRestart();
      }
    });
    deathCard.append(deathTitle, deathSub, continueBtn, this.restartBtnEl);
    this.deathOverlayEl.appendChild(deathCard);

    this.root.append(
      this.vignetteEl,
      this.badgeEl,
      this.objectivesEl,
      this.debugEl,
      this.statusClusterEl,
      this.interactEl,
      this.oxygenEl,
      this.toastEl,
      this.promptEl,
      this.deathOverlayEl,
    );
  }

  setRestartHandler(handler: () => void): void {
    this.onRestart = handler;
  }

  setSourceInfo(source: AssetSourceInfo, levelDisplayName: string): void {
    this.sourceMode = source.mode;
    this.bundleRevision = source.exportVersion;
    this.badgeEl.dataset.mode = source.mode === 'REAL EXPORT' ? 'real' : 'mock';
    this.badgeSourceEl.textContent =
      source.mode === 'REAL EXPORT' ? GAME_VERSION : `MOCK · ${GAME_VERSION}`;
    this.badgeLevelEl.textContent = levelDisplayName;
  }

  setInventory(snapshot: InventorySnapshot): void {
    this.lastWeaponLabel = snapshot.equippedWeaponLabel;
    this.weaponNameEl.textContent = snapshot.equippedWeaponLabel;
    this.redPotionCountEl.textContent = String(snapshot.redPotions);
    this.bluePotionCountEl.textContent = String(snapshot.bluePotions);

    if (snapshot.armorValue !== this.lastArmor) {
      this.lastArmor = snapshot.armorValue;
      const showArmor = snapshot.armorValue > 0;
      this.armorPillEl.classList.toggle('hidden', !showArmor);
      this.armorPillEl.textContent = `ARM ${snapshot.armorValue}`;
    }

    this.keysRowEl.replaceChildren();
    if (snapshot.keys.length > 0) {
      this.keysRowEl.classList.remove('hidden');
      for (let i = 0; i < snapshot.keys.length; i += 1) {
        const pill = document.createElement('span');
        pill.className = 'hud-key-pill';
        pill.textContent = `KEY: ${snapshot.keys[i].label}`;
        this.keysRowEl.appendChild(pill);
      }
    } else {
      this.keysRowEl.classList.add('hidden');
    }
  }

  setObjectives(objectives: readonly ObjectiveItem[]): void {
    this.objectivesListEl.replaceChildren();
    if (objectives.length === 0) {
      this.objectivesEl.classList.add('hidden');
      return;
    }
    this.objectivesEl.classList.toggle('hidden', !this.objectivesVisible);

    for (let i = 0; i < objectives.length; i += 1) {
      const obj = objectives[i];
      const li = document.createElement('li');
      li.className = obj.completed ? 'hud-objective done' : 'hud-objective';

      const mark = document.createElement('span');
      mark.className = 'hud-objective-mark';
      mark.textContent = obj.completed ? '✓' : '○';

      const text = document.createElement('span');
      text.className = 'hud-objective-text';
      text.textContent =
        obj.target !== undefined
          ? `${obj.label} (${obj.current ?? 0}/${obj.target})`
          : obj.label;

      li.append(mark, text);
      this.objectivesListEl.appendChild(li);
    }
  }

  toggleObjectives(): boolean {
    this.objectivesVisible = !this.objectivesVisible;
    this.objectivesEl.classList.toggle(
      'hidden',
      !this.objectivesVisible || this.objectivesListEl.childElementCount === 0,
    );
    return this.objectivesVisible;
  }

  setMuted(muted: boolean): void {
    if (muted === this.lastMuted) {
      return;
    }
    this.lastMuted = muted;
    this.muteTagEl.classList.toggle('hidden', !muted);
  }

  flashDamage(blocked: boolean): void {
    this.vignetteKind = blocked ? 'block' : 'damage';
    this.vignetteDuration = blocked ? 0.2 : 0.3;
    this.vignetteTimer = this.vignetteDuration;
    this.vignetteEl.dataset.kind = this.vignetteKind;
    this.vignetteEl.style.opacity = blocked ? '0.45' : '0.72';
  }

  private onContinue: (() => void) | null = null;

  setContinueHandler(handler: () => void): void {
    this.onContinue = handler;
  }

  setDead(dead: boolean): void {
    if (dead === this.lastDead) {
      return;
    }
    this.lastDead = dead;
    this.deathOverlayEl.classList.toggle('hidden', !dead);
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
    hp: number,
    maxHp: number,
    interactPrompt: Readonly<InteractPromptState>,
    isBlocking: boolean,
    aliveEnemies: number,
    totalEnemies: number,
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastTimer = 0;
        this.toastEl.classList.remove('visible');
      }
    }

    if (this.vignetteTimer > 0) {
      this.vignetteTimer = Math.max(0, this.vignetteTimer - dt);
      const ratio = this.vignetteTimer / this.vignetteDuration;
      const peak = this.vignetteKind === 'block' ? 0.45 : 0.72;
      this.vignetteEl.style.opacity = (ratio * peak).toFixed(3);
    }

    if (hp !== this.lastHp || maxHp !== this.lastMaxHp) {
      this.lastHp = hp;
      this.lastMaxHp = maxHp;
      const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
      this.hpFillEl.style.height = `${pct.toFixed(1)}%`;
      this.hpValueEl.textContent = String(Math.ceil(hp));
      this.hpOrbEl.classList.toggle('low', pct > 0 && pct < 25);
    }

    if (isBlocking !== this.lastBlocking) {
      this.lastBlocking = isBlocking;
      this.blockTagEl.classList.toggle('hidden', !isBlocking);
    }

    if (
      interactPrompt.visible !== this.lastInteractVisible ||
      interactPrompt.key !== this.lastInteractKey ||
      interactPrompt.text !== this.lastInteractText
    ) {
      this.lastInteractVisible = interactPrompt.visible;
      this.lastInteractKey = interactPrompt.key;
      this.lastInteractText = interactPrompt.text;
      this.interactEl.classList.toggle('hidden', !interactPrompt.visible || this.lastDead);
      if (interactPrompt.visible) {
        this.interactKeyEl.textContent = interactPrompt.key;
        this.interactTextEl.textContent = interactPrompt.text;
      }
    }

    if (showPointerPrompt !== this.lastPromptVisible) {
      this.lastPromptVisible = showPointerPrompt;
      this.promptEl.classList.toggle('hidden', !showPointerPrompt);
    }

    const shouldShowOxygen = modeDebug.submerged && modeDebug.maxOxygen > 0;
    if (shouldShowOxygen !== this.lastOxygenVisible) {
      this.lastOxygenVisible = shouldShowOxygen;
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

    const cullNote = renderStats.culledMeshes ? ` (culled ${renderStats.culledMeshes})` : '';

    this.debugEl.textContent = [
      `Version   : ${GAME_VERSION}`,
      `Assets    : ${this.sourceMode === 'REAL EXPORT' ? 'export' : 'mock'} bundle r${this.bundleRevision}`,
      `FPS       : ${fps.toFixed(1)} (${frameTimeMs.toFixed(2)} ms)`,
      `Draws     : ${renderStats.drawCalls}${cullNote}`,
      `Triangles : ${renderStats.triangles.toLocaleString()}`,
      `Quality   : ${quality.toUpperCase()} (DPR ${renderStats.dpr.toFixed(2)})`,
      `Mode      : ${modeDebug.modeId}`,
      `State     : ${stateLabel}`,
      `Grounded  : ${modeDebug.grounded ? 'yes' : 'no'} | Water: ${modeDebug.inWater ? 'yes' : 'no'}`,
      `HP        : ${Math.ceil(hp)} / ${Math.ceil(maxHp)}${this.lastArmor > 0 ? ` (ARM ${this.lastArmor})` : ''}`,
      `Weapon    : ${this.lastWeaponLabel}${isBlocking ? ' [BLOCK]' : ''}`,
      `Enemies   : ${aliveEnemies} / ${totalEnemies} alive`,
      `Audio     : ${this.lastMuted ? 'MUTED' : 'ON'}`,
      `Pos XYZ   : ${modeDebug.x.toFixed(2)}, ${modeDebug.y.toFixed(2)}, ${modeDebug.z.toFixed(2)}`,
      `Speed     : ${modeDebug.speed.toFixed(2)} m/s`,
    ].join('\n');
  }

  dispose(): void {
    this.onRestart = null;
    this.root.replaceChildren();
  }
}
