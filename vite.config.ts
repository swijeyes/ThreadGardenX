import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// https://v2.tauri.app/start/frontend/vite/
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_'],
  build: {
    // Conservative baseline: WebKit on macOS 12 (Safari 15) and WebView2 (Chromium).
    target: ['safari15', 'chrome105'],
    cssTarget: ['safari15', 'chrome105'],
    sourcemap: false,
    minify: true,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: { include: ['src/shared/**'], exclude: ['src/**/*.test.*'] },
  },
});
