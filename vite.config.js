import { defineConfig } from 'vite';
import { resolve } from 'path';
import { readdirSync, existsSync } from 'fs';

// ─── Builds ─────────────────────────────────────────────────────────────────
// `npm run dev`       → dev harness (index.html → src/dev/main.js) on port 8087;
//                       battle test harness at /harness.html (src/dev/harness/).
// `npm run build`     → browser build of the harness into dist/: Phaser bundled,
//                       public/ assets copied, relative base so dist/ can be
//                       served from any path (or opened via `npm run preview`).
// `npm run build:lib` → Vite lib mode (`--mode lib`) into dist-lib/: ES modules
//                       for bundler consumers; phaser + @spriteworld/pokemon-data
//                       stay external so the consumer supplies one copy of each.
//
// public/ holds symlinks to the battle-relevant folders of the worlds/_base submodule
// (world-base: battlescene, pokemon, ui, font, items, characters, se → soundfx, bgm),
// at the same paths character serves them, so a battle config from character loads the same files.

// `virtual:trainer-sprites`: the trainer battle sprite names in public/characters/trainer, for the
// harness's sprite field (read when Vite starts; [] without the worlds/_base submodule).
const TRAINER_DIR = resolve(__dirname, 'public/characters/trainer');
function trainerSprites() {
  const id = 'virtual:trainer-sprites';
  return {
    name: 'trainer-sprites',
    resolveId: source => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null;
      const names = existsSync(TRAINER_DIR)
        ? readdirSync(TRAINER_DIR).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)).sort()
        : [];
      return `export default ${JSON.stringify(names)};`;
    },
  };
}

const alias = {
  // Pin phaser to our root copy so a nested copy can never be bundled twice.
  phaser: resolve(__dirname, 'node_modules/phaser'),
  '@': resolve(__dirname, 'src'),
  '@Engine': resolve(__dirname, 'src/engine'),
  '@Phases': resolve(__dirname, 'src/engine/phases'),
  '@Scenes': resolve(__dirname, 'src/scenes'),
  '@UI': resolve(__dirname, 'src/scenes/ui'),
};

const appBuild = {
  outDir: 'dist',
  assetsInlineLimit: 0,
  minify: true,
  sourcemap: true,
  chunkSizeWarningLimit: 2000, // phaser alone is ~1.2 MB minified
  rollupOptions: {
    input: { main: resolve(__dirname, 'index.html'), harness: resolve(__dirname, 'harness.html'),
      gallery: resolve(__dirname, 'gallery.html') },
    output: {
      entryFileNames: 'assets/[name]-[hash].js',
      chunkFileNames: 'assets/[name]-[hash].js',
      assetFileNames: 'assets/[name]-[hash].[ext]',
      manualChunks: { phaser: ['phaser'] },
    },
  },
};

const libBuild = {
  outDir: 'dist-lib',
  copyPublicDir: false,
  assetsInlineLimit: 0,
  minify: false,
  sourcemap: true,
  lib: {
    entry: {
      index: resolve(__dirname, 'src/index.js'),
      engine: resolve(__dirname, 'src/engine/index.js'),
      scenes: resolve(__dirname, 'src/scenes/index.js'),
    },
    formats: ['es'],
  },
  rollupOptions: {
    external: [/^phaser($|\/)/, /^@spriteworld\/pokemon-data($|\/)/],
  },
};

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [trainerSprites()],
  resolve: {
    dedupe: ['phaser'],
    alias,
  },
  server: {
    host: '0.0.0.0',
    port: 8087,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 8088,
  },
  define: {
    'process.env': {},
  },
  build: mode === 'lib' ? libBuild : appBuild,
  clearScreen: false,
}));
