import { describe, expect, it } from 'vitest'
import { scoreCombo } from './comboScoring'

describe('scoreCombo', () => {
  it.each([
    [1, 0],
    [2, 10],
    [3, 20],
    [4, 30],
    [5, 40],
    [6, 50],
    [7, 50],
    [20, 50],
  ])('scores event %s with bonus %s', (count, bonus) => {
    expect(scoreCombo(30, count)).toEqual({ count, base: 30, bonus, total: 30 + bonus })
  })

  it('normalizes invalid counts to the first event', () => {
    expect(scoreCombo(10, 0)).toEqual({ count: 1, base: 10, bonus: 0, total: 10 })
  })
})
