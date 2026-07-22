import { describe, expect, it, vi } from 'vitest'
import {
  INITIAL_GENERATION_STATE,
  generateNextStar,
} from './starGeneration'

const randoms = (pity: number, color: number, tier: number) => ({
  pityRandom: vi.fn(() => pity),
  colorRandom: vi.fn(() => color),
  tierRandom: vi.fn(() => tier),
})

describe('generateNextStar', () => {
  it('uses protection only after four ordinary misses', () => {
    let state = INITIAL_GENERATION_STATE
    for (let index = 0; index < 4; index += 1) {
      const result = generateNextStar(
        [{ color: 'coral', tier: 1 }],
        state,
        randoms(0, 0.3, 0.95),
      )
      expect(result.protectedGeneration).toBe(false)
      state = result.state
    }

    const protectedResult = generateNextStar(
      [
        { color: 'coral', tier: 1 },
        { color: 'coral', tier: 2 },
        { color: 'coral', tier: 3 },
        { color: 'sky', tier: 1 },
      ],
      state,
      randoms(0.69, 0.74, 0.95),
    )

    expect(protectedResult.protectedGeneration).toBe(true)
    expect(protectedResult.star).toEqual({ color: 'coral', tier: 3 })
    expect(protectedResult.state).toEqual(INITIAL_GENERATION_STATE)
  })

  it('uses ordinary uniform color selection at the 0.7 protection boundary', () => {
    const injected = randoms(0.7, 0.74, 0)

    const result = generateNextStar(
      [
        { color: 'coral', tier: 1 },
        { color: 'coral', tier: 2 },
        { color: 'coral', tier: 3 },
        { color: 'sky', tier: 1 },
      ],
      { consecutiveMisses: 4 },
      injected,
    )

    expect(result.star).toEqual({ color: 'sky', tier: 1 })
    expect(injected.pityRandom).toHaveBeenCalledOnce()
    expect(injected.colorRandom).toHaveBeenCalledOnce()
    expect(injected.tierRandom).toHaveBeenCalledOnce()
  })

  it.each([
    [0.599, 1],
    [0.6, 2],
    [0.899, 2],
    [0.9, 3],
  ] as const)('uses existing tier boundaries for protected tier random %s', (tier, expected) => {
    const result = generateNextStar(
      [{ color: 'mint', tier: 1 }],
      { consecutiveMisses: 4 },
      randoms(0, 0, tier),
    )

    expect(result.star).toEqual({ color: 'mint', tier: expected })
  })

  it('resets an ordinary streak when the generated star matches the board', () => {
    const result = generateNextStar(
      [{ color: 'sky', tier: 2 }],
      { consecutiveMisses: 3 },
      randoms(0.9, 0.7, 0.7),
    )

    expect(result.star).toEqual({ color: 'sky', tier: 2 })
    expect(result.state.consecutiveMisses).toBe(0)
  })

  it('falls back to ordinary color generation for an empty protected board', () => {
    const injected = randoms(0, 0.9, 0)

    const result = generateNextStar([], { consecutiveMisses: 4 }, injected)

    expect(result.star).toEqual({ color: 'grape', tier: 1 })
    expect(result.state.consecutiveMisses).toBe(0)
    expect(injected.pityRandom).toHaveBeenCalledOnce()
    expect(injected.colorRandom).toHaveBeenCalledOnce()
    expect(injected.tierRandom).toHaveBeenCalledOnce()
  })
})
