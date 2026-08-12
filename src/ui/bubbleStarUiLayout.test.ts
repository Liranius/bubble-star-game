import { describe, expect, it } from 'vitest'
import {
  calculateBubbleStarUiLayout,
  contains,
  type Rect,
} from './bubbleStarUiLayout'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'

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

const expectedLegacyGameOverGeometry = (safeContent: Rect) => {
  const { control, layout } = BUBBLE_STAR_UI_DESIGN
  const scale = Math.max(0, Math.min(
    1,
    safeContent.width / layout.referenceWidth,
    safeContent.height / layout.referenceHeight,
  ))
  const dialogWidth = Math.min(safeContent.width, layout.maxDialogWidth * scale)
  const dialogHeight = Math.min(safeContent.height, layout.dialogHeight * scale)
  const dialog = {
    x: safeContent.x + (safeContent.width - dialogWidth) / 2,
    y: safeContent.y + (safeContent.height - dialogHeight) / 2,
    width: dialogWidth,
    height: dialogHeight,
  }
  const inset = Math.min(dialog.width / 2, dialog.height / 2, 20 * scale)
  const dialogContent = {
    x: dialog.x + inset,
    y: dialog.y + inset,
    width: dialog.width - inset * 2,
    height: dialog.height - inset * 2,
  }
  const restartHeight = Math.max(control.minimumHitSize, control.primaryHeight * scale)
  const restartWidth = Math.max(control.minimumHitSize, dialogContent.width)
  const restartButton = {
    x: dialogContent.x + (dialogContent.width - restartWidth) / 2,
    y: dialogContent.y + Math.max(0, dialogContent.height - restartHeight),
    width: restartWidth,
    height: restartHeight,
  }
  const scoreCardGap = Math.min(dialogContent.width, 10 * scale)
  const scoreCardWidth = Math.max(0, (dialogContent.width - scoreCardGap) / 2)
  const scoreCardY = dialog.y + Math.min(dialog.height, 90 * scale)
  const scoreCardHeight = Math.min(
    Math.max(0, restartButton.y - scoreCardY - 20 * scale),
    64 * scale,
  )
  const gameOverScoreCard = {
    x: dialogContent.x,
    y: scoreCardY,
    width: scoreCardWidth,
    height: scoreCardHeight,
  }

  return {
    dialog,
    restartButton,
    gameOverScoreCard,
    gameOverHighScoreCard: {
      ...gameOverScoreCard,
      x: dialogContent.x + scoreCardWidth + scoreCardGap,
    },
  }
}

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
    expect(layout.utilityBar.x).toBe(layout.safeContent.x)
    expect(layout.utilityBar.width).toBe(layout.safeContent.width)
    expect(layout.utilityBar.height).toBe(44)
    expect(layout.settingsButton.x + layout.settingsButton.width)
      .toBe(layout.utilityBar.x + layout.utilityBar.width)
    expect(layout.settingsButton.y).toBe(layout.utilityBar.y)
    expect(overlaps(layout.boardFrame, layout.utilityBar)).toBe(false)
    expect(layout.settingsDialog.height).toBe(224)
    expect(layout.previewToggle.y - (layout.soundToggle.y + layout.soundToggle.height)).toBe(10)
    expect(contains(layout.settingsDialog, {
      x: layout.closeButton.x,
      y: layout.closeButton.y,
    })).toBe(true)
    expect(layout.previewToggle.y + layout.previewToggle.height)
      .toBeLessThanOrEqual(layout.settingsDialog.y + layout.settingsDialog.height)
  })

  it.each([
    {
      label: '390x844',
      input: {
        width: 390,
        height: 844,
        safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
        topReserved: 84,
      },
    },
    {
      label: '320x480',
      input: {
        width: 320,
        height: 480,
        safeInsets: { top: 20, right: 0, bottom: 20, left: 0 },
        topReserved: 56,
      },
    },
  ])('preserves pre-settings game-over geometry at $label', ({ input }) => {
    const actual = calculateBubbleStarUiLayout(input)
    const expected = expectedLegacyGameOverGeometry(actual.safeContent)

    expect(actual.dialog).toEqual(expected.dialog)
    expect(actual.restartButton).toEqual(expected.restartButton)
    expect(actual.gameOverScoreCard).toEqual(expected.gameOverScoreCard)
    expect(actual.gameOverHighScoreCard).toEqual(expected.gameOverHighScoreCard)
  })

  it.each([
    ['left edge', { x: -4, y: 52, width: 84, height: 40 }],
    ['top edge', { x: 296, y: -4, width: 80, height: 72 }],
    ['right edge', { x: 350, y: 52, width: 50, height: 40 }],
    ['bottom edge', { x: 296, y: 820, width: 80, height: 40 }],
    ['visible pipe height', { x: 296, y: 4, width: 80, height: 20 }],
  ])('falls back to the safe top when the capsule crosses the %s', (
    _label,
    topRightReserved,
  ) => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
      topRightReserved,
    })
    const pipeScale = layout.pipe.width / BUBBLE_STAR_UI_DESIGN.layout.pipeWidth

    expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(390 / 2)
    expect(layout.pipe.y + BUBBLE_STAR_UI_DESIGN.layout.pipeVisibleHeight * pipeScale)
      .toBeCloseTo(84)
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
    const pipeScale = layout.pipe.width / BUBBLE_STAR_UI_DESIGN.layout.pipeWidth

    expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(390 / 2)
    expect(layout.pipe.y + BUBBLE_STAR_UI_DESIGN.layout.pipeVisibleHeight * pipeScale)
      .toBeCloseTo(topRightReserved.y + topRightReserved.height)
    expect(layout.swapButton.height).toBeGreaterThanOrEqual(44)
    expect(layout.swapButton.x).toBeLessThanOrEqual(layout.pipe.x)
    expect(layout.swapButton.x + layout.swapButton.width)
      .toBeGreaterThanOrEqual(layout.pipe.x + layout.pipe.width)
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
