import { describe, expect, it } from 'vitest'
import { CollisionLedger, DangerTracker, getStarCollisionResult } from './gameRules'

describe('game rules', () => {
  it('merges matching tier one and two stars, then clears tier three', () => {
    expect(getStarCollisionResult({ color: 'sky', tier: 1 }, { color: 'sky', tier: 1 })).toEqual({
      action: 'merge',
      next: { color: 'sky', tier: 2 },
      score: 10,
    })
    expect(getStarCollisionResult({ color: 'mint', tier: 2 }, { color: 'mint', tier: 2 })).toEqual({
      action: 'merge',
      next: { color: 'mint', tier: 3 },
      score: 30,
    })
    expect(
      getStarCollisionResult({ color: 'grape', tier: 3 }, { color: 'grape', tier: 3 }),
    ).toEqual({
      action: 'clear',
      score: 80,
    })
  })

  it('rejects different colors or tiers', () => {
    expect(
      getStarCollisionResult({ color: 'coral', tier: 1 }, { color: 'gold', tier: 1 }),
    ).toBeNull()
    expect(
      getStarCollisionResult({ color: 'coral', tier: 1 }, { color: 'coral', tier: 2 }),
    ).toBeNull()
  })

  it('blocks duplicate bodies within one collision batch', () => {
    const ledger = new CollisionLedger()
    ledger.beginBatch()

    expect(ledger.tryConsume(11, 12)).toBe(true)
    expect(ledger.tryConsume(11, 13)).toBe(false)
    expect(ledger.tryConsume(12, 11)).toBe(false)
  })

  it('does not retain body ids from the previous collision batch', () => {
    const ledger = new CollisionLedger()
    ledger.beginBatch()
    expect(ledger.tryConsume(11, 12)).toBe(true)

    ledger.beginBatch()

    expect(ledger.tryConsume(11, 13)).toBe(true)
  })

  it('requires continuous time above the danger line', () => {
    const danger = new DangerTracker(1500)
    expect(danger.update(1, true, 1000)).toBe(false)
    expect(danger.update(1, true, 2400)).toBe(false)
    expect(danger.update(1, false, 2450)).toBe(false)
    expect(danger.update(1, true, 3000)).toBe(false)
    expect(danger.update(1, true, 4500)).toBe(true)
  })

  it('caps support loss protection for a continuous crossing and clears it on landing', () => {
    const danger = new DangerTracker(1500)
    danger.update(1, true, 0)
    danger.allowFall(1, 1490, 400)
    expect(danger.update(1, true, 1500)).toBe(false)
    danger.allowFall(1, 1850, 400)
    expect(danger.update(1, true, 1900)).toBe(true)
    danger.update(1, false, 1901)
    expect(danger.update(1, true, 2000)).toBe(false)
    expect(danger.update(1, true, 3500)).toBe(true)
  })

  it('tracks interleaved bodies independently when one leaves the danger line', () => {
    const danger = new DangerTracker(1500)
    expect(danger.update(1, true, 1000)).toBe(false)
    expect(danger.update(2, true, 1200)).toBe(false)

    expect(danger.update(1, false, 2000)).toBe(false)

    expect(danger.update(2, true, 2700)).toBe(true)
  })
})
