export const SHAKE_THRESHOLD = 8
export const SHAKE_COOLDOWN_MS = 2_000

export type ShakeDirection = -1 | 1

export interface ShakeCommand {
  direction: ShakeDirection
  strength: number
}

export interface ShakeSample {
  accelerationX?: number | null
  gravityX?: number | null
}

export class ShakeDetector {
  private previousGravityX: number | null = null
  private lastShakeAt: number | null = null

  push(sample: ShakeSample, now: number): ShakeCommand | null {
    let value: number | null = Number.isFinite(sample.accelerationX)
      ? Number(sample.accelerationX)
      : null
    if (value === null && Number.isFinite(sample.gravityX)) {
      const gravityX = Number(sample.gravityX)
      const previous = this.previousGravityX
      this.previousGravityX = gravityX
      if (previous === null) return null
      value = gravityX - previous
    }
    if (value === null || Math.abs(value) < SHAKE_THRESHOLD) return null
    if (this.lastShakeAt !== null && now - this.lastShakeAt < SHAKE_COOLDOWN_MS) return null
    this.lastShakeAt = now
    return {
      direction: value < 0 ? -1 : 1,
      strength: Math.min(1.5, Math.max(0.75, Math.abs(value) / 12)),
    }
  }

  reset(): void {
    this.previousGravityX = null
    this.lastShakeAt = null
  }
}
