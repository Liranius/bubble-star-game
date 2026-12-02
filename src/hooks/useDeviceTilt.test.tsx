import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestDeviceMotionPermission, useDeviceTilt } from './useDeviceTilt'

const motionEvent = (
  gravity: { x: number | null; y: number | null; z: number | null },
  gamma: number | null = null,
) => {
  const event = new Event('devicemotion')
  Object.defineProperties(event, {
    acceleration: { value: { x: 99, y: 99, z: 99 } },
    accelerationIncludingGravity: { value: gravity },
    rotationRate: { value: gamma === null ? null : { alpha: -999, beta: 999, gamma } },
  })
  return event
}

// Raw W3C device coordinates: +X points toward the device's right edge.
// accelerationIncludingGravity has negative X when the physical right edge is down.
const WEB_GRAVITY = {
  upright: { x: 0, y: 1, z: 0 },
  right2_9: { x: -0.05059294011157612, y: 0.9987190122338729, z: 0 },
  right3: { x: -0.05233595624294383, y: 0.9986295347545738, z: 0 },
  right5: { x: -0.08715574274765817, y: 0.9961946980917455, z: 0 },
  right6: { x: -0.10452846326765346, y: 0.9945218953682733, z: 0 },
  right10: { x: -0.17364817766693033, y: 0.984807753012208, z: 0 },
  left2_9: { x: 0.05059294011157612, y: 0.9987190122338729, z: 0 },
  left3: { x: 0.05233595624294383, y: 0.9986295347545738, z: 0 },
  left5: { x: 0.08715574274765817, y: 0.9961946980917455, z: 0 },
  left6: { x: 0.10452846326765346, y: 0.9945218953682733, z: 0 },
} as const

describe('requestDeviceMotionPermission', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns unsupported when DeviceMotionEvent is absent', async () => {
    vi.stubGlobal('DeviceMotionEvent', undefined)

    await expect(requestDeviceMotionPermission()).resolves.toBe('unsupported')
  })

  it.each(['granted', 'denied'] as const)(
    'maps an explicit %s permission result',
    async (permission) => {
      vi.stubGlobal(
        'DeviceMotionEvent',
        class {
          static requestPermission = vi.fn().mockResolvedValue(permission)
        },
      )

      await expect(requestDeviceMotionPermission()).resolves.toBe(permission)
    },
  )

  it('returns granted when the constructor has no permission API', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {})

    await expect(requestDeviceMotionPermission()).resolves.toBe('granted')
  })

  it('maps a rejected permission request to denied', async () => {
    vi.stubGlobal(
      'DeviceMotionEvent',
      class {
        static requestPermission = vi.fn().mockRejectedValue(new Error('permission failed'))
      },
    )

    await expect(requestDeviceMotionPermission()).resolves.toBe('denied')
  })

  it('maps a synchronous permission error to denied', async () => {
    vi.stubGlobal(
      'DeviceMotionEvent',
      class {
        static requestPermission = vi.fn(() => {
          throw new Error('permission crashed')
        })
      },
    )

    await expect(requestDeviceMotionPermission()).resolves.toBe('denied')
  })
})

