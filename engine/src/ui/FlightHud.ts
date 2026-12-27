import { onKeysChanged } from '../core/KeyBindings';
import { flightHudHint } from './KeyLegend';

export interface FlightHudHandle {
  readonly element: HTMLDivElement;
  readonly hpBar: HTMLElement;
  readonly energyBar: HTMLElement;
  setValues(hpPct: number, energyPct: number): void;
  /** Name of the power he breathes now (the game's own word: Fire, Ice, Lightning, ...). */
  setPower(name: string): void;
  setVisible(visible: boolean): void;
  /** The original's aiming mark, at a place on the screen (0 to 1 from the left and the top); null: not shown. */
  setMark(at: { x: number; y: number } | null): void;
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
  hint.textContent = flightHudHint();
  onKeysChanged(() => { hint.textContent = flightHudHint(); });

  element.append(header, hpRow, fireRow, hint);
  parent.appendChild(element);

  const mark = document.createElement('canvas'); // painted by RetroHud
  mark.className = 'arokh-mark';
  mark.style.display = 'none';
  parent.appendChild(mark);

  let lastHp = -1;
  let lastEnergy = -1;
  let lastLow = false;
  let lastVisible = false;
  let marked = false;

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
    setPower(name: string): void {
      const text = name.toUpperCase();
      if (fireLabel.textContent !== text) fireLabel.textContent = text;
    },
    setVisible(visible: boolean): void {
      if (visible === lastVisible) {
        return;
      }
      lastVisible = visible;
      element.style.display = visible ? '' : 'none';
      if (!visible) this.setMark(null);
    },
    setMark(at): void {
      if (marked !== !!at) {
        marked = !!at;
        mark.style.display = at ? '' : 'none';
      }
      if (at) mark.style.transform = `translate(${(at.x * 100).toFixed(2)}vw, ${(at.y * 100).toFixed(2)}vh) translate(-50%, -50%)`;
    },
    dispose(): void {
      element.remove();
      mark.remove();
    },
  };
}
