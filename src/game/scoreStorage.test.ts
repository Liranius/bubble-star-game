import { describe, expect, it, vi } from 'vitest'
import {
  HIGH_SCORES_KEY,
  LEGACY_HIGH_SCORE_KEY,
  readHighScores,
  recordHighScore,
  writeHighScores,
} from './scoreStorage'

describe('scoreStorage', () => {
  it('migrates the legacy bubble-star score to standard once', () => {
    localStorage.setItem(LEGACY_HIGH_SCORE_KEY, '42')
    expect(readHighScores()).toEqual({ casual: 0, standard: 42, extreme: 0 })
    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 0, standard: 42, extreme: 0,
    })
    expect(localStorage.getItem(LEGACY_HIGH_SCORE_KEY)).toBe('42')
  })

  it('validates each v2 field independently', () => {
    const storage = {
      getItem: vi.fn((key: string) => key === HIGH_SCORES_KEY
        ? JSON.stringify({ casual: 9, standard: -1, extreme: 2.5 })
        : null),
      setItem: vi.fn(),
    }
    expect(readHighScores(storage)).toEqual({ casual: 9, standard: 0, extreme: 0 })
  })

  it('records only a valid improvement for the selected difficulty', () => {
    const scores = { casual: 4, standard: 8, extreme: 2 }
    expect(recordHighScore(scores, 'casual', 12)).toEqual({ casual: 12, standard: 8, extreme: 2 })
    expect(recordHighScore(scores, 'standard', 7)).toBe(scores)
    expect(recordHighScore(scores, 'extreme', Number.NaN)).toBe(scores)
  })

  it('returns false when writing fails', () => {
    const storage = { getItem: vi.fn(), setItem: vi.fn(() => { throw new Error('blocked') }) }
    expect(writeHighScores({ casual: 1, standard: 2, extreme: 3 }, storage)).toBe(false)
  })
})
