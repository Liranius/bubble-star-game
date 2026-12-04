import { getStarTier, type StarTier } from '../game/starConfig'
import { BUBBLE_STAR_UI_DESIGN as design } from './bubbleStarUiDesign'
import type { Rect } from './bubbleStarUiLayout'

export const getPipePreviewLayout = (tier: StarTier) => {
  const diameter = getStarTier(tier).radius * 2
  const offset = tier === 1 ? diameter / 3 : diameter / 2
  return { diameter, offset }
}

export function getPipeBubble(pipe: Rect, tier: StarTier, startedAt: number | null, now: number) {
  const scale = pipe.width / design.layout.pipeWidth
  const { diameter, offset } = getPipePreviewLayout(tier)
  const radius = (diameter * scale) / 2
  const elapsed = startedAt === null ? design.animation.pipeRevealMs : now - startedAt
  const progress = Math.max(0, Math.min(1, elapsed / design.animation.pipeRevealMs))
  return {
    x: pipe.x + pipe.width / 2,
    restingY: pipe.y + pipe.height - offset * scale + radius,
    translateY: -2 * radius * (1 - progress),
    radius,
    scale,
  }
}
