import {
  GravityAngleFilter,
  ThreeStateTiltMapper,
  type MiniGameTiltState,
} from './threeStateTilt'
import type { WxApi } from './wxApi'

export interface WxTiltDebugReport {
  source: 'accelerometer' | 'device-motion'
  x: number | null
  y: number | null
  z: number | null
  angleRadians: number | null
  state: MiniGameTiltState | null
  sampleCount: number
  emissionCount: number
  engineAccepted: boolean | null
}

export class WxTiltInput {
  private enabled = false
  private desiredEnabled = false
  private destroyed = false
  private enableGeneration = 0
  private pendingStopCount = 0
  private deviceMotionListening = false
  private accelerometerListening = false
  private fallbackStarted = false
  private sampleCount = 0
  private emissionCount = 0
  private engineAccepted: boolean | null = null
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
    private readonly onTilt: (tiltRadians: number, at: number) => boolean | void,
    private readonly onReset: () => void,
    private readonly now: () => number = Date.now,
    private readonly onDebugSample?: (report: WxTiltDebugReport) => void,
  ) {}

  setEnabled(enabled: boolean): void {
    if (this.destroyed) return
    this.desiredEnabled = enabled
    if (!enabled) {
      this.disable()
      return
    }
    this.startIfReady()
  }

  private startIfReady(): void {
    if (!this.desiredEnabled || this.destroyed || this.enabled) return

    if (this.accelerometerListening || this.deviceMotionListening) {
      this.enabled = true
      this.resetState()
      return
    }
    if (this.pendingStopCount > 0) return

    const generation = ++this.enableGeneration
    this.enabled = true
    this.fallbackStarted = false
    this.resetState()
    this.startPrimary(generation)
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
      generation !== this.enableGeneration
      || !this.enabled
      || this.destroyed
      || !this.deviceMotionListening
    ) return
    this.sampleCount += 1
    if (typeof sample.gamma !== 'number' || !Number.isFinite(sample.gamma)) {
      this.publishDebug('device-motion', null, null, null, null, null)
      return
    }
    const state = this.emitAngle(sample.gamma, this.now())
    this.publishDebug('device-motion', null, null, null, sample.gamma, state)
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
    this.sampleCount += 1
    const at = this.now()
    const angle = this.gravityFilter.push({
      x: sample.x,
      y: -sample.y,
      z: sample.z,
    }, at)
    if (angle === null) {
      this.publishDebug('accelerometer', sample.x, sample.y, sample.z, null, null)
      return
    }
    const state = this.emitAngle(angle, at)
    this.publishDebug('accelerometer', sample.x, sample.y, sample.z, angle, state)
  }

  private emitAngle(angle: number, at: number): MiniGameTiltState {
    const result = this.mapper.pushAngle(angle)
    if (result.changed) {
      this.emissionCount += 1
      this.engineAccepted = this.onTilt(result.angle, at) === true
    }
    return result.state
  }

  private publishDebug(
    source: WxTiltDebugReport['source'],
    x: number | null,
    y: number | null,
    z: number | null,
    angleRadians: number | null,
    state: MiniGameTiltState | null,
  ): void {
    try {
      this.onDebugSample?.({
        source,
        x,
        y,
        z,
        angleRadians,
        state,
        sampleCount: this.sampleCount,
        emissionCount: this.emissionCount,
        engineAccepted: this.engineAccepted,
      })
    } catch {
      // Temporary diagnostics must never interfere with sensor input.
    }
  }

  private startFallback(generation: number): void {
    if (
      generation !== this.enableGeneration
      || this.destroyed
      || this.fallbackStarted
    ) return

    this.fallbackStarted = true
    this.stopAccelerometer(() => {
      if (
        generation !== this.enableGeneration
        || !this.enabled
        || this.destroyed
        || !this.fallbackStarted
      ) return
      this.startDeviceMotionFallback(generation)
    })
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

  private stopDeviceMotion(afterStopped?: () => void): void {
    if (!this.deviceMotionListening) {
      afterStopped?.()
      return
    }
    const listener = this.deviceMotionListener
    this.deviceMotionListening = false
    this.deviceMotionListener = null
    try {
      if (listener !== null) this.wxApi.offDeviceMotionChange(
        listener as unknown as Parameters<WxApi['offDeviceMotionChange']>[0],
      )
    } catch { /* best effort */ }
    this.trackStop(settle => this.wxApi.stopDeviceMotionListening({
      success: settle,
      fail: settle,
      complete: settle,
    }) as unknown as void | PromiseLike<unknown>, afterStopped)
  }

  private stopAccelerometer(afterStopped?: () => void): void {
    if (!this.accelerometerListening) {
      afterStopped?.()
      return
    }
    const listener = this.accelerationListener
    this.accelerometerListening = false
    this.accelerationListener = null
    try {
      if (listener !== null) this.wxApi.offAccelerometerChange(
        listener as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
      )
    } catch { /* best effort */ }
    this.trackStop(settle => this.wxApi.stopAccelerometer({
      success: settle,
      fail: settle,
      complete: settle,
    }) as unknown as void | PromiseLike<unknown>, afterStopped)
  }

  private trackStop(
    stop: (settle: () => void) => void | PromiseLike<unknown>,
    afterStopped?: () => void,
  ): void {
    this.pendingStopCount += 1
    let settled = false
    const settle = (): void => {
      if (settled) return
      settled = true
      this.pendingStopCount -= 1
      try {
        afterStopped?.()
      } finally {
        this.startIfReady()
      }
    }

    try {
      const result = stop(settle)
      result?.then(settle, settle)
    } catch {
      settle()
    }
  }

  private resetState(): void {
    this.mapper.reset()
    this.gravityFilter.reset()
    this.sampleCount = 0
    this.emissionCount = 0
    this.engineAccepted = null
  }
}
