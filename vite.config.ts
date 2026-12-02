/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Keep font files as separate fingerprinted assets instead of inlining them.
    assetsInlineLimit: 0,
    // Warn if any chunk grows past ~200 kB minified (Req 14.2 budget is 200 kB compressed).
    chunkSizeWarningLimit: 200,
    rollupOptions: {
      output: {
        // Split stable vendor code so it caches independently of app code.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'vendor-motion';
          if (/node_modules\/(zod|idb)\//.test(id)) return 'vendor-data';
          if (/node_modules\/@supabase\//.test(id)) return 'vendor-supabase';
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      // The AI explanation proxy (server/) is served on its own port in development.
      '/api': 'http://localhost:8787',
    },
  },
  test: {
    environment: 'node',
    // Playwright specs live in e2e/ and run via `npm run test:ui`, never under Vitest.
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
  },
});

