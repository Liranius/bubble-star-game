import {
  FUSED_TILT_STALE_MS,
  FusedTiltController,
} from '../game/fusedTilt'
import type { WxApi } from './wxApi'

export class WxTiltInput {
  private enabled = false
  private destroyed = false
  private enableGeneration = 0
  private gyroscopeListening = false
  private staleTimer: ReturnType<typeof setTimeout> | null = null
  private readonly controller = new FusedTiltController()

  constructor(
    private readonly wxApi: Pick<
      WxApi,
      | 'onAccelerometerChange'
      | 'offAccelerometerChange'
      | 'startAccelerometer'
      | 'stopAccelerometer'
      | 'onGyroscopeChange'
      | 'offGyroscopeChange'
      | 'startGyroscope'
      | 'stopGyroscope'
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
    try {
      this.wxApi.onAccelerometerChange(this.handleSample)
      this.wxApi.startAccelerometer({
        interval: 'game',
        fail: () => this.handleFailure(generation),
      })
    } catch {
      this.disable()
      return
    }
    if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
    this.startGyroscope(generation)
  }

  destroy(): void {
    if (this.destroyed) return
    this.disable()
    this.destroyed = true
  }

  private disable(): void {
    if (!this.enabled) return
    this.enableGeneration += 1
    this.enabled = false
    this.clearStaleTimer()
    try {
      this.wxApi.offAccelerometerChange(
        this.handleSample as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
      )
    } catch { /* best effort */ }
    try { this.wxApi.stopAccelerometer() } catch { /* best effort */ }
    this.stopGyroscope()
    this.controller.reset()
    this.onReset()
  }

  private readonly handleSample = (sample: { x: number; y: number; z: number }): void => {
    if (!this.enabled || this.destroyed) return
    const at = this.now()
    if (this.controller.pushAcceleration(sample, at)) this.scheduleStaleCheck()
    this.emitChangedState(at)
  }

  private readonly handleGyroscopeSample = (sample: { x: number; y: number; z: number }): void => {
    if (!this.enabled || this.destroyed || !this.gyroscopeListening) return
    const at = this.now()
    this.controller.pushGyroscope(-sample.z, at)
    this.emitChangedState(at)
  }

  private handleFailure(generation: number): void {
    if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
    this.disable()
  }

  private startGyroscope(generation: number): void {
    try {
      this.gyroscopeListening = true
      this.wxApi.onGyroscopeChange(this.handleGyroscopeSample)
      this.wxApi.startGyroscope({
        interval: 'game',
        fail: () => {
          if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
          this.controller.disableGyroscope(this.now())
          this.stopGyroscope()
        },
      })
    } catch {
      this.controller.disableGyroscope(this.now())
      this.stopGyroscope()
    }
  }

  private stopGyroscope(): void {
    if (!this.gyroscopeListening) return
    this.gyroscopeListening = false
    try {
      this.wxApi.offGyroscopeChange(
        this.handleGyroscopeSample as unknown as Parameters<WxApi['offGyroscopeChange']>[0],
      )
    } catch { /* best effort */ }
    try { this.wxApi.stopGyroscope() } catch { /* best effort */ }
  }

  private emitChangedState(at: number): void {
    const result = this.controller.advance(at)
    if (result.changed) this.onTilt(result.angle, at)
  }

  private scheduleStaleCheck(): void {
    this.clearStaleTimer()
    this.staleTimer = setTimeout(() => {
      this.staleTimer = null
      this.emitChangedState(this.now())
    }, FUSED_TILT_STALE_MS)
  }

  private clearStaleTimer(): void {
    if (this.staleTimer === null) return
    clearTimeout(this.staleTimer)
    this.staleTimer = null
  }
}
