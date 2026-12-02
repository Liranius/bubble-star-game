export const BASE_GRAVITY = 1.05
export const TILT_MAX_RADIANS = (20 * Math.PI) / 180
export const TILT_SMOOTHING_MS = 80

export interface GravityVector {
  x: number
  y: number
}

const vectorFor = (angle: number): GravityVector => ({
  x: BASE_GRAVITY * Math.sin(angle),
  y: BASE_GRAVITY * Math.cos(angle),
})

export class TiltGravityController {
  private currentAngle = 0
  private targetAngle = 0
  private lastAdvancedAt: number | null = null
  private lastSampleAt: number | null = null

  setTarget(tiltRadians: number, now: number): boolean {
    if (!Number.isFinite(tiltRadians) || !Number.isFinite(now)) return false
    if (
      (this.lastAdvancedAt !== null && now < this.lastAdvancedAt) ||
      (this.lastSampleAt !== null && now < this.lastSampleAt)
    )
      this.reset()
    this.targetAngle = Math.min(TILT_MAX_RADIANS, Math.max(-TILT_MAX_RADIANS, tiltRadians))
    this.lastSampleAt = now
    return true
  }

  advance(now: number): GravityVector {
    if (!Number.isFinite(now)) return vectorFor(this.currentAngle)
    if (this.lastAdvancedAt !== null && now < this.lastAdvancedAt) return this.reset()
    if (this.lastAdvancedAt === null) {
      this.lastAdvancedAt = now
      return vectorFor(this.currentAngle)
    }
    const elapsed = now - this.lastAdvancedAt
    this.lastAdvancedAt = now
    const alpha = 1 - Math.exp(-elapsed / TILT_SMOOTHING_MS)
    this.currentAngle += (this.targetAngle - this.currentAngle) * alpha
    return vectorFor(this.currentAngle)
  }

  reset(): GravityVector {
    this.currentAngle = 0
    this.targetAngle = 0
    this.lastAdvancedAt = null
    this.lastSampleAt = null
    return vectorFor(0)
  }
}
