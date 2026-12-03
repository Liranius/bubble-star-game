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
const pose = (degrees: number) => ({
  x: -Math.sin((degrees * Math.PI) / 180),
  y: Math.cos((degrees * Math.PI) / 180),
  z: 0,
})

describe('requestDeviceMotionPermission', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns unsupported when both sensor APIs are absent', async () => {
    vi.stubGlobal('DeviceOrientationEvent', undefined)
    vi.stubGlobal('DeviceMotionEvent', undefined)

    await expect(requestDeviceMotionPermission()).resolves.toBe('unsupported')
  })

  it('requests permission from an orientation-only browser', async () => {
    vi.stubGlobal('DeviceMotionEvent', undefined)
    const requestPermission = vi.fn().mockResolvedValue('granted')
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
    await expect(requestDeviceMotionPermission()).resolves.toBe('granted')
    expect(requestPermission).toHaveBeenCalledOnce()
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

  it.each([1, -1])(
    'matches mini game gravity thresholds, filtering and strength in direction %i',
    (side) => {
      const onTilt = vi.fn()
      const now = vi.spyOn(performance, 'now')
      renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
      const sample = (degrees: number, time: number) => {
        now.mockReturnValue(time)
        act(() => {
          window.dispatchEvent(motionEvent(pose(degrees * side)))
        })
      }
      sample(10, 0)
      sample(20, 5)
      expect(onTilt).not.toHaveBeenCalled()
      sample(20, 250)
      sample(10, 450)
      expect(onTilt).toHaveBeenCalledExactlyOnceWith((side * Math.PI) / 12, 250)
      sample(0, 650)
      expect(onTilt).toHaveBeenLastCalledWith(0, 650)
      sample(-22, 900)
      expect(onTilt).toHaveBeenLastCalledWith((-side * Math.PI) / 12, 900)
    },
  )

  it('normalizes reversed sensor axes without reversing the tilt direction', () => {
    const onTilt = vi.fn()
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
    const { x, y, z } = pose(20)
    act(() => {
      window.dispatchEvent(motionEvent({ x: -x, y: -y, z }))
    })
    expect(onTilt).toHaveBeenCalledWith(Math.PI / 12, expect.any(Number))
  })

  it('uses orientation only when gravity samples are unavailable', () => {
    const onTilt = vi.fn()
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
    const orientation = Object.assign(new Event('deviceorientation'), { gamma: 20 })
    act(() => {
      window.dispatchEvent(orientation)
      window.dispatchEvent(motionEvent(pose(-25), 60))
      window.dispatchEvent(orientation)
    })
    expect(onTilt.mock.calls.map(([a]) => a)).toEqual([Math.PI / 12, -Math.PI / 12])
  })

  it('returns upright when valid acceleration is stale for 500ms', async () => {
    vi.useFakeTimers()
    const onTilt = vi.fn()
    const now = vi.spyOn(performance, 'now')
    now.mockReturnValue(0)
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
    await act(() => window.dispatchEvent(motionEvent(pose(18))))

    now.mockReturnValue(500)
    await act(() => vi.advanceTimersByTime(500))

    expect(onTilt.mock.calls.map(([angle, at]) => [angle, at])).toEqual([
      [Math.PI / 12, 0],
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
