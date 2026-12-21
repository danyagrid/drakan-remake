// Local test server: the engine from engine/, with an exported bundle served at /export/.
// Started by `python pipeline/drakan.py serve` (which sets DRAKAN_EXPORT_DIR and DRAKAN_PORT).
// By hand, from the project folder:  DRAKAN_EXPORT_DIR=pipeline/dist/export_v9 npx --prefix engine vite --config pipeline/tools/serve.config.mjs
// No links and no copies: files are read straight from the bundle folder, which must lie inside the project
// (pipeline/SAFEGUARDS.md). A missing asset answers 404, as in engine/vite.config.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // the project folder
const engine = path.join(root, 'engine');
const bundle = path.resolve(root, process.env.DRAKAN_EXPORT_DIR ?? 'engine/public/export');
if (bundle !== root && !bundle.startsWith(root + path.sep)) {
  throw new Error(`refused: the bundle ${bundle} is outside the project folder (pipeline/SAFEGUARDS.md)`);
}
if (!fs.existsSync(path.join(bundle, 'manifest.json'))) {
  throw new Error(`no manifest.json in ${bundle}: export first (python pipeline/drakan.py export)`);
}

const TYPES = { '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };

const serveBundle = {
  name: 'drakan-serve-bundle',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const urlPath = (req.url ?? '').split('?')[0];
      if (!urlPath.startsWith('/export/')) {
        next();
        return;
      }
      let rel;
      try {
        rel = decodeURIComponent(urlPath.slice('/export/'.length));
      } catch {
        res.statusCode = 400;
        res.end();
        return;
      }
      const file = path.resolve(bundle, rel);
      if (!file.startsWith(bundle + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.statusCode = 404; // also the optional overrides/ probes of the engine
        res.end();
        return;
      }
      res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    });
  },
};

export default {
  root: engine,
  base: './',
  publicDir: path.join(engine, 'public'), // export-mock/ and the rest of the engine's own files
  plugins: [serveBundle],
  server: { host: '127.0.0.1', port: Number(process.env.DRAKAN_PORT ?? 5191), strictPort: true },
};
