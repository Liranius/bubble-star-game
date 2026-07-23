import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WAITING_STAR_Y,
  getWaitingStarY,
} from './waitingStarLayout'

describe('getWaitingStarY', () => {
  it.each([
    [24, 70],
    [38, 70],
    [54, 56],
  ])('places radius %s at y=%s', (radius, expected) => {
    expect(getWaitingStarY(radius)).toBe(expected)
  })

  it('keeps the visual edge below a custom danger line', () => {
    const y = getWaitingStarY(54, 100)
    expect(y + 54 + 2).toBeLessThanOrEqual(100)
  })

  it('never moves a fitting star below the default position', () => {
    expect(getWaitingStarY(10)).toBe(DEFAULT_WAITING_STAR_Y)
  })
})
