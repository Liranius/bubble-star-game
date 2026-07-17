import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHONE_LANDSCAPE_QUERY, usePhoneLandscape } from './usePhoneLandscape'

describe('usePhoneLandscape', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tracks the exact phone-landscape media query and removes its listener', () => {
    let matches = false
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const media = {
      get matches() { return matches },
      media: PHONE_LANDSCAPE_QUERY,
      addEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener)),
      removeEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener)),
    } as unknown as MediaQueryList
    const matchMedia = vi.fn(() => media)
    vi.stubGlobal('matchMedia', matchMedia)

    const view = renderHook(() => usePhoneLandscape())
    expect(matchMedia).toHaveBeenCalledWith('(orientation: landscape) and (pointer: coarse) and (max-height: 500px)')
    expect(view.result.current).toBe(false)

    act(() => {
      matches = true
      listeners.forEach(listener => listener({ matches: true } as MediaQueryListEvent))
    })
    expect(view.result.current).toBe(true)

    view.unmount()
    expect(media.removeEventListener).toHaveBeenCalledOnce()
  })
})
