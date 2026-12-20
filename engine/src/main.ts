import './style.css';
import { Engine } from './core/Engine';

function renderBootError(message: string): void {
  const container = document.createElement('div');
  container.className = 'boot-error';
  const card = document.createElement('div');
  card.className = 'boot-error-card';
  card.textContent = `Engine boot failed: ${message}`;
  container.appendChild(card);
  document.body.appendChild(container);
}

const canvas = document.getElementById('viewport') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');
const cutsceneRoot = document.getElementById('cutscene-root');

if (!canvas || !hudRoot || !cutsceneRoot) {
  renderBootError('Missing required DOM mount elements (#viewport, #hud-root, #cutscene-root).');
} else {
  const engine = new Engine({ canvas, hudRoot, cutsceneRoot });
  window.addEventListener('beforeunload', () => engine.dispose(), { once: true });

  engine.boot().catch((err) => {
    console.error('[Engine] Boot failed:', err);
    renderBootError(err instanceof Error ? err.message : String(err));
  });
}
