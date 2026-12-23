import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSET_PREFIXES = ['/overrides/', '/export/', '/export-mock/', '/bundles/'];

function strictAsset404Plugin(): Plugin {
  const publicDir = path.resolve(__dirname, 'public');

  const attachMiddleware = (
    middlewares: { use: (fn: (req: { url?: string }, res: { statusCode: number; end: () => void }, next: () => void) => void) => void },
  ): void => {
    middlewares.use((req, res, next) => {
      const rawUrl = req.url ?? '';
      const qIndex = rawUrl.indexOf('?');
      const urlPath = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;

      if (!ASSET_PREFIXES.some((prefix) => urlPath.startsWith(prefix))) {
        next();
        return;
      }

      let decoded: string;
      try {
        decoded = decodeURIComponent(urlPath);
      } catch {
        res.statusCode = 400;
        res.end();
        return;
      }

      const relPath = decoded.replace(/^\/+/, '');
      const fullPath = path.resolve(publicDir, relPath);
      if (!fullPath.startsWith(publicDir + path.sep) || !fs.existsSync(fullPath)) {
        res.statusCode = 404;
        res.end();
        return;
      }

      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) {
        res.statusCode = 404;
        res.end();
        return;
      }

      next();
    });
  };

  return {
    name: 'strict-asset-404',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [strictAsset404Plugin()],
  server: {
    port: 5173,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
