import { describe, expect, it } from 'vitest'
import {
  calculateBubbleStarUiLayout,
  contains,
  type Rect,
} from './bubbleStarUiLayout'

const overlaps = (left: Rect, right: Rect): boolean =>
  left.x < right.x + right.width
  && left.x + left.width > right.x
  && left.y < right.y + right.height
  && left.y + left.height > right.y

const fitsInside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x
  && inner.x + inner.width <= outer.x + outer.width
  && inner.y >= outer.y
  && inner.y + inner.height <= outer.y + outer.height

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
    expect(layout.settingsDialog.height).toBe(224)
    expect(layout.previewToggle.y - (layout.soundToggle.y + layout.soundToggle.height)).toBe(10)
    expect(contains(layout.settingsDialog, {
      x: layout.closeButton.x,
      y: layout.closeButton.y,
    })).toBe(true)
    expect(layout.previewToggle.y + layout.previewToggle.height)
      .toBeLessThanOrEqual(layout.settingsDialog.y + layout.settingsDialog.height)
    expect(layout.dialog.height).toBe(350)
  })

  it('clamps a top-right exclusion to the viewport before placing the HUD', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
      topRightReserved: { x: 296, y: 52, width: 120, height: 32 },
    })

    expect(layout.pipe.y).toBe(0)
    expect(layout.settingsButton.x + layout.settingsButton.width + 8).toBe(296)
    expect(layout.settingsButton.y).toBe(47)
    expect(layout.score.width).toBeGreaterThanOrEqual(44)
    expect(overlaps(layout.swapButton, layout.settingsButton)).toBe(false)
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

  it.each([
    [375, 667, 56],
    [320, 480, 56],
  ])('keeps interactive regions accessible and separate at %sx%s', (
    width,
    height,
    topReserved,
  ) => {
    const layout = calculateBubbleStarUiLayout({
      width, height, topReserved,
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    const interactiveRegions = [
      layout.board,
      layout.swapButton,
      layout.settingsButton,
      layout.homeSettingsButton,
      layout.startButton,
      layout.closeButton,
      layout.soundToggle,
      layout.previewToggle,
      layout.restartButton,
    ]

    for (const region of interactiveRegions) {
      expect(region.width).toBeGreaterThanOrEqual(44)
      expect(region.height).toBeGreaterThanOrEqual(44)
    }
    expect(overlaps(layout.homeSettingsButton, layout.startButton)).toBe(false)
    expect(overlaps(layout.swapButton, layout.settingsButton)).toBe(false)
    expect(overlaps(layout.swapButton, layout.board)).toBe(false)
    expect(overlaps(layout.settingsButton, layout.board)).toBe(false)
    expect(overlaps(layout.closeButton, layout.soundToggle)).toBe(false)
    expect(overlaps(layout.closeButton, layout.previewToggle)).toBe(false)
    expect(overlaps(layout.soundToggle, layout.previewToggle)).toBe(false)
    expect(fitsInside(layout.closeButton, layout.settingsDialog)).toBe(true)
    expect(fitsInside(layout.soundToggle, layout.settingsDialog)).toBe(true)
    expect(fitsInside(layout.previewToggle, layout.settingsDialog)).toBe(true)
  })
})
