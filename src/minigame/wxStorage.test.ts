import { describe, expect, it } from 'vitest'
import type { WxApi } from './wxApi'
import { createWxStorage } from './wxStorage'

type WxStorageApi = Pick<WxApi, 'getStorageSync' | 'setStorageSync'>

describe('createWxStorage', () => {
  it('round-trips string storage and converts missing values to null', () => {
    const values = new Map<string, unknown>()
    const storage = createWxStorage({
      getStorageSync: (key) => values.get(key),
      setStorageSync: (key, value) => values.set(key, value),
    } as WxStorageApi)

    expect(storage.getItem('missing')).toBeNull()
    storage.setItem('score', '40')
    expect(storage.getItem('score')).toBe('40')
  })

  it('normalizes null and non-string legacy values without swallowing wx errors', () => {
    const values = new Map<string, unknown>([
      ['empty', null],
      ['legacy-score', 120],
    ])
    const storage = createWxStorage({
      getStorageSync: (key) => {
        if (key === 'broken') throw new Error('read failed')
        return values.get(key)
      },
      setStorageSync: (key, value) => {
        if (key === 'broken') throw new Error('write failed')
        values.set(key, value)
      },
    } as WxStorageApi)

    expect(storage.getItem('empty')).toBeNull()
    expect(storage.getItem('legacy-score')).toBe('120')
    expect(() => storage.getItem('broken')).toThrow('read failed')
    expect(() => storage.setItem('broken', 'value')).toThrow('write failed')
  })
})
