import { describe, expect, it, vi } from 'vitest'
import { HIGH_SCORE_KEY, readHighScore, writeHighScore } from './scoreStorage'

describe('scoreStorage', () => {
  it('uses a new key and ignores the old watermelon record', () => {
    localStorage.setItem('merge-watermelon:high-score:v1', '9999')

    expect(HIGH_SCORE_KEY).toBe('bubble-star:high-score:v1')
    expect(readHighScore()).toBe(0)
    expect(localStorage.getItem('merge-watermelon:high-score:v1')).toBe('9999')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBeNull()
  })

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

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid score write %s',
    score => {
      const storage = { getItem: vi.fn(), setItem: vi.fn() }

      expect(writeHighScore(score, storage)).toBe(false)
      expect(storage.setItem).not.toHaveBeenCalled()
    },
  )

  it('returns false when storage rejects a valid write', () => {
    const storage = {
      getItem: vi.fn(),
      setItem: vi.fn(() => {
        throw new Error('blocked')
      }),
    }
    let result: boolean | undefined

    expect(() => {
      result = writeHighScore(9, storage)
    }).not.toThrow()
    expect(result).toBe(false)
    expect(storage.setItem).toHaveBeenCalledWith(HIGH_SCORE_KEY, '9')
  })
})
