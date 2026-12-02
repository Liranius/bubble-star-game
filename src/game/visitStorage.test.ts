import { describe, expect, it } from 'vitest'
import { HAS_STARTED_KEY, readHasStarted, writeHasStarted } from './visitStorage'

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

describe('visitStorage', () => {
  it('shows home for clean storage and skips it for current or legacy players', () => {
    expect(readHasStarted(memoryStorage())).toBe(false)
    expect(readHasStarted(memoryStorage({ [HAS_STARTED_KEY]: '1' }))).toBe(true)
    expect(readHasStarted(memoryStorage({ 'bubble-star:high-score:v1': '0' }))).toBe(true)
    expect(
      readHasStarted(
        memoryStorage({
          'bubble-star:high-scores:v2': JSON.stringify({ casual: 0, standard: 0, extreme: 0 }),
        }),
      ),
    ).toBe(true)
  })

  it('writes the permanent start marker without touching legacy scores', () => {
    const storage = memoryStorage({ 'bubble-star:high-score:v1': '90' })
    expect(writeHasStarted(storage)).toBe(true)
    expect(storage.getItem(HAS_STARTED_KEY)).toBe('1')
    expect(storage.getItem('bubble-star:high-score:v1')).toBe('90')
  })
})
