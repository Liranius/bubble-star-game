import { BubbleStarEngine } from '../game/BubbleStarEngine'
import { createWxStorage } from './wxStorage'
import { MiniGameApp } from './MiniGameApp'
import { WxGameSurface } from './WxGameSurface'
import { WxLifecycle } from './WxLifecycle'
import { WxTiltInput } from './WxTiltInput'
import { WxToneAudio } from './WxToneAudio'
import type { WxApi } from './wxApi'
import { enableMiniGameSharing } from './wxSharing'

export interface MiniGameRuntimeHandle {
  destroy(): void
}

export const startMiniGame = (wxApi: WxApi): MiniGameRuntimeHandle => {
  let surface: WxGameSurface | null = null
  let audio: WxToneAudio | null = null
  let app: MiniGameApp | null = null
  let tilt: WxTiltInput | null = null
  let lifecycle: WxLifecycle | null = null
  let stopSharing: (() => void) | undefined
  let destroyed = false

  const destroy = (): void => {
    if (destroyed) return
    destroyed = true
    stopSharing?.()
    lifecycle?.destroy()
    tilt?.destroy()
    surface?.destroy()
    app?.destroy()
  }

  try {
    surface = new WxGameSurface(wxApi)
    audio = new WxToneAudio(wxApi)
    tilt = new WxTiltInput(
      wxApi,
      (tiltRadians, at) => app?.setGravityTilt(tiltRadians, at),
      () => app?.resetGravityTilt(),
    )
    app = new MiniGameApp(surface.layout, {
      storage: createWxStorage(wxApi),
      engineFactory: (events) => new BubbleStarEngine(events),
      now: Date.now,
      requestFrame: (callback) => wxApi.requestAnimationFrame(callback),
      cancelFrame: (id) => wxApi.cancelAnimationFrame(id),
      audio,
      render: (view) => {
        if (view.tutorial?.step === 'tilt' && tilt?.signalMissing(view.now)) {
          view.tutorial = { ...view.tutorial, tiltHelp: tilt.platform }
        }
        surface?.render(view)
      },
      setTiltEnabled: (enabled) => tilt?.setEnabled(enabled),
    })
    lifecycle = new WxLifecycle(wxApi, app, surface)
    surface.subscribeTouches({
      touchStart: (touch) => app?.touchStart(touch),
      touchMove: (touch) => app?.touchMove(touch),
      touchEnd: (touch) => app?.touchEnd(touch),
      touchCancel: (identifier) => app?.touchCancel(identifier),
    })
    app.start()
    lifecycle.start()
    stopSharing = enableMiniGameSharing(wxApi)
    return { destroy }
  } catch (error) {
    destroy()
    throw error
  }
}
