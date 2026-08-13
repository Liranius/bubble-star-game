import { mapGravitySampleToTilt } from '../game/tiltGravity'
import type { WxApi } from './wxApi'

export class WxTiltInput {
  private enabled = false
  private destroyed = false
  private enableGeneration = 0

  constructor(
    private readonly wxApi: Pick<
      WxApi,
      | 'onAccelerometerChange'
      | 'offAccelerometerChange'
      | 'startAccelerometer'
      | 'stopAccelerometer'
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
    }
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
    try {
      this.wxApi.offAccelerometerChange(
        this.handleSample as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
      )
    } catch { /* best effort */ }
    try { this.wxApi.stopAccelerometer() } catch { /* best effort */ }
    this.onReset()
  }

  private readonly handleSample = (sample: { x: number; y: number; z: number }): void => {
    if (!this.enabled || this.destroyed) return
    const tilt = mapGravitySampleToTilt(sample, -1)
    if (tilt !== null) this.onTilt(tilt, this.now())
  }

  private handleFailure(generation: number): void {
    if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
    this.disable()
  }
}
