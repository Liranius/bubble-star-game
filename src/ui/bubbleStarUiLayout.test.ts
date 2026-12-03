import { describe, expect, it } from 'vitest'
import { calculateBubbleStarUiLayout, contains, type Rect } from './bubbleStarUiLayout'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'

const overlaps = (left: Rect, right: Rect): boolean =>
  left.x < right.x + right.width &&
  left.x + left.width > right.x &&
  left.y < right.y + right.height &&
  left.y + left.height > right.y

const fitsInside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y >= outer.y &&
  inner.y + inner.height <= outer.y + outer.height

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
    expect(layout.homeSettingsButton.x + layout.homeSettingsButton.width).toBeLessThanOrEqual(
      layout.homeCard.x + layout.homeCard.width,
    )
    expect(layout.settingsButton.width).toBeGreaterThanOrEqual(44)
    expect(layout.settingsButton.height).toBeGreaterThanOrEqual(44)
    expect(layout.utilityBar.x).toBe(layout.safeContent.x)
    expect(layout.utilityBar.width).toBe(layout.safeContent.width)
    expect(layout.utilityBar.height).toBe(44)
    expect(layout.settingsButton.x + layout.settingsButton.width).toBe(
      layout.utilityBar.x + layout.utilityBar.width,
    )
    expect(layout.settingsButton.y).toBe(layout.utilityBar.y)
    expect(layout.mergeItemButton.x).toBe(layout.utilityBar.x)
    expect(layout.mergeItemButton.y).toBe(layout.settingsButton.y)
    expect(layout.mergeItemButton.width).toBe(layout.settingsButton.width)
    expect(overlaps(layout.mergeItemButton, layout.boardFrame)).toBe(false)
    expect(overlaps(layout.boardFrame, layout.utilityBar)).toBe(false)
    expect(layout.settingsDialog.height).toBe(286)
    expect(layout.tutorialButton.y - (layout.previewToggle.y + layout.previewToggle.height)).toBe(
      10,
    )
    expect(layout.previewToggle.y - (layout.soundToggle.y + layout.soundToggle.height)).toBe(10)
    expect(
      contains(layout.settingsDialog, {
        x: layout.closeButton.x,
        y: layout.closeButton.y,
      }),
    ).toBe(true)
    expect(layout.previewToggle.y + layout.previewToggle.height).toBeLessThanOrEqual(
      layout.settingsDialog.y + layout.settingsDialog.height,
    )
  })

  it.each([
    [390, 844, 84],
    [360, 640, 56],
    [320, 480, 56],
  ])('uses compact game-over geometry at %sx%s', (width, height, topReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width,
      height,
      topReserved,
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    const scale = layout.dialog.width / BUBBLE_STAR_UI_DESIGN.layout.maxDialogWidth
    const cardBottom = layout.gameOverScoreCard.y + layout.gameOverScoreCard.height
    const gameOverContent = {
      x: layout.dialog.x + 20 * scale,
      y: layout.dialog.y + 12 * scale,
      width: layout.dialog.width - 40 * scale,
      height: layout.dialog.height - 24 * scale,
    }
    expect(layout.dialog.height).toBeCloseTo(260 * scale)
    expect(layout.gameOverScoreCard.height).toBeCloseTo(64 * scale)
    expect(layout.restartButton.y - cardBottom).toBeCloseTo(24 * scale)
    expect(layout.restartButton.height).toBeGreaterThanOrEqual(44)
    expect(fitsInside(layout.dialog, layout.safeContent)).toBe(true)
    expect(fitsInside(layout.gameOverScoreCard, gameOverContent)).toBe(true)
    expect(fitsInside(layout.gameOverHighScoreCard, gameOverContent)).toBe(true)
    expect(fitsInside(layout.restartButton, gameOverContent)).toBe(true)
  })

  it.each([
    ['left edge', { x: -4, y: 52, width: 84, height: 40 }],
    ['top edge', { x: 296, y: -4, width: 80, height: 72 }],
    ['right edge', { x: 350, y: 52, width: 50, height: 40 }],
    ['bottom edge', { x: 296, y: 820, width: 80, height: 40 }],
    ['visible pipe height', { x: 296, y: 4, width: 80, height: 20 }],
  ])('falls back to the safe top when the capsule crosses the %s', (_label, topRightReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
      topRightReserved,
    })
    expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(390 / 2)
    expect(layout.pipe.y).toBe(0)
    expect(layout.pipe.y + layout.pipe.height).toBeCloseTo(84)
    expect(layout.safeContent.y).toBe(92)
  })

  it('anchors the pipe visible bottom exactly to a valid capsule without shifting it', () => {
    const topRightReserved = { x: 296, y: 52, width: 80, height: 40 }
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
      topRightReserved,
    })
    expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(390 / 2)
    expect(layout.pipe.y).toBe(0)
    expect(layout.pipe.y + layout.pipe.height).toBeCloseTo(
      topRightReserved.y + topRightReserved.height,
    )
    expect(layout.swapButton.y).toBeGreaterThan(layout.pipe.y)
    expect(layout.swapButton.height).toBeGreaterThanOrEqual(44)
    expect(layout.swapButton.x).toBeLessThanOrEqual(layout.pipe.x)
    expect(layout.swapButton.x + layout.swapButton.width).toBeGreaterThanOrEqual(
      layout.pipe.x + layout.pipe.width,
    )
  })

  it.each([
    [375, 667, 56],
    [320, 480, 56],
    [0, 0, 0],
  ])('keeps every rectangle non-negative at %sx%s', (width, height, topReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width,
      height,
      topReserved,
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    for (const value of Object.values(layout)) {
      expect(value.width).toBeGreaterThanOrEqual(0)
      expect(value.height).toBeGreaterThanOrEqual(0)
    }
  })

  it('places two separate score cards inside the game-over dialog', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      topReserved: 84,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
    })
    expect(layout.gameOverScoreCard.x + layout.gameOverScoreCard.width).toBeLessThan(
      layout.gameOverHighScoreCard.x,
    )
    expect(layout.gameOverScoreCard.y).toBe(layout.gameOverHighScoreCard.y)
  })

  it.each([
    [375, 667, 56],
    [320, 480, 56],
  ])('keeps interactive regions accessible and separate at %sx%s', (width, height, topReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width,
      height,
      topReserved,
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
      layout.tutorialButton,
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
    expect(fitsInside(layout.tutorialButton, layout.settingsDialog)).toBe(true)
    expect(overlaps(layout.previewToggle, layout.tutorialButton)).toBe(false)
  })
})
