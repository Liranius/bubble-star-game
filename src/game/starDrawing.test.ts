import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D } from './canvas2d'
import { STAR_COLORS, STAR_TIERS } from './starConfig'
import {
  drawBubbleStar,
  drawBubbleStarEntity,
  drawBubbleStarGlow,
  drawBubbleStarGlyph,
  drawBubbleStarShell,
} from './starDrawing'
import { getStarGlyphScale } from './starGlyph'

type PaintLogEntry =
  | { kind: 'arc'; x: number; y: number; radius: number; start: number; end: number }
  | { kind: 'fill' | 'stroke' | 'rotate' }

interface RecordedGradient {
  stops: Array<{ offset: number; color: string }>
}

const createContext = () => {
  const log: PaintLogEntry[] = []
  const radialGradients: RecordedGradient[] = []
  const context = {
    arc: vi.fn((x, y, radius, start, end) => {
      log.push({ kind: 'arc', x, y, radius, start, end })
    }),
    beginPath: vi.fn(),
    clip: vi.fn(),
    closePath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(() => log.push({ kind: 'fill' })),
    bezierCurveTo: vi.fn(),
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
  } as unknown as Canvas2D

  return { context, log, radialGradients }
}

describe('starDrawing', () => {
  it('keeps five distinct uncolored silhouettes at every tier', () => {
    for (const { tier } of STAR_TIERS) {
      const silhouettes = STAR_COLORS.map(({ id }) => {
        const { context } = createContext()
        drawBubbleStarGlyph(context, 0, 0, { color: id, tier }, 0)
        const starts = vi.mocked(context.moveTo).mock.calls
        const edges = vi.mocked(context.lineTo).mock.calls
        const curves = vi.mocked(context.bezierCurveTo).mock.calls
        expect(starts.length).toBeGreaterThan(0)
        if (id === 'mint' || id === 'sky') {
          expect(curves).toHaveLength(id === 'mint' ? 4 : 8)
          expect(edges).toHaveLength(0)
        }
        return JSON.stringify([starts, edges, curves])
      })
      expect(new Set(silhouettes).size).toBe(5)
    }
  })

  it('keeps gradients and static reflections in the shell but rotation in the glyph', () => {
    const shell = createContext()
    drawBubbleStarShell(shell.context, 12, 34, { color: 'mint', tier: 3 }, 0.8, 0.7)
    expect(shell.context.createRadialGradient).toHaveBeenCalledOnce()
    expect(shell.context.ellipse).toHaveBeenCalledOnce()
    expect(shell.context.rotate).not.toHaveBeenCalled()

    const glyph = createContext()
    drawBubbleStarGlyph(glyph.context, 12, 34, { color: 'mint', tier: 3 }, 0.4, 0.8, 0.7)
    expect(glyph.context.createRadialGradient).not.toHaveBeenCalled()
    expect(glyph.context.ellipse).not.toHaveBeenCalled()
    expect(glyph.context.rotate).toHaveBeenCalledWith(0.4)
  })

  it('composes direct entity as shell followed by rotating glyph', () => {
    const { context, log } = createContext()
    drawBubbleStarEntity(context, 0, 0, { color: 'coral', tier: 1 }, 0.5)
    const rotateIndex = log.findIndex((entry) => entry.kind === 'rotate')
    const firstFillIndex = log.findIndex((entry) => entry.kind === 'fill')
    expect(firstFillIndex).toBeGreaterThanOrEqual(0)
    expect(rotateIndex).toBeGreaterThan(firstFillIndex)
  })

  it('applies caller alpha within the independently saved glyph scope', () => {
    const { context } = createContext()
    const fillAlphas: number[] = []
    context.fill = vi.fn(() => fillAlphas.push(context.globalAlpha))

    drawBubbleStarGlyph(context, 0, 0, { color: 'sky', tier: 2 }, 0.2, 0.42)

    expect(fillAlphas).toEqual([0.42])
    expect(context.save).toHaveBeenCalledOnce()
    expect(context.translate).toHaveBeenCalledWith(0, 0)
    expect(context.scale).toHaveBeenCalledWith(getStarGlyphScale(2), getStarGlyphScale(2))
    expect(context.restore).toHaveBeenCalledOnce()
  })

  it.each([
    ['coral', 5],
    ['gold', 4],
  ] as const)(
    'rounds every tip and valley of the %s star while keeping straight edges',
    (color, tips) => {
      const { context } = createContext()
      drawBubbleStarGlyph(context, 0, 0, { color, tier: 1 }, 0)
      expect(context.moveTo).toHaveBeenCalledOnce()
      expect(context.bezierCurveTo).toHaveBeenCalledTimes(2 * tips)
      expect(context.lineTo).toHaveBeenCalledTimes(2 * tips - 1)
      expect(context.closePath).toHaveBeenCalledOnce()
    },
  )

  it('rotates both halves of the ring with the planet and paints the body between them', () => {
    const { context } = createContext()
    const layers: [Canvas2D['fillStyle'], number][] = []
    context.fill = vi.fn(() => layers.push([context.fillStyle, context.lineWidth]))
    drawBubbleStarGlyph(context, 0, 0, { color: 'grape', tier: 1 }, 0.4)
    expect(context.rotate).toHaveBeenCalledOnce()
    expect(context.rotate).toHaveBeenCalledWith(0.4 - 0.37)
    expect(layers).toEqual([
      ['#d9b8f4', 2.4],
      ['#a779e9', 2.9],
      ['#d9b8f4', 2.4],
    ])
  })

  it('draws the bubble before rotating the ten-point star path', () => {
    const { context } = createContext()

    drawBubbleStar(context, 12, 34, { color: 'coral', tier: 1 }, 0.75, 0.6)

    expect(context.translate).toHaveBeenCalledWith(12, 34)
    expect(context.arc).toHaveBeenCalled()
    expect(context.ellipse).toHaveBeenCalled()
    expect(context.rotate).toHaveBeenCalledWith(0.75)
    expect(vi.mocked(context.arc).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(context.rotate).mock.invocationCallOrder[0],
    )
    expect(vi.mocked(context.ellipse).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(context.rotate).mock.invocationCallOrder[0],
    )
    expect(context.moveTo).toHaveBeenCalledTimes(1)
    expect(context.lineTo).toHaveBeenCalledTimes(9)
    expect(context.closePath).toHaveBeenCalledTimes(1)
    expect(context.save).toHaveBeenCalledTimes(4)
    expect(context.restore).toHaveBeenCalledTimes(4)
  })

  it('keeps the entity radius unchanged and the glow at 1.12 times the tier radius', () => {
    const glow = createContext()
    drawBubbleStarGlow(glow.context, 10, 20, { color: 'coral', tier: 2 })
    expect(glow.context.arc).toHaveBeenCalledWith(0, 0, 38 * 1.12, 0, Math.PI * 2)
    expect(glow.context.save).toHaveBeenCalledTimes(1)
    expect(glow.context.restore).toHaveBeenCalledTimes(1)

    const entity = createContext()
    drawBubbleStarEntity(entity.context, 10, 20, { color: 'coral', tier: 2 }, 0)
    expect(entity.context.arc).toHaveBeenCalledWith(0, 0, 38, 0, Math.PI * 2)
    expect(entity.context.save).toHaveBeenCalledTimes(
      vi.mocked(entity.context.restore).mock.calls.length,
    )
  })

  it('composes the glow before the entity for an isolated star', () => {
    const { context, log } = createContext()

    drawBubbleStar(context, 0, 0, { color: 'mint', tier: 1 }, 0)

    const fullCircles = log.filter(
      (entry) => entry.kind === 'arc' && entry.start === 0 && entry.end === Math.PI * 2,
    )
    expect(fullCircles[0]).toMatchObject({ radius: 24 * 1.12 })
    expect(fullCircles[1]).toMatchObject({ radius: 24 })
  })

  it('makes the bubble film progressively more transparent at larger tiers', () => {
    const edgeAlpha = (tier: 1 | 2 | 3): number => {
      const { context, radialGradients } = createContext()
      drawBubbleStarShell(context, 0, 0, { color: 'sky', tier })
      const edge = radialGradients[0].stops.find((stop) => stop.offset === 0.86)
      const match = edge?.color.match(/,\s*([\d.]+)\)$/)
      return Number(match?.[1])
    }

    expect([edgeAlpha(1), edgeAlpha(2), edgeAlpha(3)]).toEqual([0.2295, 0.1998, 0.1593])
  })

  it('keeps the tier-three shell free of isolated outer sparkles', () => {
    const { context, log } = createContext()

    drawBubbleStarShell(context, 0, 0, { color: 'sky', tier: 3 })

    expect(
      log.filter((entry) => entry.kind === 'arc' && entry.start === 0 && entry.end === Math.PI * 2),
    ).toHaveLength(1)
  })

  it('draws the tier-three glyph without colored shadow bleed', () => {
    const { context } = createContext()
    const fillShadowBlurs: number[] = []
    context.shadowBlur = 0
    context.fill = vi.fn(() => fillShadowBlurs.push(context.shadowBlur))

    drawBubbleStarGlyph(context, 0, 0, { color: 'sky', tier: 3 }, 0)

    expect(fillShadowBlurs).toEqual([0])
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
    expect(radialGradients[0].stops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ offset: 0, color: expect.stringContaining('0)') }),
        expect.objectContaining({
          offset: expect.closeTo(0.88),
          color: expect.stringContaining('rgba'),
        }),
        expect.objectContaining({ offset: 1, color: expect.stringContaining('0)') }),
      ]),
    )

    for (const [index, entry] of log.entries()) {
      if (entry.kind !== 'arc' || entry.start !== 0 || entry.end !== Math.PI * 2) continue
      const nextPaint = log
        .slice(index + 1)
        .find((item) => item.kind === 'fill' || item.kind === 'stroke')
      expect(nextPaint?.kind).toBe('fill')
    }
  })

  it('draws exactly two short reflection arcs before rotating the star', () => {
    const { context, log } = createContext()

    drawBubbleStar(context, 0, 0, { color: 'coral', tier: 1 }, 0.4)

    const beforeRotate = log.slice(
      0,
      log.findIndex((entry) => entry.kind === 'rotate'),
    )
    const partialArcs = beforeRotate
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.kind === 'arc' && entry.end - entry.start < Math.PI)

    expect(partialArcs).toHaveLength(2)
    for (const { index } of partialArcs) {
      const nextPaint = beforeRotate
        .slice(index + 1)
        .find((item) => item.kind === 'fill' || item.kind === 'stroke')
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
      const nextPaint = log
        .slice(index + 1)
        .find((item) => item.kind === 'fill' || item.kind === 'stroke')
      expect(nextPaint?.kind).toBe('fill')
    }
  })
})
