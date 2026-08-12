import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D } from './canvas2d'
import { buildStarPoints, drawBubbleStar } from './starDrawing'

const createContext = () => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clip: vi.fn(),
  closePath: vi.fn(),
  ellipse: vi.fn(),
  fill: vi.fn(),
  lineTo: vi.fn(),
  moveTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  restore: vi.fn(),
  rotate: vi.fn(),
  save: vi.fn(),
  scale: vi.fn(),
  stroke: vi.fn(),
  translate: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
}) as unknown as Canvas2D

describe('starDrawing', () => {
  it('builds ten alternating outer and inner star points', () => {
    const points = buildStarPoints(20)

    expect(points).toHaveLength(10)
    expect(Math.hypot(points[0].x, points[0].y)).toBeCloseTo(20)
    expect(Math.hypot(points[1].x, points[1].y)).toBeCloseTo(9.6)
    expect(points[0].y).toBeCloseTo(-20)
  })

  it('draws the bubble before rotating the ten-point star path', () => {
    const context = createContext()

    drawBubbleStar(context, 12, 34, { color: 'coral', tier: 1 }, 0.75, 0.6)

    expect(context.translate).toHaveBeenCalledWith(12, 34)
    expect(context.arc).toHaveBeenCalled()
    expect(context.ellipse).toHaveBeenCalled()
    expect(context.rotate).toHaveBeenCalledWith(0.75)
    expect(vi.mocked(context.arc).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(context.rotate).mock.invocationCallOrder[0])
    expect(vi.mocked(context.ellipse).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(context.rotate).mock.invocationCallOrder[0])
    expect(context.moveTo).toHaveBeenCalledTimes(1)
    expect(context.lineTo).toHaveBeenCalledTimes(9)
    expect(context.closePath).toHaveBeenCalledTimes(1)
    expect(context.save).toHaveBeenCalledTimes(2)
    expect(context.restore).toHaveBeenCalledTimes(2)
  })

  it('adds tier-specific highlight, glow, and sparkle drawing calls', () => {
    const tierOne = createContext()
    const tierTwo = createContext()
    const tierThree = createContext()

    drawBubbleStar(tierOne, 0, 0, { color: 'sky', tier: 1 }, 0)
    drawBubbleStar(tierTwo, 0, 0, { color: 'sky', tier: 2 }, 0)
    drawBubbleStar(tierThree, 0, 0, { color: 'sky', tier: 3 }, 0)

    expect(tierTwo.stroke).toHaveBeenCalledTimes(3)
    expect(tierOne.stroke).toHaveBeenCalledTimes(2)
    expect(vi.mocked(tierThree.arc).mock.calls.length)
      .toBeGreaterThan(vi.mocked(tierOne.arc).mock.calls.length)
    expect(vi.mocked(tierThree.lineTo).mock.calls.length)
      .toBeGreaterThan(vi.mocked(tierOne.lineTo).mock.calls.length)
    expect(tierThree.save).toHaveBeenCalledTimes(vi.mocked(tierThree.restore).mock.calls.length)
  })

  it('scales a merged successor inside balanced canvas state', () => {
    const context = createContext()

    drawBubbleStar(context, 12, 34, { color: 'gold', tier: 2 }, 0.25, 1, 0.64)

    expect(context.scale).toHaveBeenCalledWith(0.64, 0.64)
    expect(context.save).toHaveBeenCalledTimes(vi.mocked(context.restore).mock.calls.length)
  })
})
