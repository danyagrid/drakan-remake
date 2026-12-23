import './style.css';
import './touch.css';
import { installEmbeddedBundle } from './assets/EmbeddedBundle';
import { Engine } from './core/Engine';
import { enterFullscreenLandscape, isTouchDevice } from './ui/TouchControls';

function renderBootError(message: string): void {
  document.querySelector('.start-screen')?.remove();
  const container = document.createElement('div');
  container.className = 'boot-error';
  const card = document.createElement('div');
  card.className = 'boot-error-card';
  card.textContent = `Engine boot failed: ${message}`;
  container.appendChild(card);
  document.body.appendChild(container);
}

/** Browsers only allow fullscreen and sound after a tap, so phones get a start screen. */
async function waitForStart(): Promise<HTMLElement> {
  const screenEl = document.createElement('button');
  screenEl.type = 'button';
  screenEl.className = 'start-screen';
  const title = document.createElement('strong');
  title.textContent = 'Drakan Remake';
  const hint = document.createElement('span');
  hint.textContent = 'Tap to play';
  screenEl.append(title, hint);
  document.body.appendChild(screenEl);
  await new Promise<void>((resolve) => {
    screenEl.addEventListener('click', () => resolve(), { once: true });
  });
  hint.textContent = 'Loading…';
  // Not awaited: some browsers never answer the request, and the game must load anyway.
  void enterFullscreenLandscape();
  return screenEl;
}

/** `?bundle=<name>`: play public/bundles/<name>/ alone, with saved games of its own. */
function wantedBundle(): string | undefined {
  const name = new URLSearchParams(window.location.search).get('bundle');
  return name && /^[a-z0-9_]+$/.test(name) ? name : undefined;
}

async function start(canvas: HTMLCanvasElement, hudRoot: HTMLElement, cutsceneRoot: HTMLElement): Promise<void> {
  const touch = isTouchDevice();
  const startScreen = touch ? await waitForStart() : null;
  // Let the "Loading" text paint before the heavy work starts.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const engine = new Engine({ canvas, hudRoot, cutsceneRoot }, { touch, assetBase: installEmbeddedBundle(), bundle: wantedBundle() });
  if (!touch) {
    window.addEventListener('touchstart', () => engine.enableTouch(), { once: true, passive: true });
  }
  window.addEventListener('beforeunload', () => engine.dispose(), { once: true });
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__engine = engine;
  await engine.boot();
  startScreen?.remove();
  const check = new URLSearchParams(window.location.search).get('check');
  if (import.meta.env.DEV && check) {
    const { startLevelCheck } = await import('./dev/LevelCheck');
    void startLevelCheck(engine, check.split(','));
  }
}

const canvas = document.getElementById('viewport') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');
const cutsceneRoot = document.getElementById('cutscene-root');

if (!canvas || !hudRoot || !cutsceneRoot) {
  renderBootError('Missing required DOM mount elements (#viewport, #hud-root, #cutscene-root).');
} else {
  start(canvas, hudRoot, cutsceneRoot).catch((err) => {
    console.error('[Engine] Boot failed:', err);
    renderBootError(err instanceof Error ? err.message : String(err));
  });
}
