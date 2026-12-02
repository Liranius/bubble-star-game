import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHONE_LANDSCAPE_QUERY, usePhoneLandscape } from './usePhoneLandscape'

describe('usePhoneLandscape', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tracks the exact phone-landscape media query and removes its listener', () => {
    let matches = false
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const media = {
      get matches() {
        return matches
      },
      media: PHONE_LANDSCAPE_QUERY,
      addEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      ),
      removeEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
      ),
    } as unknown as MediaQueryList
    const matchMedia = vi.fn(() => media)
    vi.stubGlobal('matchMedia', matchMedia)

    const view = renderHook(() => usePhoneLandscape())
    expect(matchMedia).toHaveBeenCalledWith(
      '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)',
    )
    expect(view.result.current).toBe(false)

    act(() => {
      matches = true
      listeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent))
    })
    expect(view.result.current).toBe(true)

    view.unmount()
    expect(media.removeEventListener).toHaveBeenCalledOnce()
  })

  it('falls back to legacy listeners and removes the subscription', () => {
    let matches = false
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const media = {
      get matches() {
        return matches
      },
      media: PHONE_LANDSCAPE_QUERY,
      addListener: vi.fn((listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      ),
      removeListener: vi.fn((listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
      ),
    } as unknown as MediaQueryList
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => media),
    )

    const view = renderHook(() => usePhoneLandscape())
    expect(view.result.current).toBe(false)
    expect(media.addListener).toHaveBeenCalledOnce()

    act(() => {
      matches = true
      listeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent))
    })
    expect(view.result.current).toBe(true)

    view.unmount()
    expect(media.removeListener).toHaveBeenCalledOnce()
    expect(listeners).toHaveLength(0)
  })

  it('keeps the initial match without throwing when no listener API exists', () => {
    const media = {
      matches: true,
      media: PHONE_LANDSCAPE_QUERY,
    } as MediaQueryList
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => media),
    )

    let view: ReturnType<typeof renderHook<boolean, unknown>> | undefined
    expect(() => {
      view = renderHook(() => usePhoneLandscape())
    }).not.toThrow()
    expect(view?.result.current).toBe(true)
    expect(() => view?.unmount()).not.toThrow()
  })
})
