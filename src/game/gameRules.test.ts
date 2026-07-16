import { describe, expect, it } from 'vitest'
import { CollisionLedger, DangerTracker, getMergeResult } from './gameRules'

describe('game rules', () => {
  it('merges equal non-final levels with configured score', () => {
    expect(getMergeResult(2, 2)).toEqual({ nextLevel: 3, score: 7 })
    expect(getMergeResult(2, 3)).toBeNull()
    expect(getMergeResult(10, 10)).toBeNull()
  })

  it('consumes each body once even across different pairs', () => {
    const ledger = new CollisionLedger()
    expect(ledger.tryConsume(11, 12)).toBe(true)
    expect(ledger.tryConsume(11, 13)).toBe(false)
    expect(ledger.tryConsume(12, 11)).toBe(false)
  })

  it('requires continuous time above the danger line', () => {
    const danger = new DangerTracker(1500)
    expect(danger.update(1, true, 1000)).toBe(false)
    expect(danger.update(1, true, 2400)).toBe(false)
    expect(danger.update(1, false, 2450)).toBe(false)
    expect(danger.update(1, true, 3000)).toBe(false)
    expect(danger.update(1, true, 4500)).toBe(true)
  })
})
