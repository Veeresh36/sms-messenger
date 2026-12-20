import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { createApiHandler } from './server/sms.js';

export default defineConfig(({ mode }) => {
  // Load ALL .env vars (not only VITE_*) — used only on the Node side, never sent to the browser
  const env = loadEnv(mode, process.cwd(), '');

  const smsApi = {
    name: 'sms-api',
    configureServer(server) {
      server.middlewares.use(createApiHandler(env));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiHandler(env));
    },
  };

  return { base: './', plugins: [react(), smsApi] };
});
