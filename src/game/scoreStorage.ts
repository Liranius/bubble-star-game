import type { DifficultyId } from './difficultyConfig'

export const HIGH_SCORES_KEY = 'bubble-star:high-scores:v2'
export const LEGACY_HIGH_SCORE_KEY = 'bubble-star:high-score:v1'

export interface HighScores {
  casual: number
  standard: number
  extreme: number
}

export const EMPTY_HIGH_SCORES: Readonly<HighScores> = {
  casual: 0,
  standard: 0,
  extreme: 0,
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const emptyScores = (): HighScores => ({ ...EMPTY_HIGH_SCORES })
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

const normalizedScores = (value: unknown): HighScores => {
  if (!value || typeof value !== 'object') return emptyScores()
  const record = value as Partial<Record<DifficultyId, unknown>>
  return {
    casual: validScore(record.casual) ? record.casual : 0,
    standard: validScore(record.standard) ? record.standard : 0,
    extreme: validScore(record.extreme) ? record.extreme : 0,
  }
}

export const readHighScores = (storage = fallbackStorage()): HighScores => {
  if (!storage) return emptyScores()
  try {
    const current = storage.getItem(HIGH_SCORES_KEY)
    if (current !== null) {
      try {
        return normalizedScores(JSON.parse(current))
      } catch {
        return emptyScores()
      }
    }

    const legacyValue = storage.getItem(LEGACY_HIGH_SCORE_KEY)
    const legacyScore = legacyValue === null ? 0 : Number(legacyValue)
    const migrated = {
      casual: 0,
      standard: validScore(legacyScore) ? legacyScore : 0,
      extreme: 0,
    }
    try {
      storage.setItem(HIGH_SCORES_KEY, JSON.stringify(migrated))
    } catch {
      // Keep the migrated value for this session when persistence is unavailable.
    }
    return migrated
  } catch {
    return emptyScores()
  }
}

export const writeHighScores = (
  scores: HighScores,
  storage = fallbackStorage(),
): boolean => {
  if (
    !storage
    || !validScore(scores.casual)
    || !validScore(scores.standard)
    || !validScore(scores.extreme)
  ) return false
  try {
    storage.setItem(HIGH_SCORES_KEY, JSON.stringify(scores))
    return true
  } catch {
    return false
  }
}

export const recordHighScore = (
  scores: HighScores,
  difficulty: DifficultyId,
  score: number,
): HighScores => {
  if (!validScore(score) || score <= scores[difficulty]) return scores
  return { ...scores, [difficulty]: score }
}

// Temporary compatibility exports for App until its v2 migration in Task 2.
export const HIGH_SCORE_KEY = LEGACY_HIGH_SCORE_KEY

export const readHighScore = (storage = fallbackStorage()): number => {
  if (!storage) return 0
  try {
    const value = Number(storage.getItem(HIGH_SCORE_KEY))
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
