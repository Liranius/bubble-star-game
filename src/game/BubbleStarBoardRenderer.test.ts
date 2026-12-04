import { describe, expect, it, vi } from 'vitest'
import { drawBubbleStarBoard } from './BubbleStarBoardRenderer'
import type { BubbleStarSnapshot } from './BubbleStarEngine'
import type { Canvas2D } from './canvas2d'
import { getSuccessorScale, MERGE_ATTRACTION_MS } from './effects'

const createRecordingContext = (): Canvas2D => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  clip: vi.fn(),
  closePath: vi.fn(),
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

interface TaggedGradient {
  kind: 'glow' | 'entity'
  outerRadius: number
  addColorStop(offset: number, color: string): void
}

interface RecordedRadialPaint {
  kind: 'glow' | 'entity'
  outerRadius: number
  x: number
  y: number
  scale: number
  alpha: number
}

const createLayerRecordingContext = () => {
  const radialPaints: RecordedRadialPaint[] = []
  const transformStack: Array<{ x: number; y: number; scale: number; alpha: number }> = []
  let transform = { x: 0, y: 0, scale: 1 }
  let currentAlpha = 1
  let currentFillStyle: string | object = ''
  const context = createRecordingContext()
  Object.defineProperty(context, 'fillStyle', {
    get: () => currentFillStyle,
    set: (value) => {
      currentFillStyle = value
    },
  })
  Object.defineProperty(context, 'globalAlpha', {
    get: () => currentAlpha,
    set: (value) => {
      currentAlpha = value
    },
  })
  context.save = vi.fn(() => {
    transformStack.push({ ...transform, alpha: currentAlpha })
  })
  context.restore = vi.fn(() => {
    const restored = transformStack.pop()
    if (!restored) return
    transform = { x: restored.x, y: restored.y, scale: restored.scale }
    currentAlpha = restored.alpha
  })
  context.translate = vi.fn((x, y) => {
    transform = {
      ...transform,
      x: transform.x + x * transform.scale,
      y: transform.y + y * transform.scale,
    }
  })
  context.scale = vi.fn((x, y) => {
    expect(y).toBe(x)
    transform = { ...transform, scale: transform.scale * x }
  })
  context.createRadialGradient = vi.fn(
    (x0, y0, r0, _x1, _y1, r1) =>
      ({
        kind: x0 === 0 && y0 === 0 && r0 === 0 ? 'glow' : 'entity',
        outerRadius: r1,
        addColorStop: vi.fn(),
      }) satisfies TaggedGradient,
  )
  context.fill = vi.fn(() => {
    if (
      typeof currentFillStyle === 'object' &&
      currentFillStyle !== null &&
      'kind' in currentFillStyle &&
      'outerRadius' in currentFillStyle
    ) {
      const gradient = currentFillStyle as TaggedGradient
      radialPaints.push({
        kind: gradient.kind,
        outerRadius: gradient.outerRadius,
        x: transform.x,
        y: transform.y,
        scale: transform.scale,
        alpha: currentAlpha,
      })
    }
  })
  return { context, radialPaints }
}

const snapshot = (): BubbleStarSnapshot => ({
  now: 1_000,
  currentStar: { color: 'coral', tier: 1 },
  nextStar: { color: 'gold', tier: 1 },
  previewX: 210,
  waitingStarY: 70,
  stars: [],
  particles: [],
  rings: [],
  comboFeedback: [],
  items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
  hasDanger: false,
  gameOver: false,
})

