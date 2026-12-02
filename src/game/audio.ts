import type { StarTier } from './starConfig'
import { createGameOverPcm, GAME_OVER_PCM_SAMPLE_RATE } from './gameOverPcm'
import { toneFor, type ToneSpec } from './toneConfig'

type AudioContextConstructor = new () => AudioContext

interface ActiveSource {
  source: AudioScheduledSourceNode
  gain?: GainNode
}

export class GameAudio {
  private context: AudioContext | null = null
  private readonly activeSources = new Set<ActiveSource>()

  constructor(private muted: boolean) {}

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) this.stopActiveSources()
  }

  playDrop(): void {
    this.play(toneFor({ kind: 'drop' }))
  }

  playMerge(tier: StarTier): void {
    this.play(toneFor({ kind: 'merge', tier }))
  }

  playClear(): void {
    this.play(toneFor({ kind: 'clear' }))
  }

  playCombo(count: number): void {
    this.play(toneFor({ kind: 'combo', count }))
  }

  playGameOver(): void {
    const context = this.getContext()
    if (!context) return

    let active: ActiveSource | null = null
    let startAttempted = false
    try {
      const source = context.createBufferSource()
      const trackedSource: ActiveSource = { source }
      active = trackedSource
      this.activeSources.add(trackedSource)
      source.onended = () => this.release(trackedSource)

      const samples = createGameOverPcm()
      const buffer = context.createBuffer(1, samples.length, GAME_OVER_PCM_SAMPLE_RATE)
      source.buffer = buffer
      buffer.copyToChannel(samples, 0)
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

  destroy(): void {
    this.stopActiveSources()

    const context = this.context
    this.context = null
    if (context) {
      try {
        void context.close().catch(() => undefined)
      } catch {
        // Some browsers throw when an already closed context is closed again.
      }
    }
  }

  private stopActiveSources(): void {
    for (const active of [...this.activeSources]) {
      try {
        active.source.stop()
      } catch {
        // A source may already have reached its scheduled stop time.
      }
      this.release(active)
    }
  }

  private release(active: ActiveSource): void {
    this.activeSources.delete(active)
    try {
      active.source.disconnect()
    } catch {
      // Audio teardown must never interrupt gameplay or cleanup.
    }
    try {
      active.gain?.disconnect()
    } catch {
      // Audio teardown must never interrupt gameplay or cleanup.
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null

    try {
      if (!this.context) {
        const scope = window as typeof window & {
          webkitAudioContext?: AudioContextConstructor
        }
        const Context = window.AudioContext ?? scope.webkitAudioContext
        if (!Context) return null
        this.context = new Context()
      }

      if (this.context.state === 'suspended') {
        void this.context.resume().catch(() => undefined)
      }
      return this.context
    } catch {
      return null
    }
  }

  private play(tone: ToneSpec | null): void {
    if (!tone) return
    const context = this.getContext()
    if (!context) return

    let active: ActiveSource | null = null
    let started = false
    try {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const trackedSource: ActiveSource = { source: oscillator, gain }
      active = trackedSource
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
      this.activeSources.add(trackedSource)

      oscillator.onended = () => this.release(trackedSource)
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
}
