import type { MiniGameLayout } from './layout'
import type { WxApi } from './wxApi'

interface LifecycleApp {
  setHidden(hidden: boolean): void
  resize(layout: MiniGameLayout): void
}

interface LifecycleSurface {
  layout: MiniGameLayout
  resize(): void
}

type LifecycleApi = Pick<WxApi, 'onHide' | 'offHide' | 'onShow' | 'offShow'> & {
  onWindowResize?: (listener: () => void) => void
  offWindowResize?: (listener?: () => void) => void
}

export class WxLifecycle {
  private started = false
  private destroyed = false
  private hideRegistered = false
  private showRegistered = false
  private resizeRegistered = false

  constructor(
    private readonly wxApi: LifecycleApi,
    private readonly app: LifecycleApp,
    private readonly surface: LifecycleSurface,
  ) {}

  start(): void {
    if (this.started || this.destroyed) return
    this.started = true
    try {
      this.wxApi.onHide(this.handleHide)
      this.hideRegistered = true
      this.wxApi.onShow(this.handleShow)
      this.showRegistered = true
      if (typeof this.wxApi.onWindowResize === 'function') {
        this.wxApi.onWindowResize(this.handleResize)
        this.resizeRegistered = true
      }
    } catch (error) {
      this.unregister()
      this.started = false
      throw error
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.started = false
    this.unregister()
  }

  private unregister(): void {
    if (this.hideRegistered) {
      this.hideRegistered = false
      try {
        this.wxApi.offHide(this.handleHide)
      } catch {
        /* best effort */
      }
    }
    if (this.showRegistered) {
      this.showRegistered = false
      try {
        this.wxApi.offShow(this.handleShow)
      } catch {
        /* best effort */
      }
    }
    if (this.resizeRegistered) {
      this.resizeRegistered = false
      try {
        this.wxApi.offWindowResize?.(this.handleResize)
      } catch {
        /* best effort */
      }
    }
  }

  private readonly handleHide = (): void => {
    this.app.setHidden(true)
  }

  private readonly handleShow = (): void => {
    this.app.setHidden(false)
  }

  private readonly handleResize = (): void => {
    this.surface.resize()
    this.app.resize(this.surface.layout)
  }
}
