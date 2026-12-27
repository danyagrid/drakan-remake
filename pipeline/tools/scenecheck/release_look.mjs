// Pictures of a finished release as the player sees it (globe, weapon in hand) at several window sizes.  [--level x] [--out folder]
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
const page = process.argv.includes('--url') ? arg('url') : pathToFileURL(resolve(arg('site'), 'index.html')).href;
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
  const { writeFileSync, mkdirSync } = await import('node:fs'); const out = arg('out'); mkdirSync(out, { recursive: true });
  const level = process.argv.includes('--level') ? arg('level') : 'wartok_canyons', extra = process.argv.includes('--run') ? arg('run') : '';
  await send('Page.navigate', { url: `${page}?level=${level}&cheats` }); await wait(1500); await until(`!${LOADING}`, 40); await click(480, 270); await wait(2500);
  if (extra) console.log(JSON.stringify(await run(extra)));
  if (process.argv.includes('--touch')) { // as on a phone, lying and standing
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await send('Page.reload'); await wait(2500); await click(240, 200); await wait(1500); await until(`!${LOADING}`, 40);
    for (const [w, h] of [[844, 390], [390, 844], [1180, 820]]) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await wait(1800); const p = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); writeFileSync(`${out}/touch_${w}x${h}.jpg`, Buffer.from(p.data, 'base64')); console.log(w, h, await run(`document.documentElement.className + ' | ' + document.body.className`)); }
  } else if (process.argv.includes('--steps')) { // [[name, script], ...]: a picture of the top left corner after each
    const { readFileSync } = await import('node:fs');
    for (const [name, js] of JSON.parse(readFileSync(arg('steps'), 'utf8'))) {
      if (js.startsWith('KEY:')) { const [, code, ms] = js.split(':'); for (const type of ['keyDown', 'keyUp']) { await send('Input.dispatchKeyEvent', { type, key: code.replace(/^Key/, ''), code, windowsVirtualKeyCode: { Escape: 27, Tab: 9 }[code] ?? code.charCodeAt(code.length - 1) }); await wait(80); } await wait(Number(ms ?? 1200)); }
      const told = js.startsWith('KEY:') ? null : await run(`(async () => { const e = window.__engine, sl = (ms) => new Promise((r) => setTimeout(r, ms)); ${js} })()`).catch((x) => `ERROR ${x.message.slice(0, 160)}`);
      const p = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: 300, height: 240, scale: 1 } }); writeFileSync(`${out}/${name}.jpg`, Buffer.from(p.data, 'base64'));
      console.log(name, JSON.stringify(told ?? null), JSON.stringify(await run(`(() => { const q = document.querySelector('.hud-health-orb'), r = q?.getBoundingClientRect(); return q ? [q.isConnected, Math.round(r.width), getComputedStyle(q).opacity, document.querySelector('.hud-health-orb-value')?.textContent, document.querySelector('.hud-health-orb-fill')?.style.height] : null; })()`)));
    }
  } else for (const [w, h, scale] of [[1024, 768, 1], [1920, 1080, 1], [2560, 1080, 1], [1280, 600, 1.5]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false }); await wait(2500);
    const box = await run(`(() => { const q = document.querySelector('.hud-health-orb'), r = q.getBoundingClientRect(), c = getComputedStyle(q), top = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).slice(0, 3).map((k) => k.className || k.tagName); return { body: document.body.className, box: [r.x, r.y, r.width, r.height].map(Math.round), display: c.display, opacity: c.opacity, claw: getComputedStyle(q, '::after').backgroundImage.slice(0, 30), top }; })()`);
    console.log(w, h, JSON.stringify(box));
    const p = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); writeFileSync(`${out}/${w}x${h}.jpg`, Buffer.from(p.data, 'base64'));
  }
  report('no errors on the page', errors.length === 0, errors.slice(0, 5));
} finally {
  browser.kill();
}
process.exitCode = failed ? 1 : 0;
