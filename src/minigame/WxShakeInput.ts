import { ShakeDetector, type ShakeCommand } from '../game/shakeDetection'
import type { WxApi } from './wxApi'

const STANDARD_GRAVITY = 9.80665

export class WxShakeInput {
  private readonly detector = new ShakeDetector()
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
    private readonly onShake: (command: ShakeCommand) => void,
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
    const wasEnabled = this.enabled
    this.enableGeneration += 1
    this.enabled = false
    if (wasEnabled) {
      try {
        this.wxApi.offAccelerometerChange(
          this.handleSample as unknown as Parameters<WxApi['offAccelerometerChange']>[0],
        )
      } catch { /* best effort */ }
      try { this.wxApi.stopAccelerometer() } catch { /* best effort */ }
    }
    this.detector.reset()
  }

  private readonly handleSample = (sample: { x: number }): void => {
    if (!this.enabled || this.destroyed) return
    const command = this.detector.push(
      { gravityX: sample.x * STANDARD_GRAVITY },
      this.now(),
    )
    if (command) this.onShake(command)
  }

  private handleFailure(generation: number): void {
    if (generation !== this.enableGeneration || !this.enabled || this.destroyed) return
    this.disable()
  }
}
