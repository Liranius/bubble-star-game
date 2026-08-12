export const SHAKE_THRESHOLD = 5
export const SHAKE_WINDOW_MS = 280
export const SHAKE_COOLDOWN_MS = 1_000

const MIN_SHAKE_STRENGTH = 0.9
const MAX_SHAKE_STRENGTH = 1.5
const MAX_STRENGTH_RANGE = 15

export type ShakeDirection = -1 | 1

export interface ShakeCommand {
  direction: ShakeDirection
  strength: number
}

export interface ShakeSample {
  accelerationX?: number | null
  gravityX?: number | null
}

interface TimedAxisSample {
  value: number
  at: number
}

interface ShakeCandidate {
  range: number
  direction: ShakeDirection
}

const strengthForRange = (range: number): number => {
  const progress = (range - SHAKE_THRESHOLD) / (MAX_STRENGTH_RANGE - SHAKE_THRESHOLD)
  return Math.min(
    MAX_SHAKE_STRENGTH,
    Math.max(MIN_SHAKE_STRENGTH, MIN_SHAKE_STRENGTH + progress * 0.6),
  )
}

const candidateFor = (history: readonly TimedAxisSample[]): ShakeCandidate | null => {
  if (history.length < 2) return null

  let min = history[0]
  let max = history[0]
  for (const sample of history.slice(1)) {
    if (sample.value <= min.value) min = sample
    if (sample.value >= max.value) max = sample
  }

  const range = max.value - min.value
  if (range < SHAKE_THRESHOLD) return null
  return {
    range,
    direction: max.at > min.at ? 1 : -1,
  }
}

export class ShakeDetector {
  private accelerationHistory: TimedAxisSample[] = []
  private gravityHistory: TimedAxisSample[] = []
  private lastTimestamp: number | null = null
  private lastShakeAt: number | null = null

  push(sample: ShakeSample, now: number): ShakeCommand | null {
    if (this.lastTimestamp !== null && now < this.lastTimestamp) this.reset()
    this.lastTimestamp = now

    this.accelerationHistory = this.updateHistory(
      this.accelerationHistory,
      sample.accelerationX,
      now,
    )
    this.gravityHistory = this.updateHistory(this.gravityHistory, sample.gravityX, now)

    const candidates = [
      candidateFor(this.accelerationHistory),
      candidateFor(this.gravityHistory),
    ].filter((candidate): candidate is ShakeCandidate => candidate !== null)
    if (candidates.length === 0) return null

    const candidate = candidates.reduce((stronger, current) =>
      current.range > stronger.range ? current : stronger,
    )
    if (this.lastShakeAt !== null && now - this.lastShakeAt < SHAKE_COOLDOWN_MS) return null

    this.lastShakeAt = now
    this.accelerationHistory = []
    this.gravityHistory = []
    return {
      direction: candidate.direction,
      strength: strengthForRange(candidate.range),
    }
  }

  reset(): void {
    this.accelerationHistory = []
    this.gravityHistory = []
    this.lastTimestamp = null
    this.lastShakeAt = null
  }

  private updateHistory(
    history: readonly TimedAxisSample[],
    value: number | null | undefined,
    now: number,
  ): TimedAxisSample[] {
    const cutoff = now - SHAKE_WINDOW_MS
    const current = history.filter(sample => sample.at >= cutoff)
    if (Number.isFinite(value)) current.push({ value: Number(value), at: now })
    return current
  }
}
