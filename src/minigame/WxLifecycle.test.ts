import { describe, expect, it, vi } from 'vitest'
import { calculateMiniGameLayout } from './layout'
import { WxLifecycle } from './WxLifecycle'

const createHarness = () => {
  const wxApi = {
    onHide: vi.fn(),
    offHide: vi.fn(),
    onShow: vi.fn(),
    offShow: vi.fn(),
    onWindowResize: vi.fn(),
    offWindowResize: vi.fn(),
  }
  const layoutInput = {
    width: 390,
    height: 844,
    pixelRatio: 3,
    safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
  }
  const firstLayout = calculateMiniGameLayout(layoutInput)
  const resizedLayout = calculateMiniGameLayout({ ...layoutInput, width: 360 })
  const surface = {
    layout: firstLayout,
    resize: vi.fn(),
  }
  surface.resize.mockImplementation(() => {
    surface.layout = resizedLayout
  })
  const app = { setHidden: vi.fn(), resize: vi.fn() }
  return { app, firstLayout, resizedLayout, surface, wxApi }
}

describe('WxLifecycle', () => {
  it('forwards show/hide and resizes the surface before the app', () => {
    const harness = createHarness()
    const lifecycle = new WxLifecycle(harness.wxApi, harness.app, harness.surface)
    lifecycle.start()

    harness.wxApi.onHide.mock.calls[0][0]()
    harness.wxApi.onShow.mock.calls[0][0]()
    harness.wxApi.onWindowResize.mock.calls[0][0]()

    expect(harness.app.setHidden).toHaveBeenNthCalledWith(1, true)
    expect(harness.app.setHidden).toHaveBeenNthCalledWith(2, false)
    expect(harness.surface.resize.mock.invocationCallOrder[0]).toBeLessThan(
      harness.app.resize.mock.invocationCallOrder[0],
    )
    expect(harness.app.resize).toHaveBeenCalledWith(harness.resizedLayout)
  })

  it('registers once and unregisters every supported callback by identity', () => {
    const harness = createHarness()
    const lifecycle = new WxLifecycle(harness.wxApi, harness.app, harness.surface)
    lifecycle.start()
    lifecycle.start()

    expect(harness.wxApi.onHide).toHaveBeenCalledTimes(1)
    lifecycle.destroy()
    lifecycle.destroy()

    expect(harness.wxApi.offHide).toHaveBeenCalledWith(harness.wxApi.onHide.mock.calls[0][0])
    expect(harness.wxApi.offShow).toHaveBeenCalledWith(harness.wxApi.onShow.mock.calls[0][0])
    expect(harness.wxApi.offWindowResize).toHaveBeenCalledWith(
      harness.wxApi.onWindowResize.mock.calls[0][0],
    )
  })
})
