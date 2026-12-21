import { FLIGHT_HUD_HINT } from './KeyLegend';

export interface FlightHudHandle {
  readonly element: HTMLDivElement;
  readonly hpBar: HTMLElement;
  readonly energyBar: HTMLElement;
  setValues(hpPct: number, energyPct: number): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

/**
 * Builds Arokh's flight HUD using safe DOM nodes only (zero innerHTML).
 * Ready for FlightMode to adopt without duplicating key-hint strings.
 */
export function createFlightHud(parent: HTMLElement): FlightHudHandle {
  const element = document.createElement('div');
  element.className = 'arokh-hud';
  element.style.display = 'none';

  const header = document.createElement('div');
  header.className = 'arokh-hud-header';
  const title = document.createElement('b');
  title.textContent = 'Arokh';
  const tag = document.createElement('em');
  tag.className = 'arokh-hud-tag';
  tag.textContent = 'MOUNTED';
  header.append(title, tag);

  const hpRow = document.createElement('div');
  hpRow.className = 'arokh-bar-row';
  const hpLabel = document.createElement('em');
  hpLabel.className = 'arokh-bar-label';
  hpLabel.textContent = 'HP';
  const hpTrack = document.createElement('i');
  hpTrack.className = 'hp';
  const hpBar = document.createElement('s');
  hpTrack.appendChild(hpBar);
  hpRow.append(hpLabel, hpTrack);

  const fireRow = document.createElement('div');
  fireRow.className = 'arokh-bar-row';
  const fireLabel = document.createElement('em');
  fireLabel.className = 'arokh-bar-label';
  fireLabel.textContent = 'FIRE';
  const fireTrack = document.createElement('i');
  fireTrack.className = 'fire';
  const energyBar = document.createElement('s');
  fireTrack.appendChild(energyBar);
  fireRow.append(fireLabel, fireTrack);

  const hint = document.createElement('span');
  hint.textContent = FLIGHT_HUD_HINT;

  element.append(header, hpRow, fireRow, hint);
  parent.appendChild(element);

  let lastHp = -1;
  let lastEnergy = -1;
  let lastLow = false;
  let lastVisible = false;

  return {
    element,
    hpBar,
    energyBar,
    setValues(hpPct: number, energyPct: number): void {
      const clampedHp = Math.max(0, Math.min(100, Math.round(hpPct * 10) / 10));
      const clampedEnergy = Math.max(0, Math.min(100, Math.round(energyPct * 10) / 10));
      if (clampedHp !== lastHp) {
        lastHp = clampedHp;
        hpBar.style.width = `${clampedHp}%`;
        const isLow = clampedHp > 0 && clampedHp < 25;
        if (isLow !== lastLow) {
          lastLow = isLow;
          hpTrack.classList.toggle('low', isLow);
        }
      }
      if (clampedEnergy !== lastEnergy) {
        lastEnergy = clampedEnergy;
        energyBar.style.width = `${clampedEnergy}%`;
      }
    },
    setVisible(visible: boolean): void {
      if (visible === lastVisible) {
        return;
      }
      lastVisible = visible;
      element.style.display = visible ? '' : 'none';
    },
    dispose(): void {
      element.remove();
    },
  };
}
