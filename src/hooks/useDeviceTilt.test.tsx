import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  requestDeviceMotionPermission,
  useDeviceTilt,
} from './useDeviceTilt'

const motionEvent = (gravity: { x: number | null; y: number | null; z: number | null }) => {
  const event = new Event('devicemotion')
  Object.defineProperties(event, {
    acceleration: { value: { x: 99, y: 99, z: 99 } },
    accelerationIncludingGravity: { value: gravity },
  })
  return event
}

const physicalRoll = (degrees: number) => ({
  x: -Math.sin(degrees * Math.PI / 180) * 9.80665,
  y: Math.cos(degrees * Math.PI / 180) * 9.80665,
  z: 0,
})

describe('requestDeviceMotionPermission', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns unsupported when DeviceMotionEvent is absent', async () => {
    vi.stubGlobal('DeviceMotionEvent', undefined)

    await expect(requestDeviceMotionPermission()).resolves.toBe('unsupported')
  })

  it.each(['granted', 'denied'] as const)(
    'maps an explicit %s permission result',
    async (permission) => {
      vi.stubGlobal('DeviceMotionEvent', class {
        static requestPermission = vi.fn().mockResolvedValue(permission)
      })

      await expect(requestDeviceMotionPermission()).resolves.toBe(permission)
    },
  )

  it('returns granted when the constructor has no permission API', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {})

    await expect(requestDeviceMotionPermission()).resolves.toBe('granted')
  })

  it('maps a rejected permission request to denied', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {
      static requestPermission = vi.fn().mockRejectedValue(new Error('permission failed'))
    })

    await expect(requestDeviceMotionPermission()).resolves.toBe('denied')
  })

  it('maps a synchronous permission error to denied', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {
      static requestPermission = vi.fn(() => {
        throw new Error('permission crashed')
      })
    })

    await expect(requestDeviceMotionPermission()).resolves.toBe('denied')
  })
})

describe('useDeviceTilt', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('maps physical right-edge-down and left-edge-down poses using the performance clock', () => {
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const now = vi.spyOn(performance, 'now')
    renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset }))

    now.mockReturnValue(123)
    act(() => {
      window.dispatchEvent(motionEvent(physicalRoll(10)))
    })
    now.mockReturnValue(456)
    act(() => {
      window.dispatchEvent(motionEvent(physicalRoll(-10)))
    })

    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 30, 6)
    expect(onTilt.mock.calls[0][1]).toBe(123)
    expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 30, 6)
    expect(onTilt.mock.calls[1][1]).toBe(456)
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
    renderHook(() => useDeviceTilt({
      enabled: true,
      onTilt: firstOnTilt,
      onReset: vi.fn(),
    }))
    renderHook(() => useDeviceTilt({
      enabled: true,
      onTilt: secondOnTilt,
      onReset: vi.fn(),
    }))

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
    const view = renderHook(
      ({ enabled }) => useDeviceTilt({ enabled, onTilt: vi.fn(), onReset }),
      { initialProps: { enabled: true } },
    )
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

    expect(() => renderHook(() => useDeviceTilt({
      enabled: true,
      onTilt: vi.fn(),
      onReset,
      onUnavailable,
    }))).not.toThrow()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onUnavailable).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalledWith('devicemotion', expect.any(Function))
  })
})
