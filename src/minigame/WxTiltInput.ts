import { GravityAngleFilter, ThreeStateTiltMapper } from '../game/threeStateTilt'
import type { WxApi } from './wxApi'

const ACCELERATION_TIMEOUT_MS = 1_500

export class WxTiltInput {
  private enabled = false
  private desiredEnabled = false
  private destroyed = false
  private enableGeneration = 0
  private pendingStopCount = 0
  private deviceMotionListening = false
  private accelerometerListening = false
  private fallbackStarted = false
  private lastAccelerationAt: number | null = null
  private lastSignalAt = 0
  private accelerationTimer?: ReturnType<typeof setTimeout>
  private deviceMotionListener: ((sample: { gamma?: number | null }) => void) | null = null
  private accelerationListener: ((sample: { x: number; y: number; z: number }) => void) | null =
    null
  private readonly mapper = new ThreeStateTiltMapper()
  private readonly gravityFilter = new GravityAngleFilter()
  readonly platform: 'ios' | 'android' | 'other'
  private readonly deviceMotionAngleScale: number

  constructor(
    private readonly wxApi: Pick<
      WxApi,
      | 'startDeviceMotionListening'
      | 'stopDeviceMotionListening'
      | 'onDeviceMotionChange'
      | 'offDeviceMotionChange'
      | 'getDeviceInfo'
      | 'startAccelerometer'
      | 'stopAccelerometer'
      | 'onAccelerometerChange'
      | 'offAccelerometerChange'
    >,
    private readonly onTilt: (tiltRadians: number, at: number) => boolean | void,
    private readonly onReset: () => void,
    private readonly now: () => number = Date.now,
  ) {
    let platform = ''
    try {
      platform = String(wxApi.getDeviceInfo().platform ?? '')
        .trim()
        .toLowerCase()
    } catch {
      // Unknown hosts retain the unit documented by the WeChat API.
    }
    this.platform = platform === 'ios' || platform === 'android' ? platform : 'other'
    this.deviceMotionAngleScale = platform === 'android' ? -Math.PI / 180 : 1
  }

  setEnabled(enabled: boolean): void {
    if (this.destroyed) return
    this.desiredEnabled = enabled
    if (!enabled) {
      this.disable()
      return
    }
    this.startIfReady()
  }

  signalMissing(at: number): boolean {
    return at - this.lastSignalAt >= 2 * ACCELERATION_TIMEOUT_MS
  }

  private startIfReady(): void {
    if (!this.desiredEnabled || this.destroyed || this.enabled) return

    if (this.accelerometerListening || this.deviceMotionListening) {
      this.enabled = true
      this.resetState()
      this.watchAcceleration(this.enableGeneration)
      return
    }
    if (this.pendingStopCount > 0) return

    const generation = ++this.enableGeneration
    this.enabled = true
    this.fallbackStarted = false
    this.resetState()
    this.startPrimary(generation)
    this.watchAcceleration(generation)
  }

  // Some hosts accept startAccelerometer but deliver no usable samples. Leave the
  // original listener in place so delayed or resumed gravity can take priority.
  private watchAcceleration(generation: number): void {
    if (!this.enabled || !this.accelerometerListening || this.fallbackStarted) return
    const check = () => {
      this.accelerationTimer = undefined
      if (generation !== this.enableGeneration || !this.enabled || this.fallbackStarted) return
      if (this.lastAccelerationAt !== null) {
        const elapsed = this.now() - this.lastAccelerationAt
        if (elapsed >= 0 && elapsed < ACCELERATION_TIMEOUT_MS) {
          this.accelerationTimer = setTimeout(check, ACCELERATION_TIMEOUT_MS - elapsed)
          return
        }
      }
      this.fallbackStarted = true
      this.startDeviceMotionFallback(generation)
    }
    this.accelerationTimer = setTimeout(check, ACCELERATION_TIMEOUT_MS)
  }

  private clearAccelerationWatch(): void {
    if (this.accelerationTimer !== undefined) clearTimeout(this.accelerationTimer)
    this.accelerationTimer = undefined
    this.lastAccelerationAt = null
  }

