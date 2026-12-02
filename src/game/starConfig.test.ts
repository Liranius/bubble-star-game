import { describe, expect, it } from 'vitest'
import { STAR_COLORS, STAR_TIERS, getStarName, randomStarKind } from './starConfig'

describe('starConfig', () => {
  it('defines five colors and three fixed tiers', () => {
    expect(STAR_COLORS.map(({ id }) => id)).toEqual(['coral', 'gold', 'mint', 'sky', 'grape'])
    expect(STAR_TIERS).toEqual([
      { tier: 1, radius: 24, weight: 0.6, score: 10 },
      { tier: 2, radius: 38, weight: 0.3, score: 30 },
      { tier: 3, radius: 54, weight: 0.1, score: 80 },
    ])
    expect(STAR_COLORS.length * STAR_TIERS.length).toBe(15)
    expect(getStarName({ color: 'sky', tier: 2 })).toBe('湖蓝 · 二阶')
  })

  it.each([
    [0, 'coral'],
    [0.199999, 'coral'],
    [0.2, 'gold'],
    [0.4, 'mint'],
    [0.6, 'sky'],
    [0.8, 'grape'],
    [0.999999, 'grape'],
  ] as const)('maps color random %s to %s', (value, color) => {
    expect(
      randomStarKind(
        () => value,
        () => 0,
      ).color,
    ).toBe(color)
  })

  it.each([
    [0, 1],
    [0.599999, 1],
    [0.6, 2],
    [0.899999, 2],
    [0.9, 3],
    [0.999999, 3],
  ] as const)('maps tier random %s to tier %s', (value, tier) =>
    expect(
      randomStarKind(
        () => 0,
        () => value,
      ).tier,
    ).toBe(tier),
  )
})
