import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import type { GameSettings } from '../game/gameSettings'
import type { StarKind } from '../game/starConfig'

export interface BubbleStarUiViewInput {
  screen: 'home' | 'playing'
  settingsOpen: boolean
  gameOver: boolean
  score: number
  highScore: number
  nextStar: StarKind
  nextRevealId: number
  nextRevealStartedAt: number | null
  now: number
  settings: GameSettings
  snapshot: BubbleStarSnapshot | null
  fatalError: string | null
}

export type BubbleStarUiView = BubbleStarUiViewInput & {
  displayedScore: number
}

export const createBubbleStarUiView = (
  input: BubbleStarUiViewInput,
): BubbleStarUiView => ({
  ...input,
  displayedScore: Math.max(input.score, input.highScore),
})
