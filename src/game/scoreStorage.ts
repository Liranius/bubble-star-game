export const HIGH_SCORE_KEY = 'bubble-star:high-score:v3'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const validScore = (value: unknown): value is number => (
  Number.isSafeInteger(value) && Number(value) >= 0
)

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
    const raw = storage.getItem(HIGH_SCORE_KEY)
    if (raw === null) return 0
    const value = Number(raw)
    return validScore(value) ? value : 0
  } catch {
    return 0
  }
}

export const writeHighScore = (score: number, storage = fallbackStorage()): boolean => {
  if (!storage || !validScore(score)) return false
  try {
    storage.setItem(HIGH_SCORE_KEY, String(score))
    return true
  } catch {
    return false
  }
}

export const recordHighScore = (current: number, candidate: number): number => (
  validScore(candidate) && candidate > current ? candidate : current
)
