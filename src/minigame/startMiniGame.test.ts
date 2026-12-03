import { afterEach, describe, expect, it, vi } from 'vitest'
import { BubbleStarEngine, type BubbleStarEngineEvents } from '../game/BubbleStarEngine'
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
  bezierCurveTo: vi.fn(),
  lineTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  arc: vi.fn(),
  ellipse: vi.fn(),
  clearRect: vi.fn(),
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

const createWxHarness = () => {
  const values = new Map<string, unknown>()
  const context = createContext()
  const atlasContext = createContext()
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) }
  const atlasCanvas = { width: 0, height: 0, getContext: vi.fn(() => atlasContext) }
  const raw = {
    createCanvas: vi.fn().mockReturnValueOnce(canvas).mockReturnValueOnce(atlasCanvas),
    getWindowInfo: vi.fn(() => ({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    })),
    getDeviceInfo: vi.fn(() => ({ platform: 'android' })),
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
    showShareMenu: vi.fn(),
    onShareAppMessage: vi.fn(),
    offShareAppMessage: vi.fn(),
    onShareTimeline: vi.fn(),
    offShareTimeline: vi.fn(),
    onWindowResize: vi.fn(),
    offWindowResize: vi.fn(),
    startAccelerometer: vi.fn(),
    stopAccelerometer: vi.fn(),
    onAccelerometerChange: vi.fn(),
    offAccelerometerChange: vi.fn(),
    startDeviceMotionListening: vi.fn(),
    stopDeviceMotionListening: vi.fn(),
    onDeviceMotionChange: vi.fn(),
    offDeviceMotionChange: vi.fn(),
    createWebAudioContext: vi.fn(),
    showModal: vi.fn(),
  }
  return { canvas, context, raw, wxApi: raw as unknown as WxApi }
}