  private startPrimary(generation: number): void {
    try {
      const listener = (sample: { x: number; y: number; z: number }): void => {
        this.handleAcceleration(sample, generation)
      }
      this.accelerationListener = listener
      this.accelerometerListening = true
      this.wxApi.onAccelerometerChange(listener)
      this.wxApi.startAccelerometer({
        interval: 'game',
        fail: () => this.startFallback(generation),
      })
    } catch {
      this.startFallback(generation)
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.desiredEnabled = false
    this.destroyed = true
    this.enableGeneration += 1
    const wasEnabled = this.enabled
    this.enabled = false
    this.stopDeviceMotion()
    this.stopAccelerometer()
    this.fallbackStarted = false
    this.resetState()
    if (wasEnabled) this.onReset()
  }

  private handleDeviceMotion(sample: { gamma?: number | null }, generation: number): void {
    if (
      generation !== this.enableGeneration ||
      !this.enabled ||
      this.destroyed ||
      !this.deviceMotionListening
    )
      return
    if (typeof sample.gamma !== 'number' || !Number.isFinite(sample.gamma)) return
    const at = this.now()
    if (
      this.lastAccelerationAt !== null &&
      at >= this.lastAccelerationAt &&
      at - this.lastAccelerationAt < ACCELERATION_TIMEOUT_MS
    )
      return
    const angle = sample.gamma * this.deviceMotionAngleScale
    this.emitAngle(angle, at)
  }

  private handleAcceleration(
    sample: { x: number; y: number; z: number },
    generation: number,
  ): void {
    if (
      generation !== this.enableGeneration ||
      !this.enabled ||
      this.destroyed ||
      !this.accelerometerListening
    )
      return
    const at = this.now()
    const angle = this.gravityFilter.push(
      {
        x: sample.x,
        y: -sample.y,
        z: sample.z,
      },
      at,
    )
    if (angle === null) return
    this.lastAccelerationAt = at
    this.emitAngle(angle, at)
  }

  private emitAngle(angle: number, at: number): void {
    this.lastSignalAt = at
    const result = this.mapper.pushAngle(angle)
    if (result.changed) this.onTilt(result.angle, at)
  }

  private startFallback(generation: number): void {
    if (generation !== this.enableGeneration || this.destroyed || this.fallbackStarted) return

    this.fallbackStarted = true
    this.clearAccelerationWatch()
    // Device motion has its own listener. A missing stop acknowledgement must not block it.
    this.stopAccelerometer()
    if (this.enabled) this.startDeviceMotionFallback(generation)
  }

  private startDeviceMotionFallback(generation: number): void {
    try {
      const listener = (sample: { gamma?: number | null }): void => {
        this.handleDeviceMotion(sample, generation)
      }
      this.deviceMotionListener = listener
      this.deviceMotionListening = true
      this.wxApi.onDeviceMotionChange(listener)
      this.wxApi.startDeviceMotionListening({
        interval: 'game',
        fail: () => this.failSession(generation),
      })
    } catch {
      this.failSession(generation)
    }
  }

  private failSession(generation: number): void {
    if (generation !== this.enableGeneration || this.destroyed) return
    if (this.accelerometerListening) {
      this.stopDeviceMotion()
      return
    }
    this.enableGeneration += 1
    this.desiredEnabled = false
    const wasEnabled = this.enabled
    this.enabled = false
    this.stopDeviceMotion()
    this.stopAccelerometer()
    this.fallbackStarted = false
    this.resetState()
    if (wasEnabled) this.onReset()
  }

  private disable(): void {
    if (!this.enabled) return
    this.enabled = false
    this.resetState()
    this.onReset()
  }

  private stopDeviceMotion(): void {
    if (!this.deviceMotionListening) return
    const listener = this.deviceMotionListener
    this.deviceMotionListening = false
    this.deviceMotionListener = null
    try {
      if (listener !== null)
        this.wxApi.offDeviceMotionChange(
          listener as unknown as Parameters<WxApi['offDeviceMotionChange']>[0],
        )
    } catch {
      /* best effort */
    }
    this.trackStop(
      (settle) =>
        this.wxApi.stopDeviceMotionListening({
          success: settle,
          fail: settle,
          complete: settle,
        }) as unknown as void | PromiseLike<unknown>,
    )
  }

  private stopAccelerometer(): void {
    if (!this.accelerometerListening) return
    const listener = this.accelerationListener
    this.accelerometerListening = false
    this.accelerationListener = null
    try {
      if (listener !== null)
        this.wxApi.offAccelerometerChange(
          listener as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
        )
    } catch {
      /* best effort */
    }
    this.trackStop(
      (settle) =>
        this.wxApi.stopAccelerometer({
          success: settle,
          fail: settle,
          complete: settle,
        }) as unknown as void | PromiseLike<unknown>,
    )
  }

  private trackStop(stop: (settle: () => void) => void | PromiseLike<unknown>): void {
    this.pendingStopCount += 1
    let settled = false
    const settle = (): void => {
      if (settled) return
      settled = true
      this.pendingStopCount -= 1
      this.startIfReady()
    }

    try {
      const result = stop(settle)
      result?.then(settle, settle)
    } catch {
      settle()
    }
  }

  private resetState(): void {
    this.lastSignalAt = this.now()
    this.clearAccelerationWatch()
    this.mapper.reset()
    this.gravityFilter.reset()
  }
}
