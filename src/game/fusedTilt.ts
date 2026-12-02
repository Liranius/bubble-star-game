export const TILT_ENTRY_RADIANS = (5 * Math.PI) / 180
export const TILT_EXIT_RADIANS = (3 * Math.PI) / 180
export const TILT_TARGET_RADIANS = (20 * Math.PI) / 180
export const FUSION_CORRECTION_MS = 250
export const FUSED_TILT_STALE_MS = 500
export const GYROSCOPE_STALE_MS = 100

const MIN_SCREEN_PLANE_RATIO = 0.2
const ANGLE_EPSILON = 1e-12

export interface DeviceGravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

export type TiltState = 'left' | 'upright' | 'right'

export interface FusedTiltResult {
  angle: number
  state: TiltState
  changed: boolean
}

const gravityAngle = (sample: DeviceGravitySample): number | null => {
  const values = [sample.x, sample.y, sample.z]
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null

  const x = Number(sample.x)
  const y = Number(sample.y)
  const z = Number(sample.z)
  const magnitude = Math.hypot(x, y, z)
  const screenPlane = Math.hypot(x, y)
  if (magnitude === 0 || y <= 0 || screenPlane / magnitude < MIN_SCREEN_PLANE_RATIO) return null

  return Math.atan2(x, y)
}

const targetFor = (state: TiltState): number => {
  if (state === 'left') return -TILT_TARGET_RADIANS
  if (state === 'right') return TILT_TARGET_RADIANS
  return 0
}

export class FusedTiltController {
  private fusedAngle = 0
  private gyroRate = 0
  private state: TiltState = 'upright'
  private hasAcceleration = false
  private hasGyroscope = false
  private lastAccelerationAt: number | null = null
  private lastGyroscopeAt: number | null = null
  private lastAdvancedAt: number | null = null
  private pendingUprightChange = false

  pushAcceleration(sample: DeviceGravitySample, at: number): boolean {
    const measuredAngle = gravityAngle(sample)
    if (measuredAngle === null || !Number.isFinite(at)) return false
    if (this.isTimestampRegression(at)) {
      const changed = this.state !== 'upright'
      this.reset()
      this.pendingUprightChange = changed
      return false
    }

    if (
      this.hasAcceleration &&
      this.lastAccelerationAt !== null &&
      at - this.lastAccelerationAt >= FUSED_TILT_STALE_MS
    ) {
      const changed = this.state !== 'upright'
      this.reset()
      this.pendingUprightChange = changed
    }
    this.expireGyroscope(at)

    if (!this.hasAcceleration) {
      this.fusedAngle = measuredAngle
      this.hasAcceleration = true
      this.lastAdvancedAt = at
    } else if (!this.hasGyroscope) {
      this.fusedAngle = measuredAngle
      this.lastAdvancedAt = at
    } else {
      this.predictTo(at)
      const elapsed = at - Number(this.lastAccelerationAt)
      const correction = 1 - Math.exp(-elapsed / FUSION_CORRECTION_MS)
      this.fusedAngle += (measuredAngle - this.fusedAngle) * correction
    }
    this.lastAccelerationAt = at
    return true
  }

  disableGyroscope(at: number): boolean {
    if (!Number.isFinite(at)) return false
    if (this.isTimestampRegression(at)) {
      const changed = this.state !== 'upright'
      this.reset()
      this.pendingUprightChange = changed
      return false
    }

    this.expireGyroscope(at)
    if (this.hasAcceleration) this.predictTo(at)
    this.gyroRate = 0
    this.hasGyroscope = false
    this.lastGyroscopeAt = null
    return true
  }

  pushGyroscope(zRadiansPerSecond: number, at: number): boolean {
    if (!Number.isFinite(zRadiansPerSecond) || !Number.isFinite(at)) return false
    if (this.isTimestampRegression(at)) {
      const changed = this.state !== 'upright'
      this.reset()
      this.pendingUprightChange = changed
      return false
    }

    this.expireGyroscope(at)
    if (this.hasAcceleration) this.predictTo(at)
    else this.lastAdvancedAt = at
    this.gyroRate = zRadiansPerSecond
    this.hasGyroscope = true
    this.lastGyroscopeAt = at
    return true
  }

  advance(at: number): FusedTiltResult {
    if (!Number.isFinite(at)) return this.result(false)
    if (this.isTimestampRegression(at)) {
      const changed = this.state !== 'upright'
      this.reset()
      return this.result(changed)
    }
    if (!this.hasAcceleration || this.lastAccelerationAt === null) {
      this.lastAdvancedAt = at
      const changed = this.pendingUprightChange
      this.pendingUprightChange = false
      return this.result(changed)
    }

    this.expireGyroscope(at)
    this.predictTo(at)
    if (at - this.lastAccelerationAt >= FUSED_TILT_STALE_MS) {
      const changed = this.state !== 'upright'
      this.reset()
      this.lastAdvancedAt = at
      return this.result(changed)
    }

    const nextState = this.nextState()
    const changed = this.pendingUprightChange || nextState !== this.state
    this.pendingUprightChange = false
    this.state = nextState
    return this.result(changed)
  }

  reset(): void {
    this.fusedAngle = 0
    this.gyroRate = 0
    this.state = 'upright'
    this.hasAcceleration = false
    this.hasGyroscope = false
    this.lastAccelerationAt = null
    this.lastGyroscopeAt = null
    this.lastAdvancedAt = null
    this.pendingUprightChange = false
  }

  private predictTo(at: number): void {
    if (this.lastAdvancedAt !== null) {
      this.fusedAngle += (this.gyroRate * (at - this.lastAdvancedAt)) / 1000
    }
    this.lastAdvancedAt = at
  }

  private isTimestampRegression(at: number): boolean {
    return this.lastAdvancedAt !== null && at < this.lastAdvancedAt
  }

  private expireGyroscope(at: number): void {
    if (
      !this.hasGyroscope ||
      this.lastGyroscopeAt === null ||
      at - this.lastGyroscopeAt < GYROSCOPE_STALE_MS
    )
      return

    const cutoff = this.lastGyroscopeAt + GYROSCOPE_STALE_MS
    if (this.lastAdvancedAt === null || cutoff > this.lastAdvancedAt) this.predictTo(cutoff)
    this.gyroRate = 0
    this.hasGyroscope = false
    this.lastGyroscopeAt = null
  }

  private nextState(): TiltState {
    if (this.fusedAngle <= -TILT_ENTRY_RADIANS + ANGLE_EPSILON) return 'left'
    if (this.fusedAngle >= TILT_ENTRY_RADIANS - ANGLE_EPSILON) return 'right'
    if (this.state === 'left' && this.fusedAngle <= -TILT_EXIT_RADIANS + ANGLE_EPSILON)
      return 'left'
    if (this.state === 'right' && this.fusedAngle >= TILT_EXIT_RADIANS - ANGLE_EPSILON)
      return 'right'
    return 'upright'
  }

  private result(changed: boolean): FusedTiltResult {
    return {
      angle: targetFor(this.state),
      state: this.state,
      changed,
    }
  }
}