describe('startMiniGame', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts after sizing the first layout and fully cleans up every runtime registration', () => {
    const { canvas, raw, wxApi } = createWxHarness()
    const resetGravityTilt = vi.spyOn(BubbleStarEngine.prototype, 'resetGravityTilt')
    const destroyEngine = vi.spyOn(BubbleStarEngine.prototype, 'destroy')
    const startEngine = vi.spyOn(BubbleStarEngine.prototype, 'start')
    const handle = startMiniGame(wxApi)

    expect(canvas).toMatchObject({ width: 1170, height: 2532 })
    expect(raw.requestAnimationFrame).toHaveBeenCalledTimes(1)
    expect(raw.startAccelerometer).not.toHaveBeenCalled()
    expect(raw.showShareMenu).toHaveBeenCalledWith(
      expect.objectContaining({ menus: ['shareAppMessage', 'shareTimeline'] }),
    )
    const shareCard = raw.onShareAppMessage.mock.calls[0][0]
    const title = '气泡星星｜来合成星星吧'
    expect(shareCard()).toEqual({ title, imageUrl: 'share-friend.png' })
    const timelineCard = raw.onShareTimeline.mock.calls[0][0]
    expect(timelineCard()).toEqual({
      title,
      imageUrl: 'share-moments.png',
      imagePreviewUrl: 'share-moments.png',
    })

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
    expect(raw.startAccelerometer).not.toHaveBeenCalled()
    const skipTouch = {
      ...startTouch,
      clientX: layout.utilityBar.x + layout.utilityBar.width / 2,
      clientY: layout.utilityBar.y + layout.utilityBar.height / 2,
    }
    raw.onTouchStart.mock.calls[0][0]({ changedTouches: [skipTouch] })
    raw.onTouchEnd.mock.calls[0][0]({ changedTouches: [skipTouch] })
    expect(startEngine).toHaveBeenCalledTimes(2)
    expect(destroyEngine).toHaveBeenCalledOnce()
    destroyEngine.mockClear()
    expect(raw.startAccelerometer).toHaveBeenCalledWith(
      expect.objectContaining({ interval: 'game' }),
    )
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()

    raw.onHide.mock.calls[0][0]()
    expect(shareCard()).toEqual({ title, imageUrl: 'share-friend.png' })
    raw.onShow.mock.calls[0][0]()
    expect(startEngine).toHaveBeenCalledTimes(2)
    expect(destroyEngine).not.toHaveBeenCalled()
    expect(raw.onShareAppMessage).toHaveBeenCalledOnce()
    expect(raw.onShareTimeline).toHaveBeenCalledOnce()
    expect(raw.showShareMenu).toHaveBeenCalledOnce()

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
    expect(raw.offShareAppMessage).toHaveBeenCalledExactlyOnceWith(shareCard)
    expect(raw.offShareTimeline).toHaveBeenCalledExactlyOnceWith(timelineCard)
    expect(raw.offWindowResize).toHaveBeenCalledWith(raw.onWindowResize.mock.calls[0][0])
    expect(raw.stopAccelerometer).toHaveBeenCalledTimes(1)
    expect(resetGravityTilt.mock.invocationCallOrder[0]).toBeLessThan(
      destroyEngine.mock.invocationCallOrder[0],
    )
  })

  it('keeps friend sharing available when the host rejects the timeline menu', () => {
    const { raw, wxApi } = createWxHarness()
    const error = new Error('menu unavailable')
    raw.showShareMenu.mockImplementationOnce(() => {
      throw error
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const handle = startMiniGame(wxApi)
    expect(warn).toHaveBeenCalledWith('WeChat share menu unavailable', error)
    expect(raw.showShareMenu).toHaveBeenLastCalledWith(
      expect.objectContaining({ menus: ['shareAppMessage'] }),
    )
    expect(raw.requestAnimationFrame).toHaveBeenCalledOnce()
    handle.destroy()
    expect(raw.offShareAppMessage).toHaveBeenCalledWith(raw.onShareAppMessage.mock.calls[0][0])
  })

  it('enables just the friend menu on hosts without timeline support', () => {
    const { raw, wxApi } = createWxHarness()
    delete wxApi.onShareTimeline
    const handle = startMiniGame(wxApi)
    expect(raw.showShareMenu).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ menus: ['shareAppMessage'] }),
    )
    handle.destroy()
    expect(raw.offShareTimeline).not.toHaveBeenCalled()
  })

  it('routes tilt and reset to the current engine across a restart', () => {
    const { raw, wxApi } = createWxHarness()
    let now = 123
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const startEngine = vi.spyOn(BubbleStarEngine.prototype, 'start')
    const setGravityTilt = vi.spyOn(BubbleStarEngine.prototype, 'setGravityTilt')
    const resetGravityTilt = vi.spyOn(BubbleStarEngine.prototype, 'resetGravityTilt')
    const handle = startMiniGame(wxApi)
    const layout = calculateMiniGameLayout({
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
    })
    const tap = (region: { x: number; y: number; width: number; height: number }) => {
      const touch = {
        identifier: 1,
        clientX: region.x + region.width / 2,
        clientY: region.y + region.height / 2,
      }
      raw.onTouchStart.mock.calls[0][0]({ changedTouches: [touch] })
      raw.onTouchEnd.mock.calls[0][0]({ changedTouches: [touch] })
    }

    tap(layout.startButton)
    tap(layout.utilityBar)
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    const firstEngine = startEngine.mock.instances[1] as BubbleStarEngine
    raw.onAccelerometerChange.mock.calls[0][0]({
      x: Math.sin((13 * Math.PI) / 180),
      y: -Math.cos((13 * Math.PI) / 180),
      z: 0,
    })
    expect(setGravityTilt).toHaveBeenNthCalledWith(1, (15 * Math.PI) / 180, 123)
    expect(setGravityTilt.mock.contexts[0]).toBe(firstEngine)
    now = 1_123
    raw.onAccelerometerChange.mock.calls[0][0]({ x: 0, y: -1, z: 0 })
    expect(setGravityTilt).toHaveBeenNthCalledWith(2, 0, 1_123)
    expect(setGravityTilt.mock.contexts[1]).toBe(firstEngine)

    ;(firstEngine as unknown as { events: BubbleStarEngineEvents }).events.onGameOver()
    tap(layout.restartButton)
    const secondEngine = startEngine.mock.instances[2] as BubbleStarEngine
    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    now = 456
    raw.onAccelerometerChange.mock.calls[0][0]({
      x: -Math.sin((13 * Math.PI) / 180),
      y: -Math.cos((13 * Math.PI) / 180),
      z: 0,
    })
    expect(setGravityTilt).toHaveBeenNthCalledWith(3, (-15 * Math.PI) / 180, 456)
    expect(setGravityTilt.mock.contexts[2]).toBe(secondEngine)

    resetGravityTilt.mockClear()
    raw.onHide.mock.calls[0][0]()
    expect(resetGravityTilt).toHaveBeenCalledTimes(2)
    expect(resetGravityTilt.mock.contexts).toEqual([secondEngine, secondEngine])

    raw.onShow.mock.calls[0][0]()
    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    now = 789
    raw.onAccelerometerChange.mock.calls[0][0]({
      x: Math.sin((13 * Math.PI) / 180),
      y: -Math.cos((13 * Math.PI) / 180),
      z: 0,
    })
    expect(setGravityTilt).toHaveBeenNthCalledWith(4, (15 * Math.PI) / 180, 789)
    expect(setGravityTilt.mock.contexts[3]).toBe(secondEngine)
    handle.destroy()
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
