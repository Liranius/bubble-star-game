import { describe, expect, it } from 'vitest'
import type { ConfigEnv } from 'vite'
import config from '../vite.config'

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
