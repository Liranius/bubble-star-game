import { describe, expect, it, vi } from 'vitest'
import type { Canvas2D } from '../game/canvas2d'
import { traceSettingsIconPath, traceSvgPath } from './settingsIconCanvasPath'

const createContext = (): Canvas2D => ({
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
  restore: vi.fn(),
  rotate: vi.fn(),
  save: vi.fn(),
  scale: vi.fn(),
  setLineDash: vi.fn(),
  setTransform: vi.fn(),
  stroke: vi.fn(),
  translate: vi.fn(),
  fillStyle: '',
  font: '',
  globalAlpha: 1,
  lineJoin: 'miter',
  lineWidth: 1,
  shadowBlur: 0,
  shadowColor: '',
  strokeStyle: '',
  textAlign: 'start',
  textBaseline: 'alphabetic',
})

describe('settings icon Canvas path', () => {
  it('traces the canonical PWA settings path including rounded arcs', () => {
    const context = createContext()

    traceSettingsIconPath(context, { x: 0, y: 0, width: 24, height: 24 })

    expect(context.moveTo).toHaveBeenCalledWith(12, 3.5)
    expect(context.ellipse).toHaveBeenCalled()
    expect(context.closePath).toHaveBeenCalledOnce()
  })

  it('scales and offsets the canonical path into a destination rectangle', () => {
    const context = createContext()

    traceSettingsIconPath(context, { x: 20, y: 30, width: 48, height: 12 })

    expect(context.moveTo).toHaveBeenCalledWith(44, 31.75)
    expect(context.closePath).toHaveBeenCalledOnce()
  })

  it('rejects unsupported commands instead of silently drawing another shape', () => {
    const context = createContext()
    const rect = { x: 0, y: 0, width: 24, height: 24 }

    expect(() => traceSvgPath(context, rect, 'M0 0 C1 1 2 2 3 3')).toThrow(
      /Unsupported SVG path command: C/,
    )
  })

  it('rejects invalid SVG arc flags', () => {
    const context = createContext()
    const rect = { x: 0, y: 0, width: 24, height: 24 }

    expect(() => traceSvgPath(context, rect, 'M0 0 A1 1 0 2 0 3 3')).toThrow(/arc flag/)

    expect(() => traceSettingsIconPath(context, rect)).not.toThrow()
    expect(context.moveTo).toHaveBeenCalledWith(12, 3.5)
  })
})
