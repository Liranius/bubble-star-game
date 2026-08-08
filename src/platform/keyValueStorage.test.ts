import { describe, expect, it, vi } from 'vitest'
import { getBrowserStorage, type KeyValueStorage } from './keyValueStorage'

describe('getBrowserStorage', () => {
  it('returns localStorage when it is readable', () => {
    expect(getBrowserStorage()).toBe(window.localStorage)
  })

  it('returns undefined when localStorage access throws', () => {
    const getter = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(getBrowserStorage()).toBeUndefined()
    getter.mockRestore()
  })

  it('accepts a non-DOM storage implementation structurally', () => {
    const memory: KeyValueStorage = {
      getItem: () => null,
      setItem: () => undefined,
    }
    expect(memory.getItem('key')).toBeNull()
  })
})
