import { describe, expect, it } from 'vitest'
import { resolveMiniGameHit } from './hitMap'
import {
  calculateMiniGameLayout,
  contains,
  toBoardPoint,
  type Point,
  type Rect,
} from './layout'

const overlaps = (left: Rect, right: Rect): boolean =>
  left.x < right.x + right.width
  && left.x + left.width > right.x
  && left.y < right.y + right.height
  && left.y + left.height > right.y

describe('calculateMiniGameLayout', () => {
  it('places the true-device HUD beside the WeChat capsule', () => {
    const input = {
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
    }
    const layout = calculateMiniGameLayout(input)

    expect(layout.pipe.y).toBe(0)
    expect(layout.settingsButton.x + layout.settingsButton.width + 8).toBe(296)
    expect(layout.settingsButton.y).toBeGreaterThanOrEqual(input.safeArea.top)
    expect(Math.abs(
      layout.settingsButton.y + layout.settingsButton.height / 2 - (52 + 84) / 2,
    )).toBeLessThanOrEqual(2)
    expect(layout.settingsButton.width).toBeGreaterThanOrEqual(44)
    expect(layout.settingsButton.height).toBeGreaterThanOrEqual(44)
    expect(overlaps(layout.settingsButton, layout.swapButton)).toBe(false)
    expect(layout.score.width).toBeGreaterThanOrEqual(44)
    expect(layout.board.y).toBeGreaterThanOrEqual(
      Math.max(
        layout.pipe.y + layout.pipe.height,
        layout.settingsButton.y + layout.settingsButton.height,
        layout.score.y + layout.score.height,
      ) + 8,
    )
  })

  it('uses preferred left-of-capsule placement at 375x667', () => {
    const input = {
      width: 375,
      height: 667,
      pixelRatio: 2,
      safeArea: { left: 0, top: 20, right: 375, bottom: 667 },
      menuButton: { left: 278, top: 24, right: 367, bottom: 56 },
    }
    const layout = calculateMiniGameLayout(input)

    expect(layout.settingsButton.x + layout.settingsButton.width + 8)
      .toBe(input.menuButton.left)
    expect(layout.settingsButton.width).toBe(44)
    expect(layout.settingsButton.height).toBe(44)
    expect(layout.settingsButton.y).toBeGreaterThanOrEqual(input.safeArea.top)
    expect(Math.abs(
      layout.settingsButton.y + layout.settingsButton.height / 2
        - (input.menuButton.top + input.menuButton.bottom) / 2,
    )).toBeLessThanOrEqual(2)
    expect(overlaps(layout.settingsButton, layout.swapButton)).toBe(false)
  })

  it('falls back below the capsule on a deliberately narrow viewport', () => {
    const input = {
      width: 180,
      height: 480,
      pixelRatio: 2,
      safeArea: { left: 0, top: 20, right: 180, bottom: 460 },
      menuButton: { left: 72, top: 24, right: 172, bottom: 56 },
    }
    const layout = calculateMiniGameLayout(input)

    expect(layout.settingsButton.y).toBeGreaterThanOrEqual(input.menuButton.bottom + 8)
    expect(layout.swapButton.width).toBeGreaterThanOrEqual(44)
    expect(layout.swapButton.height).toBeGreaterThanOrEqual(44)
    expect(overlaps(layout.settingsButton, layout.swapButton)).toBe(false)
    expect(overlaps(layout.settingsButton, layout.board)).toBe(false)
    expect(layout.board.width).toBeGreaterThan(0)
    expect(layout.board.height).toBeGreaterThan(0)
  })

  it('ignores a dimension-valid menu rectangle fully below the viewport', () => {
    const input = {
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 900, right: 383, bottom: 932 },
    }
    const layout = calculateMiniGameLayout(input)

    expect(layout.safeContent.y).toBe(input.safeArea.top + 8)
    expect(layout.board.width).toBeGreaterThan(0)
    expect(layout.board.height).toBeGreaterThan(0)
  })

  it('ignores a partially offscreen menu rectangle that would eliminate content', () => {
    const input = {
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 820, right: 420, bottom: 900 },
    }
    const layout = calculateMiniGameLayout(input)

    expect(layout.safeContent.y).toBe(input.safeArea.top + 8)
    expect(layout.safeContent.height).toBeGreaterThan(0)
    expect(layout.board.width).toBeGreaterThan(0)
    expect(layout.board.height).toBeGreaterThan(0)
    expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)
    for (const rect of Object.values(layout)) {
      for (const value of Object.values(rect)) {
        expect(Number.isFinite(value)).toBe(true)
        expect(value).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it.each([
    { left: 296, top: 52, right: 296, bottom: 84 },
    { left: 296, top: 84, right: 383, bottom: 84 },
    { left: Number.NaN, top: 52, right: 383, bottom: 84 },
    { left: 296, top: Number.POSITIVE_INFINITY, right: 383, bottom: 84 },
  ])('ignores a malformed menu rectangle %#', menuButton => {
    const layout = calculateMiniGameLayout({
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton,
    })

    for (const rect of Object.values(layout)) {
      for (const value of Object.values(rect)) {
        expect(Number.isFinite(value)).toBe(true)
        expect(value).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('keeps the portrait board inside safe content and below the menu', () => {
    const layout = calculateMiniGameLayout({
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
      menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
    })

    expect(layout.safeContent.x).toBeGreaterThanOrEqual(8)
    expect(layout.safeContent.y).toBe(92)
    expect(layout.board.x).toBeGreaterThanOrEqual(layout.safeContent.x)
    expect(layout.board.y).toBeGreaterThan(84)
    expect(layout.board.x + layout.board.width).toBeLessThanOrEqual(
      layout.safeContent.x + layout.safeContent.width,
    )
    expect(layout.board.y + layout.board.height).toBeLessThanOrEqual(
      layout.safeContent.y + layout.safeContent.height,
    )
    expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)
    expect(layout.boardFrame.x).toBeLessThanOrEqual(layout.board.x)
    expect(layout.boardFrame.y).toBeLessThanOrEqual(layout.board.y)
    expect(layout.boardFrame.x + layout.boardFrame.width)
      .toBeGreaterThanOrEqual(layout.board.x + layout.board.width)
    expect(layout.homeSettingsButton.x).toBeGreaterThanOrEqual(layout.homeCard.x)
    expect(layout.homeSettingsButton.x + layout.homeSettingsButton.width)
      .toBeLessThanOrEqual(layout.homeCard.x + layout.homeCard.width)
    expect(layout.gameOverScoreCard.x + layout.gameOverScoreCard.width)
      .toBeLessThan(layout.gameOverHighScoreCard.x)
    expect(layout.gameOverScoreCard.y).toBe(layout.gameOverHighScoreCard.y)
  })

  it('maps viewport touches into design coordinates and clamps outside points', () => {
    const layout = calculateMiniGameLayout({
      width: 420,
      height: 700,
      pixelRatio: 2,
      safeArea: { left: 0, top: 0, right: 420, bottom: 700 },
      menuButton: { left: 330, top: 8, right: 412, bottom: 40 },
    })

    expect(toBoardPoint(layout, {
      x: layout.board.x + layout.board.width / 2,
      y: layout.board.y + layout.board.height / 2,
    })).toEqual({ x: 210, y: 320 })
    expect(toBoardPoint(layout, {
      x: layout.board.x - 100,
      y: layout.board.y + layout.board.height + 100,
    })).toEqual({ x: 0, y: 640 })
  })

  it.each([
    {
      name: '375x667',
      width: 375,
      height: 667,
      safeArea: { left: 0, top: 20, right: 375, bottom: 667 },
      menuButton: { left: 278, top: 24, right: 367, bottom: 56 },
    },
    {
      name: '320x480',
      width: 320,
      height: 480,
      safeArea: { left: 0, top: 20, right: 320, bottom: 460 },
      menuButton: { left: 230, top: 24, right: 312, bottom: 56 },
    },
  ])('fits the board below every top control on $name', input => {
    const layout = calculateMiniGameLayout({ ...input, pixelRatio: 2 })
    const bottom = (value: Rect) => value.y + value.height
    const topControlBottom = Math.max(
      bottom(layout.score),
      bottom(layout.pipe),
      bottom(layout.swapButton),
      bottom(layout.settingsButton),
    )

    expect(layout.board.y).toBeGreaterThanOrEqual(topControlBottom + 8)
    expect(layout.board.x).toBeGreaterThanOrEqual(layout.safeContent.x)
    expect(bottom(layout.board)).toBeLessThanOrEqual(bottom(layout.safeContent))
    expect(layout.board.width).toBeGreaterThan(0)
    expect(layout.board.height).toBeGreaterThan(0)
    expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)

    const designPoint = { x: 105, y: 480 }
    const viewportPoint = {
      x: layout.board.x + designPoint.x * layout.board.width / 420,
      y: layout.board.y + designPoint.y * layout.board.height / 640,
    }
    expect(toBoardPoint(layout, viewportPoint).x).toBeCloseTo(designPoint.x)
    expect(toBoardPoint(layout, viewportPoint).y).toBeCloseTo(designPoint.y)
    expect(resolveMiniGameHit(layout, 'playing', viewportPoint)).toEqual({ kind: 'board' })

    expect(resolveMiniGameHit(layout, 'home', {
      x: layout.startButton.x + layout.startButton.width / 2,
      y: layout.startButton.y + layout.startButton.height / 2,
    })).toEqual({ kind: 'start' })
    expect(resolveMiniGameHit(layout, 'settings', {
      x: layout.soundToggle.x + layout.soundToggle.width / 2,
      y: layout.soundToggle.y + layout.soundToggle.height / 2,
    })).toEqual({ kind: 'toggle-sound' })
    expect(resolveMiniGameHit(layout, 'game-over', {
      x: layout.restartButton.x + layout.restartButton.width / 2,
      y: layout.restartButton.y + layout.restartButton.height / 2,
    })).toEqual({ kind: 'restart' })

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
    expect(contains(layout.settingsDialog, {
      x: layout.closeButton.x,
      y: layout.closeButton.y,
    })).toBe(true)
    expect(layout.previewToggle.y + layout.previewToggle.height)
      .toBeLessThanOrEqual(layout.settingsDialog.y + layout.settingsDialog.height)
  })
})

describe('contains', () => {
  const rect: Rect = { x: 10, y: 20, width: 30, height: 40 }

  it.each<Point>([
    { x: 10, y: 20 },
    { x: 40, y: 60 },
    { x: 25, y: 40 },
  ])('includes points on and inside the rectangle at $x,$y', point => {
    expect(contains(rect, point)).toBe(true)
  })

  it.each<Point>([
    { x: 9.99, y: 20 },
    { x: 10, y: 60.01 },
  ])('excludes points outside the rectangle at $x,$y', point => {
    expect(contains(rect, point)).toBe(false)
  })
})