describe('useDeviceTilt', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('maps raw Web right-edge-down and left-edge-down poses to fixed ±20° targets', () => {
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const now = vi.spyOn(performance, 'now')
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset }))

    now.mockReturnValue(123)
    act(() => {
      window.dispatchEvent(motionEvent(WEB_GRAVITY.right6))
    })
    now.mockReturnValue(456)
    act(() => {
      window.dispatchEvent(motionEvent(WEB_GRAVITY.left6))
    })

    expect(WEB_GRAVITY.right6.x).toBeLessThan(0)
    expect(WEB_GRAVITY.left6.x).toBeGreaterThan(0)
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 9, 10)
    expect(onTilt.mock.calls[0][1]).toBe(123)
    expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 9, 10)
    expect(onTilt.mock.calls[1][1]).toBe(456)
  })

  it('enters at ±5°, exits only inside ±3°, and does not emit duplicates', () => {
    const onTilt = vi.fn()
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))

    act(() => {
      window.dispatchEvent(motionEvent(WEB_GRAVITY.right5))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.right10))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.right3))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.right2_9))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.left5))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.left3))
      window.dispatchEvent(motionEvent(WEB_GRAVITY.left2_9))
    })

    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([Math.PI / 9, 0, -Math.PI / 9, 0])
  })

  it('uses standard rotationRate.gamma prediction instead of legacy alpha', async () => {
    const onTilt = vi.fn()
    const now = vi.spyOn(performance, 'now')
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))

    now.mockReturnValue(0)
    await act(() => window.dispatchEvent(motionEvent(WEB_GRAVITY.upright, 60)))
    now.mockReturnValue(100)
    await act(() => window.dispatchEvent(motionEvent({ x: null, y: null, z: null }, 60)))

    expect(onTilt).toHaveBeenCalledOnce()
    expect(onTilt).toHaveBeenCalledWith(Math.PI / 9, 100)
  })

  it('falls back to accelerometer-only state changes when rotationRate is absent', async () => {
    const onTilt = vi.fn()
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))

    await act(() => window.dispatchEvent(motionEvent(WEB_GRAVITY.right6)))

    expect(onTilt).toHaveBeenCalledOnce()
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 9, 10)
  })

  it('returns upright when valid acceleration is stale for 500ms', async () => {
    vi.useFakeTimers()
    const onTilt = vi.fn()
    const now = vi.spyOn(performance, 'now')
    now.mockReturnValue(0)
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
    await act(() => window.dispatchEvent(motionEvent(WEB_GRAVITY.right6)))

    now.mockReturnValue(500)
    await act(() => vi.advanceTimersByTime(500))

    expect(onTilt.mock.calls.map(([angle, at]) => [angle, at])).toEqual([
      [Math.PI / 9, 0],
      [0, 500],
    ])
  })

  it('ignores direct acceleration and invalid gravity samples', () => {
    const onTilt = vi.fn()
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))

    act(() => {
      window.dispatchEvent(motionEvent({ x: null, y: 9.8, z: 0 }))
    })

    expect(onTilt).not.toHaveBeenCalled()
  })

  it('keeps callbacks fresh without registering another listener', () => {
    const firstOnTilt = vi.fn()
    const secondOnTilt = vi.fn()
    const firstOnReset = vi.fn()
    const secondOnReset = vi.fn()
    const add = vi.spyOn(window, 'addEventListener')
    const view = renderHook(
      ({ onTilt, onReset }) => useDeviceTilt({ enabled: true, onTilt, onReset }),
      { initialProps: { onTilt: firstOnTilt, onReset: firstOnReset } },
    )

    view.rerender({ onTilt: secondOnTilt, onReset: secondOnReset })
    act(() => {
      window.dispatchEvent(motionEvent({ x: 4.903325, y: 8.492809, z: 0 }))
    })

    expect(firstOnTilt).not.toHaveBeenCalled()
    expect(secondOnTilt).toHaveBeenCalledOnce()
    expect(add.mock.calls.filter(([type]) => type === 'devicemotion')).toHaveLength(1)
    view.unmount()
    expect(firstOnReset).not.toHaveBeenCalled()
    expect(secondOnReset).toHaveBeenCalledOnce()
  })

  it('keeps mounted hook instances isolated', () => {
    const firstOnTilt = vi.fn()
    const secondOnTilt = vi.fn()
    renderHook(() =>
      useDeviceTilt({
        enabled: true,
        onTilt: firstOnTilt,
        onReset: vi.fn(),
      }),
    )
    renderHook(() =>
      useDeviceTilt({
        enabled: true,
        onTilt: secondOnTilt,
        onReset: vi.fn(),
      }),
    )

    act(() => {
      window.dispatchEvent(motionEvent({ x: 4.903325, y: 8.492809, z: 0 }))
    })

    expect(firstOnTilt).toHaveBeenCalledOnce()
    expect(secondOnTilt).toHaveBeenCalledOnce()
  })

  it('resets on disable and cleanup while removing the same registered listener', () => {
    const onReset = vi.fn()
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const view = renderHook(({ enabled }) => useDeviceTilt({ enabled, onTilt: vi.fn(), onReset }), {
      initialProps: { enabled: true },
    })
    const firstListener = add.mock.calls.find(([type]) => type === 'devicemotion')?.[1]

    view.rerender({ enabled: false })

    expect(firstListener).toBeDefined()
    expect(remove).toHaveBeenCalledWith('devicemotion', firstListener)
    expect(onReset).toHaveBeenCalledOnce()

    view.rerender({ enabled: true })
    const devicemotionAdds = add.mock.calls.filter(([type]) => type === 'devicemotion')
    const secondListener = devicemotionAdds[1]?.[1]
    view.unmount()

    expect(secondListener).toBeDefined()
    expect(remove).toHaveBeenCalledWith('devicemotion', secondListener)
    expect(onReset).toHaveBeenCalledTimes(2)
  })

  it('resets and reports unavailable when listener registration throws', () => {
    const onReset = vi.fn()
    const onUnavailable = vi.fn()
    const originalAdd = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'devicemotion') throw new Error('motion registration blocked')
      return originalAdd(type, listener, options)
    })
    const remove = vi.spyOn(window, 'removeEventListener')

    expect(() =>
      renderHook(() =>
        useDeviceTilt({
          enabled: true,
          onTilt: vi.fn(),
          onReset,
          onUnavailable,
        }),
      ),
    ).not.toThrow()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onUnavailable).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalledWith('devicemotion', expect.any(Function))
  })
})
