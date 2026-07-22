import { describe, expect, it, vi } from 'vitest'
import { readMuted, SOUND_SETTINGS_KEY, writeMuted } from './soundSettings'

describe('soundSettings', () => {
  it('defaults to sound enabled', () => expect(readMuted(undefined)).toBe(false))

  it('round-trips the muted flag', () => {
    const storage = { getItem: vi.fn(() => '{"muted":true}'), setItem: vi.fn() }
    expect(readMuted(storage)).toBe(true)
    expect(writeMuted(false, storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(SOUND_SETTINGS_KEY, '{"muted":false}')
  })

  it.each(['broken', '{}', '{"muted":1}'])('defaults for %s', value => {
    expect(readMuted({ getItem: vi.fn(() => value), setItem: vi.fn() })).toBe(false)
  })
})
