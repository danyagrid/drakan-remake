// Build one HTML file that contains the engine and the exported game data.
// node standalone.mjs <export.zip> <out.html>   (run "npm run build" first)
import fs from 'node:fs';
import path from 'node:path';

const [zip, out] = process.argv.slice(2);
if (!zip || !out) {
  throw new Error('usage: node standalone.mjs <export.zip> <out.html>');
}
// Only ever replace an earlier page of this build: never a folder or a file of another kind.
if (!out.toLowerCase().endsWith('.html')) {
  throw new Error('the output must be an .html file');
}
if (fs.existsSync(out) && !fs.statSync(out).isFile()) {
  throw new Error(`${out} exists and is not a file`);
}
const dist = path.resolve('dist');
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const read = (ref) => fs.readFileSync(path.join(dist, ref), 'utf8');

let js = '';
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, ref) => `<style>${read(ref)}</style>`);
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, ref) => {
  js += read(ref).replace(/\/\/# sourceMappingURL=.*$/m, '').replace(/<\/script/gi, '<\\/script');
  return '';
});
if (!js || /(src|href)="\.\//.test(html)) {
  throw new Error('the built page still references external files');
}
const data = `<script type="application/octet-stream" id="embedded-bundle">${fs.readFileSync(zip).toString('base64')}</script>`;
html = html.replace('</body>', () => `${data}\n<script type="module">${js}</script>\n</body>`);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${out}: ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`);
