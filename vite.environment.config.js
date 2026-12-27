import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const cesiumSource = resolve('node_modules/cesium/Build/Cesium');
const cesiumOutput = 'cesium';
const cesiumBaseUrl = '/core-game-3/public/assets/build/environment/cesium/';

function copyCesiumStaticAssets() {
  return {
    name: 'core-copy-cesium-static-assets',
    apply: 'build',
    closeBundle() {
      const outputRoot = resolve('public/assets/build/environment');
      const targetRoot = resolve(outputRoot, cesiumOutput);
      const directories = ['Workers', 'ThirdParty', 'Assets', 'Widgets'];

      if (!existsSync(cesiumSource)) {
        throw new Error('Cesium build assets were not found. Run npm install before building.');
      }

      mkdirSync(targetRoot, { recursive: true });
      for (const directory of directories) {
        const source = resolve(cesiumSource, directory);
        if (!existsSync(source)) {
          throw new Error('Required Cesium static directory is missing: ' + source);
        }
        cpSync(source, resolve(targetRoot, directory), { recursive: true });
      }
    }
  };
}

export default defineConfig({
  base: '/core-game-3/public/assets/build/environment/',
  publicDir: false,
  define: {
    CESIUM_BASE_URL: JSON.stringify(cesiumBaseUrl)
  },
  plugins: [copyCesiumStaticAssets()],
  build: {
    outDir: 'public/assets/build/environment',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    minify: true,
    rollupOptions: {
      input: 'public/assets/js/environment/EnvironmentBootstrap.js',
      output: {
        entryFileNames: 'planetary-prototype.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
});
