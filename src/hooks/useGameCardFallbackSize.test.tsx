import { act, renderHook } from '@testing-library/react'
import type { RefObject } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateGameCardFallbackWidth, useGameCardFallbackSize } from './useGameCardFallbackSize'

const FALLBACK_PROPERTY = '--game-card-fallback-width'

const elementRect = (width: number, height: number): DOMRect => ({
  width,
  height,
  x: 0,
  y: 0,
  top: 0,
  right: width,
  bottom: height,
  left: 0,
  toJSON: () => ({}),
})

const elementRef = (element: HTMLDivElement): RefObject<HTMLDivElement | null> => ({
  current: element,
})

describe('calculateGameCardFallbackWidth', () => {
  it('takes the minimum of slot width, 440px, and the bordered 420:640 height fit', () => {
    expect(
      calculateGameCardFallbackWidth({
        slotWidth: 700,
        slotHeight: 500,
        borderLeft: 8,
        borderRight: 8,
        borderTop: 8,
        borderBottom: 8,
      }),
    ).toBe(333.625)

    expect(
      calculateGameCardFallbackWidth({
        slotWidth: 320,
        slotHeight: 700,
        borderLeft: 5,
        borderRight: 5,
        borderTop: 5,
        borderBottom: 5,
      }),
    ).toBe(320)

    expect(
      calculateGameCardFallbackWidth({
        slotWidth: 1000,
        slotHeight: 1000,
        borderLeft: 8,
        borderRight: 8,
        borderTop: 8,
        borderBottom: 8,
      }),
    ).toBe(440)
  })
})

describe('useGameCardFallbackSize', () => {
  let slot: HTMLDivElement
  let card: HTMLDivElement
  let slotWidth: number
  let slotHeight: number

  beforeEach(() => {
    slot = document.createElement('div')
    card = document.createElement('div')
    slotWidth = 700
    slotHeight = 500
    vi.spyOn(slot, 'getBoundingClientRect').mockImplementation(() =>
      elementRect(slotWidth, slotHeight),
    )
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element) =>
        ({
          borderLeftWidth: element === slot ? '2px' : '8px',
          borderRightWidth: element === slot ? '2px' : '8px',
          borderTopWidth: element === slot ? '2px' : '8px',
          borderBottomWidth: element === slot ? '2px' : '8px',
          paddingLeft: element === slot ? '10px' : '0px',
          paddingRight: element === slot ? '10px' : '0px',
          paddingTop: element === slot ? '6px' : '0px',
          paddingBottom: element === slot ? '6px' : '0px',
        }) as CSSStyleDeclaration,
    )
    vi.stubGlobal('CSS', { supports: vi.fn(() => false) })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('does nothing when container query units are supported', () => {
    const observe = vi.fn()
    vi.stubGlobal('CSS', { supports: vi.fn(() => true) })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe
        disconnect = vi.fn()
        unobserve = vi.fn()
      },
    )

    renderHook(() =>
      useGameCardFallbackSize({
        enabled: true,
        slotRef: elementRef(slot),
        cardRef: elementRef(card),
      }),
    )

    expect(CSS.supports).toHaveBeenCalledWith('width', '1cqw')
    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('')
    expect(observe).not.toHaveBeenCalled()
  })

  it('treats a missing CSS.supports API as requiring the fallback', () => {
    vi.stubGlobal('CSS', {})
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
        unobserve = vi.fn()
      },
    )

    renderHook(() =>
      useGameCardFallbackSize({
        enabled: true,
        slotRef: elementRef(slot),
        cardRef: elementRef(card),
      }),
    )

    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('323.125px')
  })

  it('writes the content-box measurement immediately and on ResizeObserver updates', () => {
    let resizeCallback: ResizeObserverCallback | undefined
    const observe = vi.fn()
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallback = callback
        }
        observe = observe
        disconnect = disconnect
        unobserve = vi.fn()
      },
    )

    const view = renderHook(() =>
      useGameCardFallbackSize({
        enabled: true,
        slotRef: elementRef(slot),
        cardRef: elementRef(card),
      }),
    )

    // Slot content is 676×484 after its borders/padding; the card has 16px borders.
    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('323.125px')
    expect(observe).toHaveBeenCalledWith(slot)

    slotHeight = 600
    act(() => resizeCallback?.([], {} as ResizeObserver))

    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('388.75px')

    view.unmount()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('')
  })

  it('falls back to window resize and removes the listener and variable on cleanup', async () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const addEventListener = vi.spyOn(window, 'addEventListener')
    const removeEventListener = vi.spyOn(window, 'removeEventListener')

    const view = renderHook(() =>
      useGameCardFallbackSize({
        enabled: true,
        slotRef: elementRef(slot),
        cardRef: elementRef(card),
      }),
    )

    expect(addEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
    slotHeight = 600
    await act(() => window.dispatchEvent(new Event('resize')))
    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('388.75px')

    view.unmount()
    expect(removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(card.style.getPropertyValue(FALLBACK_PROPERTY)).toBe('')
  })
})
