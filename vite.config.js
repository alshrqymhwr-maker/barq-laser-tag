import { defineConfig } from 'vite';

// The client lives in /client and is built into /dist, which the Node server serves.
export default defineConfig({
  root: 'client',
  publicDir: 'public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    host: true,
    // `npm run dev` on a PC: open http://localhost:5173 (localhost counts as secure for the camera)
    // while `npm start` runs the game server on 3443.
    proxy: {
      '/socket.io': { target: 'https://localhost:3443', ws: true, secure: false },
    },
  },
});
