import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D } from '../game/canvas2d'
import { STAR_COLORS, STAR_TIERS } from '../game/starConfig'
import { drawBubbleStarBoard } from '../game/BubbleStarBoardRenderer'
import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import { CachedBubbleStarPainter } from './CachedBubbleStarPainter'

const createRecordingContext = (): Canvas2D => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  clip: vi.fn(),
  closePath: vi.fn(),
  drawImage: vi.fn(),
  ellipse: vi.fn(),
  fill: vi.fn(),
  fillRect: vi.fn(),
  fillText: vi.fn(),
  bezierCurveTo: vi.fn(),
  lineTo: vi.fn(),
  moveTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  restore: vi.fn(),
  rotate: vi.fn(),
  save: vi.fn(),
  scale: vi.fn(),
  setLineDash: vi.fn(),
  setTransform: vi.fn(),
  stroke: vi.fn(),
  translate: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  fillStyle: '',
  font: '',
  globalAlpha: 1,
  lineJoin: 'miter',
  lineWidth: 1,
  shadowBlur: 0,
  shadowColor: '',
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  strokeStyle: '',
  textAlign: 'start',
  textBaseline: 'alphabetic',
})

const createCanvasHarness = () => {
  const context = createRecordingContext()
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn((_kind: '2d') => context),
  }
  return { canvas, context }
}

