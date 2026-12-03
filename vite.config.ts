import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'

const publicGameUrl = process.env.PUBLIC_GAME_URL || '/bubble-star-game/'
if (
  process.env.PUBLIC_GAME_URL &&
  !/^https:\/\/[a-z0-9.-]+\/bubble-star-game\/$/i.test(publicGameUrl)
) {
  throw new Error('PUBLIC_GAME_URL must be an HTTPS site URL ending in /bubble-star-game/')
}

export const pwaOptions = {
  registerType: 'prompt',
  includeAssets: ['favicon.ico', 'pwa-icon.svg', 'pwa-64x64.png', 'apple-touch-icon-180x180.png'],
  manifest: {
    id: '/bubble-star-game/',
    name: '气泡星星',
    short_name: '气泡星星',
    description: '合成并消除气泡星星的轻量小游戏',
    lang: 'zh-CN',
    start_url: '/bubble-star-game/',
    scope: '/bubble-star-game/',
    display: 'standalone',
    theme_color: '#eef3ff',
    background_color: '#eef3ff',
    icons: [
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  workbox: {
    cleanupOutdatedCaches: true,
    navigateFallback: 'index.html',
    globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,webmanifest}'],
  },
  devOptions: {
    enabled: false,
  },
} satisfies Partial<VitePWAOptions>

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/bubble-star-game/' : '/',
  plugins: [
    react(),
    {
      name: 'game-share-url',
      transformIndexHtml(html) {
        return html.replaceAll('%PUBLIC_GAME_URL%', publicGameUrl)
      },
    },
    VitePWA(pwaOptions),
  ],
  test: {
    css: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    exclude: [...configDefaults.exclude, '**/.worktrees/**'],
    setupFiles: ['./src/test/setup.ts'],
  },
}))
