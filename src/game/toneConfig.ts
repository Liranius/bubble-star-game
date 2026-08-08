import type { GameSoundEvent } from './BubbleStarEngine'

export interface ToneSpec {
  frequency: number
  duration: number
  wave: 'sine' | 'triangle' | 'sawtooth'
  volume: number
  endingFrequency: number
}

export const toneFor = (event: GameSoundEvent): ToneSpec | null => {
  switch (event.kind) {
    case 'drop':
      return {
        frequency: 185,
        duration: 0.08,
        wave: 'sine',
        volume: 0.07,
        endingFrequency: 185,
      }
    case 'merge': {
      const frequency = 320 + event.tier * 70
      return {
        frequency,
        duration: 0.16,
        wave: 'triangle',
        volume: 0.09,
        endingFrequency: frequency,
      }
    }
    case 'clear':
      return {
        frequency: 620,
        duration: 0.22,
        wave: 'triangle',
        volume: 0.1,
        endingFrequency: 980,
      }
    case 'combo': {
      const level = Math.min(5, Math.max(0, event.count - 2))
      const frequency = 520 + level * 80
      return {
        frequency,
        duration: 0.12,
        wave: 'sine',
        volume: 0.055,
        endingFrequency: frequency + 120,
      }
    }
    case 'game-over':
      return {
        frequency: 130,
        duration: 0.42,
        wave: 'sawtooth',
        volume: 0.06,
        endingFrequency: 72,
      }
    default:
      return null
  }
}
