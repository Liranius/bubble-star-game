import { describe, expect, it, vi } from 'vitest'
import type { MiniGameTouch } from './MiniGameApp'
import { WxGameSurface } from './WxGameSurface'
import type { WxApi } from './wxApi'

const createContext = () => ({
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  clip: vi.fn(),
  quadraticCurveTo: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
})

const createWxMock = (pixelRatio = 3) => {
  const context = createContext()
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) }
  const wxApi = {
    createCanvas: vi.fn(() => canvas),
    getWindowInfo: vi.fn(() => ({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    })),
    getMenuButtonBoundingClientRect: vi.fn(() => ({
      left: 296,
      top: 52,
      right: 383,
      bottom: 84,
    })),
    onTouchStart: vi.fn(),
    offTouchStart: vi.fn(),
    onTouchMove: vi.fn(),
    offTouchMove: vi.fn(),
    onTouchEnd: vi.fn(),
    offTouchEnd: vi.fn(),
    onTouchCancel: vi.fn(),
    offTouchCancel: vi.fn(),
    showModal: vi.fn(),
  }
  return { canvas, context, wxApi: wxApi as unknown as WxApi, raw: wxApi }
}

describe('WxGameSurface', () => {
  it.each([
    [0, 390, 844],
    [2, 780, 1688],
    [3, 1170, 2532],
    [8, 1170, 2532],
  ])('clamps pixel ratio %s and sizes the backing canvas', (pixelRatio, width, height) => {
    const { canvas, wxApi } = createWxMock(pixelRatio)
    const surface = new WxGameSurface(wxApi)

    expect(canvas).toMatchObject({ width, height })
    surface.destroy()
  })

  it('renders in logical pixels after applying the clamped pixel ratio', () => {
    const { context, wxApi } = createWxMock(8)
    const renderer = { render: vi.fn() }
    const surface = new WxGameSurface(wxApi, renderer)
    const view = {} as never

    surface.render(view)

    expect(context.setTransform).toHaveBeenCalledWith(3, 0, 0, 3, 0, 0)
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 390, 844)
    expect(renderer.render).toHaveBeenCalledWith(context, view)
  })

  it('adapts touches and removes the exact registered callback identities', () => {
    const { raw, wxApi } = createWxMock()
    const surface = new WxGameSurface(wxApi)
    const handlers = {
      touchStart: vi.fn<(touch: MiniGameTouch) => void>(),
      touchMove: vi.fn<(touch: MiniGameTouch) => void>(),
      touchEnd: vi.fn<(touch: MiniGameTouch) => void>(),
      touchCancel: vi.fn<(identifier: number) => void>(),
    }
    surface.subscribeTouches(handlers)

    const start = raw.onTouchStart.mock.calls[0][0]
    const cancel = raw.onTouchCancel.mock.calls[0][0]
    start({ changedTouches: [{ identifier: 7, clientX: 12, clientY: 34 }] })
    cancel({ changedTouches: [{ identifier: 7, clientX: 12, clientY: 34 }] })

    expect(handlers.touchStart).toHaveBeenCalledWith({ identifier: 7, x: 12, y: 34 })
    expect(handlers.touchCancel).toHaveBeenCalledWith(7)

    surface.destroy()
    expect(raw.offTouchStart).toHaveBeenCalledWith(start)
    expect(raw.offTouchMove).toHaveBeenCalledWith(raw.onTouchMove.mock.calls[0][0])
    expect(raw.offTouchEnd).toHaveBeenCalledWith(raw.onTouchEnd.mock.calls[0][0])
    expect(raw.offTouchCancel).toHaveBeenCalledWith(cancel)
  })

  it.each(['canvas', 'canvas-throws', 'context', 'context-throws'] as const)(
    'shows one modal and throws when %s is unavailable',
    missing => {
    const { raw, wxApi } = createWxMock()
    if (missing === 'canvas') raw.createCanvas.mockReturnValueOnce(undefined as never)
    if (missing === 'canvas-throws') {
      raw.createCanvas.mockImplementationOnce(() => { throw new Error('factory failed') })
    }
    if (missing === 'context') {
      raw.createCanvas.mockReturnValueOnce({ width: 0, height: 0, getContext: () => null } as never)
    }
    if (missing === 'context-throws') {
      raw.createCanvas.mockReturnValueOnce({
        width: 0,
        height: 0,
        getContext: () => { throw new Error('context failed') },
      } as never)
    }

    expect(() => new WxGameSurface(wxApi)).toThrow('当前微信环境无法创建游戏画布')
    expect(raw.showModal).toHaveBeenCalledTimes(1)
    expect(raw.showModal).toHaveBeenCalledWith({
      title: '无法启动游戏',
      content: '当前微信环境无法创建游戏画布。',
      showCancel: false,
    })
  })
})
