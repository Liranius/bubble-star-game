import { describe, expect, it, vi } from 'vitest'
import { drawBubbleStarBoard } from './BubbleStarBoardRenderer'
import type { BubbleStarSnapshot } from './BubbleStarEngine'
import type { Canvas2D } from './canvas2d'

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

const createLayerRecordingContext = () => {
  const radialPaints: Array<{ kind: 'glow' | 'entity'; outerRadius: number }> = []
  let currentFillStyle: string | object = ''
  const context = createRecordingContext()
  Object.defineProperty(context, 'fillStyle', {
    get: () => currentFillStyle,
    set: value => { currentFillStyle = value },
  })
  context.createRadialGradient = vi.fn((x0, y0, r0, _x1, _y1, r1) => ({
    kind: x0 === 0 && y0 === 0 && r0 === 0 ? 'glow' : 'entity',
    outerRadius: r1,
    addColorStop: vi.fn(),
  }) satisfies TaggedGradient)
  context.fill = vi.fn(() => {
    if (
      typeof currentFillStyle === 'object'
      && currentFillStyle !== null
      && 'kind' in currentFillStyle
      && 'outerRadius' in currentFillStyle
    ) {
      const gradient = currentFillStyle as TaggedGradient
      radialPaints.push({ kind: gradient.kind, outerRadius: gradient.outerRadius })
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
  hasDanger: false,
  gameOver: false,
})

describe('drawBubbleStarBoard', () => {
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
      particles: [{
        kind: 'highlight',
        x: 10,
        y: 220,
        velocityX: 0,
        velocityY: 0,
        radius: 3,
        color: '#fff',
        bornAt: 1_000,
      }],
      rings: [{
        kind: 'merge-ring',
        x: 10,
        y: 220,
        color: '#57b8ff',
        startRadius: 16,
        endRadius: 58,
        bornAt: 1_000,
      }],
      comboFeedback: [{
        x: 10,
        y: 220,
        count: 2,
        bonus: 10,
        color: '#57b8ff',
        bornAt: 1_000,
      }],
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
      stars: [{
        id: 99,
        x: 200,
        y: 220,
        angle: 0.2,
        star: { color: 'sky', tier: 2 },
        scaleStartedAt: 900,
      }],
      particles: [{
        kind: 'highlight',
        x: 10,
        y: 220,
        velocityX: 0,
        velocityY: 0,
        radius: 3,
        color: '#fff',
        bornAt: 900,
      }],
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

  it('paints every board glow before the first bubble entity', () => {
    const { context, radialPaints } = createLayerRecordingContext()
    const state: BubbleStarSnapshot = {
      ...snapshot(),
      gameOver: true,
      stars: [
        { id: 1, x: 80, y: 400, angle: 0, star: { color: 'coral', tier: 1 } },
        { id: 2, x: 140, y: 400, angle: 0, star: { color: 'mint', tier: 2 } },
      ],
    }

    drawBubbleStarBoard(context, state)

    expect(radialPaints.slice(0, 4)).toEqual([
      { kind: 'glow', outerRadius: 24 * 1.12 },
      { kind: 'glow', outerRadius: 38 * 1.12 },
      { kind: 'entity', outerRadius: 24 },
      { kind: 'entity', outerRadius: 38 },
    ])
  })
})
