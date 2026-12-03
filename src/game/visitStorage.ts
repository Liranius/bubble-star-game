import type { KeyValueStorage } from '../platform/keyValueStorage'

export const HAS_STARTED_KEY = 'bubble-star:has-started:v1'
export const TUTORIAL_SEEN_KEY = 'bubble-star:tutorial-seen:v1'

export function readTutorialSeen(storage?: KeyValueStorage): boolean {
  try {
    return storage?.getItem(TUTORIAL_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markTutorialSeen(storage?: KeyValueStorage): void {
  writeHasStarted(storage)
  try {
    storage?.setItem(TUTORIAL_SEEN_KEY, '1')
  } catch {
    // Storage can be unavailable. Always allow the player to leave practice.
  }
}

export const LEGACY_VISIT_KEYS = [
  'bubble-star:high-score:v1',
  'bubble-star:high-scores:v2',
] as const

export const readHasStarted = (storage?: KeyValueStorage): boolean => {
  if (!storage) return false
  try {
    if (storage.getItem(HAS_STARTED_KEY) === '1') return true
    return LEGACY_VISIT_KEYS.some((key) => storage.getItem(key) !== null)
  } catch {
    return false
  }
}

export const writeHasStarted = (storage?: KeyValueStorage): boolean => {
  if (!storage) return false
  try {
    storage.setItem(HAS_STARTED_KEY, '1')
    return true
  } catch {
    return false
  }
}
