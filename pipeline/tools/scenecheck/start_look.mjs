// The way a player gets into the game: first card, logos, menu, New Game, difficulty, first scenes skipped with Esc. Is the health globe there after it?
//   node pipeline/tools/scenecheck/start_look.mjs --url <address> | --site <release folder>  --browser <msedge or chrome> --profile <folder> --out <folder> [--port n] [--size 1920x1080]
// Prints each change of what hides or shows the globe; pictures in --out. Exit code 1: no globe while she can be moved.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  if (at < 0) throw new Error(`--${name} is missing`);
  return process.argv[at + 1];
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const port = Number(process.argv.includes('--port') ? arg('port') : 9333);
const page = process.argv.includes('--url') ? arg('url') : pathToFileURL(resolve(arg('site'), 'index.html')).href;
const browser = spawn(arg('browser'), ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--disable-sync', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-swiftshader',
  `--user-data-dir=${resolve(arg('profile'))}`, `--remote-debugging-port=${port}`, `--window-size=${process.argv.includes('--size') ? arg('size').replace('x', ',') : '960,540'}`, 'about:blank'], { stdio: 'ignore' });
let failed = 0;
try {
  let target = null;
  for (let i = 0; i < 60 && !target; i += 1) {
    await wait(250);
    target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });
  let id = 0;
  const open = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((done) => { id += 1; open.set(id, done); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  const click = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: page });
  const until = async (expression, seconds) => {
    for (let i = 0; i < seconds * 4; i += 1) { if (await run(expression)) return true; await wait(250); }
    return false;
  };
  const report = (name, ok, info) => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(info)}`); };

  const NEW_GAME = `[...document.querySelectorAll('button')].find((b) => /new game/i.test(b.textContent + (b.ariaLabel ?? '')))`;
  const SCENE = `/Skip/.test((document.body?.innerText ?? ""))`;
  const LOADING = `/Loading|Initializing|Preparing|Spawning/.test((document.body?.innerText ?? ""))`;
  const heard = (m) => m.rms > 0.002;
  // Since 25 Dec 2026 logos and the title scene come first: Esc goes past them, as for a player.
  // Since b16 a card asks for the first click or key, so that the intros may sound.
  const asked = await until(`/Click or press any key/i.test((document.body?.innerText ?? ""))`, 20);
  report('the first card asks for a click', asked, asked);
  await click(480, 270);
  await wait(3000);
  let there = false;
  for (let i = 0; i < 45 && !there; i += 1) {
    there = await until(`!!${NEW_GAME}`, 1);
    if (!there) for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }
  const press = async (key, code, n) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: n }); };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); mkdirSync(arg('out'), { recursive: true }); writeFileSync(resolve(arg('out'), `${name}.jpg`), Buffer.from(r.data, 'base64')); };
  const middle = (e) => run(`(() => { const r = ${e}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  // Drawn for the player: not hidden by itself or anything round it, inside the window, with pictures in it, and nothing else lying over it.
  const GLOBE = `(() => { const o = document.querySelector('.hud-health-orb'); if (!o) return 'none in the page'; const why = []; for (let n = o; n; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) why.push((n.id || n.className || n.tagName) + ' ' + c.display + ' ' + c.visibility + ' ' + c.opacity); }
    const r = o.getBoundingClientRect(); if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight || r.width < 20) why.push('outside ' + [r.x, r.y, r.width, r.height].map(Math.round));
    const z = []; if (!why.length) for (const n of document.querySelectorAll('body *')) { const c = getComputedStyle(n), q = n.getBoundingClientRect(); if (n.contains(o) || o.contains(n) || c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.5 || c.position === 'static' || q.width < innerWidth * 0.9 || q.height < innerHeight * 0.9) continue; if (/rgba\\(.*, 0\\)|transparent/.test(c.backgroundColor) && c.backgroundImage === 'none') continue; if (+c.zIndex > +getComputedStyle(document.querySelector('#hud-root')).zIndex) z.push('under ' + (n.id || n.className)); }
    return [...why, ...z].join('; ') || 'SHOWN'; })()`;
  if (!there) throw new Error('no menu');
  await shot('menu'); await click(...await middle(NEW_GAME));
  const NORMAL = `[...document.querySelectorAll('.menu-difficulty button')].find((b) => /^\\s*normal/i.test(b.textContent))`;
  await until(`!!${NORMAL}`, 5); await click(...await middle(NORMAL));
  let last = '', free = 0, t0 = Date.now(), state = null;
  while (Date.now() - t0 < 100000 && free < 12) {
    state = await run(`({ globe: ${GLOBE}, body: document.body.className, scene: document.body.classList.contains('in-scene') || ${SCENE}, loading: ${LOADING} })`);
    const line = JSON.stringify(state); if (line !== last) { console.log(((Date.now() - t0) / 1000).toFixed(1), line); last = line; }
    if (state.scene) { free = 0; await press('Escape', 'Escape', 27); await wait(700); } else if (!state.loading) free += 1;
    await wait(400);
  }
  await shot('game'); console.log('scenes over after', ((Date.now() - t0) / 1000).toFixed(1), 's'); await press('w', 'KeyW', 87); await wait(500); await shot('game2');
  report('the globe after New Game', state.globe === 'SHOWN', state);
  report('no errors on the page', errors.length === 0, errors.slice(0, 5));
  await send('Browser.close');
} finally {
  browser.kill();
}
process.exitCode = failed ? 1 : 0;
