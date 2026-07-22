export const GAME_SETTINGS_KEY = 'bubble-star:settings:v2'
export const LEGACY_SOUND_SETTINGS_KEY = 'bubble-star:settings:v1'

export interface GameSettings {
  soundEnabled: boolean
  showNext: boolean
}

export const DEFAULT_GAME_SETTINGS: Readonly<GameSettings> = {
  soundEnabled: true,
  showNext: true,
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const fallbackStorage = (): StorageLike | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

const defaultSettings = (): GameSettings => ({ ...DEFAULT_GAME_SETTINGS })

const validSettings = (value: unknown): value is GameSettings => {
  if (!value || typeof value !== 'object') return false
  const settings = value as Partial<GameSettings>
  return typeof settings.soundEnabled === 'boolean' && typeof settings.showNext === 'boolean'
}

export const readGameSettings = (storage = fallbackStorage()): GameSettings => {
  if (!storage) return defaultSettings()
  try {
    const current = storage.getItem(GAME_SETTINGS_KEY)
    if (current !== null) {
      try {
        const parsed: unknown = JSON.parse(current)
        return validSettings(parsed)
          ? { soundEnabled: parsed.soundEnabled, showNext: parsed.showNext }
          : defaultSettings()
      } catch {
        return defaultSettings()
      }
    }

    const legacy = storage.getItem(LEGACY_SOUND_SETTINGS_KEY)
    if (legacy === null) return defaultSettings()
    const parsed: unknown = JSON.parse(legacy)
    if (!parsed || typeof parsed !== 'object') return defaultSettings()
    const muted = (parsed as { muted?: unknown }).muted
    if (typeof muted !== 'boolean') return defaultSettings()

    const migrated = { soundEnabled: !muted, showNext: true }
    try {
      storage.setItem(GAME_SETTINGS_KEY, JSON.stringify(migrated))
    } catch {
      // Keep the migrated value for this session when persistence is unavailable.
    }
    return migrated
  } catch {
    return defaultSettings()
  }
}

export const writeGameSettings = (
  settings: GameSettings,
  storage = fallbackStorage(),
): boolean => {
  if (!storage || !validSettings(settings)) return false
  try {
    storage.setItem(GAME_SETTINGS_KEY, JSON.stringify({
      soundEnabled: settings.soundEnabled,
      showNext: settings.showNext,
    }))
    return true
  } catch {
    return false
  }
}
