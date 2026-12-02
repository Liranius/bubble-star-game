import type { Canvas2D } from '../game/canvas2d'
import { compileIconPath } from './settingsIconCanvasPath'

export const MAGNET_SIZE = 32
export const MAGNET_TILT = 24

// Back edge, enamel and pole caps, painted from back to front.
export const MAGNET_LAYERS = [
  { fill: '#803e54', d: 'M4 5 H12.5 V16 A3.5 3.5 0 0 0 19.5 16 V5 H28 V17 A12 12 0 0 1 4 17 Z' },
  {
    fill: '#e6526b',
    d: 'M4.8 6 H11.8 V16 A4.2 4.2 0 0 0 20.2 16 V6 H27.2 V16 A11.2 11.2 0 0 1 4.8 16 Z',
  },
  {
    fill: '#ff8290',
    d: 'M4.8 9 H11.8 V16 A4.2 4.2 0 0 0 20.2 16 V9 H25.8 V15 A10.5 10.5 0 0 1 4.8 15 Z',
  },
  { fill: '#ffd1d7', d: 'M6.1 12 H7.6 V16 A8.8 8.8 0 0 0 10.4 22.4 A8.1 8.1 0 0 1 6.1 16 Z' },
  { fill: '#688899', d: 'M4 4.5 H12.5 V10.9 H4 Z M19.5 4.5 H28 V10.9 H19.5 Z' },
  { fill: '#c5e6eb', d: 'M4.8 5 H11.7 V9.5 H4.8 Z M20.3 5 H27.2 V9.5 H20.3 Z' },
  {
    fill: '#f6ffff',
    d: 'M4.8 5 H11.7 V6.3 H6.3 V9.5 H4.8 Z M20.3 5 H27.2 V6.3 H21.8 V9.5 H20.3 Z',
  },
] as const

const unitRect = { x: 0, y: 0, width: MAGNET_SIZE, height: MAGNET_SIZE }
const layers = MAGNET_LAYERS.map(({ fill, d }) => ({
  fill,
  trace: compileIconPath(d, MAGNET_SIZE),
}))

export function drawMergeItemIcon(context: Canvas2D, x: number, y: number, size: number): void {
  context.save()
  context.translate(x + size / 2, y + size / 2)
  context.scale(size / MAGNET_SIZE, size / MAGNET_SIZE)
  context.rotate((MAGNET_TILT * Math.PI) / 180)
  context.translate(-MAGNET_SIZE / 2, -MAGNET_SIZE / 2)
  for (const { fill, trace } of layers) {
    context.fillStyle = fill
    context.beginPath()
    trace(context, unitRect)
    context.fill()
  }
  context.restore()
}
