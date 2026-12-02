import { useLayoutEffect, type RefObject } from 'react'

const CANVAS_RATIO = 420 / 640
const MAX_CARD_WIDTH = 440
const FALLBACK_PROPERTY = '--game-card-fallback-width'

export interface GameCardFallbackGeometry {
  slotWidth: number
  slotHeight: number
  borderLeft: number
  borderRight: number
  borderTop: number
  borderBottom: number
}

export const calculateGameCardFallbackWidth = ({
  slotWidth,
  slotHeight,
  borderLeft,
  borderRight,
  borderTop,
  borderBottom,
}: GameCardFallbackGeometry): number => {
  const horizontalBorders = borderLeft + borderRight
  const verticalBorders = borderTop + borderBottom
  const heightFit = (slotHeight - verticalBorders) * CANVAS_RATIO + horizontalBorders

  return Math.max(0, Math.min(slotWidth, MAX_CARD_WIDTH, heightFit))
}

interface UseGameCardFallbackSizeOptions {
  enabled: boolean
  slotRef: RefObject<HTMLElement | null>
  cardRef: RefObject<HTMLElement | null>
}

const pixels = (value: string): number => Number.parseFloat(value) || 0

export const useGameCardFallbackSize = ({
  enabled,
  slotRef,
  cardRef,
}: UseGameCardFallbackSizeOptions): void => {
  useLayoutEffect(() => {
    const supportsContainerUnits =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('width', '1cqw')
    if (!enabled || supportsContainerUnits) return

    const slot = slotRef.current
    const card = cardRef.current
    if (!slot || !card) return

    const update = () => {
      const slotRect = slot.getBoundingClientRect()
      const slotStyle = window.getComputedStyle(slot)
      const cardStyle = window.getComputedStyle(card)
      const slotWidth =
        slotRect.width -
        pixels(slotStyle.borderLeftWidth) -
        pixels(slotStyle.borderRightWidth) -
        pixels(slotStyle.paddingLeft) -
        pixels(slotStyle.paddingRight)
      const slotHeight =
        slotRect.height -
        pixels(slotStyle.borderTopWidth) -
        pixels(slotStyle.borderBottomWidth) -
        pixels(slotStyle.paddingTop) -
        pixels(slotStyle.paddingBottom)
      const width = calculateGameCardFallbackWidth({
        slotWidth,
        slotHeight,
        borderLeft: pixels(cardStyle.borderLeftWidth),
        borderRight: pixels(cardStyle.borderRightWidth),
        borderTop: pixels(cardStyle.borderTopWidth),
        borderBottom: pixels(cardStyle.borderBottomWidth),
      })

      card.style.setProperty(FALLBACK_PROPERTY, `${width}px`)
    }

    update()

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(update)
      resizeObserver.observe(slot)
    } else {
      window.addEventListener('resize', update)
    }

    return () => {
      resizeObserver?.disconnect()
      if (!resizeObserver) window.removeEventListener('resize', update)
      card.style.removeProperty(FALLBACK_PROPERTY)
    }
  }, [cardRef, enabled, slotRef])
}
