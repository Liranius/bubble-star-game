import { GravityAngleFilter, ThreeStateTiltMapper } from './threeStateTilt'
import type { WxApi } from './wxApi'

export class WxTiltInput {
  private enabled = false
  private destroyed = false
  private enableGeneration = 0
  private deviceMotionListening = false
  private accelerometerListening = false
  private fallbackStarted = false
  private deviceMotionListener: ((sample: { gamma?: number | null }) => void) | null = null
  private accelerationListener: ((sample: { x: number; y: number; z: number }) => void) | null = null
  private readonly mapper = new ThreeStateTiltMapper()
  private readonly gravityFilter = new GravityAngleFilter()

  constructor(
    private readonly wxApi: Pick<
      WxApi,
      | 'startDeviceMotionListening'
      | 'stopDeviceMotionListening'
      | 'onDeviceMotionChange'
      | 'offDeviceMotionChange'
      | 'startAccelerometer'
      | 'stopAccelerometer'
      | 'onAccelerometerChange'
      | 'offAccelerometerChange'
    >,
    private readonly onTilt: (tiltRadians: number, at: number) => void,
    private readonly onReset: () => void,
    private readonly now: () => number = Date.now,
  ) {}

  setEnabled(enabled: boolean): void {
    if (this.destroyed) return
    if (!enabled) {
      this.disable()
      return
    }
    if (this.enabled) return

    const generation = ++this.enableGeneration
    this.enabled = true
    this.fallbackStarted = false
    this.resetState()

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
      this.stopAccelerometer()
      this.startFallback(generation)
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.disable()
  }

  private handleDeviceMotion(sample: { gamma?: number | null }, generation: number): void {
    if (
      generation !== this.enableGeneration
      || !this.enabled
      || this.destroyed
      || !this.deviceMotionListening
    ) return
    if (typeof sample.gamma !== 'number' || !Number.isFinite(sample.gamma)) return
    this.emitAngle(sample.gamma, this.now())
  }

  private handleAcceleration(
    sample: { x: number; y: number; z: number },
    generation: number,
  ): void {
    if (
      generation !== this.enableGeneration
      || !this.enabled
      || this.destroyed
      || !this.accelerometerListening
    ) return
    const at = this.now()
    const angle = this.gravityFilter.push({
      x: sample.x,
      y: -sample.y,
      z: sample.z,
    }, at)
    if (angle === null) return
    this.emitAngle(angle, at)
  }

  private emitAngle(angle: number, at: number): void {
    const result = this.mapper.pushAngle(angle)
    if (result.changed) this.onTilt(result.angle, at)
  }

  private startFallback(generation: number): void {
    if (
      generation !== this.enableGeneration
      || !this.enabled
      || this.destroyed
      || this.fallbackStarted
    ) return

    this.fallbackStarted = true
    this.stopAccelerometer()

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
    if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
    this.enableGeneration += 1
    this.enabled = false
    this.stopDeviceMotion()
    this.stopAccelerometer()
    this.fallbackStarted = false
    this.resetState()
    this.onReset()
  }

  private disable(): void {
    if (!this.enabled) return
    this.enableGeneration += 1
    this.enabled = false
    this.stopDeviceMotion()
    this.stopAccelerometer()
    this.fallbackStarted = false
    this.resetState()
    this.onReset()
  }

  private stopDeviceMotion(): void {
    if (!this.deviceMotionListening) return
    const listener = this.deviceMotionListener
    this.deviceMotionListening = false
    this.deviceMotionListener = null
    try {
      if (listener !== null) this.wxApi.offDeviceMotionChange(
        listener as unknown as Parameters<WxApi['offDeviceMotionChange']>[0],
      )
    } catch { /* best effort */ }
    try { this.wxApi.stopDeviceMotionListening() } catch { /* best effort */ }
  }

  private stopAccelerometer(): void {
    if (!this.accelerometerListening) return
    const listener = this.accelerationListener
    this.accelerometerListening = false
    this.accelerationListener = null
    try {
      if (listener !== null) this.wxApi.offAccelerometerChange(
        listener as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
      )
    } catch { /* best effort */ }
    try { this.wxApi.stopAccelerometer() } catch { /* best effort */ }
  }

  private resetState(): void {
    this.mapper.reset()
    this.gravityFilter.reset()
  }
}
