export const MINIGAME_TILT_ENTRY_RADIANS = (12 * Math.PI) / 180
export const MINIGAME_TILT_EXIT_RADIANS = (8 * Math.PI) / 180
export const MINIGAME_TILT_TARGET_RADIANS = (15 * Math.PI) / 180
export const GRAVITY_FILTER_TIME_CONSTANT_MS = 120

const MIN_VECTOR_LENGTH = 1e-6
const MIN_SCREEN_PLANE_GRAVITY_RATIO = 0.05

export type MiniGameTiltState = 'left' | 'upright' | 'right'

export interface MiniGameTiltResult {
  angle: number
  state: MiniGameTiltState
  changed: boolean
}

export interface GravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

const targetFor = (state: MiniGameTiltState): number => {
  if (state === 'left') return -MINIGAME_TILT_TARGET_RADIANS
  if (state === 'right') return MINIGAME_TILT_TARGET_RADIANS
  return 0
}

export class ThreeStateTiltMapper {
  private state: MiniGameTiltState = 'upright'

  pushAngle(angleRadians: number): MiniGameTiltResult {
    if (!Number.isFinite(angleRadians)) return this.result(false)
    let next = this.state
    if (angleRadians <= -MINIGAME_TILT_ENTRY_RADIANS) next = 'left'
    else if (angleRadians >= MINIGAME_TILT_ENTRY_RADIANS) next = 'right'
    else if (
      angleRadians >= -MINIGAME_TILT_EXIT_RADIANS &&
      angleRadians <= MINIGAME_TILT_EXIT_RADIANS
    )
      next = 'upright'
    const changed = next !== this.state
    this.state = next
    return this.result(changed)
  }

  reset(): void {
    this.state = 'upright'
  }

  private result(changed: boolean): MiniGameTiltResult {
    return { angle: targetFor(this.state), state: this.state, changed }
  }
}

export class GravityAngleFilter {
  private x = 0
  private y = 0
  private z = 0
  private lastAt: number | null = null

  push(sample: GravitySample, at: number): number | null {
    const values = [sample.x, sample.y, sample.z]
    if (
      !Number.isFinite(at) ||
      !values.every((value) => typeof value === 'number' && Number.isFinite(value))
    )
      return null
    const x = Number(sample.x)
    const y = Number(sample.y)
    const z = Number(sample.z)
    const vectorLength = Math.hypot(x, y, z)
    if (vectorLength < MIN_VECTOR_LENGTH) return null
    if (Math.hypot(x, y) / vectorLength < MIN_SCREEN_PLANE_GRAVITY_RATIO) {
      this.reset()
      return 0
    }
    if (this.lastAt === null || at < this.lastAt) {
      this.x = x
      this.y = y
      this.z = z
    } else {
      const alpha = 1 - Math.exp(-(at - this.lastAt) / GRAVITY_FILTER_TIME_CONSTANT_MS)
      this.x += (x - this.x) * alpha
      this.y += (y - this.y) * alpha
      this.z += (z - this.z) * alpha
    }
    this.lastAt = at
    return Math.atan2(this.x, this.y)
  }

  reset(): void {
    this.x = 0
    this.y = 0
    this.z = 0
    this.lastAt = null
  }
}
