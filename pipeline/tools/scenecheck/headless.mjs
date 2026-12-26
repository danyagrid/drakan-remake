// Runs one check in a hidden browser of its own, which the desktop app cannot pause and no engine window covers. Node 22, no packages.
//   node pipeline/tools/scenecheck/headless.mjs --browser <msedge or chrome> --profile <new folder in pipeline/tmp> --port 9401
//        --url "http://localhost:5191/?level=ruined_village&cheats&bgtick&quality=potato" --load goto,soak --run "__soak(['mines'])" --out <file.json> [--draw 30] [--limit 600] [--memory 3000]
// --run is awaited; its value goes to --out with the page's errors. Stops by itself at --limit seconds or when the page's own memory passes --memory MB,
// and says so. A page that does not answer for 5 s is stopped from outside: "stalls" holds second and call stack, also for an endless loop. Two at a time at most (each needs about 1 to 2 GB here). Serve the bundle and copy the scripts first (README.md).
import { execFile, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const arg = (name, other) => { const at = process.argv.indexOf(`--${name}`); if (at < 0 && other === undefined) throw new Error(`--${name} is missing`); return at < 0 ? other : process.argv[at + 1]; };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const port = Number(arg('port')), limit = Number(arg('limit', '600')), most = Number(arg('memory', '3000')), t0 = Date.now(), errors = [];
const browser = spawn(arg('browser'), ['--headless=new', '--disk-cache-size=1', '--media-cache-size=1', /* else every profile keeps 100 MB and more of the bundle */ '--mute-audio', ...(arg('sound', '') === 'real' ? [] : ['--autoplay-policy=no-user-gesture-required']), /* the sound clock runs as after a player's first click; --sound real: silent until a real click, as in a player's browser */ '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-background-networking', '--disable-component-update',
  '--enable-unsafe-swiftshader', '--enable-precise-memory-info', `--user-data-dir=${resolve(arg('profile'))}`, `--remote-debugging-port=${port}`, `--window-size=${arg('size', '640,360')}`, 'about:blank'], { stdio: 'ignore' });
// Which process of this browser works while the page hangs (Windows only): kind, processor seconds used during 3 s, MB. A busy gpu-process = drawing or shaders hold the page up.
const PS = `$d='${resolve(arg('profile')).replace(/'/g, "''")}'; $q={ Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe'" | ? { $_.CommandLine -like "*$d*" } }; $a=@{}; & $q | % { $a[$_.ProcessId]=$_.KernelModeTime+$_.UserModeTime }; Start-Sleep 3; & $q | % { $k= if ($_.CommandLine -match '--type=([a-z-]+)') { $Matches[1] } else { 'browser' }; '{0} {1:n1} s {2:n0} MB' -f $k, (($_.KernelModeTime+$_.UserModeTime-$a[$_.ProcessId])/1e7), ($_.WorkingSetSize/1MB) }`;
const busy = () => process.platform !== 'win32' ? Promise.resolve(null) : new Promise((done) => execFile('powershell', ['-NoProfile', '-Command', PS], { timeout: 20000 }, (x, text) => done(x ? 'not known' : text.trim().split(/\r?\n/))));
let paused = null; const stalls = [], beats = []; const said = [], failed = [], asked = new Map(); /* warnings of the page; files that failed; files still on their way */
const BEAT = `JSON.stringify([Math.round(performance.memory.usedJSHeapSize / 1e6), window.__engine?.activeLevelId, window.__engine?.levelPlaced, window.__engine?.cutscenePlayer?.isPlaying(), window.__engine?.sceneDepth, window.__soakOut?.at(-1)?.steps])`;
const held = []; let result = { stopped: 'the browser did not start' }, send = null;
try {
  let target = null;
  for (let i = 0; i < 80 && !target; i += 1) { await wait(250); target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null); }
  if (!target) throw new Error('no page');
  const socket = new WebSocket(target.webSocketDebuggerUrl), open = new Map(); let id = 0;
  await new Promise((done) => { socket.onopen = done; });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); }
    if (m.method === 'Debugger.paused') paused?.(m.params.callFrames.slice(0, 14).map((f) => `${f.functionName || '(nameless)'} ${f.url.split('/').pop().split('?')[0]}:${f.location.lineNumber + 1}`));
    if (m.method === 'Runtime.consoleAPICalled' && /warning|error/.test(m.params.type)) said.push(`${Math.round((Date.now() - t0) / 100) / 10} ${m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 240)}`);
    if (m.method === 'Network.requestWillBeSent') asked.set(m.params.requestId, m.params.request.url);
    if (m.method === 'Network.loadingFinished') asked.delete(m.params.requestId);
    if (m.method === 'Network.loadingFailed') { failed.push(`${m.params.errorText} ${asked.get(m.params.requestId) ?? ''}`.slice(0, 200)); asked.delete(m.params.requestId); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  send = (method, params = {}) => new Promise((done) => { id += 1; open.set(id, done); socket.send(JSON.stringify({ id, method, params })); });
  const run = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then((r) => { if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result?.value; });
  await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable'); // Without a graphics card the processor draws: only every Nth picture then. The game itself (scenes, animation, camera) goes on as always.
  const draw = Number(arg('draw', '1'));
  if (draw > 1) await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const t = setInterval(() => { const m = window.__engine?.rendererManager; if (!m) return; clearInterval(t); const real = m.render; let n = 0; m.render = function () { if (n++ % ${draw} === 0) real.call(this); }; }, 20); })();` });
  // --break <part of an address>: the first request (or the first N, "part*N") for such a file fails, as on a bad line. The game must get over it.
  if (arg('break', '')) { const [part, n] = arg('break', '').split('*'); await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let left = ${Number(n ?? 1)}; const real = window.fetch; window.__broken = []; window.fetch = function (u, o) { const a = String(u?.url ?? u); if (left > 0 && a.includes('${part}') && (o?.method ?? 'GET') !== 'HEAD') { left--; window.__broken.push(a); return Promise.reject(new TypeError('Failed to fetch')); } return real.apply(this, arguments); }; })();` }); }
  // --early <file>: a script that runs before the page's own (to watch what the page does from its first moment).
  if (arg('early', '')) await send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(arg('early'), 'utf8') });
  await send('Page.navigate', { url: arg('url') }); await wait(1000);
  // Where is a busy page? Stops it from outside, also inside an endless loop, reads the call stack, lets it go on.
  const where = async () => { const got = new Promise((done) => { paused = done; }); void send('Debugger.enable'); void send('Debugger.pause'); const at = await Promise.race([got, wait(4000).then(() => 'no answer in 4 s (no script, or one stuck in a single long browser call)')]); paused = null; void send('Debugger.resume'); void send('Debugger.disable'); return at; };
  // --press 4,20: a real mouse click in the middle of the page so many seconds after it was opened (a page script cannot make one the browser believes).
  for (const at of arg('press', '').split(',').filter(Boolean)) setTimeout(() => { for (const type of ['mousePressed', 'mouseReleased']) void send('Input.dispatchMouseEvent', { type, x: 320, y: 180, button: 'left', clickCount: 1 }); }, Number(at) * 1000);
  const names = arg('load', '').split(',').filter(Boolean).map((n) => `'${n}'`).join(',');
  const job = run(arg('plain', '') ? `(async () => JSON.stringify(await (${arg('run')}) ?? null))()` : /* --plain 1: no check scripts, for a release opened from file:// */ `(async () => { (0, eval)(await (await fetch('/export/zz_boot.js')).text()); await __boot(${names}); return JSON.stringify(await (${arg('run')}) ?? null); })()`)
    .then((v) => ({ value: v === undefined ? null : JSON.parse(v) }), (x) => ({ stopped: String(x.stack ?? x).slice(0, 600) }));
  const watch = (async () => { // answers at all? how much memory?
    for (;;) {
      await wait(3000); const t = Date.now(), asked = run(BEAT).then((v) => { const [m, ...rest] = JSON.parse(v); beats.push([Math.round((Date.now() - t0) / 1000), m, ...rest]); return m; }).catch(() => -1); let mb = null;
      for (let k = 0; k < 12 && mb === null; k += 1) { mb = await Promise.race([asked, wait(5000).then(() => null)]); if (mb === null) { if (k % 3 === 0) void busy().then((b) => held.push([Math.round((Date.now() - t0) / 1000), b])); stalls.push([Math.round((Date.now() - t0) / 1000), await where()]); } }
      if (mb !== null && Date.now() - t > 5000) stalls.push(`answered after ${Date.now() - t} ms`);
      if (mb === null) return { stopped: 'the page does not answer for 60 s' }; if (mb > most) return { stopped: `memory ${mb} MB` };
      if (Date.now() - t0 > limit * 1000) return { stopped: `time limit ${limit} s`, partly: await Promise.race([run('JSON.stringify({ soak: window.__soakOut, routes: window.__ra, floor: window.__of, reg: window.__reg, now: window.__regNow })'), wait(5000)]) };
    }
  })();
  result = await Promise.race([job, watch]); result.heapMB = await Promise.race([run('Math.round(performance.memory.usedJSHeapSize / 1e6)').catch(() => null), wait(3000)]);
} catch (x) { result = { stopped: String(x.stack ?? x).slice(0, 600) }; }
if (stalls.length) { result.stalls = stalls; result.busy = held; } if (result.stopped) Object.assign(result, { beats, said: said.slice(-40), failed: failed.slice(-20), waiting: [...asked.values()].slice(0, 20) }); /* second, MB, level, placed, scene on, depth, steps */ result.seconds = Math.round((Date.now() - t0) / 1000); result.errors = [...new Set(errors)].slice(0, 10).map((x) => x.slice(0, 400));
writeFileSync(arg('out'), JSON.stringify(result, null, 1));
if (send) await Promise.race([send('Browser.close'), wait(3000)]); // only the browser started here
browser.kill();
console.log(JSON.stringify(result).slice(0, 1500)); process.exit(result.stopped ? 1 : 0);
