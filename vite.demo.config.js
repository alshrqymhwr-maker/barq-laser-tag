import { defineConfig } from 'vite';
import path from 'node:path';

// Demo build: same game, but with an in-page bot instead of the WiFi server
// and a drawn "camera" instead of the real one. Output: dist-demo/
export default defineConfig({
  root: 'client',
  base: './',
  publicDir: false,
  resolve: {
    alias: [{ find: /^\.\/env\.js$/, replacement: path.resolve('client/src/demo/env.js') }],
  },
  build: { outDir: '../dist-demo', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
