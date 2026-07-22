import type { StarTier } from './starConfig'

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
    this.playTone(185, 0.08, 'sine', 0.07)
  }

  playMerge(tier: StarTier): void {
    this.playTone(320 + tier * 70, 0.16, 'triangle', 0.09)
  }

  playClear(): void {
    this.playTone(620, 0.22, 'triangle', 0.1, 980)
  }

  playCombo(count: number): void {
    const level = Math.min(5, Math.max(0, count - 2))
    const frequency = 520 + level * 80
    this.playTone(frequency, 0.12, 'sine', 0.055, frequency + 120)
  }

  playGameOver(): void {
    this.playTone(130, 0.42, 'sawtooth', 0.06, 72)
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

  private playTone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endingFrequency = frequency,
  ): void {
    const context = this.getContext()
    if (!context) return

    try {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const now = context.currentTime

      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency, now)
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endingFrequency), now + duration)
      gain.gain.setValueAtTime(volume, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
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
      oscillator.stop(now + duration)
    } catch {
      // Sound is optional; gameplay continues if any Web Audio call fails.
    }
  }
}
