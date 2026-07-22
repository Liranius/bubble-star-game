import {
  randomStarKind,
  type StarColor,
  type StarKind,
} from './starConfig'

export interface GenerationState {
  consecutiveMisses: number
}

export const INITIAL_GENERATION_STATE: Readonly<GenerationState> = {
  consecutiveMisses: 0,
}

export interface GenerationRandoms {
  pityRandom: () => number
  colorRandom: () => number
  tierRandom: () => number
}

export interface GenerationResult {
  star: StarKind
  state: GenerationState
  protectedGeneration: boolean
}

const protectedStar = (
  board: readonly StarKind[],
  randoms: GenerationRandoms,
): StarKind => {
  const useBoardColor = randoms.pityRandom() < 0.7
  if (!useBoardColor || board.length === 0) {
    return randomStarKind(randoms.colorRandom, randoms.tierRandom)
  }

  const colorIndex = Math.min(
    board.length - 1,
    Math.floor(randoms.colorRandom() * board.length),
  )
  const color: StarColor = board[colorIndex].color
  const { tier } = randomStarKind(() => 0, randoms.tierRandom)
  return { color, tier }
}

export const generateNextStar = (
  board: readonly StarKind[],
  state: GenerationState,
  randoms: GenerationRandoms = {
    pityRandom: Math.random,
    colorRandom: Math.random,
    tierRandom: Math.random,
  },
): GenerationResult => {
  const protectedGeneration = state.consecutiveMisses >= 4
  const star = protectedGeneration
    ? protectedStar(board, randoms)
    : randomStarKind(randoms.colorRandom, randoms.tierRandom)
  const matches = board.some(item => item.color === star.color && item.tier === star.tier)

  return {
    star,
    protectedGeneration,
    state: protectedGeneration || matches
      ? { consecutiveMisses: 0 }
      : { consecutiveMisses: state.consecutiveMisses + 1 },
  }
}
