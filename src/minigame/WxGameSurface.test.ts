import { describe, expect, it, vi } from 'vitest'
import { directBubbleStarPainter } from '../game/BubbleStarPainter'
import type { Canvas2D } from '../game/canvas2d'
import type { MiniGameTouch } from './MiniGameApp'
import type { MiniGameView } from './MiniGameRenderer'
import { WxGameSurface } from './WxGameSurface'
import type { WxApi } from './wxApi'

const createContext = (): Canvas2D => ({
  fillStyle: '',
  font: '',
  globalAlpha: 1,
  lineJoin: '',
  lineWidth: 1,
  shadowBlur: 0,
  shadowColor: '',
  strokeStyle: '',
  textAlign: '',
  textBaseline: '',
  save: vi.fn(),
  restore: vi.fn(),
  setTransform: vi.fn(),
  translate: vi.fn(),
  scale: vi.fn(),
  rotate: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  clip: vi.fn(),
  closePath: vi.fn(),
  moveTo: vi.fn(),
  bezierCurveTo: vi.fn(),
  lineTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  arc: vi.fn(),
  ellipse: vi.fn(),
  fillRect: vi.fn(),
  drawImage: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  setLineDash: vi.fn(),
  fillText: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
})

const createWxMock = (pixelRatio = 3, platform = 'android') => {
  const screenContext = createContext()
  const atlasContext = createContext()
  const sleepingLayerContext = createContext()
  const screenCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => screenContext),
  }
  const atlasCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => atlasContext),
  }
  const sleepingLayerCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => sleepingLayerContext),
  }
  const wxApi = {
    createCanvas: vi
      .fn()
      .mockReturnValueOnce(screenCanvas)
      .mockReturnValueOnce(atlasCanvas)
      .mockReturnValueOnce(sleepingLayerCanvas),
    getWindowInfo: vi.fn(() => ({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    })),
    getDeviceInfo: vi.fn(() => ({ platform })),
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
  return {
    atlasCanvas,
    atlasContext,
    canvas: screenCanvas,
    context: screenContext,
    screenCanvas,
    screenContext,
    sleepingLayerCanvas,
    sleepingLayerContext,
    wxApi: wxApi as unknown as WxApi,
    raw: wxApi,
  }
}

