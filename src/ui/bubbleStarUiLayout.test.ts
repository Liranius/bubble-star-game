import { describe, expect, it } from 'vitest'
import { calculateBubbleStarUiLayout } from './bubbleStarUiLayout'

describe('calculateBubbleStarUiLayout', () => {
  it('matches the reference mobile structure at 390x844', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
    })

    expect(layout.safeContent.y).toBe(92)
    expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)
    expect(layout.board.y).toBeGreaterThanOrEqual(layout.pipe.y + layout.pipe.height + 8)
    expect(layout.homeSettingsButton.x).toBeGreaterThanOrEqual(layout.homeCard.x)
    expect(layout.homeSettingsButton.y).toBeGreaterThanOrEqual(layout.homeCard.y)
    expect(layout.homeSettingsButton.x + layout.homeSettingsButton.width)
      .toBeLessThanOrEqual(layout.homeCard.x + layout.homeCard.width)
    expect(layout.settingsButton.width).toBeGreaterThanOrEqual(44)
    expect(layout.settingsButton.height).toBeGreaterThanOrEqual(44)
  })

  it.each([
    [375, 667, 56],
    [320, 480, 56],
    [0, 0, 0],
  ])('keeps every rectangle non-negative at %sx%s', (width, height, topReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width, height, topReserved,
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    for (const value of Object.values(layout)) {
      expect(value.width).toBeGreaterThanOrEqual(0)
      expect(value.height).toBeGreaterThanOrEqual(0)
    }
  })

  it('places two separate score cards inside the game-over dialog', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390, height: 844, topReserved: 84,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
    })
    expect(layout.gameOverScoreCard.x + layout.gameOverScoreCard.width)
      .toBeLessThan(layout.gameOverHighScoreCard.x)
    expect(layout.gameOverScoreCard.y).toBe(layout.gameOverHighScoreCard.y)
  })
})
