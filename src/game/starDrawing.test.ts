import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D } from './canvas2d'
import { buildStarPoints, drawBubbleStar } from './starDrawing'

type PaintLogEntry =
  | { kind: 'arc'; start: number; end: number }
  | { kind: 'fill' | 'stroke' | 'rotate' }

interface RecordedGradient {
  stops: Array<{ offset: number; color: string }>
}

const createContext = () => {
  const log: PaintLogEntry[] = []
  const radialGradients: RecordedGradient[] = []
  const context = ({
  arc: vi.fn((_x, _y, _radius, start, end) => {
    log.push({ kind: 'arc', start, end })
  }),
  beginPath: vi.fn(),
  clip: vi.fn(),
  closePath: vi.fn(),
  ellipse: vi.fn(),
  fill: vi.fn(() => log.push({ kind: 'fill' })),
  lineTo: vi.fn(),
  moveTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  restore: vi.fn(),
  rotate: vi.fn(() => log.push({ kind: 'rotate' })),
  save: vi.fn(),
  scale: vi.fn(),
  stroke: vi.fn(() => log.push({ kind: 'stroke' })),
  translate: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => {
    const gradient: RecordedGradient = { stops: [] }
    radialGradients.push(gradient)
    return {
      addColorStop: vi.fn((offset: number, color: string) => {
        gradient.stops.push({ offset, color })
      }),
    }
  }),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  }) as unknown as Canvas2D

  return { context, log, radialGradients }
}

describe('starDrawing', () => {
  it('builds ten alternating outer and inner star points', () => {
    const points = buildStarPoints(20)

    expect(points).toHaveLength(10)
    expect(Math.hypot(points[0].x, points[0].y)).toBeCloseTo(20)
    expect(Math.hypot(points[1].x, points[1].y)).toBeCloseTo(9.6)
    expect(points[0].y).toBeCloseTo(-20)
  })

  it('draws the bubble before rotating the ten-point star path', () => {
    const { context } = createContext()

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
    expect(context.save).toHaveBeenCalledTimes(3)
    expect(context.restore).toHaveBeenCalledTimes(3)
  })

  it('adds tier-specific highlight, glow, and sparkle drawing calls', () => {
    const { context: tierOne } = createContext()
    const { context: tierTwo } = createContext()
    const { context: tierThree } = createContext()

    drawBubbleStar(tierOne, 0, 0, { color: 'sky', tier: 1 }, 0)
    drawBubbleStar(tierTwo, 0, 0, { color: 'sky', tier: 2 }, 0)
    drawBubbleStar(tierThree, 0, 0, { color: 'sky', tier: 3 }, 0)

    expect(tierTwo.stroke).toHaveBeenCalledTimes(4)
    expect(tierOne.stroke).toHaveBeenCalledTimes(3)
    expect(vi.mocked(tierThree.arc).mock.calls.length)
      .toBeGreaterThan(vi.mocked(tierOne.arc).mock.calls.length)
    expect(vi.mocked(tierThree.lineTo).mock.calls.length)
      .toBeGreaterThan(vi.mocked(tierOne.lineTo).mock.calls.length)
    expect(tierThree.save).toHaveBeenCalledTimes(vi.mocked(tierThree.restore).mock.calls.length)
  })

  it('scales a merged successor inside balanced canvas state', () => {
    const { context } = createContext()

    drawBubbleStar(context, 12, 34, { color: 'gold', tier: 2 }, 0.25, 1, 0.64)

    expect(context.scale).toHaveBeenCalledWith(0.64, 0.64)
    expect(context.save).toHaveBeenCalledTimes(vi.mocked(context.restore).mock.calls.length)
  })

  it('uses filled radial gradients without a complete circular outline', () => {
    const { context, log, radialGradients } = createContext()

    drawBubbleStar(context, 0, 0, { color: 'coral', tier: 1 }, 0)

    expect(context.createRadialGradient).toHaveBeenCalledTimes(2)
    expect(radialGradients[0].stops).toEqual(expect.arrayContaining([
      expect.objectContaining({ offset: 0, color: expect.stringContaining('0)') }),
      expect.objectContaining({ offset: expect.closeTo(0.88), color: expect.stringContaining('rgba') }),
      expect.objectContaining({ offset: 1, color: expect.stringContaining('0)') }),
    ]))

    for (const [index, entry] of log.entries()) {
      if (entry.kind !== 'arc' || entry.start !== 0 || entry.end !== Math.PI * 2) continue
      const nextPaint = log.slice(index + 1).find(item => item.kind === 'fill' || item.kind === 'stroke')
      expect(nextPaint?.kind).toBe('fill')
    }
  })

  it('draws exactly two short reflection arcs before rotating the star', () => {
    const { context, log } = createContext()

    drawBubbleStar(context, 0, 0, { color: 'coral', tier: 1 }, 0.4)

    const beforeRotate = log.slice(0, log.findIndex(entry => entry.kind === 'rotate'))
    const partialArcs = beforeRotate
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.kind === 'arc' && entry.end - entry.start < Math.PI)

    expect(partialArcs).toHaveLength(2)
    for (const { index } of partialArcs) {
      const nextPaint = beforeRotate.slice(index + 1)
        .find(item => item.kind === 'fill' || item.kind === 'stroke')
      expect(nextPaint?.kind).toBe('stroke')
    }
  })

  it('falls back to a filled bubble when radial gradients are unavailable', () => {
    const { context, log } = createContext()
    context.createRadialGradient = undefined

    expect(() => drawBubbleStar(context, 0, 0, { color: 'mint', tier: 1 }, 0)).not.toThrow()
    expect(context.fill).toHaveBeenCalled()
    for (const [index, entry] of log.entries()) {
      if (entry.kind !== 'arc' || entry.start !== 0 || entry.end !== Math.PI * 2) continue
      const nextPaint = log.slice(index + 1).find(item => item.kind === 'fill' || item.kind === 'stroke')
      expect(nextPaint?.kind).toBe('fill')
    }
  })
})
