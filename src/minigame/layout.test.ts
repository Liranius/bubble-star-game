import { describe, expect, it } from 'vitest'
import {
  calculateMiniGameLayout,
  contains,
  toBoardPoint,
  type Point,
  type Rect,
} from './layout'

describe('calculateMiniGameLayout', () => {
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
