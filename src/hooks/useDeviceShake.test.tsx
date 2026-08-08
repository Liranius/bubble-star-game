import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  requestDeviceMotionPermission,
  useDeviceShake,
  type ShakeCommand,
} from './useDeviceShake'

const motionEvent = (
  accelerationX: number | null,
  gravityX: number | null = null,
) => {
  const event = new Event('devicemotion')
  Object.defineProperties(event, {
    acceleration: { value: { x: accelerationX, y: null, z: null } },
    accelerationIncludingGravity: { value: { x: gravityX, y: null, z: null } },
  })
  return event
}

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

describe('useDeviceShake', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('emits one right command for direct acceleration at the strength floor', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    renderHook(() => useDeviceShake({ enabled: true, onShake }))

    act(() => window.dispatchEvent(motionEvent(9)))

    expect(onShake).toHaveBeenCalledOnce()
    expect(onShake).toHaveBeenCalledWith({ direction: 1, strength: 0.75 })
  })

  it('ignores another event inside 1999 ms and accepts one at 2000 ms', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    renderHook(() => useDeviceShake({ enabled: true, onShake }))

    act(() => window.dispatchEvent(motionEvent(12)))
    act(() => {
      vi.advanceTimersByTime(1_999)
      window.dispatchEvent(motionEvent(-12))
    })
    expect(onShake).toHaveBeenCalledOnce()

    act(() => {
      vi.advanceTimersByTime(1)
      window.dispatchEvent(motionEvent(-12))
    })
    expect(onShake).toHaveBeenCalledTimes(2)
    expect(onShake).toHaveBeenLastCalledWith({ direction: -1, strength: 1 })
  })

  it('uses the delta between finite gravity samples', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    renderHook(() => useDeviceShake({ enabled: true, onShake }))

    act(() => window.dispatchEvent(motionEvent(null, 1)))
    act(() => window.dispatchEvent(motionEvent(null, -8)))

    expect(onShake).toHaveBeenCalledOnce()
    expect(onShake).toHaveBeenCalledWith({ direction: -1, strength: 0.75 })
  })

  it('removes the listener while disabled and on unmount', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    const removeEventListener = vi.spyOn(window, 'removeEventListener')
    const view = renderHook(
      ({ enabled }) => useDeviceShake({ enabled, onShake }),
      { initialProps: { enabled: true } },
    )

    view.rerender({ enabled: false })
    act(() => window.dispatchEvent(motionEvent(12)))
    expect(onShake).not.toHaveBeenCalled()
    expect(removeEventListener).toHaveBeenCalledWith('devicemotion', expect.any(Function))

    view.rerender({ enabled: true })
    view.unmount()
    act(() => window.dispatchEvent(motionEvent(12)))
    expect(onShake).not.toHaveBeenCalled()
    expect(removeEventListener).toHaveBeenCalledTimes(2)
  })

  it('clears the cooldown when disabled before re-enabling', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    const view = renderHook(
      ({ enabled }) => useDeviceShake({ enabled, onShake }),
      { initialProps: { enabled: true } },
    )
    act(() => window.dispatchEvent(motionEvent(12)))

    view.rerender({ enabled: false })
    view.rerender({ enabled: true })
    act(() => window.dispatchEvent(motionEvent(-12)))

    expect(onShake).toHaveBeenCalledTimes(2)
    expect(onShake).toHaveBeenLastCalledWith({ direction: -1, strength: 1 })
  })

  it('clears gravity history when disabled before re-enabling', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    const view = renderHook(
      ({ enabled }) => useDeviceShake({ enabled, onShake }),
      { initialProps: { enabled: true } },
    )
    act(() => window.dispatchEvent(motionEvent(null, 5)))

    view.rerender({ enabled: false })
    view.rerender({ enabled: true })
    act(() => window.dispatchEvent(motionEvent(null, -5)))
    expect(onShake).not.toHaveBeenCalled()

    act(() => window.dispatchEvent(motionEvent(null, -14)))
    expect(onShake).toHaveBeenCalledOnce()
    expect(onShake).toHaveBeenCalledWith({ direction: -1, strength: 0.75 })
  })

  it('keeps cooldown state isolated between mounted hooks', () => {
    const firstOnShake = vi.fn<(command: ShakeCommand) => void>()
    const secondOnShake = vi.fn<(command: ShakeCommand) => void>()
    renderHook(() => useDeviceShake({ enabled: true, onShake: firstOnShake }))
    renderHook(() => useDeviceShake({ enabled: true, onShake: secondOnShake }))

    act(() => window.dispatchEvent(motionEvent(12)))

    expect(firstOnShake).toHaveBeenCalledOnce()
    expect(secondOnShake).toHaveBeenCalledOnce()
  })

  it('reports a listener registration failure without throwing or removing an unregistered listener', () => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    const onUnavailable = vi.fn()
    const originalAddEventListener = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'devicemotion') throw new Error('motion registration blocked')
      return originalAddEventListener(type, listener, options)
    })
    const removeEventListener = vi.spyOn(window, 'removeEventListener')
    const hookOptions = { enabled: true, onShake, onUnavailable }

    expect(() => renderHook(() => useDeviceShake(hookOptions))).not.toThrow()
    expect(onUnavailable).toHaveBeenCalledOnce()
    expect(removeEventListener).not.toHaveBeenCalledWith('devicemotion', expect.any(Function))
  })

  it.each([
    ['null', null],
    ['NaN', Number.NaN],
    ['below threshold', 7.99],
  ] as const)('ignores %s direct acceleration', (_label, value) => {
    const onShake = vi.fn<(command: ShakeCommand) => void>()
    renderHook(() => useDeviceShake({ enabled: true, onShake }))

    act(() => window.dispatchEvent(motionEvent(value)))

    expect(onShake).not.toHaveBeenCalled()
  })
})