const playingView = (surface: WxGameSurface): MiniGameView => ({
  layout: surface.layout,
  screen: 'playing',
  settingsOpen: false,
  gameOver: false,
  score: 0,
  highScore: 0,
  scoreDisplayMode: 'current',
  displayedScore: 0,
  nextStar: { color: 'gold', tier: 1 },
  nextRevealId: 0,
  nextRevealStartedAt: null,
  now: 100,
  settings: { soundEnabled: true, showNext: true },
  snapshot: {
    now: 100,
    currentStar: { color: 'coral', tier: 1 },
    nextStar: { color: 'gold', tier: 1 },
    previewX: 210,
    waitingStarY: 72,
    stars: [
      {
        id: 1,
        x: 120,
        y: 240,
        angle: 0,
        star: { color: 'coral', tier: 1 },
      },
    ],
    particles: [],
    rings: [],
    comboFeedback: [],
    items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
    hasDanger: false,
    gameOver: false,
  },
  fatalError: null,
})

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

  it('caps the iOS backing canvas and bubble atlas at DPR 2', () => {
    const { atlasCanvas, canvas, sleepingLayerCanvas, wxApi } = createWxMock(3, 'ios')
    const surface = new WxGameSurface(wxApi)

    expect(canvas).toMatchObject({ width: 780, height: 1688 })
    expect(atlasCanvas).toMatchObject({ width: 1380, height: 1240 })
    expect(sleepingLayerCanvas).toMatchObject({ width: 840, height: 1280 })
    surface.destroy()
  })

  it('uses the conservative DPR 2 limit when platform detection is unavailable', () => {
    const { atlasCanvas, canvas, raw, sleepingLayerCanvas, wxApi } = createWxMock(3)
    raw.getDeviceInfo.mockImplementation(() => {
      throw new Error('platform unavailable')
    })

    const surface = new WxGameSurface(wxApi)

    expect(canvas).toMatchObject({ width: 780, height: 1688 })
    expect(atlasCanvas).toMatchObject({ width: 1380, height: 1240 })
    expect(sleepingLayerCanvas).toMatchObject({ width: 840, height: 1280 })
    surface.destroy()
  })

  it('creates the atlas after the screen canvas and rebuilds it when DPR changes', () => {
    const { raw, screenCanvas, atlasCanvas, sleepingLayerCanvas, wxApi } = createWxMock(3)
    const surface = new WxGameSurface(wxApi)

    expect(raw.createCanvas.mock.results.map((result) => result.value)).toEqual([
      screenCanvas,
      atlasCanvas,
      sleepingLayerCanvas,
    ])
    expect(atlasCanvas.width).toBe(690 * 3)
    expect(atlasCanvas.height).toBe(620 * 3)

    raw.getWindowInfo.mockReturnValue({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio: 2,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    })
    surface.resize()

    expect(atlasCanvas.width).toBe(690 * 2)
    expect(atlasCanvas.height).toBe(620 * 2)
    expect(sleepingLayerCanvas.width).toBe(420 * 2)
    expect(sleepingLayerCanvas.height).toBe(640 * 2)
  })

  it('renders in logical pixels after applying the clamped pixel ratio', () => {
    const { context, raw, wxApi } = createWxMock(8)
    const renderer = { render: vi.fn() }
    const surface = new WxGameSurface(wxApi, renderer)
    const view = {} as never

    surface.render(view)

    expect(context.setTransform).toHaveBeenCalledWith(3, 0, 0, 3, 0, 0)
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 390, 844)
    expect(renderer.render).toHaveBeenCalledWith(context, view)
    expect(raw.createCanvas).toHaveBeenCalledOnce()
  })

  it.each([
    'canvas-null',
    'canvas-throws',
    'context-null',
    'context-throws',
    'screen-draw-image-missing',
    'screen-draw-image-throws',
  ] as const)('falls back to direct painting when the atlas path fails: %s', (failure) => {
    const { atlasCanvas, raw, screenCanvas, screenContext, wxApi } = createWxMock()
    raw.createCanvas.mockReset().mockReturnValueOnce(screenCanvas)
    if (failure === 'canvas-null') raw.createCanvas.mockReturnValueOnce(null as never)
    if (failure === 'canvas-throws') {
      raw.createCanvas.mockImplementationOnce(() => {
        throw new Error('atlas failed')
      })
    }
    if (failure === 'context-null') {
      raw.createCanvas.mockReturnValueOnce({
        width: 0,
        height: 0,
        getContext: () => null,
      } as never)
    }
    if (failure === 'context-throws') {
      raw.createCanvas.mockReturnValueOnce({
        width: 0,
        height: 0,
        getContext: () => {
          throw new Error('atlas context failed')
        },
      } as never)
    }
    if (failure === 'screen-draw-image-missing' || failure === 'screen-draw-image-throws') {
      if (failure === 'screen-draw-image-missing') screenContext.drawImage = undefined
      else
        vi.mocked(screenContext.drawImage!).mockImplementationOnce(() => {
          throw new Error('screen draw failed')
        })
      raw.createCanvas.mockReturnValueOnce(atlasCanvas)
    }
    const drawComplete = vi.spyOn(directBubbleStarPainter, 'drawComplete')

    try {
      const surface = new WxGameSurface(wxApi)
      expect(() => surface.render(playingView(surface))).not.toThrow()

      expect(drawComplete).toHaveBeenCalled()
      expect(raw.showModal).not.toHaveBeenCalled()
    } finally {
      drawComplete.mockRestore()
    }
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
    (missing) => {
      const { raw, wxApi } = createWxMock()
      raw.createCanvas.mockReset()
      if (missing === 'canvas') raw.createCanvas.mockReturnValueOnce(undefined as never)
      if (missing === 'canvas-throws') {
        raw.createCanvas.mockImplementationOnce(() => {
          throw new Error('factory failed')
        })
      }
      if (missing === 'context') {
        raw.createCanvas.mockReturnValueOnce({
          width: 0,
          height: 0,
          getContext: () => null,
        } as never)
      }
      if (missing === 'context-throws') {
        raw.createCanvas.mockReturnValueOnce({
          width: 0,
          height: 0,
          getContext: () => {
            throw new Error('context failed')
          },
        } as never)
      }

      expect(() => new WxGameSurface(wxApi)).toThrow('当前微信环境无法创建游戏画布')
      expect(raw.showModal).toHaveBeenCalledTimes(1)
      expect(raw.showModal).toHaveBeenCalledWith({
        title: '无法启动游戏',
        content: '当前微信环境无法创建游戏画布。',
        showCancel: false,
      })
    },
  )
})