describe('CachedBubbleStarPainter', () => {
  it('reuses one sleeping-star layer while drawing active stars every frame', () => {
    const atlas = createCanvasHarness()
    const sleepingLayer = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 2, sleepingLayer.canvas)
    const state: BubbleStarSnapshot = {
      now: 1_000,
      currentStar: { color: 'coral', tier: 1 },
      nextStar: { color: 'gold', tier: 1 },
      previewX: 210,
      waitingStarY: 70,
      stars: [
        { id: 1, x: 80, y: 500, angle: 0, star: { color: 'coral', tier: 1 }, sleeping: true },
        { id: 2, x: 140, y: 500, angle: 0, star: { color: 'mint', tier: 2 }, sleeping: true },
        { id: 3, x: 200, y: 300, angle: 0.2, star: { color: 'sky', tier: 1 }, sleeping: false },
      ],
      particles: [],
      rings: [],
      comboFeedback: [],
      items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
      hasDanger: false,
      gameOver: false,
    }

    drawBubbleStarBoard(main.context, state, painter)

    expect(sleepingLayer.canvas).toMatchObject({ width: 840, height: 1_280 })
    expect(sleepingLayer.context.drawImage).toHaveBeenCalledTimes(2)
    expect(main.context.drawImage).toHaveBeenCalledTimes(3)

    vi.mocked(sleepingLayer.context.drawImage!).mockClear()
    vi.mocked(main.context.drawImage!).mockClear()
    drawBubbleStarBoard(
      main.context,
      {
        ...state,
        stars: state.stars.map((star) => (star.id === 3 ? { ...star, x: 220 } : star)),
      },
      painter,
    )

    expect(sleepingLayer.context.drawImage).not.toHaveBeenCalled()
    expect(main.context.drawImage).toHaveBeenCalledTimes(3)

    drawBubbleStarBoard(
      main.context,
      {
        ...state,
        stars: state.stars.map((star) => (star.id === 1 ? { ...star, x: 81 } : star)),
      },
      painter,
    )
    expect(sleepingLayer.context.drawImage).toHaveBeenCalledTimes(2)
  })

  it('warms complete bubbles once and draws each with one main-context image', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
    expect(atlas.context.createRadialGradient).toHaveBeenCalledTimes(45)
    expect(atlas.context.rotate).toHaveBeenCalledTimes(15)
    expect(painter.drawsCompleteStarsInOnePass).toBe(true)

    for (let index = 0; index < 60; index += 1) {
      const star = {
        color: STAR_COLORS[index % STAR_COLORS.length].id,
        tier: STAR_TIERS[index % STAR_TIERS.length].tier,
      }
      painter.drawComplete(main.context, 100, 100, star, index / 10)
    }

    expect(main.context.createRadialGradient).not.toHaveBeenCalled()
    expect(main.context.drawImage).toHaveBeenCalledTimes(60)
    expect(main.context.rotate).toHaveBeenCalledTimes(59)
    expect(main.context.fill).not.toHaveBeenCalled()
    expect(main.context.stroke).not.toHaveBeenCalled()
    expect(atlas.context.createRadialGradient).toHaveBeenCalledTimes(45)
  })

  it('uses the fixed logical atlas layout and backing-pixel source rectangles', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 2)

    expect(atlas.canvas).toMatchObject({ width: 1_380, height: 1_240 })
    expect(atlas.context.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0)
    expect(atlas.context.clearRect).toHaveBeenCalledTimes(30)

    painter.drawComplete(main.context, 60, 70, { color: 'coral', tier: 1 }, 0.25)

    expect(main.context.drawImage).toHaveBeenCalledWith(
      atlas.canvas,
      0,
      620,
      140,
      140,
      -35,
      -35,
      70,
      70,
    )
    expect(main.context.translate).toHaveBeenCalledWith(60, 70)
    expect(main.context.rotate).toHaveBeenCalledWith(0.25)
  })

  it('draws a zero-angle complete bubble without changing main canvas state', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 2)

    painter.drawComplete(main.context, 60, 70, { color: 'coral', tier: 1 }, 0)

    expect(main.context.drawImage).toHaveBeenCalledWith(
      atlas.canvas,
      0,
      620,
      140,
      140,
      25,
      35,
      70,
      70,
    )
    expect(main.context.save).not.toHaveBeenCalled()
    expect(main.context.rotate).not.toHaveBeenCalled()
    expect(main.context.fill).not.toHaveBeenCalled()
    expect(main.context.stroke).not.toHaveBeenCalled()
  })

  it('draws neutral cached layers directly without changing main canvas state', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 2)

    painter.drawGlow(main.context, 40, 50, { color: 'coral', tier: 1 })

    expect(main.context.drawImage).toHaveBeenCalledWith(atlas.canvas, 0, 0, 140, 140, 5, 15, 70, 70)
    expect(main.context.save).not.toHaveBeenCalled()
    expect(main.context.translate).not.toHaveBeenCalled()
    expect(main.context.scale).not.toHaveBeenCalled()
    expect(main.context.restore).not.toHaveBeenCalled()
  })

  it('draws a neutral cached layer at explicit alpha one and restores caller alpha', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 2)
    const observedAlpha: number[] = []
    main.context.globalAlpha = 0.25
    vi.mocked(main.context.drawImage!).mockImplementation(() => {
      observedAlpha.push(main.context.globalAlpha)
    })

    painter.drawGlow(main.context, 40, 50, { color: 'coral', tier: 1 }, 1, 1)

    expect(observedAlpha).toEqual([1])
    expect(main.context.globalAlpha).toBe(0.25)
    expect(main.context.save).not.toHaveBeenCalled()
    expect(main.context.restore).not.toHaveBeenCalled()
  })

  it('rebuilds only when the clamped DPR changes', () => {
    const atlas = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
    vi.mocked(atlas.context.createRadialGradient!).mockClear()
    vi.mocked(atlas.context.setTransform).mockClear()

    expect(painter.rebuild(3)).toBe(true)
    expect(atlas.context.createRadialGradient).not.toHaveBeenCalled()
    expect(atlas.context.setTransform).not.toHaveBeenCalled()

    expect(painter.rebuild(2)).toBe(true)
    expect(atlas.context.createRadialGradient).toHaveBeenCalledTimes(45)
    expect(atlas.canvas).toMatchObject({ width: 1_380, height: 1_240 })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, -2])(
    'clamps invalid DPR %s to one',
    (pixelRatio) => {
      const atlas = createCanvasHarness()

      const painter = new CachedBubbleStarPainter(atlas.canvas, pixelRatio)

      expect(painter.isUsable()).toBe(true)
      expect(atlas.canvas).toMatchObject({ width: 690, height: 620 })
      expect(atlas.context.setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 0)
    },
  )

  it('clamps DPR above three and treats it as the existing atlas ratio', () => {
    const atlas = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 8)
    vi.mocked(atlas.context.createRadialGradient!).mockClear()

    expect(atlas.canvas).toMatchObject({ width: 2_070, height: 1_860 })
    expect(painter.rebuild(4)).toBe(true)
    expect(atlas.context.createRadialGradient).not.toHaveBeenCalled()
  })

  it('stays direct when the atlas has no 2D context', () => {
    const main = createCanvasHarness()
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn((_kind: '2d') => null),
    }
    const painter = new CachedBubbleStarPainter(canvas, 2)

    expect(painter.isUsable()).toBe(false)
    expect(painter.rebuild(2)).toBe(false)
    painter.drawComplete(main.context, 10, 20, { color: 'mint', tier: 2 }, 0.3)

    expect(main.context.drawImage).not.toHaveBeenCalled()
    expect(main.context.createRadialGradient).toHaveBeenCalledTimes(2)
  })

  it('clears a warmed cache after warmup throws and recovers only on explicit rebuild', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
    atlas.context.createRadialGradient = vi.fn(() => {
      throw new Error('gradient failed')
    })

    expect(painter.rebuild(2)).toBe(false)
    expect(painter.isUsable()).toBe(false)
    painter.drawGlow(main.context, 10, 20, { color: 'sky', tier: 1 })
    expect(main.context.drawImage).not.toHaveBeenCalled()
    expect(main.context.createRadialGradient).toHaveBeenCalledOnce()

    atlas.context.createRadialGradient = vi.fn(() => ({ addColorStop: vi.fn() }))
    expect(painter.rebuild(2)).toBe(true)
    expect(painter.isUsable()).toBe(true)
    painter.drawGlow(main.context, 10, 20, { color: 'sky', tier: 1 })
    expect(main.context.drawImage).toHaveBeenCalledOnce()
  })

  it.each(['missing-draw-image', 'draw-image-throws'] as const)(
    'disables cache and uses direct drawing when %s',
    (failure) => {
      const atlas = createCanvasHarness()
      const main = createCanvasHarness()
      if (failure === 'missing-draw-image') main.context.drawImage = undefined
      else
        vi.mocked(main.context.drawImage!).mockImplementationOnce(() => {
          throw new Error('draw failed')
        })
      const painter = new CachedBubbleStarPainter(atlas.canvas, 3)

      expect(() =>
        painter.drawComplete(main.context, 100, 100, { color: 'coral', tier: 1 }, 0.4),
      ).not.toThrow()

      expect(main.context.createRadialGradient).toHaveBeenCalledTimes(2)
      expect(main.context.rotate).toHaveBeenCalledWith(0.4)
      expect(painter.isUsable()).toBe(false)
    },
  )

  it('restores main canvas state and keeps direct fallback permanent after drawImage throws', () => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    vi.mocked(main.context.drawImage!).mockImplementationOnce(() => {
      throw new Error('draw failed')
    })
    const painter = new CachedBubbleStarPainter(atlas.canvas, 3)

    painter.drawGlow(main.context, 100, 100, { color: 'gold', tier: 3 }, 0.7, 0.8)
    painter.drawGlow(main.context, 120, 100, { color: 'gold', tier: 3 }, 0.7, 0.8)

    expect(main.context.save).toHaveBeenCalledTimes(3)
    expect(main.context.restore).toHaveBeenCalledTimes(3)
    expect(main.context.drawImage).toHaveBeenCalledOnce()
    expect(main.context.createRadialGradient).toHaveBeenCalledTimes(2)
    expect(painter.isUsable()).toBe(false)
  })
})
