import type { StarTier } from './starConfig'
import { toneFor, type ToneSpec } from './toneConfig'

type AudioContextConstructor = new () => AudioContext

export class GameAudio {
  private context: AudioContext | null = null
  private readonly oscillators = new Set<OscillatorNode>()

  constructor(private muted: boolean) {}

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) this.stopActiveOscillators()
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
    this.play(toneFor({ kind: 'game-over' }))
  }

  destroy(): void {
    this.stopActiveOscillators()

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

  private stopActiveOscillators(): void {
    for (const oscillator of this.oscillators) {
      try {
        oscillator.stop()
      } catch {
        // An oscillator may already have reached its scheduled stop time.
      }
      try {
        oscillator.disconnect()
      } catch {
        // Audio teardown must never interrupt gameplay or cleanup.
      }
    }
    this.oscillators.clear()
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

    try {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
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
      this.oscillators.add(oscillator)

      oscillator.onended = () => {
        this.oscillators.delete(oscillator)
        try {
          oscillator.disconnect()
          gain.disconnect()
        } catch {
          // Nodes may already be disconnected during teardown.
        }
      }
      oscillator.start(now)
      oscillator.stop(now + tone.duration)
    } catch {
      // Sound is optional; gameplay continues if any Web Audio call fails.
    }
  }
}
