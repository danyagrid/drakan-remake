/**
 * Plays one stage into the next in a real browser, with nobody at the keyboard, and reports each check.
 *
 *   node scripts/play_check.ts --bundle <name>|--dir <folder> [--stages <a>,<b>]
 *        [--part handoff|rounds|visit] [--browser <path>] [--show] [--timeout <s>]
 *
 * <name> is a folder in public/bundles/; --dir plays a bundle folder from anywhere else. Without --stages: the manifest's first two. The two
 * parts can run at the same time: handoff plays through, rounds goes to and fro looking for leaks.
 * visit is for a second stage that only plays a scene and leads back by itself. Needs Firefox, Chrome, Edge or
 * Chromium: found by itself, or given by --browser or the BROWSER_PATH variable. The browser gets a throw-away profile
 * in pipeline/tmp/, so your own is never touched. Exit code 0 = every check passed.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function findBrowser(): string | undefined {
  const given = option('browser') ?? process.env.BROWSER_PATH;
  if (given) return given;
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter((r): r is string => !!r);
  const windows = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe',
    'Mozilla Firefox/firefox.exe', 'Firefox Nightly/firefox.exe'];
  const others = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Firefox.app/Contents/MacOS/firefox',
    ...['google-chrome', 'chromium', 'chromium-browser', 'firefox'].map((n) => `/usr/bin/${n}`)];
  return [...roots.flatMap((r) => windows.map((w) => path.join(r, w))), ...others].find((p) => fs.existsSync(p));
}

const dir = option('dir') ? path.resolve(option('dir')!) : null;
const bundle = dir ? 'dir' : option('bundle') ?? 'stage_test';
const manifestFile = path.join(dir ?? path.join(ENGINE, 'public/bundles', bundle), 'manifest.json');
if (!fs.existsSync(manifestFile)) {
  console.error(`${manifestFile} is missing`);
  process.exit(2);
}
const stages = option('stages') ?? (JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as { levels: string[] }).levels.slice(0, 2).join(',');
const browser = findBrowser();
if (!browser) {
  console.error('No browser found: give one with --browser <path> or BROWSER_PATH.');
  process.exit(2);
}

const started = Date.now();
let [passed, failed] = [0, 0];
let finish: (reason: string) => void = () => undefined;
const finished = new Promise<string>((resolve) => (finish = resolve));

const server = await createServer({
  root: ENGINE,
  configFile: path.join(ENGINE, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: 5198, host: '127.0.0.1', hmr: false },
  plugins: [{
    name: 'level-check-report',
    enforce: 'pre',
    configureServer(s) {
      if (dir) {
        s.middlewares.use('/bundles/dir', (req, res) => {
          const file = path.join(dir, decodeURIComponent((req.url ?? '').split('?')[0]));
          if (!file.startsWith(dir + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
            res.statusCode = 404;
            return void res.end();
          }
          res.setHeader('content-type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream');
          if (req.method === 'HEAD') return void res.end();
          fs.createReadStream(file).pipe(res);
        });
      }
      s.middlewares.use('/__level_check', (req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          const message = JSON.parse(body) as { done?: boolean; result?: { name: string; ok: boolean; detail: string } };
          if (message.result) {
            const { name, ok, detail } = message.result;
            if (ok) passed += 1;
            else failed += 1;
            console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)} s  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
          }
          res.end();
          if (message.done) finish('');
        });
      });
    },
  }],
});
await server.listen();
const base = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5198/';
const url = `${base}?bundle=${bundle}&level=${stages.split(',')[0]}&check=${stages}&bgtick${option('part') ? `&part=${option('part')}` : ''}`;

const tmp = path.join(ENGINE, '../pipeline/tmp');
fs.mkdirSync(tmp, { recursive: true });
const profile = fs.mkdtempSync(path.join(tmp, 'play_check_'));
const headless = !args.includes('--show');
const flags = /firefox/i.test(browser)
  ? ['-no-remote', '-profile', profile, ...(headless ? ['-headless'] : []), url]
  : [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', ...(headless ? ['--headless=new', '--enable-unsafe-swiftshader'] : []), url];
if (/firefox/i.test(browser)) {
  const prefs = { 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false,
    'toolkit.telemetry.reportingpolicy.firstRun': false, 'app.update.enabled': false, 'webgl.force-enabled': true, 'media.volume_scale': '0.0' };
  fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
}
console.log(`${path.basename(browser)}  ${url}`);
const child = spawn(browser, flags, { stdio: 'ignore' });
child.on('error', (err) => finish(`the browser did not start: ${err.message}`));
const seconds = Number(option('timeout') ?? 100);
const timer = setTimeout(() => finish(`no result after ${seconds} s`), seconds * 1000);
const problem = await finished;
clearTimeout(timer);
const closed = new Promise((r) => child.once('exit', r));
child.kill();
await Promise.race([closed, new Promise((r) => setTimeout(r, 5000))]);
await server.close();
try {
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // made above by this run
} catch {
  console.warn(`The throw-away profile is still in use: ${profile}`);
}
if (problem) console.error(`FAIL  ${problem}`);
console.log(`${passed}/${passed + failed} passed`);
process.exit(problem || failed > 0 || passed === 0 ? 1 : 0);
