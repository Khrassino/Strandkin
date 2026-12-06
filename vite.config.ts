import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves /data/*.json from root data/ directory in dev and copies data/
      // into dist/data/ during production builds so runtime JSON loading works everywhere.
      {
        name: 'serve-and-copy-root-data',
        configureServer(server) {
          const dataRoot = path.resolve(import.meta.dirname, 'data');
          server.middlewares.use('/data', (req, res, next) => {
            const urlPath = (req.url || '/').split('?')[0];
            // path.normalize turns "/traits.json" into "\\traits.json" on
            // Windows, which then resolves outside data/. Normalize in POSIX
            // space so the dev server works on every platform.
            const safeRelative = path.posix
              .normalize(urlPath.replace(/\\/g, '/'))
              .replace(/^(\.\.(\/|\\|$))+/, '')
              .replace(/^\/+/, '');
            const isJson = safeRelative.endsWith('.json');
            const isRaw = safeRelative.endsWith('.raw');
            if (!safeRelative || (!isJson && !isRaw)) {
              next();
              return;
            }
            const filePath = path.resolve(dataRoot, safeRelative);
            if (!filePath.startsWith(dataRoot + path.sep) || !fs.existsSync(filePath)) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: `Missing data file: data/${safeRelative}` }));
              return;
            }
            res.statusCode = 200;
            res.setHeader(
              'Content-Type',
              isRaw ? 'application/octet-stream' : 'application/json; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'no-store');
            fs.createReadStream(filePath).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const srcData = path.resolve(import.meta.dirname, 'data');
          const distData = path.resolve(distDir, 'data');
          if (fs.existsSync(distDir) && fs.existsSync(srcData)) {
            fs.cpSync(srcData, distData, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
