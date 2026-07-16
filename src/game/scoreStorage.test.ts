import { describe, expect, it, vi } from 'vitest'
import { HIGH_SCORE_KEY, readHighScore, writeHighScore } from './scoreStorage'

describe('scoreStorage', () => {
  it('reads a finite non-negative integer', () => {
    const storage = { getItem: vi.fn(() => '42'), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(42)
  })

  it.each(['broken', '-2', '1.5', 'Infinity'])('falls back for %s', value => {
    const storage = { getItem: vi.fn(() => value), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(0)
  })

  it('swallows storage errors and writes only valid scores', () => {
    const storage = { getItem: vi.fn(() => { throw new Error('blocked') }), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(0)
    expect(writeHighScore(9, storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(HIGH_SCORE_KEY, '9')
  })
})
