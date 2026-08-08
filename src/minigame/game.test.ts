// @ts-expect-error -- The app build excludes Node types; Vitest supplies this runtime module.
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'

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
    expect(injected).toEqual(expect.objectContaining({
      requestAnimationFrame: expect.any(Function),
      cancelAnimationFrame: expect.any(Function),
    }))
    expect(log).toHaveBeenCalledWith('WeChat Mini Game startup failed', error)
  })

  it('keeps ambient wx and runtime typing imports out of injectable modules', async () => {
    const injectableFiles = [
      './WxGameSurface.ts',
      './WxToneAudio.ts',
      './WxShakeInput.ts',
      './WxLifecycle.ts',
      './startMiniGame.ts',
    ]
    for (const file of injectableFiles) {
      const source = await readFile(`src/minigame/${file.slice(2)}`, 'utf8')
      expect(source).not.toMatch(/\bwx\b/)
      expect(source).not.toMatch(/(?:from|import\s*\()\s*['"]minigame-api-typings/)
    }

    const root = await readFile('src/minigame/game.ts', 'utf8')
    expect(root).toContain('Object.create(wx)')
    expect(root).toContain('startMiniGame(wxApi)')
    expect(root).not.toMatch(/(?:from|import\s*\()\s*['"]minigame-api-typings/)
  })
})
