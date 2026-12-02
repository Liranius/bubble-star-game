import { directBubbleStarPainter } from '../game/BubbleStarPainter'
import type { Canvas2D } from '../game/canvas2d'
import { CachedBubbleStarPainter } from './CachedBubbleStarPainter'
import { calculateMiniGameLayout, type MiniGameLayout } from './layout'
import type { MiniGameTouch } from './MiniGameApp'
import { MiniGameRenderer, type MiniGameView } from './MiniGameRenderer'
import type { WxApi } from './wxApi'

type MiniGameCanvas = ReturnType<WxApi['createCanvas']>

interface TouchPoint {
  identifier: number
  clientX: number
  clientY: number
}

interface TouchEvent {
  changedTouches: readonly TouchPoint[]
}

interface TouchHandlers {
  touchStart(touch: MiniGameTouch): void
  touchMove(touch: MiniGameTouch): void
  touchEnd(touch: MiniGameTouch): void
  touchCancel(identifier: number): void
}

interface RendererPort {
  render(context: Canvas2D, view: MiniGameView): void
}

const STARTUP_MESSAGE = '当前微信环境无法创建游戏画布。'

const DEFAULT_PIXEL_RATIO_LIMIT = 3
const IOS_PIXEL_RATIO_LIMIT = 2

const pixelRatioLimitFor = (wxApi: WxApi): number => {
  try {
    const platform = String(wxApi.getDeviceInfo().platform ?? '')
      .trim()
      .toLowerCase()
    if (!platform) return IOS_PIXEL_RATIO_LIMIT
    return platform === 'ios' ? IOS_PIXEL_RATIO_LIMIT : DEFAULT_PIXEL_RATIO_LIMIT
  } catch {
    return IOS_PIXEL_RATIO_LIMIT
  }
}

const clampPixelRatio = (value: number, limit: number): number =>
  Number.isFinite(value) ? Math.min(limit, Math.max(1, value)) : 1

const toTouch = (touch: TouchPoint): MiniGameTouch => ({
  identifier: touch.identifier,
  x: touch.clientX,
  y: touch.clientY,
})

export class WxGameSurface {
  readonly canvas: MiniGameCanvas
  readonly context: Canvas2D
  layout: MiniGameLayout

  private readonly renderer: RendererPort
  private readonly pixelRatioLimit: number
  private cachedPainter: CachedBubbleStarPainter | null = null
  private pixelRatio = 1
  private logicalWidth = 0
  private logicalHeight = 0
  private destroyed = false
  private modalShown = false
  private touchCallbacks: {
    start: (event: TouchEvent) => void
    move: (event: TouchEvent) => void
    end: (event: TouchEvent) => void
    cancel: (event: TouchEvent) => void
  } | null = null

  constructor(
    private readonly wxApi: WxApi,
    renderer?: RendererPort,
  ) {
    let canvas: MiniGameCanvas | undefined
    try {
      canvas = wxApi.createCanvas()
    } catch {
      this.failStartup()
    }
    if (!canvas) this.failStartup()

    let context: Canvas2D | null = null
    try {
      context = canvas.getContext('2d') as Canvas2D | null
    } catch {
      this.failStartup()
    }
    if (!context) this.failStartup()
    this.canvas = canvas
    this.context = context
    this.pixelRatioLimit = pixelRatioLimitFor(wxApi)
    this.layout = calculateMiniGameLayout({
      width: 0,
      height: 0,
      pixelRatio: 1,
      safeArea: { left: 0, top: 0, right: 0, bottom: 0 },
      menuButton: { left: 0, top: 0, right: 0, bottom: 0 },
    })
    this.resize()

    if (renderer) {
      this.renderer = renderer
      return
    }

    try {
      const atlasCanvas = wxApi.createCanvas()
      if (!atlasCanvas) throw new Error('Atlas canvas unavailable')
      let sleepingLayerCanvas: MiniGameCanvas | null = null
      try {
        sleepingLayerCanvas = wxApi.createCanvas() ?? null
      } catch {
        // The star atlas remains useful even when a third cache canvas is unavailable.
      }
      const cachedPainter = new CachedBubbleStarPainter(
        atlasCanvas,
        this.pixelRatio,
        sleepingLayerCanvas,
      )
      if (!cachedPainter.isUsable()) throw new Error('Bubble atlas unavailable')
      this.cachedPainter = cachedPainter
      this.renderer = new MiniGameRenderer(cachedPainter)
    } catch {
      this.renderer = new MiniGameRenderer(directBubbleStarPainter)
    }
  }

