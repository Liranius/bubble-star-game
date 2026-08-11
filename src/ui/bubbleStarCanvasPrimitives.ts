import type { Canvas2D, CanvasGradient2D } from '../game/canvas2d'
import { BUBBLE_STAR_UI_DESIGN, GEAR_OUTLINE } from './bubbleStarUiDesign'

export interface CanvasRect {
  x: number
  y: number
  width: number
  height: number
}

const addStops = (
  gradient: CanvasGradient2D,
  stops: readonly (readonly [offset: number, color: string])[],
): CanvasGradient2D => {
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  return gradient
}

const roundedPath = (
  context: Canvas2D,
  rect: CanvasRect,
  radius: number,
): void => {
  const safeRadius = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2))
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  context.beginPath()
  context.moveTo(rect.x + safeRadius, rect.y)
  context.lineTo(right - safeRadius, rect.y)
  if (context.quadraticCurveTo) {
    context.quadraticCurveTo(right, rect.y, right, rect.y + safeRadius)
    context.lineTo(right, bottom - safeRadius)
    context.quadraticCurveTo(right, bottom, right - safeRadius, bottom)
    context.lineTo(rect.x + safeRadius, bottom)
    context.quadraticCurveTo(rect.x, bottom, rect.x, bottom - safeRadius)
    context.lineTo(rect.x, rect.y + safeRadius)
    context.quadraticCurveTo(rect.x, rect.y, rect.x + safeRadius, rect.y)
  } else {
    context.arc(right - safeRadius, rect.y + safeRadius, safeRadius, -Math.PI / 2, 0)
    context.lineTo(right, bottom - safeRadius)
    context.arc(right - safeRadius, bottom - safeRadius, safeRadius, 0, Math.PI / 2)
    context.lineTo(rect.x + safeRadius, bottom)
    context.arc(rect.x + safeRadius, bottom - safeRadius, safeRadius, Math.PI / 2, Math.PI)
    context.lineTo(rect.x, rect.y + safeRadius)
    context.arc(rect.x + safeRadius, rect.y + safeRadius, safeRadius, Math.PI, Math.PI * 1.5)
  }
  context.closePath()
}

export const fillRoundedPanel = (
  context: Canvas2D,
  rect: CanvasRect,
  radius: number,
  fill: string | object,
  stroke?: string,
  lineWidth = 2,
): void => {
  context.save()
  roundedPath(context, rect, radius)
  context.fillStyle = fill
  context.fill()
  if (stroke) {
    context.strokeStyle = stroke
    context.lineWidth = lineWidth
    context.stroke()
  }
  context.restore()
}

export const drawRaisedButton = (
  context: Canvas2D,
  rect: CanvasRect,
  radius: number,
  fill: string | object,
  shadow: string,
  shadowOffsetY = 4,
  stroke?: string,
): void => {
  fillRoundedPanel(context, {
    ...rect,
    y: rect.y + shadowOffsetY,
  }, radius, shadow)
  fillRoundedPanel(context, rect, radius, fill, stroke)
}

const farthestCornerRadius = (
  rect: CanvasRect,
  centerX: number,
  centerY: number,
): number => {
  const left = rect.x
  const top = rect.y
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  return Math.max(
    Math.hypot(centerX - left, centerY - top),
    Math.hypot(centerX - right, centerY - top),
    Math.hypot(centerX - left, centerY - bottom),
    Math.hypot(centerX - right, centerY - bottom),
  )
}

export const drawPageBackground = (
  context: Canvas2D,
  rect: CanvasRect,
): void => {
  context.save()
  context.fillStyle = BUBBLE_STAR_UI_DESIGN.colors.cream
  context.fillRect(rect.x, rect.y, rect.width, rect.height)

  if (context.createRadialGradient) {
    const firstX = rect.x + rect.width * 0.12
    const firstY = rect.y + rect.height * 0.16
    const first = addStops(
      context.createRadialGradient(
        firstX,
        firstY,
        0,
        firstX,
        firstY,
        farthestCornerRadius(rect, firstX, firstY),
      ),
      [
        [0, 'rgba(125, 211, 252, 0.34)'],
        [0.11, 'rgba(125, 211, 252, 0.34)'],
        [0.32, 'transparent'],
        [1, 'transparent'],
      ],
    )
    context.fillStyle = first
    context.fillRect(rect.x, rect.y, rect.width, rect.height)

    const secondX = rect.x + rect.width * 0.88
    const secondY = rect.y + rect.height * 0.82
    const second = addStops(
      context.createRadialGradient(
        secondX,
        secondY,
        0,
        secondX,
        secondY,
        farthestCornerRadius(rect, secondX, secondY),
      ),
      [
        [0, 'rgba(167, 121, 233, 0.30)'],
        [0.12, 'rgba(167, 121, 233, 0.30)'],
        [0.34, 'transparent'],
        [1, 'transparent'],
      ],
    )
    context.fillStyle = second
    context.fillRect(rect.x, rect.y, rect.width, rect.height)
  }
  context.restore()
}

