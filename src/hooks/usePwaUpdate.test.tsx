import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePwaUpdate } from './usePwaUpdate'

const sw = vi.hoisted(() => ({
  needRefresh: false,
  updateServiceWorker: vi.fn<() => Promise<void>>(),
  registerOptions: undefined as { onRegisterError?: (error: unknown) => void } | undefined,
}))

let serviceWorker: EventTarget

vi.mock('virtual:pwa-register/react', async () => {
  const { useState } = await import('react')

  return {
    useRegisterSW: (options: typeof sw.registerOptions) => {
      sw.registerOptions = options
      const needRefresh = useState(sw.needRefresh)

      return {
        needRefresh,
        offlineReady: [false, vi.fn()],
        updateServiceWorker: sw.updateServiceWorker,
      }
    },
  }
})

describe('usePwaUpdate', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.useFakeTimers()
    serviceWorker = new EventTarget()
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })
    sw.needRefresh = false
    sw.updateServiceWorker.mockReset()
    sw.updateServiceWorker.mockResolvedValue()
    sw.registerOptions = undefined
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('exposes a waiting service worker as an available update', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    expect(result.current.updateAvailable).toBe(true)
  })

  it('dismisses the update only in hook memory', () => {
    const setItem = vi.spyOn(localStorage, 'setItem')
    const removeItem = vi.spyOn(localStorage, 'removeItem')
    const clearStorage = vi.spyOn(localStorage, 'clear')
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    act(() => result.current.dismissUpdate())
    expect(result.current.updateAvailable).toBe(false)
    expect(setItem).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
    expect(clearStorage).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
  })

  it('resolves an update only after the new worker takes control and cleans up', async () => {
    sw.needRefresh = true
    const addEventListener = vi.spyOn(serviceWorker, 'addEventListener')
    const removeEventListener = vi.spyOn(serviceWorker, 'removeEventListener')
    const clearTimeout = vi.spyOn(globalThis, 'clearTimeout')
    const { result } = renderHook(() => usePwaUpdate())

    let resolved = false
    let updatePromise!: Promise<void>
    act(() => {
      updatePromise = result.current.applyUpdate()
      void updatePromise.then(() => {
        resolved = true
      })
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(sw.updateServiceWorker).toHaveBeenCalledWith(true)
    expect(addEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function),
    )
    expect(addEventListener.mock.invocationCallOrder[0])
      .toBeLessThan(sw.updateServiceWorker.mock.invocationCallOrder[0])
    expect(resolved).toBe(false)

    await act(async () => {
      serviceWorker.dispatchEvent(new Event('controllerchange'))
      await updatePromise
    })

    const listener = addEventListener.mock.calls[0][1]
    expect(resolved).toBe(true)
    expect(removeEventListener).toHaveBeenCalledWith('controllerchange', listener)
    expect(clearTimeout).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the prompt when worker takeover times out after 10 seconds', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const removeEventListener = vi.spyOn(serviceWorker, 'removeEventListener')
    const clearTimeout = vi.spyOn(globalThis, 'clearTimeout')
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())

    let updatePromise!: Promise<void>
    act(() => {
      updatePromise = result.current.applyUpdate()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999)
    })
    expect(result.current.updateAvailable).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await updatePromise
    })

    expect(result.current.updateAvailable).toBe(false)
    expect(consoleError).toHaveBeenCalledWith(
      'PWA update failed',
      expect.any(Error),
    )
    expect(removeEventListener).toHaveBeenCalledOnce()
    expect(clearTimeout).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the current version playable and cleans up when activation fails', async () => {
    const error = new Error('activation failed')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const removeEventListener = vi.spyOn(serviceWorker, 'removeEventListener')
    const clearTimeout = vi.spyOn(globalThis, 'clearTimeout')
    sw.needRefresh = true
    sw.updateServiceWorker.mockRejectedValue(error)
    const { result } = renderHook(() => usePwaUpdate())
    expect(result.current.updateAvailable).toBe(true)

    await act(() => result.current.applyUpdate())

    expect(result.current.updateAvailable).toBe(false)
    expect(consoleError).toHaveBeenCalledWith('PWA update failed', error)
    expect(removeEventListener).toHaveBeenCalledOnce()
    expect(clearTimeout).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('uses the update failure path when the Service Worker container is unavailable', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: undefined,
    })
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())

    await act(() => result.current.applyUpdate())

    expect(result.current.updateAvailable).toBe(false)
    expect(consoleError).toHaveBeenCalledWith(
      'PWA update failed',
      expect.any(Error),
    )
    expect(sw.updateServiceWorker).not.toHaveBeenCalled()
  })

  it('deduplicates concurrent update requests while takeover is pending', async () => {
    const { result } = renderHook(() => usePwaUpdate())

    let first!: Promise<void>
    let second!: Promise<void>
    act(() => {
      first = result.current.applyUpdate()
      second = result.current.applyUpdate()
    })

    expect(sw.updateServiceWorker).toHaveBeenCalledOnce()

    await act(async () => {
      serviceWorker.dispatchEvent(new Event('controllerchange'))
      await Promise.all([first, second])
    })
    expect(sw.updateServiceWorker).toHaveBeenCalledOnce()
  })

  it('reports registration failure without throwing into the app', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    renderHook(() => usePwaUpdate())
    const error = new Error('registration failed')
    expect(() => sw.registerOptions?.onRegisterError?.(error)).not.toThrow()
    expect(consoleError).toHaveBeenCalledWith('PWA registration failed', error)
  })
})
