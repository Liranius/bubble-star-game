export const HAS_STARTED_KEY = 'bubble-star:has-started:v1'
export const LEGACY_VISIT_KEYS = [
  'bubble-star:high-score:v1',
  'bubble-star:high-scores:v2',
] as const

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const fallbackStorage = (): StorageLike | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export const readHasStarted = (storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    if (storage.getItem(HAS_STARTED_KEY) === '1') return true
    return LEGACY_VISIT_KEYS.some(key => storage.getItem(key) !== null)
  } catch {
    return false
  }
}

export const writeHasStarted = (storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    storage.setItem(HAS_STARTED_KEY, '1')
    return true
  } catch {
    return false
  }
}
