// Does a finished release make music when opened as a file (double-click), as the player does it?
//   node pipeline/tools/scenecheck/release_sound.mjs --site <release folder> --browser <msedge or chrome> --profile <new folder>
// Starts its own hidden, muted browser with an empty profile, opens index.html from file://, clicks like a player and
// measures the music where it leaves the game (menu, opening scenes, a level that starts with a song), apart from the
// sound effects: the music is the only output fed by a room effect (ConvolverNode). Needs Node 22 (built-in WebSocket).
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  if (at < 0) throw new Error(`--${name} is missing`);
  return process.argv[at + 1];
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const port = Number(process.argv.includes('--port') ? arg('port') : 9333);
const page = pathToFileURL(resolve(arg('site'), 'index.html')).href;
const browser = spawn(arg('browser'), ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--disable-sync', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-swiftshader',
  `--user-data-dir=${resolve(arg('profile'))}`, `--remote-debugging-port=${port}`, '--window-size=960,540', 'about:blank'], { stdio: 'ignore' });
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
  // An extra listener on the music's own output.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const connect = AudioNode.prototype.connect; const wet = new WeakSet(); let music = null;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (this instanceof ConvolverNode) wet.add(to);
      else if (wet.has(this) && !music) { music = to.context.createAnalyser(); music.fftSize = 16384; connect.call(to, music); }
      return connect.call(this, to, ...rest);
    };
    window.__level = async (seconds) => {
      const buf = new Float32Array(16384); let sum = 0, n = 0;
      for (let k = 0; k < seconds * 4; k += 1) {
        await new Promise((r) => setTimeout(r, 250));
        if (music) { music.getFloatTimeDomainData(buf); for (const v of buf) sum += v * v; }
        n += buf.length;
      }
      return { rms: +Math.sqrt(sum / n).toFixed(5), context: music ? music.context.state : 'no music output' };
    };
  })();` });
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
  report('menu opens from file://', there, await run('location.protocol'));
  await click(30, 300);
  await wait(2500);
  const menu = await run('__level(3)');
  report('music in the menu', heard(menu), menu);
  const at = await run(`(() => { const r = ${NEW_GAME}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await click(...at);
  // Since b16 the difficulty is asked first.
  const NORMAL = `[...document.querySelectorAll('.menu-difficulty button')].find((b) => /^\\s*normal/i.test(b.textContent))`;
  report('the difficulty is asked', await until(`!!${NORMAL}`, 5), await run(`[...document.querySelectorAll('.menu-difficulty button')].map((b) => b.textContent.trim().slice(0, 20))`));
  await click(...await run(`(() => { const r = ${NORMAL}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
  const playing = await until(SCENE, 40);
  const first = await run('__level(4)');
  report('music as the first scene starts', playing && heard(first), first);
  await wait(16000); // the scene changes the song at 11.5 s, fading in over 7 s
  const scene = await run('__level(3)');
  report('music later in the scene', (await run(SCENE)) && heard(scene), scene);
  await send('Page.navigate', { url: `${page}?level=wartok_canyons` });
  await wait(1500);
  const loaded = await until(`!${LOADING}`, 40);
  await click(30, 300);
  await wait(6000);
  const game = await run('__level(5)');
  report('music in the game (Wartok Canyons)', loaded && heard(game), game);
  report('no errors on the page', errors.length === 0, errors.slice(0, 5));
  await send('Browser.close');
} finally {
  browser.kill();
}
process.exitCode = failed ? 1 : 0;
