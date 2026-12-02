import { describe, expect, it } from 'vitest'
import { createBubbleStarUiView } from './bubbleStarUiView'

describe('createBubbleStarUiView', () => {
  it('preserves a null reveal timestamp before any next star has arrived', () => {
    const view = createBubbleStarUiView({
      screen: 'home',
      settingsOpen: false,
      gameOver: false,
      score: 0,
      highScore: 0,
      scoreDisplayMode: 'current',
      nextStar: { color: 'coral', tier: 1 },
      nextRevealId: 0,
      nextRevealStartedAt: null,
      now: 100,
      settings: { soundEnabled: true, showNext: true },
      snapshot: null,
      fatalError: null,
    })

    expect(view.nextRevealStartedAt).toBeNull()
  })

  it.each([
    ['current', 30],
    ['high', 42],
  ] as const)('displays %s score', (scoreDisplayMode, expected) => {
    const view = createBubbleStarUiView({
      screen: 'playing',
      settingsOpen: false,
      gameOver: false,
      score: 30,
      highScore: 42,
      scoreDisplayMode,
      nextStar: { color: 'gold', tier: 1 },
      nextRevealId: 2,
      nextRevealStartedAt: 100,
      now: 250,
      settings: { soundEnabled: true, showNext: true },
      snapshot: null,
      fatalError: null,
    })

    expect(view.displayedScore).toBe(expected)
    expect(view).toMatchObject({ score: 30, highScore: 42 })
  })
})
