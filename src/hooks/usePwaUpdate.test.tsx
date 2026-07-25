import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePwaUpdate } from './usePwaUpdate'

const sw = vi.hoisted(() => ({
  needRefresh: false,
  setNeedRefresh: vi.fn(),
  updateServiceWorker: vi.fn<() => Promise<void>>(),
  registerOptions: undefined as { onRegisterError?: (error: unknown) => void } | undefined,
}))

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: typeof sw.registerOptions) => {
    sw.registerOptions = options
    return {
      needRefresh: [sw.needRefresh, sw.setNeedRefresh],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: sw.updateServiceWorker,
    }
  },
}))

describe('usePwaUpdate', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    sw.needRefresh = false
    sw.setNeedRefresh.mockReset()
    sw.updateServiceWorker.mockReset()
    sw.updateServiceWorker.mockResolvedValue()
    sw.registerOptions = undefined
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('exposes a waiting service worker as an available update', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    expect(result.current.updateAvailable).toBe(true)
  })

  it('dismisses the update only in hook memory', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    act(() => result.current.dismissUpdate())
    expect(result.current.updateAvailable).toBe(false)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('activates the waiting worker and requests a reload', async () => {
    const { result } = renderHook(() => usePwaUpdate())
    await act(() => result.current.applyUpdate())
    expect(sw.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('keeps the current version playable when activation fails', async () => {
    const error = new Error('activation failed')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sw.updateServiceWorker.mockRejectedValue(error)
    const { result } = renderHook(() => usePwaUpdate())

    await act(() => result.current.applyUpdate())

    expect(sw.setNeedRefresh).toHaveBeenCalledWith(false)
    expect(consoleError).toHaveBeenCalledWith('PWA update failed', error)
  })

  it('reports registration failure without throwing into the app', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    renderHook(() => usePwaUpdate())
    const error = new Error('registration failed')
    expect(() => sw.registerOptions?.onRegisterError?.(error)).not.toThrow()
    expect(consoleError).toHaveBeenCalledWith('PWA registration failed', error)
  })
})
