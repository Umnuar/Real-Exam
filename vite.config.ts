import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
// @ts-expect-error tệp JS thuần, dùng chung cho dev và production
import { handleApi } from './server/api.mjs';

export default defineConfig({
  plugins: [react(), {
    name: 'real-exam-api',
    configureServer(s) {
      s.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? handleApi(req, res) : next()));
    },
  }],
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
