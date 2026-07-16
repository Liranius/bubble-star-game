export const HIGH_SCORE_KEY = 'merge-watermelon:high-score:v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const fallbackStorage = (): StorageLike | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export const readHighScore = (storage = fallbackStorage()): number => {
  if (!storage) return 0
  try {
    const value = Number(storage.getItem(HIGH_SCORE_KEY))
    return Number.isSafeInteger(value) && value >= 0 ? value : 0
  } catch {
    return 0
  }
}

export const writeHighScore = (score: number, storage = fallbackStorage()): boolean => {
  if (!storage || !Number.isSafeInteger(score) || score < 0) return false
  try {
    storage.setItem(HIGH_SCORE_KEY, String(score))
    return true
  } catch {
    return false
  }
}
