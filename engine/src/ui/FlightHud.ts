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

  const title = document.createElement('b');
  title.textContent = 'Arokh';

  const hpTrack = document.createElement('i');
  hpTrack.className = 'hp';
  const hpBar = document.createElement('s');
  hpTrack.appendChild(hpBar);

  const fireTrack = document.createElement('i');
  fireTrack.className = 'fire';
  const energyBar = document.createElement('s');
  fireTrack.appendChild(energyBar);

  const hint = document.createElement('span');
  hint.textContent = FLIGHT_HUD_HINT;

  element.append(title, hpTrack, fireTrack, hint);
  parent.appendChild(element);

  let lastHp = -1;
  let lastEnergy = -1;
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
