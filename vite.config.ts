import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function collectDataFiles(
  dataRoot: string,
  ext: '.json' | '.raw',
  subDir = ''
): Array<{relPath: string; fullPath: string}> {
  const currentDir = subDir ? path.join(dataRoot, subDir) : dataRoot;
  if (!fs.existsSync(currentDir)) {
    return [];
  }
  const entries = fs.readdirSync(currentDir, {withFileTypes: true});
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const results: Array<{relPath: string; fullPath: string}> = [];
  for (const entry of entries) {
    if (entry.name.startsWith('_')) {
      continue;
    }
    const relPosix = subDir ? `${subDir}/${entry.name}` : entry.name;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDataFiles(dataRoot, ext, relPosix));
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      results.push({relPath: `data/${relPosix}`, fullPath});
    }
  }
  return results;
}

function buildJsonBundlePayload(dataRoot: string): string {
  const files: Record<string, string> = {};
  for (const entry of collectDataFiles(dataRoot, '.json')) {
    files[entry.relPath] = fs.readFileSync(entry.fullPath, 'utf-8');
  }
  return JSON.stringify({files});
}

function buildRawBundleBuffer(dataRoot: string): Buffer {
  const rawFiles = collectDataFiles(dataRoot, '.raw').map((entry) => ({
    path: entry.relPath,
    buffer: fs.readFileSync(entry.fullPath),
  }));
  const manifest = rawFiles.map((entry) => ({
    path: entry.path,
    byteLength: entry.buffer.byteLength,
  }));
  const headerBuf = Buffer.from(JSON.stringify(manifest), 'utf-8');
  const sizeBuf = Buffer.allocUnsafe(4);
  sizeBuf.writeUInt32LE(headerBuf.byteLength, 0);
  return Buffer.concat([sizeBuf, headerBuf, ...rawFiles.map((entry) => entry.buffer)]);
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves /data/*.json, /data/*.raw, and single-request startup bundles
      // (/data/_bundle.json and /data/_raw_bundle.bin) from root data/ in dev,
      // and copies data/ + bundles into dist/data/ during production builds.
      {
        name: 'serve-and-copy-root-data',
        configureServer(server) {
          const dataRoot = path.resolve(import.meta.dirname, 'data');
          server.middlewares.use('/data', (req, res, next) => {
            const urlPath = (req.url || '/').split('?')[0];
            if (urlPath === '/_bundle.json') {
              try {
                const payload = buildJsonBundlePayload(dataRoot);
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end(payload);
              } catch (err) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(
                  JSON.stringify({
                    error: err instanceof Error ? err.message : 'Failed to build data bundle.',
                  })
                );
              }
              return;
            }
            if (urlPath === '/_raw_bundle.bin') {
              try {
                const payload = buildRawBundleBuffer(dataRoot);
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/octet-stream');
                res.setHeader('Cache-Control', 'no-store');
                res.end(payload);
              } catch (err) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(
                  JSON.stringify({
                    error: err instanceof Error ? err.message : 'Failed to build raw data bundle.',
                  })
                );
              }
              return;
            }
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
            fs.writeFileSync(
              path.join(distData, '_bundle.json'),
              buildJsonBundlePayload(srcData),
              'utf-8'
            );
            fs.writeFileSync(
              path.join(distData, '_raw_bundle.bin'),
              buildRawBundleBuffer(srcData)
            );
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
