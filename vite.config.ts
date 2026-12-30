import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };
import { appVersion } from './src/shared/appVersion';

export default defineConfig({
  plugins: [react()],
  // The version on the About page. CI passes its run number and commit (Dockerfile build arguments).
  define: {
    __APP_VERSION__: JSON.stringify(appVersion(pkg.version, process.env.APP_BUILD)),
    __APP_COMMIT__: JSON.stringify((process.env.APP_COMMIT ?? '').slice(0, 7)),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  // `npm run dev:api` serves the API on :3000; in production Caddy proxies /api the same way.
  // Keep the browser's Host (as Caddy does), so the API's same-origin check passes.
  server: { host: true, proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
  preview: { proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
});
