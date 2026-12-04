export const FIRST_MAGNET_SCORE = 500
export const MAGNET_SCORE_INCREMENT = 250

export function magnetProgress(score: number) {
  // The first two intervals are equal. Only later intervals grow with each reward.
  let earned = 0
  let previous = 0
  let next = FIRST_MAGNET_SCORE
  while (score >= next) {
    earned += 1
    previous = next
    next += FIRST_MAGNET_SCORE + (earned - 1) * MAGNET_SCORE_INCREMENT
  }
  return { earned, remaining: next - score, fraction: (score - previous) / (next - previous) }
}

export const ITEM_REWARD_FLIGHT_MS = 850

export interface ItemRewardFlight {
  x: number
  y: number
  bornAt: number
}

export interface GameItemsState {
  mergeCount: number
  mergeActive: boolean
  mergeInFlight?: boolean
  selectedStarId: number | null
}

export const createGameItemsState = (): GameItemsState => ({
  mergeCount: 0,
  mergeActive: false,
  selectedStarId: null,
})
