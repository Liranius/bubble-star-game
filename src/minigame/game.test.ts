import { afterEach, describe, expect, it, vi } from 'vitest'
import gameSource from './game.ts?raw'
import lifecycleSource from './WxLifecycle.ts?raw'
import tiltInputSource from './WxTiltInput.ts?raw'
import startMiniGameSource from './startMiniGame.ts?raw'
import surfaceSource from './WxGameSurface.ts?raw'
import toneAudioSource from './WxToneAudio.ts?raw'

const startMiniGameMock = vi.hoisted(() => vi.fn())

vi.mock('./startMiniGame', () => ({ startMiniGame: startMiniGameMock }))

describe('WeChat mini-game composition root', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    startMiniGameMock.mockReset()
  })

  it('catches a startup failure from the injected ambient wx root', async () => {
    const wxApi = { marker: 'ambient-wx' }
    const error = new Error('当前微信环境无法创建游戏画布')
    startMiniGameMock.mockImplementationOnce(() => {
      throw error
    })
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('wx', wxApi)
    vi.resetModules()

    await import('./game')

    const injected = startMiniGameMock.mock.calls[0][0]
    expect(Object.getPrototypeOf(injected)).toBe(wxApi)
    expect(injected).toEqual(
      expect.objectContaining({
        requestAnimationFrame: expect.any(Function),
        cancelAnimationFrame: expect.any(Function),
      }),
    )
    expect(log).toHaveBeenCalledWith('WeChat Mini Game startup failed', error)
  })

  it('keeps ambient wx and runtime typing imports out of injectable modules', () => {
    const injectableSources = [
      surfaceSource,
      toneAudioSource,
      tiltInputSource,
      lifecycleSource,
      startMiniGameSource,
    ]
    for (const source of injectableSources) {
      expect(source).not.toMatch(/\bwx\b/)
      expect(source).not.toMatch(/(?:from|import\s*\()\s*['"]minigame-api-typings/)
    }

    expect(gameSource).toContain('Object.create(wx)')
    expect(gameSource).toContain('startMiniGame(wxApi)')
    expect(gameSource).not.toMatch(/(?:from|import\s*\()\s*['"]minigame-api-typings/)
    expect(startMiniGameSource).not.toContain(['Wx', 'Shake', 'Input'].join(''))
    expect(startMiniGameSource).not.toContain(['set', 'Shake', 'Enabled'].join(''))
  })
})
