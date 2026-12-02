import { describe, expect, it, vi } from 'vitest'
import { HIGH_SCORE_KEY, readHighScore, recordHighScore, writeHighScore } from './scoreStorage'

type TestStorage = Pick<Storage, 'getItem' | 'setItem'>

const memoryStorage = (seed: Record<string, string> = {}): TestStorage => {
  const values = new Map(Object.entries(seed))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

describe('scoreStorage', () => {
  it('starts the v3 score at zero even when legacy records exist', () => {
    const storage = memoryStorage({
      'bubble-star:high-scores:v2': JSON.stringify({ casual: 500, standard: 400, extreme: 300 }),
    })
    expect(readHighScore(storage)).toBe(0)
  })

  it.each(['', '-1', '2.5', 'NaN'])('treats invalid stored score %s as zero', (raw) => {
    expect(readHighScore(memoryStorage({ [HIGH_SCORE_KEY]: raw }))).toBe(0)
  })

  it('reads and writes only a valid v3 score', () => {
    const storage = memoryStorage()
    expect(writeHighScore(42, storage)).toBe(true)
    expect(storage.getItem(HIGH_SCORE_KEY)).toBe('42')
    expect(readHighScore(storage)).toBe(42)
    expect(writeHighScore(-1, storage)).toBe(false)
  })

  it('records only a valid improvement', () => {
    expect(recordHighScore(40, 39)).toBe(40)
    expect(recordHighScore(40, 41)).toBe(41)
    expect(recordHighScore(40, -1)).toBe(40)
    expect(recordHighScore(40, Number.MAX_SAFE_INTEGER + 1)).toBe(40)
  })

  it('survives unavailable storage', () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error('blocked')
      }),
      setItem: vi.fn(() => {
        throw new Error('blocked')
      }),
    }
    expect(readHighScore(storage)).toBe(0)
    expect(writeHighScore(1, storage)).toBe(false)
  })
})
