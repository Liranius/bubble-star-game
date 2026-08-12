import { describe, expect, it, vi } from 'vitest'
import { calculateMiniGameLayout } from './layout'
import { startMiniGame } from './startMiniGame'
import type { WxApi } from './wxApi'

const createContext = () => ({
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
  clip: vi.fn(),
  closePath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  arc: vi.fn(),
  ellipse: vi.fn(),
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  setLineDash: vi.fn(),
  fillText: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
})

const createWxHarness = () => {
  const values = new Map<string, unknown>()
  const context = createContext()
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) }
  const raw = {
    createCanvas: vi.fn(() => canvas),
    getWindowInfo: vi.fn(() => ({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    })),
    getMenuButtonBoundingClientRect: vi.fn(() => ({
      left: 296,
      top: 52,
      right: 383,
      bottom: 84,
    })),
    getStorageSync: vi.fn((key: string) => values.get(key)),
    setStorageSync: vi.fn((key: string, value: unknown) => values.set(key, value)),
    requestAnimationFrame: vi.fn(() => 41),
    cancelAnimationFrame: vi.fn(),
    onTouchStart: vi.fn(),
    offTouchStart: vi.fn(),
    onTouchMove: vi.fn(),
    offTouchMove: vi.fn(),
    onTouchEnd: vi.fn(),
    offTouchEnd: vi.fn(),
    onTouchCancel: vi.fn(),
    offTouchCancel: vi.fn(),
    onShow: vi.fn(),
    offShow: vi.fn(),
    onHide: vi.fn(),
    offHide: vi.fn(),
    onWindowResize: vi.fn(),
    offWindowResize: vi.fn(),
    startAccelerometer: vi.fn(),
    stopAccelerometer: vi.fn(),
    onAccelerometerChange: vi.fn(),
    offAccelerometerChange: vi.fn(),
    createWebAudioContext: vi.fn(),
    showModal: vi.fn(),
  }
  return { canvas, context, raw, wxApi: raw as unknown as WxApi }
}

describe('startMiniGame', () => {
  it('starts after sizing the first layout and fully cleans up every runtime registration', () => {
    const { canvas, raw, wxApi } = createWxHarness()
    const handle = startMiniGame(wxApi)

    expect(canvas).toMatchObject({ width: 1170, height: 2532 })
    expect(raw.requestAnimationFrame).toHaveBeenCalledTimes(1)
    expect(raw.startAccelerometer).not.toHaveBeenCalled()

    const layout = calculateMiniGameLayout({
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
    })
    const startTouch = {
      identifier: 1,
      clientX: layout.startButton.x + layout.startButton.width / 2,
      clientY: layout.startButton.y + layout.startButton.height / 2,
    }
    raw.onTouchStart.mock.calls[0][0]({ changedTouches: [startTouch] })
    raw.onTouchEnd.mock.calls[0][0]({ changedTouches: [startTouch] })
    expect(raw.startAccelerometer).toHaveBeenCalledWith(expect.objectContaining({ interval: 'game' }))

    handle.destroy()
    handle.destroy()

    expect(raw.cancelAnimationFrame).toHaveBeenCalledWith(41)
    expect(raw.offTouchStart).toHaveBeenCalledWith(raw.onTouchStart.mock.calls[0][0])
    expect(raw.offTouchMove).toHaveBeenCalledWith(raw.onTouchMove.mock.calls[0][0])
    expect(raw.offTouchEnd).toHaveBeenCalledWith(raw.onTouchEnd.mock.calls[0][0])
    expect(raw.offTouchCancel).toHaveBeenCalledWith(raw.onTouchCancel.mock.calls[0][0])
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(
      raw.onAccelerometerChange.mock.calls[0][0],
    )
    expect(raw.offHide).toHaveBeenCalledWith(raw.onHide.mock.calls[0][0])
    expect(raw.offShow).toHaveBeenCalledWith(raw.onShow.mock.calls[0][0])
    expect(raw.offWindowResize).toHaveBeenCalledWith(raw.onWindowResize.mock.calls[0][0])
    expect(raw.stopAccelerometer).toHaveBeenCalledTimes(1)
  })

  it('cleans up partial composition when lifecycle registration throws', () => {
    const { raw, wxApi } = createWxHarness()
    raw.onShow.mockImplementationOnce(() => {
      throw new Error('lifecycle unavailable')
    })

    expect(() => startMiniGame(wxApi)).toThrow('lifecycle unavailable')
    expect(raw.cancelAnimationFrame).toHaveBeenCalledWith(41)
    expect(raw.offTouchStart).toHaveBeenCalledWith(raw.onTouchStart.mock.calls[0][0])
    expect(raw.offAccelerometerChange).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
  })
})
