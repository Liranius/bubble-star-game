export const DEFAULT_WAITING_STAR_Y = 70
export const WAITING_STAR_VISUAL_CLEARANCE = 2

export const getWaitingStarY = (
  radius: number,
  dangerLineY = 112,
): number => Math.min(
  DEFAULT_WAITING_STAR_Y,
  dangerLineY - radius - WAITING_STAR_VISUAL_CLEARANCE,
)
