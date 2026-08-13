export const BASE_GRAVITY = 1.05
export const TILT_DEAD_ZONE_RADIANS = 5 * Math.PI / 180
export const TILT_MAX_RADIANS = 30 * Math.PI / 180
export const TILT_SMOOTHING_MS = 120
export const TILT_STALE_MS = 500

const MIN_SCREEN_PLANE_RATIO = 0.2

export interface DeviceGravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

export interface GravityVector {
  x: number
  y: number
}

export type TiltXDirection = -1 | 1

export const mapGravitySampleToTilt = (
  sample: DeviceGravitySample,
  xDirection: TiltXDirection = 1,
): number | null => {
  const values = [sample.x, sample.y, sample.z]
  if (!values.every(value => typeof value === 'number' && Number.isFinite(value))) return null
  const x = Number(sample.x) * xDirection
  const y = Number(sample.y)
  const z = Number(sample.z)
  const magnitude = Math.hypot(x, y, z)
  const screenPlane = Math.hypot(x, y)
  if (magnitude === 0 || y <= 0 || screenPlane / magnitude < MIN_SCREEN_PLANE_RATIO) return null

  const raw = Math.atan2(x, y)
  const progress = Math.min(
    1,
    Math.max(
      0,
      (Math.abs(raw) - TILT_DEAD_ZONE_RADIANS)
        / (TILT_MAX_RADIANS - TILT_DEAD_ZONE_RADIANS),
    ),
  )
  return Math.sign(raw) * progress * TILT_MAX_RADIANS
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
      (this.lastAdvancedAt !== null && now < this.lastAdvancedAt)
      || (this.lastSampleAt !== null && now < this.lastSampleAt)
    ) this.reset()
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
    const target = this.lastSampleAt !== null && now - this.lastSampleAt < TILT_STALE_MS
      ? this.targetAngle
      : 0
    const alpha = 1 - Math.exp(-elapsed / TILT_SMOOTHING_MS)
    this.currentAngle += (target - this.currentAngle) * alpha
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
