export type RespawnOverlayPhase = 'hidden' | 'fallen' | 'rising';

export interface RespawnOverlayHandle {
  readonly element: HTMLDivElement;
  readonly phase: RespawnOverlayPhase;
  playFallen(durationMs?: number): Promise<void>;
  playRise(checkpointLabel?: string): Promise<void>;
  hide(): void;
  dispose(): void;
}

const DEFAULT_FALLEN_MS = 1800;
const RISE_DURATION_MS = 1600;

/**
 * Zero-innerHTML Dark Souls-style checkpoint death and respawn transition overlay.
 * Non-blocking (pointer-events: none) so death/menu buttons always remain interactive.
 */
export function createRespawnOverlay(parent: HTMLElement): RespawnOverlayHandle {
  const element = document.createElement('div');
  element.className = 'respawn-overlay hidden';
  element.setAttribute('aria-live', 'polite');

  const vignette = document.createElement('div');
  vignette.className = 'respawn-vignette';

  const band = document.createElement('div');
  band.className = 'respawn-band';

  const topRule = document.createElement('div');
  topRule.className = 'respawn-rule';

  const titleEl = document.createElement('h2');
  titleEl.className = 'respawn-title';
  titleEl.textContent = 'YOU DIED'; // the owner's words, 25 Dec 2026

  const subtitleEl = document.createElement('p');
  subtitleEl.className = 'respawn-subtitle hidden';

  const bottomRule = document.createElement('div');
  bottomRule.className = 'respawn-rule';

  band.append(topRule, titleEl, subtitleEl, bottomRule);
  element.append(vignette, band);
  parent.appendChild(element);

  let phase: RespawnOverlayPhase = 'hidden';
  let timerId = 0;
  let pendingResolve: (() => void) | null = null;
  let disposed = false;

  const cancelPending = (): void => {
    if (timerId !== 0) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
    if (pendingResolve) {
      const done = pendingResolve;
      pendingResolve = null;
      done();
    }
  };

  const restartPhaseAnimation = (phaseClass: 'is-fallen' | 'is-rising', durationMs: number): void => {
    element.style.setProperty('--respawn-duration', `${durationMs}ms`);
    element.classList.remove('hidden', 'is-fallen', 'is-rising');
    // Force reflow so re-triggering the same phase replays its CSS keyframes cleanly.
    void element.offsetWidth;
    element.classList.add(phaseClass);
  };

  const hide = (): void => {
    cancelPending();
    phase = 'hidden';
    element.classList.remove('is-fallen', 'is-rising');
    element.classList.add('hidden');
  };

  const playFallen = (durationMs = DEFAULT_FALLEN_MS): Promise<void> => {
    if (disposed) {
      return Promise.resolve();
    }
    cancelPending();
    const clampedMs = Math.max(250, Math.round(durationMs));
    phase = 'fallen';
    titleEl.textContent = 'YOU DIED'; // the owner's words, 25 Dec 2026
    subtitleEl.textContent = '';
    subtitleEl.classList.add('hidden');
    restartPhaseAnimation('is-fallen', clampedMs);

    return new Promise<void>((resolve) => {
      pendingResolve = resolve;
      timerId = window.setTimeout(() => {
        timerId = 0;
        const done = pendingResolve;
        pendingResolve = null;
        done?.();
      }, clampedMs);
    });
  };

  const playRise = (checkpointLabel?: string): Promise<void> => {
    if (disposed) {
      return Promise.resolve();
    }
    cancelPending();
    phase = 'rising';
    titleEl.textContent = 'RISING AT CHECKPOINT';
    const label = checkpointLabel ? checkpointLabel.trim() : '';
    if (label) {
      subtitleEl.textContent = label;
      subtitleEl.classList.remove('hidden');
    } else {
      subtitleEl.textContent = '';
      subtitleEl.classList.add('hidden');
    }
    restartPhaseAnimation('is-rising', RISE_DURATION_MS);

    return new Promise<void>((resolve) => {
      pendingResolve = resolve;
      timerId = window.setTimeout(() => {
        timerId = 0;
        phase = 'hidden';
        element.classList.remove('is-fallen', 'is-rising');
        element.classList.add('hidden');
        const done = pendingResolve;
        pendingResolve = null;
        done?.();
      }, RISE_DURATION_MS);
    });
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    hide();
    element.remove();
  };

  return {
    element,
    get phase(): RespawnOverlayPhase {
      return phase;
    },
    playFallen,
    playRise,
    hide,
    dispose,
  };
}
