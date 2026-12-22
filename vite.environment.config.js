import { defineConfig } from 'vite';

export default defineConfig({
  configFile: false,
  base: '/core-game-3/public/assets/build/environment/',
  publicDir: false,
  build: {
    outDir: 'public/assets/build/environment',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    minify: true,
    rollupOptions: {
      input: 'public/assets/js/environment/EnvironmentBootstrap.js',
      output: {
        entryFileNames: 'environment.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
});