const pipeGradient = (
  context: Canvas2D,
  rect: CanvasRect,
  colors: readonly [string, string, string],
  offsets: readonly [number, number, number, number, number, number],
): string | object => {
  if (!context.createLinearGradient) return colors[1]
  return addStops(
    context.createLinearGradient(rect.x, rect.y, rect.x + rect.width, rect.y),
    [
      [offsets[0], colors[0]],
      [offsets[1], colors[0]],
      [offsets[2], colors[1]],
      [offsets[3], colors[1]],
      [offsets[4], colors[2]],
      [offsets[5], colors[2]],
    ],
  )
}

export const drawPipe = (
  context: Canvas2D,
  rect: CanvasRect,
): void => {
  const scale = Math.max(0, Math.min(rect.width / 124, rect.height / 35))
  const pipeWidth = 124 * scale
  const x = rect.x + (rect.width - pipeWidth) / 2
  const stem = {
    x: x + 5 * scale,
    y: rect.y,
    width: 114 * scale,
    height: 22 * scale,
  }
  const mouth = {
    x,
    y: rect.y + 16 * scale,
    width: pipeWidth,
    height: 19 * scale,
  }

  context.save()
  context.fillStyle = pipeGradient(
    context,
    stem,
    BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops,
    [0, 0.18, 0.28, 0.45, 0.58, 1],
  )
  context.fillRect(stem.x, stem.y, stem.width, stem.height)
  context.strokeStyle = BUBBLE_STAR_UI_DESIGN.colors.pipeDark
  context.lineWidth = BUBBLE_STAR_UI_DESIGN.border.pipe * scale
  context.beginPath()
  context.moveTo(stem.x, stem.y)
  context.lineTo(stem.x, stem.y + stem.height)
  context.lineTo(stem.x + stem.width, stem.y + stem.height)
  context.lineTo(stem.x + stem.width, stem.y)
  context.stroke()

  fillRoundedPanel(
    context,
    mouth,
    5 * scale,
    pipeGradient(
      context,
      mouth,
      BUBBLE_STAR_UI_DESIGN.colors.pipeMouthStops,
      [0, 0.16, 0.27, 0.43, 0.58, 1],
    ),
    BUBBLE_STAR_UI_DESIGN.colors.pipeDark,
    BUBBLE_STAR_UI_DESIGN.border.pipe * scale,
  )
  context.restore()
}

export const drawGearIcon = (
  context: Canvas2D,
  rect: CanvasRect,
  color: string,
): void => {
  const scaleX = rect.width / 24
  const scaleY = rect.height / 24
  const scale = Math.min(Math.abs(scaleX), Math.abs(scaleY))
  const point = (index: number) => ({
    x: rect.x + GEAR_OUTLINE[index].x * scaleX,
    y: rect.y + GEAR_OUTLINE[index].y * scaleY,
  })

  context.save()
  context.strokeStyle = color
  context.lineWidth = Math.max(1, scale * 1.5)
  context.lineJoin = 'round'
  context.beginPath()
  const first = point(0)
  context.moveTo(first.x, first.y)
  for (let index = 1; index < GEAR_OUTLINE.length; index += 1) {
    const next = point(index)
    context.lineTo(next.x, next.y)
  }
  context.closePath()
  context.stroke()
  context.beginPath()
  context.arc(
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
    2.5 * scale,
    0,
    Math.PI * 2,
  )
  context.stroke()
  context.restore()
}

export const drawCheckbox = (
  context: Canvas2D,
  rect: CanvasRect,
  enabled: boolean,
): void => {
  const color = enabled
    ? BUBBLE_STAR_UI_DESIGN.colors.primary
    : BUBBLE_STAR_UI_DESIGN.colors.ink
  fillRoundedPanel(
    context,
    rect,
    Math.min(8, rect.width / 3, rect.height / 3),
    enabled ? BUBBLE_STAR_UI_DESIGN.colors.primary : BUBBLE_STAR_UI_DESIGN.colors.paper,
    color,
    3,
  )
  if (!enabled) return

  const scale = Math.min(rect.width / 26, rect.height / 26)
  context.save()
  context.translate(rect.x + rect.width / 2, rect.y + rect.height / 2 - scale)
  context.rotate(Math.PI / 4)
  context.beginPath()
  context.moveTo(-3.5 * scale, 6 * scale)
  context.lineTo(3.5 * scale, 6 * scale)
  context.lineTo(3.5 * scale, -6 * scale)
  context.strokeStyle = BUBBLE_STAR_UI_DESIGN.colors.paper
  context.lineWidth = 3 * scale
  context.lineJoin = 'miter'
  context.stroke()
  context.restore()
}