  resize(): void {
    if (this.destroyed) return
    const info = this.wxApi.getWindowInfo()
    const width = Math.max(0, Number(info.windowWidth) || 0)
    const height = Math.max(0, Number(info.windowHeight) || 0)
    const safeArea = info.safeArea ?? {
      left: 0,
      top: 0,
      right: width,
      bottom: height,
    }
    let menuButton = { left: width, top: 0, right: width, bottom: 0 }
    try {
      menuButton = this.wxApi.getMenuButtonBoundingClientRect()
    } catch {
      // Older environments can omit menu-button geometry.
    }
    this.pixelRatio = clampPixelRatio(info.pixelRatio, this.pixelRatioLimit)
    this.logicalWidth = width
    this.logicalHeight = height
    this.canvas.width = Math.round(width * this.pixelRatio)
    this.canvas.height = Math.round(height * this.pixelRatio)
    this.layout = calculateMiniGameLayout({
      width,
      height,
      pixelRatio: this.pixelRatio,
      safeArea,
      menuButton,
    })
    this.cachedPainter?.rebuild(this.pixelRatio)
  }

  subscribeTouches(handlers: TouchHandlers): void {
    if (this.destroyed) return
    this.unsubscribeTouches()
    const callbacks = {
      start: (event: TouchEvent) => {
        for (const touch of event.changedTouches) handlers.touchStart(toTouch(touch))
      },
      move: (event: TouchEvent) => {
        for (const touch of event.changedTouches) handlers.touchMove(toTouch(touch))
      },
      end: (event: TouchEvent) => {
        for (const touch of event.changedTouches) handlers.touchEnd(toTouch(touch))
      },
      cancel: (event: TouchEvent) => {
        for (const touch of event.changedTouches) handlers.touchCancel(touch.identifier)
      },
    }
    this.touchCallbacks = callbacks
    try {
      this.wxApi.onTouchStart(callbacks.start)
      this.wxApi.onTouchMove(callbacks.move)
      this.wxApi.onTouchEnd(callbacks.end)
      this.wxApi.onTouchCancel(callbacks.cancel)
    } catch (error) {
      this.unsubscribeTouches()
      throw error
    }
  }

  render(view: MiniGameView): void {
    if (this.destroyed) return
    this.context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0)
    this.context.clearRect(0, 0, this.logicalWidth, this.logicalHeight)
    this.renderer.render(this.context, view)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.unsubscribeTouches()
  }

  private unsubscribeTouches(): void {
    const callbacks = this.touchCallbacks
    this.touchCallbacks = null
    if (!callbacks) return
    try {
      this.wxApi.offTouchStart(callbacks.start)
    } catch {
      /* cleanup is best effort */
    }
    try {
      this.wxApi.offTouchMove(callbacks.move)
    } catch {
      /* cleanup is best effort */
    }
    try {
      this.wxApi.offTouchEnd(callbacks.end)
    } catch {
      /* cleanup is best effort */
    }
    try {
      this.wxApi.offTouchCancel(callbacks.cancel)
    } catch {
      /* cleanup is best effort */
    }
  }

  private failStartup(): never {
    if (!this.modalShown) {
      this.modalShown = true
      try {
        void Promise.resolve(
          this.wxApi.showModal({
            title: '无法启动游戏',
            content: STARTUP_MESSAGE,
            showCancel: false,
          }),
        ).catch(() => {
          // The original startup error also covers asynchronous modal failures.
        })
      } catch {
        // The startup error remains actionable even when modal display fails.
      }
    }
    throw new Error(STARTUP_MESSAGE)
  }
}