describe('drawBubbleStarBoard', () => {
  it('shows a brief explanation when a magnet has no usable pair', () => {
    const context = createRecordingContext()
    drawBubbleStarBoard(context, { ...snapshot(), noMatchNotice: true }, undefined, false)
    expect(context.fillText).toHaveBeenCalledWith('暂时没有可以合并的气泡', 210, 556)
  })

  it.each([null, 1])('highlights only eligible matches with selection %s', (selectedStarId) => {
    const context = createRecordingContext()
    const painter = { drawGlow: vi.fn(), drawEntity: vi.fn(), drawComplete: vi.fn() }
    drawBubbleStarBoard(
      context,
      {
        ...snapshot(),
        items: { mergeCount: 1, mergeActive: true, selectedStarId },
        stars: [
          {
            id: 1,
            x: 80,
            y: 500,
            angle: 0,
            star: { color: 'coral', tier: 1 },
            landed: true,
            canMerge: true,
          },
          {
            id: 2,
            x: 340,
            y: 500,
            angle: 0,
            star: { color: 'coral', tier: 1 },
            landed: true,
            canMerge: true,
          },
          { id: 3, x: 210, y: 500, angle: 0, star: { color: 'gold', tier: 1 }, landed: true },
          { id: 4, x: 80, y: 70, angle: 0, star: { color: 'coral', tier: 1 }, landed: false },
        ],
      },
      painter,
    )
    expect(context.arc).toHaveBeenCalledWith(80, 500, 29, 0, Math.PI * 2)
    expect(context.arc).toHaveBeenCalledWith(340, 500, 29, 0, Math.PI * 2)
    expect(context.arc).not.toHaveBeenCalledWith(210, 500, 29, 0, Math.PI * 2)
    expect(context.arc).not.toHaveBeenCalledWith(80, 70, 29, 0, Math.PI * 2)
    if (selectedStarId) expect(context.fillText).toHaveBeenCalledWith('1', 80, 476)
  })

  it('draws the real target once and flies the other bubble to its edge while game time is frozen', () => {
    const context = createRecordingContext()
    const painter = { drawGlow: vi.fn(), drawEntity: vi.fn(), drawComplete: vi.fn() }
    const star = { color: 'coral', tier: 3 } as const
    const state: BubbleStarSnapshot = {
      ...snapshot(),
      stars: [{ id: 1, x: 80, y: 420, star, angle: 0 }],
      mergeAttractions: [
        {
          from: { x: 340, y: 500, angle: 0.5 },
          to: { x: 80, y: 420, angle: 0 },
          star,
          bornAt: 1_000,
        },
      ],
    }
    drawBubbleStarBoard(context, state, painter, false)
    expect(painter.drawEntity).toHaveBeenCalledExactlyOnceWith(context, 80, 420, star, 0, 1, 1)
    expect(painter.drawComplete).toHaveBeenCalledTimes(1)
    expect(painter.drawComplete).toHaveBeenLastCalledWith(context, 340, 500, star, 0.5, 1, 1)

    drawBubbleStarBoard(
      context,
      { ...state, animationNow: 1_000 + MERGE_ATTRACTION_MS / 2 },
      painter,
      false,
    )
    const half = painter.drawComplete.mock.calls.at(-1)!
    drawBubbleStarBoard(
      context,
      { ...state, animationNow: 1_000 + MERGE_ATTRACTION_MS },
      painter,
      false,
    )
    const end = painter.drawComplete.mock.calls.at(-1)!
    expect(340 - half[1]).toBeCloseTo((340 - end[1]) / 4)
    expect(Math.hypot(end[1] - 80, end[2] - 420)).toBeCloseTo(54 * (1 + end[6]))
  })

  it('paints every glow before every entity and completes the waiting star last', () => {
    const context = createRecordingContext()
    const calls: string[] = []
    const painter = {
      drawGlow: vi.fn(() => calls.push('glow')),
      drawEntity: vi.fn(() => calls.push('entity')),
      drawComplete: vi.fn(() => calls.push('complete')),
    }

    drawBubbleStarBoard(
      context,
      {
        ...snapshot(),
        stars: [
          { id: 1, x: 100, y: 200, angle: 0, star: { color: 'coral', tier: 1 } },
          { id: 2, x: 160, y: 200, angle: 0, star: { color: 'mint', tier: 1 } },
        ],
      },
      painter,
    )

    expect(calls).toEqual(['glow', 'glow', 'entity', 'entity', 'complete'])
  })

  it('uses one complete draw per board star when the painter supports a combined pass', () => {
    const context = createRecordingContext()
    const painter = {
      drawsCompleteStarsInOnePass: true as const,
      drawGlow: vi.fn(),
      drawEntity: vi.fn(),
      drawComplete: vi.fn(),
    }

    drawBubbleStarBoard(
      context,
      {
        ...snapshot(),
        stars: [
          { id: 1, x: 100, y: 200, angle: 0.1, star: { color: 'coral', tier: 1 } },
          { id: 2, x: 160, y: 200, angle: 0.2, star: { color: 'mint', tier: 2 } },
        ],
      },
      painter,
    )

    expect(painter.drawGlow).not.toHaveBeenCalled()
    expect(painter.drawEntity).not.toHaveBeenCalled()
    expect(painter.drawComplete).toHaveBeenNthCalledWith(
      1,
      context,
      100,
      200,
      { color: 'coral', tier: 1 },
      0.1,
      1,
      1,
    )
    expect(painter.drawComplete).toHaveBeenNthCalledWith(
      2,
      context,
      160,
      200,
      { color: 'mint', tier: 2 },
      0.2,
      1,
      1,
    )
    expect(painter.drawComplete).toHaveBeenCalledTimes(3)
  })

  it('delegates board stars as one batch when the painter supports static layers', () => {
    const context = createRecordingContext()
    const painter = {
      drawsCompleteStarsInOnePass: true as const,
      drawBoardStars: vi.fn(),
      drawGlow: vi.fn(),
      drawEntity: vi.fn(),
      drawComplete: vi.fn(),
    }

    drawBubbleStarBoard(
      context,
      {
        ...snapshot(),
        stars: [
          {
            id: 1,
            x: 100,
            y: 200,
            angle: 0.1,
            star: { color: 'coral', tier: 1 },
            sleeping: true,
          },
        ],
      },
      painter,
    )

    expect(painter.drawBoardStars).toHaveBeenCalledWith(context, [
      {
        id: 1,
        x: 100,
        y: 200,
        angle: 0.1,
        star: { color: 'coral', tier: 1 },
        sleeping: true,
        renderScale: 1,
      },
    ])
    expect(painter.drawGlow).not.toHaveBeenCalled()
    expect(painter.drawEntity).not.toHaveBeenCalled()
    expect(painter.drawComplete).toHaveBeenCalledOnce()
  })

  it('draws the board entirely in design coordinates', () => {
    const context = createRecordingContext()

    drawBubbleStarBoard(context, snapshot())

    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 420, 640)
    expect(context.moveTo).toHaveBeenCalledWith(12, 112)
    expect(context.lineTo).toHaveBeenCalledWith(408, 112)
  })

  it('renders active effects using snapshot time', () => {
    const context = createRecordingContext()
    const state: BubbleStarSnapshot = {
      ...snapshot(),
      now: 1_100,
      particles: [
        {
          kind: 'highlight',
          x: 10,
          y: 220,
          velocityX: 0,
          velocityY: 0,
          radius: 3,
          color: '#fff',
          bornAt: 1_000,
        },
      ],
      rings: [
        {
          kind: 'merge-ring',
          x: 10,
          y: 220,
          color: '#57b8ff',
          startRadius: 16,
          endRadius: 58,
          bornAt: 1_000,
        },
      ],
      comboFeedback: [
        {
          x: 10,
          y: 220,
          count: 2,
          bonus: 10,
          color: '#57b8ff',
          bornAt: 1_000,
        },
      ],
    }

    drawBubbleStarBoard(context, state)

    expect(context.arc).toHaveBeenCalledWith(10, 220, expect.any(Number), 0, Math.PI * 2)
    expect(context.fillText).toHaveBeenCalledWith('连击 ×2', 10, expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('+10', 10, expect.any(Number))
  })

  it('does not mutate snapshot arrays while drawing', () => {
    const context = createRecordingContext()
    const state: BubbleStarSnapshot = {
      ...snapshot(),
      stars: [
        {
          id: 99,
          x: 200,
          y: 220,
          angle: 0.2,
          star: { color: 'sky', tier: 2 },
          scaleStartedAt: 900,
        },
      ],
      particles: [
        {
          kind: 'highlight',
          x: 10,
          y: 220,
          velocityX: 0,
          velocityY: 0,
          radius: 3,
          color: '#fff',
          bornAt: 900,
        },
      ],
    }
    const original = structuredClone(state)

    drawBubbleStarBoard(context, state)

    expect(state).toEqual(original)
  })

  it('uses the shared radial bubble renderer for the waiting star', () => {
    const context = createRecordingContext()

    drawBubbleStarBoard(context, snapshot())

    expect(context.createRadialGradient).toHaveBeenCalledTimes(2)
  })

  it('pairs every board glow and entity at the same translate, alpha, and successor scale', () => {
    const { context, radialPaints } = createLayerRecordingContext()
    const scaleStartedAt = 900
    const now = 1_000
    const expectedScale = getSuccessorScale(scaleStartedAt, now)
    const state: BubbleStarSnapshot = {
      ...snapshot(),
      now,
      gameOver: true,
      stars: [
        { id: 1, x: 80, y: 400, angle: 0, star: { color: 'coral', tier: 1 } },
        {
          id: 2,
          x: 140,
          y: 400,
          angle: 0,
          star: { color: 'mint', tier: 2 },
          scaleStartedAt,
        },
      ],
    }

    drawBubbleStarBoard(context, state)

    expect(expectedScale).not.toBe(1)
    expect(radialPaints.slice(0, 4)).toEqual([
      { kind: 'glow', outerRadius: 24 * 1.12, x: 80, y: 400, scale: 1, alpha: 1 },
      {
        kind: 'glow',
        outerRadius: 38 * 1.12,
        x: 140,
        y: 400,
        scale: expectedScale,
        alpha: 1,
      },
      { kind: 'entity', outerRadius: 24, x: 80, y: 400, scale: 1, alpha: 1 },
      {
        kind: 'entity',
        outerRadius: 38,
        x: 140,
        y: 400,
        scale: expectedScale,
        alpha: 1,
      },
    ])
  })
})
