import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RegisterSWOptions } from 'virtual:pwa-register/react'
import { usePwaUpdate } from './usePwaUpdate'

const sw = vi.hoisted(() => ({
  needRefresh: false,
  updateServiceWorker: vi.fn<() => Promise<void>>(),
  registerOptions: undefined as RegisterSWOptions | undefined,
}))

let serviceWorker: EventTarget
const reload = vi.fn()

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
    reload.mockClear()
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

  it('checks on registration, foreground, reconnect and hourly, then detaches on unmount', async () => {
    const update = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const registration = { active: {}, update } as unknown as ServiceWorkerRegistration
    const { result, unmount } = renderHook(() => usePwaUpdate(reload))
    await act(async () => sw.registerOptions?.onRegisteredSW?.('/sw.js', registration))
    expect(update).toHaveBeenCalledOnce()
    expect(result.current.updateAvailable).toBe(false)

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(update).toHaveBeenCalledOnce()
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('online'))
    expect(update).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(update).toHaveBeenCalledTimes(3)
    window.dispatchEvent(new Event('online'))
    expect(update).toHaveBeenCalledTimes(4)
    unmount()
    await vi.advanceTimersByTimeAsync(3_600_000)
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).toHaveBeenCalledTimes(4)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('skips checks while offline, installing or waiting', () => {
    const update = vi.fn()
    const registration = { active: {}, installing: {}, update }
    renderHook(() => usePwaUpdate(reload))
    act(() =>
      sw.registerOptions?.onRegisteredSW?.(
        '/sw.js',
        registration as unknown as ServiceWorkerRegistration,
      ),
    )
    Object.assign(registration, { installing: null, waiting: {} })
    window.dispatchEvent(new Event('online'))
    Object.assign(registration, { waiting: null })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).not.toHaveBeenCalled()
  })

  it('waits for consent when another tab activates the update', async () => {
    const { result } = renderHook(() => usePwaUpdate(reload))
    act(() => sw.registerOptions?.onNeedReload?.())
    expect(result.current.updateAvailable).toBe(true)
    expect(reload).not.toHaveBeenCalled()
    await act(() => result.current.applyUpdate())
    expect(reload).toHaveBeenCalledOnce()
    expect(sw.updateServiceWorker).not.toHaveBeenCalled()
  })

  it('exposes a waiting service worker as an available update', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate(reload))
    expect(result.current.updateAvailable).toBe(true)
  })

  it('dismisses the update only in hook memory', () => {
    const setItem = vi.spyOn(localStorage, 'setItem')
    const removeItem = vi.spyOn(localStorage, 'removeItem')
    const clearStorage = vi.spyOn(localStorage, 'clear')
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate(reload))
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
    const { result } = renderHook(() => usePwaUpdate(reload))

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
    expect(addEventListener).toHaveBeenCalledWith('controllerchange', expect.any(Function))
    expect(addEventListener.mock.invocationCallOrder[0]).toBeLessThan(
      sw.updateServiceWorker.mock.invocationCallOrder[0],
    )
    expect(resolved).toBe(false)

    await act(async () => {
      serviceWorker.dispatchEvent(new Event('controllerchange'))
      await updatePromise
    })

    const listener = addEventListener.mock.calls[0][1]
    expect(reload).toHaveBeenCalledOnce()
    expect(resolved).toBe(true)
    expect(removeEventListener).toHaveBeenCalledWith('controllerchange', listener)
    expect(clearTimeout).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('allows a retry when worker takeover times out after 10 seconds', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const removeEventListener = vi.spyOn(serviceWorker, 'removeEventListener')
    const clearTimeout = vi.spyOn(globalThis, 'clearTimeout')
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate(reload))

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

    expect(result.current.updateAvailable).toBe(true)
    expect(result.current.updateStatus).toBe('failed')
    expect(reload).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith('PWA update failed', expect.any(Error))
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
    const { result } = renderHook(() => usePwaUpdate(reload))
    expect(result.current.updateAvailable).toBe(true)

    await act(() => result.current.applyUpdate())

    expect(result.current.updateAvailable).toBe(true)
    expect(result.current.updateStatus).toBe('failed')
    expect(reload).not.toHaveBeenCalled()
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
    const { result } = renderHook(() => usePwaUpdate(reload))

    await act(() => result.current.applyUpdate())

    expect(result.current.updateAvailable).toBe(true)
    expect(result.current.updateStatus).toBe('failed')
    expect(reload).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith('PWA update failed', expect.any(Error))
    expect(sw.updateServiceWorker).not.toHaveBeenCalled()
  })

  it('deduplicates concurrent update requests while takeover is pending', async () => {
    const { result } = renderHook(() => usePwaUpdate(reload))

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
    renderHook(() => usePwaUpdate(reload))
    const error = new Error('registration failed')
    expect(() => sw.registerOptions?.onRegisterError?.(error)).not.toThrow()
    expect(consoleError).toHaveBeenCalledWith('PWA registration failed', error)
  })
})
