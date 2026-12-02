export const MERGE_ITEM_SCORE_INTERVAL = 500

export const ITEM_REWARD_FLIGHT_MS = 850

export interface ItemRewardFlight {
  x: number
  y: number
  bornAt: number
}

export interface GameItemsState {
  mergeCount: number
  mergeActive: boolean
  selectedStarId: number | null
}

export const createGameItemsState = (): GameItemsState => ({
  mergeCount: 0,
  mergeActive: false,
  selectedStarId: null,
})
