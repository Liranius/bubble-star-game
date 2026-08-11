import { describe, expect, it } from 'vitest'
import { configDefaults } from 'vitest/config'
import type { ConfigEnv } from 'vite'
import config, { pwaOptions } from '../vite.config'

const resolveConfig = async (
  command: ConfigEnv['command'],
  isPreview = false,
) => {
  if (typeof config !== 'function') {
    throw new Error('expected a command-aware Vite config')
  }
  return await config({
    command,
    mode: command === 'build' ? 'production' : 'development',
    isSsrBuild: false,
    isPreview,
  })
}

describe('vite deployment base', () => {
  it('builds production assets under the deployed subpath', async () => {
    expect((await resolveConfig('build')).base).toBe('/bubble-star-game/')
  })

  it('keeps local development at the origin root', async () => {
    expect((await resolveConfig('serve')).base).toBe('/')
  })

  it('serves the production preview from the deployed subpath', async () => {
    expect((await resolveConfig('serve', true)).base).toBe('/bubble-star-game/')
  })
})

describe('Vitest workspace isolation', () => {
  it('preserves default exclusions and ignores sibling Git worktrees', async () => {
    expect((await resolveConfig('serve')).test?.exclude).toEqual([
      ...configDefaults.exclude,
      '**/.worktrees/**',
    ])
  })
})

describe('PWA configuration', () => {
  it('uses prompt updates and keeps development service workers disabled', () => {
    expect(pwaOptions.registerType).toBe('prompt')
    expect(pwaOptions.devOptions).toEqual({ enabled: false })
  })

  it('declares the deployed app identity and adaptive orientation', () => {
    expect(pwaOptions.manifest).toMatchObject({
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
    })
    expect(pwaOptions.manifest).not.toHaveProperty('orientation')
  })

  it('separates ordinary and maskable icon purposes', () => {
    expect(pwaOptions.manifest?.icons).toEqual([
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
    ])
  })

  it('precaches the static app shell without runtime network caching', () => {
    expect(pwaOptions.workbox).toMatchObject({
      cleanupOutdatedCaches: true,
      navigateFallback: 'index.html',
      globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
    })
    expect(pwaOptions.workbox).not.toHaveProperty('runtimeCaching')
  })
})
