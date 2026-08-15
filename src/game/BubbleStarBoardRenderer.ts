import {
  BUBBLE_STAR_DANGER_LINE_Y,
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
  type BubbleStarSnapshot,
} from './BubbleStarEngine'
import type { Canvas2D } from './canvas2d'
import {
  EFFECT_LIFETIME_MS,
  getComboFeedbackProgress,
  getSuccessorScale,
} from './effects'
import {
  directBubbleStarPainter,
  type BubbleStarPainter,
} from './BubbleStarPainter'
import { getStarTier } from './starConfig'

const drawDangerLine = (context: Canvas2D, hasDanger: boolean): void => {
  context.save()
  context.setLineDash([9, 8])
  context.lineWidth = 2
  context.strokeStyle = hasDanger ? '#e63946' : '#d97706'
  if (hasDanger) {
    context.shadowColor = '#e63946'
    context.shadowBlur = 18
  }
  context.beginPath()
  context.moveTo(12, BUBBLE_STAR_DANGER_LINE_Y)
  context.lineTo(408, BUBBLE_STAR_DANGER_LINE_Y)
  context.stroke()
  context.restore()
}

const drawGuide = (context: Canvas2D, snapshot: BubbleStarSnapshot): void => {
  if (snapshot.gameOver) return
  context.save()
  context.setLineDash([5, 9])
  context.lineWidth = 1.5
  context.strokeStyle = 'rgba(85, 107, 47, 0.45)'
  context.beginPath()
  context.moveTo(
    snapshot.previewX,
    snapshot.waitingStarY + getStarTier(snapshot.currentStar.tier).radius + 8,
  )
  context.lineTo(snapshot.previewX, BUBBLE_STAR_DESIGN_HEIGHT - 12)
  context.stroke()
  context.restore()
}

const drawEffects = (context: Canvas2D, snapshot: BubbleStarSnapshot): void => {
  for (const ring of snapshot.rings) {
    const age = snapshot.now - ring.bornAt
    const progress = Math.max(0, age / EFFECT_LIFETIME_MS)
    const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * progress
    context.save()
    context.globalAlpha = (1 - progress) * (ring.kind === 'clear-ring' ? 0.9 : 0.65)
    context.strokeStyle = ring.color
    context.lineWidth = ring.kind === 'clear-ring' ? 4.5 : 2.5
    context.beginPath()
    context.arc(ring.x, ring.y, radius, 0, Math.PI * 2)
    context.stroke()
    context.restore()
  }

  for (const particle of snapshot.particles) {
    const age = snapshot.now - particle.bornAt
    const progress = Math.max(0, age / EFFECT_LIFETIME_MS)
    const seconds = age / 1000
    const x = particle.x + particle.velocityX * seconds
    const y = particle.y + particle.velocityY * seconds + 80 * seconds * seconds
    const radius = particle.radius * (1 - progress * 0.45)
    context.save()
    context.globalAlpha = 1 - progress
    context.fillStyle = particle.color
    context.beginPath()
    if (particle.kind === 'highlight') {
      context.arc(x, y, radius, 0, Math.PI * 2)
    } else {
      context.translate(x, y)
      context.rotate(progress * Math.PI)
      context.moveTo(0, -radius)
      context.lineTo(radius * 0.3, -radius * 0.3)
      context.lineTo(radius, 0)
      context.lineTo(radius * 0.3, radius * 0.3)
      context.lineTo(0, radius)
      context.lineTo(-radius * 0.3, radius * 0.3)
      context.lineTo(-radius, 0)
      context.lineTo(-radius * 0.3, -radius * 0.3)
      context.closePath()
    }
    context.fill()
    context.restore()
  }
}

const drawComboFeedback = (context: Canvas2D, snapshot: BubbleStarSnapshot): void => {
  for (const feedback of snapshot.comboFeedback) {
    const progress = getComboFeedbackProgress(feedback, snapshot.now)
    if (progress === null) continue

    const y = feedback.y - 22 - progress * 42
    context.save()
    context.globalAlpha = 1 - progress
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.shadowColor = 'rgba(255, 255, 255, 0.9)'
    context.shadowBlur = 5
    context.fillStyle = feedback.color
    context.font = '700 22px system-ui, sans-serif'
    context.fillText(`连击 ×${feedback.count}`, feedback.x, y)
    context.font = '700 17px system-ui, sans-serif'
    context.fillText(`+${feedback.bonus}`, feedback.x, y + 22)
    context.restore()
  }
}

export const drawBubbleStarBoard = (
  context: Canvas2D,
  snapshot: BubbleStarSnapshot,
  painter: BubbleStarPainter = directBubbleStarPainter,
): void => {
  context.fillStyle = '#fff4d6'
  context.fillRect(0, 0, BUBBLE_STAR_DESIGN_WIDTH, BUBBLE_STAR_DESIGN_HEIGHT)

  drawDangerLine(context, snapshot.hasDanger)
  drawGuide(context, snapshot)

  const renderStars = snapshot.stars.map(star => ({
    ...star,
    renderScale: star.scaleStartedAt === undefined
      ? 1
      : getSuccessorScale(star.scaleStartedAt, snapshot.now),
  }))

  if (painter.drawBoardStars) {
    painter.drawBoardStars(context, renderStars)
  } else if (painter.drawsCompleteStarsInOnePass === true) {
    for (const star of renderStars) {
      painter.drawComplete(
        context,
        star.x,
        star.y,
        star.star,
        star.angle,
        1,
        star.renderScale,
      )
    }
  } else {
    for (const star of renderStars) {
      painter.drawGlow(context, star.x, star.y, star.star, 1, star.renderScale)
    }
    for (const star of renderStars) {
      painter.drawEntity(
        context,
        star.x,
        star.y,
        star.star,
        star.angle,
        1,
        star.renderScale,
      )
    }
  }

  if (!snapshot.gameOver) {
    painter.drawComplete(
      context,
      snapshot.previewX,
      snapshot.waitingStarY,
      snapshot.currentStar,
      0,
      0.78,
    )
  }

  drawEffects(context, snapshot)
  drawComboFeedback(context, snapshot)
}
