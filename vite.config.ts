import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // `npm run dev:api` serves the API on :3000; in production Caddy proxies /api the same way.
  // Keep the browser's Host (as Caddy does), so the API's same-origin check passes.
  server: { host: true, proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
  preview: { proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
});
