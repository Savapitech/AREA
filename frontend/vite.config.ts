import { createReadStream, statSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Serves the Android APK at /client.apk. Docker Compose builds it into the
 * `apk` volume, mounted on /apk (make apk).
 */
function serveApk(path = process.env.APK_PATH ?? '/apk/client.apk'): Plugin {
  return {
    name: 'area-serve-apk',
    configurePreviewServer(server) {
      server.middlewares.use('/client.apk', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }
        let size: number;
        try {
          size = statSync(path).size;
        } catch {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('The APK is not built yet: run make apk.\n');
          return;
        }
        res.setHeader(
          'Content-Type',
          'application/vnd.android.package-archive',
        );
        res.setHeader('Content-Length', size);
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="client.apk"',
        );
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(path).pipe(res);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  server: {
    proxy: { '/auth': 'http://localhost:4242' },
  },
  preview: {
    allowedHosts: true,
  },
  plugins: [react(), serveApk()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    env: { VITE_API_URL: 'http://api.test' },
    restoreMocks: true,
    unstubGlobals: true,
  },
});
