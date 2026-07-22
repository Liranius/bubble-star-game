export const SOUND_SETTINGS_KEY = 'bubble-star:settings:v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const fallbackStorage = (): StorageLike | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export const readMuted = (storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    const raw = storage.getItem(SOUND_SETTINGS_KEY)
    if (raw === null) return false
    const value = JSON.parse(raw) as { muted?: unknown }
    return typeof value.muted === 'boolean' ? value.muted : false
  } catch {
    return false
  }
}

export const writeMuted = (muted: boolean, storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    storage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ muted }))
    return true
  } catch {
    return false
  }
}
