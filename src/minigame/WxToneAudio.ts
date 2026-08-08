import type { GameSoundEvent } from '../game/BubbleStarEngine'
import { toneFor } from '../game/toneConfig'
import type { MiniGameAudioPort } from './MiniGameApp'
import type { WxApi } from './wxApi'

type MiniGameAudioContext = ReturnType<WxApi['createWebAudioContext']>
type MiniGameOscillator = ReturnType<MiniGameAudioContext['createOscillator']>
type MiniGameGain = ReturnType<MiniGameAudioContext['createGain']>

interface ActiveTone {
  oscillator: MiniGameOscillator
  gain: MiniGameGain
}

export class WxToneAudio implements MiniGameAudioPort {
  private context: MiniGameAudioContext | null = null
  private readonly activeTones = new Set<ActiveTone>()
  private muted = false
  private destroyed = false
  private unavailable = false

  constructor(private readonly wxApi: Pick<WxApi, 'createWebAudioContext'>) {}

  play(event: GameSoundEvent): void {
    if (this.muted || this.destroyed) return
    const tone = toneFor(event)
    if (!tone) return
    const context = this.getContext()
    if (!context) return

    let active: ActiveTone | null = null
    let started = false
    try {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      active = { oscillator, gain }
      const now = context.currentTime
      oscillator.type = tone.wave
      oscillator.frequency.setValueAtTime(tone.frequency, now)
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, tone.endingFrequency),
        now + tone.duration,
      )
      gain.gain.setValueAtTime(tone.volume, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration)
      oscillator.connect(gain)
      gain.connect(context.destination)
      this.activeTones.add(active)
      oscillator.onended = () => this.release(active as ActiveTone)
      oscillator.start(now)
      started = true
      oscillator.stop(now + tone.duration)
    } catch {
      if (active) {
        if (started) {
          try { active.oscillator.stop() } catch { /* teardown is best effort */ }
        }
        this.release(active)
      }
    }
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) return
    this.muted = muted
    if (muted) this.stopActiveTones()
  }

  suspend(): void {
    if (this.destroyed) return
    const context = this.context
    if (!context) return
    try {
      void context.suspend().catch(() => undefined)
    } catch {
      // Audio is optional and must never interrupt lifecycle handling.
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.stopActiveTones()
    const context = this.context
    this.context = null
    if (!context) return
    try {
      void context.close().catch(() => undefined)
    } catch {
      // Closing an already closed platform context may throw.
    }
  }

  private getContext(): MiniGameAudioContext | null {
    if (this.unavailable) return null
    if (!this.context) {
      let factory: WxApi['createWebAudioContext'] | undefined
      try {
        factory = this.wxApi.createWebAudioContext
      } catch {
        this.unavailable = true
        return null
      }
      if (typeof factory !== 'function') {
        this.unavailable = true
        return null
      }
      try {
        this.context = factory.call(this.wxApi)
      } catch {
        this.unavailable = true
        return null
      }
    }

    try {
      if (this.context.state === 'suspended') {
        void this.context.resume().catch(() => undefined)
      }
      return this.context
    } catch {
      return null
    }
  }

  private stopActiveTones(): void {
    for (const active of [...this.activeTones]) {
      try { active.oscillator.stop() } catch { /* it may already have stopped */ }
      this.release(active)
    }
  }

  private release(active: ActiveTone): void {
    this.activeTones.delete(active)
    try { active.oscillator.disconnect() } catch { /* teardown is best effort */ }
    try { active.gain.disconnect() } catch { /* teardown is best effort */ }
  }
}
