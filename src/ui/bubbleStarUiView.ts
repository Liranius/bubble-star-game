import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import type { GameSettings } from '../game/gameSettings'
import type { StarKind } from '../game/starConfig'

export type ScoreDisplayMode = 'current' | 'high'

export interface BubbleStarUiViewInput {
  screen: 'home' | 'playing'
  settingsOpen: boolean
  gameOver: boolean
  score: number
  highScore: number
  scoreDisplayMode: ScoreDisplayMode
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
  displayedScore: input.scoreDisplayMode === 'high' ? input.highScore : input.score,
})
