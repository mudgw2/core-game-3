import { defineConfig } from 'vite';

export default defineConfig({
  base: '/core-game-3/public/assets/build/celestial/',
  publicDir: false,
  build: {
    outDir: 'public/assets/build/celestial',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    minify: true,
    rollupOptions: {
      input: 'public/assets/js/celestial/CelestialBootstrap.js',
      output: { entryFileNames: 'celestial.js', chunkFileNames: 'chunks/[name]-[hash].js' }
    }
  }
});
