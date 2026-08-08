import { getBrowserStorage, type KeyValueStorage } from '../platform/keyValueStorage'

export const HAS_STARTED_KEY = 'bubble-star:has-started:v1'
export const LEGACY_VISIT_KEYS = [
  'bubble-star:high-score:v1',
  'bubble-star:high-scores:v2',
] as const

export const readHasStarted = (
  storage: KeyValueStorage | undefined = getBrowserStorage(),
): boolean => {
  if (!storage) return false
  try {
    if (storage.getItem(HAS_STARTED_KEY) === '1') return true
    return LEGACY_VISIT_KEYS.some(key => storage.getItem(key) !== null)
  } catch {
    return false
  }
}

export const writeHasStarted = (
  storage: KeyValueStorage | undefined = getBrowserStorage(),
): boolean => {
  if (!storage) return false
  try {
    storage.setItem(HAS_STARTED_KEY, '1')
    return true
  } catch {
    return false
  }
}
