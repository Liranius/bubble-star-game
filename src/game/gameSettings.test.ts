import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GAME_SETTINGS,
  GAME_SETTINGS_KEY,
  LEGACY_SOUND_SETTINGS_KEY,
  readGameSettings,
  writeGameSettings,
} from './gameSettings'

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

describe('gameSettings', () => {
  it('defaults to sound and next preview enabled', () => {
    expect(readGameSettings(undefined)).toEqual(DEFAULT_GAME_SETTINGS)
  })

  it('prefers a valid current settings object', () => {
    const storage = memoryStorage({
      [GAME_SETTINGS_KEY]: JSON.stringify({ soundEnabled: true, showNext: false }),
      [LEGACY_SOUND_SETTINGS_KEY]: JSON.stringify({ muted: true }),
    })
    expect(readGameSettings(storage)).toEqual({ soundEnabled: true, showNext: false })
  })

  it('migrates the legacy muted value without hiding next', () => {
    const storage = memoryStorage({
      [LEGACY_SOUND_SETTINGS_KEY]: JSON.stringify({ muted: true }),
    })
    expect(readGameSettings(storage)).toEqual({ soundEnabled: false, showNext: true })
    expect(JSON.parse(storage.getItem(GAME_SETTINGS_KEY)!)).toEqual({
      soundEnabled: false,
      showNext: true,
    })
  })

  it('returns migrated settings when persisting the v2 value throws', () => {
    const storage: TestStorage = {
      getItem: (key) =>
        key === LEGACY_SOUND_SETTINGS_KEY ? JSON.stringify({ muted: true }) : null,
      setItem: () => {
        throw new Error('storage unavailable')
      },
    }

    expect(readGameSettings(storage)).toEqual({ soundEnabled: false, showNext: true })
  })

  it.each(['{bad json', JSON.stringify({ soundEnabled: true })])(
    'rejects partial or malformed current settings: %s',
    (current) => {
      const storage = memoryStorage({
        [GAME_SETTINGS_KEY]: current,
        [LEGACY_SOUND_SETTINGS_KEY]: JSON.stringify({ muted: true }),
      })
      expect(readGameSettings(storage)).toEqual(DEFAULT_GAME_SETTINGS)
    },
  )

  it('writes only a complete boolean settings object', () => {
    const storage = memoryStorage()
    expect(writeGameSettings({ soundEnabled: false, showNext: false }, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(GAME_SETTINGS_KEY)!)).toEqual({
      soundEnabled: false,
      showNext: false,
    })
    expect(writeGameSettings({ soundEnabled: true } as never, storage)).toBe(false)
  })
})
