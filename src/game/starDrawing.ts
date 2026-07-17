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

const traceStar = (context: CanvasRenderingContext2D, outerRadius: number): void => {
  const [first, ...rest] = buildStarPoints(outerRadius)
  context.beginPath()
  context.moveTo(first.x, first.y)
  rest.forEach(point => context.lineTo(point.x, point.y))
  context.closePath()
}

const drawSparkles = (
  context: CanvasRenderingContext2D,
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

export const drawBubbleStar = (
  context: CanvasRenderingContext2D,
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
  context.globalAlpha = alpha * 0.24
  context.fillStyle = color.fill
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.fill()

  context.globalAlpha = alpha
  context.strokeStyle = 'rgba(255, 255, 255, 0.88)'
  context.lineWidth = Math.max(1.5, radius * 0.055)
  context.stroke()

  context.fillStyle = 'rgba(255, 255, 255, 0.38)'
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
  context.rotate(angle)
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

  if (star.tier === 3) {
    context.fillStyle = color.highlight
    drawSparkles(context, radius, alpha)
  }
  context.restore()
}
