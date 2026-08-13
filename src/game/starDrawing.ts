import type { Canvas2D } from './canvas2d'
import { getStarColor, getStarTier, type StarKind } from './starConfig'

export interface Point {
  x: number
  y: number
}

export const buildStarPoints = (outerRadius: number): readonly Point[] =>
  Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outerRadius : outerRadius * 0.48
    const angle = -Math.PI / 2 + index * Math.PI / 5
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
  })

const STAR_RADIUS_RATIOS = [0, 0.55, 0.63, 0.70] as const

const withAlpha = (hex: string, alpha: number): string => {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

const fillBubbleGlow = (
  context: Canvas2D,
  radius: number,
  alpha: number,
): void => {
  if (!context.createRadialGradient) return

  const glowRadius = radius * 1.12
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, glowRadius)
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0)')
  gradient.addColorStop(0.72, 'rgba(255, 255, 255, 0)')
  gradient.addColorStop(0.88, 'rgba(255, 255, 255, 0.10)')
  gradient.addColorStop(0.94, 'rgba(255, 255, 255, 0.16)')
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')

  context.globalAlpha = alpha
  context.fillStyle = gradient
  context.beginPath()
  context.arc(0, 0, glowRadius, 0, Math.PI * 2)
  context.fill()
}

const fillBubbleFilm = (
  context: Canvas2D,
  radius: number,
  alpha: number,
  color: ReturnType<typeof getStarColor>,
): void => {
  if (!context.createRadialGradient) {
    context.globalAlpha = alpha * 0.24
    context.fillStyle = color.fill
    context.beginPath()
    context.arc(0, 0, radius, 0, Math.PI * 2)
    context.fill()
    return
  }

  const gradient = context.createRadialGradient(
    -radius * 0.22,
    -radius * 0.26,
    radius * 0.05,
    0,
    0,
    radius,
  )
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.12)')
  gradient.addColorStop(0.28, 'rgba(255, 255, 255, 0.06)')
  gradient.addColorStop(0.58, withAlpha(color.fill, 0.16))
  gradient.addColorStop(0.86, withAlpha(color.fill, 0.27))
  gradient.addColorStop(1, withAlpha(color.accent, 0.22))

  context.globalAlpha = alpha
  context.fillStyle = gradient
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.fill()
}

const traceStar = (context: Canvas2D, outerRadius: number): void => {
  const [first, ...rest] = buildStarPoints(outerRadius)
  context.beginPath()
  context.moveTo(first.x, first.y)
  rest.forEach(point => context.lineTo(point.x, point.y))
  context.closePath()
}

const drawSparkles = (
  context: Canvas2D,
  radius: number,
  alpha: number,
): void => {
  const sparkles = [
    { x: -radius * 0.72, y: -radius * 0.58, size: radius * 0.09 },
    { x: radius * 0.68, y: -radius * 0.52, size: radius * 0.07 },
    { x: radius * 0.74, y: radius * 0.42, size: radius * 0.08 },
    { x: -radius * 0.65, y: radius * 0.52, size: radius * 0.065 },
  ]

  for (const sparkle of sparkles) {
    context.globalAlpha = alpha * 0.28
    context.beginPath()
    context.arc(sparkle.x, sparkle.y, sparkle.size * 1.8, 0, Math.PI * 2)
    context.fill()

    context.globalAlpha = alpha
    context.beginPath()
    context.moveTo(sparkle.x, sparkle.y - sparkle.size)
    context.lineTo(sparkle.x + sparkle.size * 0.42, sparkle.y)
    context.lineTo(sparkle.x, sparkle.y + sparkle.size)
    context.lineTo(sparkle.x - sparkle.size * 0.42, sparkle.y)
    context.closePath()
    context.fill()
  }
}

export const drawBubbleStarGlow = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  alpha = 1,
  scale = 1,
): void => {
  const { radius } = getStarTier(star.tier)

  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  fillBubbleGlow(context, radius, alpha)
  context.restore()
}

export const drawBubbleStarShell = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  alpha = 1,
  scale = 1,
): void => {
  const color = getStarColor(star.color)
  const { radius } = getStarTier(star.tier)

  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  fillBubbleFilm(context, radius, alpha, color)

  context.globalAlpha = alpha
  context.fillStyle = 'rgba(255, 255, 255, 0.30)'
  context.beginPath()
  context.ellipse(
    -radius * 0.28,
    -radius * 0.32,
    radius * 0.2,
    radius * 0.11,
    -0.48,
    0,
    Math.PI * 2,
  )
  context.fill()

  context.save()
  context.beginPath()
  context.arc(0, 0, radius * 0.78, Math.PI * 1.05, Math.PI * 1.48)
  context.strokeStyle = 'rgba(255, 255, 255, 0.34)'
  context.lineWidth = Math.max(2, radius * 0.07)
  context.shadowColor = 'rgba(255, 255, 255, 0.32)'
  context.shadowBlur = radius * 0.12
  context.stroke()

  context.beginPath()
  context.arc(0, 0, radius * 0.8, Math.PI * 0.05, Math.PI * 0.38)
  context.strokeStyle = withAlpha(color.highlight, 0.20)
  context.lineWidth = Math.max(2, radius * 0.065)
  context.shadowColor = withAlpha(color.fill, 0.18)
  context.shadowBlur = radius * 0.10
  context.stroke()
  context.restore()

  if (star.tier === 3) {
    context.fillStyle = color.highlight
    drawSparkles(context, radius, alpha)
  }
  context.restore()
}

export const drawBubbleStarGlyph = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha = 1,
  scale = 1,
): void => {
  const color = getStarColor(star.color)
  const { radius } = getStarTier(star.tier)
  const starRadius = radius * STAR_RADIUS_RATIOS[star.tier]

  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  context.rotate(angle)
  context.globalAlpha = alpha
  if (star.tier === 3) {
    context.shadowColor = color.fill
    context.shadowBlur = radius * 0.28
  }

  context.fillStyle = color.fill
  context.strokeStyle = color.accent
  context.lineWidth = Math.max(1.5, radius * 0.06)
  context.lineJoin = 'round'
  traceStar(context, starRadius)
  context.fill()
  context.stroke()

  if (star.tier >= 2) {
    context.strokeStyle = color.highlight
    context.lineWidth = Math.max(1, radius * 0.025)
    traceStar(context, starRadius * 0.7)
    context.stroke()
  }
  context.restore()
}

export const drawBubbleStarEntity = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha = 1,
  scale = 1,
): void => {
  drawBubbleStarShell(context, x, y, star, alpha, scale)
  drawBubbleStarGlyph(context, x, y, star, angle, alpha, scale)
}

export const drawBubbleStar = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha = 1,
  scale = 1,
): void => {
  drawBubbleStarGlow(context, x, y, star, alpha, scale)
  drawBubbleStarEntity(context, x, y, star, angle, alpha, scale)
}
