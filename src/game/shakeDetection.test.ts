import { describe, expect, it } from 'vitest'
import { ShakeDetector } from './shakeDetection'

describe('ShakeDetector', () => {
  it('emits a clamped directional command above threshold', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ accelerationX: -18 }, 1000)).toEqual({
      direction: -1,
      strength: 1.5,
    })
  })

  it('uses gravity deltas and enforces the two-second cooldown', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ gravityX: 2 }, 0)).toBeNull()
    expect(detector.push({ gravityX: 11 }, 100)).toEqual({ direction: 1, strength: 0.75 })
    expect(detector.push({ accelerationX: -20 }, 1500)).toBeNull()
    expect(detector.push({ accelerationX: -12 }, 2100)).toEqual({ direction: -1, strength: 1 })
  })

  it('forgets gravity and cooldown state after reset', () => {
    const detector = new ShakeDetector()
    detector.push({ accelerationX: 12 }, 1000)
    detector.reset()
    expect(detector.push({ accelerationX: 12 }, 1001)).toEqual({ direction: 1, strength: 1 })
  })
})
