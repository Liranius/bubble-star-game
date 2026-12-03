import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: 'minigame/assets',
  build: {
    outDir: 'dist/minigame',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2018',
    lib: {
      entry: 'src/minigame/game.ts',
      name: 'BubbleStarMiniGame',
      formats: ['iife'],
      fileName: () => 'game.js',
    },
  },
})
