import { defineConfig } from 'vite';

// Relative base so the build works both at https://<user>.github.io/DragonRider/
// and when served from any other path (or locally from dist/).
export default defineConfig({
  base: './',
  server: { port: 5199 },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
});
