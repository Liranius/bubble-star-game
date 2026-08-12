import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D, CanvasGradient2D } from '../game/canvas2d'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'
import {
  clipRoundedRect,
  drawCheckbox,
  drawGearIcon,
  drawPageBackground,
  drawPipe,
  drawRaisedButton,
  fillRoundedPanel,
} from './bubbleStarCanvasPrimitives'

const createGradient = (): CanvasGradient2D => ({
  addColorStop: vi.fn(),
})

const createRecordingContext = () => {
  const linearGradients = [createGradient(), createGradient()]
  const radialGradients = [createGradient(), createGradient()]
  const context: Canvas2D = {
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
    createLinearGradient: vi.fn()
      .mockReturnValueOnce(linearGradients[0])
      .mockReturnValueOnce(linearGradients[1]),
    createRadialGradient: vi.fn()
      .mockReturnValueOnce(radialGradients[0])
      .mockReturnValueOnce(radialGradients[1]),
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
  }
  return { context, linearGradients, radialGradients }
}

describe('bubble star Canvas primitives', () => {
  it('clips to the portable rounded rectangle path', () => {
    const { context } = createRecordingContext()

    clipRoundedRect(context, { x: 10, y: 20, width: 80, height: 40 }, 12)

    expect(context.moveTo).toHaveBeenCalledWith(22, 20)
    expect(context.quadraticCurveTo).toHaveBeenCalledWith(90, 20, 90, 32)
    expect(context.clip).toHaveBeenCalledOnce()
  })

  it('fills a rounded panel through the portable quadratic path', () => {
    const { context } = createRecordingContext()

    fillRoundedPanel(context, { x: 10, y: 20, width: 80, height: 40 }, 12, '#fbfcff')

    expect(context.moveTo).toHaveBeenCalledWith(22, 20)
    expect(context.quadraticCurveTo).toHaveBeenCalledWith(90, 20, 90, 32)
    expect(context.fill).toHaveBeenCalledOnce()
  })

  it('draws an offset layer before the raised button face', () => {
    const { context } = createRecordingContext()

    drawRaisedButton(
      context,
      { x: 10, y: 20, width: 80, height: 40 },
      12,
      '#7161d9',
      '#5747bd',
      6,
    )

    expect(vi.mocked(context.moveTo).mock.calls[0]).toEqual([22, 26])
    expect(vi.mocked(context.moveTo).mock.calls[1]).toEqual([22, 20])
    expect(context.fill).toHaveBeenCalledTimes(2)
  })

  it('draws the page background with both shared radial accents', () => {
    const { context, radialGradients } = createRecordingContext()

    drawPageBackground(context, { x: 0, y: 0, width: 390, height: 844 })

    expect(context.createRadialGradient).toHaveBeenCalledTimes(2)
    const radialCalls = vi.mocked(context.createRadialGradient!).mock.calls
    expect(radialCalls[0][5]).toBeCloseTo(787.661425740781)
    expect(radialCalls[1][5]).toBeCloseTo(772.503052680053)
    expect(vi.mocked(radialGradients[0].addColorStop).mock.calls).toEqual([
      [0, 'rgba(125, 211, 252, 0.34)'],
      [0.11, 'rgba(125, 211, 252, 0.34)'],
      [0.32, 'transparent'],
      [1, 'transparent'],
    ])
    expect(vi.mocked(radialGradients[1].addColorStop).mock.calls).toEqual([
      [0, 'rgba(167, 121, 233, 0.30)'],
      [0.12, 'rgba(167, 121, 233, 0.30)'],
      [0.34, 'transparent'],
      [1, 'transparent'],
    ])
    expect(context.fillRect).toHaveBeenCalledTimes(3)
  })

  it('reads radial accent colors and stops from the shared contract', () => {
    const accent = BUBBLE_STAR_UI_DESIGN.background.accents[0] as {
      color: string
      solidStop: number
      transparentStop: number
    }
    const original = { ...accent }
    const { context, radialGradients } = createRecordingContext()

    try {
      Object.assign(accent, {
        color: 'rgba(1, 2, 3, 0.40)',
        solidStop: 0.17,
        transparentStop: 0.41,
      })
      drawPageBackground(context, { x: 0, y: 0, width: 390, height: 844 })
      expect(vi.mocked(radialGradients[0].addColorStop).mock.calls).toEqual([
        [0, 'rgba(1, 2, 3, 0.40)'],
        [0.17, 'rgba(1, 2, 3, 0.40)'],
        [0.41, 'transparent'],
        [1, 'transparent'],
      ])
    } finally {
      Object.assign(accent, original)
    }
  })

  it('falls back to deterministic solid page layers without radial gradients', () => {
    const { context } = createRecordingContext()
    context.createRadialGradient = undefined

    drawPageBackground(context, { x: 0, y: 0, width: 390, height: 844 })

    expect(context.fillRect).toHaveBeenCalledTimes(1)
    expect(context.fillStyle).toBe('#eef3ff')
  })

  it('draws the pipe with the shared green gradient and dark border', () => {
    const { context, linearGradients } = createRecordingContext()

    drawPipe(context, { x: 100, y: 0, width: 124, height: 93 })

    expect(context.createLinearGradient).toHaveBeenCalledTimes(2)
    expect(vi.mocked(linearGradients[0].addColorStop).mock.calls).toEqual([
      [0, '#31a95d'],
      [0.18, '#31a95d'],
      [0.28, '#79e59a'],
      [0.45, '#79e59a'],
      [0.58, '#3fbd69'],
      [1, '#3fbd69'],
    ])
    expect(vi.mocked(linearGradients[1].addColorStop).mock.calls).toEqual([
      [0, '#269b50'],
      [0.16, '#269b50'],
      [0.27, '#86eea5'],
      [0.43, '#86eea5'],
      [0.58, '#47c872'],
      [1, '#47c872'],
    ])
    expect(context.stroke).toHaveBeenCalled()
  })

  it('draws the portable normalized gear outline used by Canvas', () => {
    const { context } = createRecordingContext()

    drawGearIcon(context, { x: 0, y: 0, width: 24, height: 24 }, '#28335f')

    expect(context.moveTo).toHaveBeenCalledWith(10, 2)
    expect(context.lineTo).toHaveBeenCalledWith(14, 2)
    expect(context.lineTo).toHaveBeenCalledWith(22, 10)
    expect(context.lineTo).toHaveBeenCalledWith(22, 14)
    expect(context.arc).toHaveBeenCalledWith(12, 12, 2.5, 0, Math.PI * 2)
  })

  it('scales the normalized gear outline into its destination rectangle', () => {
    const { context } = createRecordingContext()

    drawGearIcon(context, { x: 20, y: 30, width: 48, height: 12 }, '#28335f')

    expect(context.moveTo).toHaveBeenCalledWith(40, 31)
    expect(context.lineTo).toHaveBeenCalledWith(48, 31)
    expect(context.arc).toHaveBeenCalledWith(44, 36, 1.25, 0, Math.PI * 2)
  })

  it('draws a checked square only when enabled', () => {
    const checked = createRecordingContext().context
    const unchecked = createRecordingContext().context

    drawCheckbox(checked, { x: 0, y: 0, width: 26, height: 26 }, true)
    drawCheckbox(unchecked, { x: 0, y: 0, width: 26, height: 26 }, false)

    expect(vi.mocked(checked.lineTo).mock.calls.length)
      .toBe(vi.mocked(unchecked.lineTo).mock.calls.length + 2)
    expect(checked.stroke).toHaveBeenCalledTimes(2)
    expect(unchecked.stroke).toHaveBeenCalledTimes(1)
  })
})
