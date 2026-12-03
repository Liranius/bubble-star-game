import { getStarTier, type StarTier } from '../game/starConfig'

export const getPipePreviewLayout = (tier: StarTier) => {
  const diameter = getStarTier(tier).radius * 2
  const offset = tier === 1 ? diameter / 3 : diameter / 2
  return { diameter, offset }
}
