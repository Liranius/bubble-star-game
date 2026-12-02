import type { GameSoundEvent } from '../game/BubbleStarEngine'
import { createGameOverPcm, GAME_OVER_PCM_SAMPLE_RATE } from '../game/gameOverPcm'
import { toneFor } from '../game/toneConfig'
import type { MiniGameAudioPort } from './MiniGameApp'
import type { WxApi } from './wxApi'

type MiniGameAudioContext = ReturnType<WxApi['createWebAudioContext']>
type MiniGameOscillator = ReturnType<MiniGameAudioContext['createOscillator']>
type MiniGameBufferSource = ReturnType<MiniGameAudioContext['createBufferSource']>
type MiniGameGain = ReturnType<MiniGameAudioContext['createGain']>

interface ActiveSource {
  source: MiniGameOscillator | MiniGameBufferSource
  gain?: MiniGameGain
}

export class WxToneAudio implements MiniGameAudioPort {
  private context: MiniGameAudioContext | null = null
  private readonly activeSources = new Set<ActiveSource>()
  private muted = false
  private destroyed = false
  private unavailable = false

  constructor(private readonly wxApi: Pick<WxApi, 'createWebAudioContext'>) {}

  play(event: GameSoundEvent): void {
    if (this.muted || this.destroyed) return
    if (event.kind === 'game-over') {
      const context = this.getContext()
      if (context) this.playGameOver(context)
      return
    }
    const tone = toneFor(event)
    if (!tone) return
    const context = this.getContext()
    if (!context) return

    let active: ActiveSource | null = null
    let started = false
    try {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      active = { source: oscillator, gain }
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
      this.activeSources.add(active)
      oscillator.onended = () => this.release(active as ActiveSource)
      oscillator.start(now)
      started = true
      oscillator.stop(now + tone.duration)
    } catch {
      if (active) {
        if (started) {
          try {
            active.source.stop()
          } catch {
            /* teardown is best effort */
          }
        }
        this.release(active)
      }
    }
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) return
    this.muted = muted
    if (muted) this.stopActiveSources()
  }

  suspend(): void {
    if (this.destroyed) return
    this.stopActiveSources()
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
    this.stopActiveSources()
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

  private playGameOver(context: MiniGameAudioContext): void {
    let active: ActiveSource | null = null
    let startAttempted = false
    try {
      const source = context.createBufferSource()
      active = { source }
      this.activeSources.add(active)
      source.onended = () => this.release(active as ActiveSource)

      const samples = createGameOverPcm()
      const buffer = context.createBuffer(1, samples.length, GAME_OVER_PCM_SAMPLE_RATE)
      source.buffer = buffer
      buffer.copyToChannel(samples, 0, 0)
      source.connect(context.destination)
      startAttempted = true
      source.start(context.currentTime)
    } catch {
      if (active) {
        if (startAttempted) {
          try {
            active.source.stop()
          } catch {
            /* teardown is best effort */
          }
        }
        this.release(active)
      }
    }
  }

  private stopActiveSources(): void {
    for (const active of [...this.activeSources]) {
      try {
        active.source.stop()
      } catch {
        /* it may already have stopped */
      }
      this.release(active)
    }
  }

  private release(active: ActiveSource): void {
    this.activeSources.delete(active)
    try {
      active.source.disconnect()
    } catch {
      /* teardown is best effort */
    }
    try {
      active.gain?.disconnect()
    } catch {
      /* teardown is best effort */
    }
  }
}
