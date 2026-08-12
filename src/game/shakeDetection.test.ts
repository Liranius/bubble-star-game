import { describe, expect, it } from 'vitest'
import { ShakeDetector } from './shakeDetection'

const pushTrace = (
  detector: ShakeDetector,
  values: readonly number[],
  key: 'accelerationX' | 'gravityX' = 'gravityX',
  stepMs = 50,
) => values.map((value, index) =>
  detector.push({ [key]: value }, index * stepMs),
)

describe('ShakeDetector', () => {
  it('detects a normal rightward shake across a 280 ms window', () => {
    const detector = new ShakeDetector()
    const results = pushTrace(detector, [-1.2, -0.4, 1.1, 2.7, 4.1])

    expect(results.filter(Boolean)).toEqual([{
      direction: 1,
      strength: expect.closeTo(0.918, 3),
    }])
  })

  it('ignores stationary noise and a slow posture change', () => {
    const noisy = new ShakeDetector()
    expect(pushTrace(noisy, [0, 0.4, -0.5, 0.6, -0.2]).every(result => result === null)).toBe(true)

    const tilt = new ShakeDetector()
    const results = [0, 1, 2, 3, 4, 5.2].map((gravityX, index) =>
      tilt.push({ gravityX }, index * 100),
    )
    expect(results.every(result => result === null)).toBe(true)
  })

  it('uses gravity when direct acceleration remains zero', () => {
    const detector = new ShakeDetector()
    const results = [-2.5, -1, 1.5, 3].map((gravityX, index) =>
      detector.push({ accelerationX: 0, gravityX }, index * 60),
    )
    expect(results.filter(Boolean)).toHaveLength(1)
  })

  it('rejects a shake inside cooldown and accepts one at exactly 1,000 ms', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ gravityX: -3 }, 0)).toBeNull()
    expect(detector.push({ gravityX: 3 }, 50)).toEqual({ direction: 1, strength: 0.96 })

    expect(detector.push({ gravityX: 3 }, 1_048)).toBeNull()
    expect(detector.push({ gravityX: -3 }, 1_049)).toBeNull()
    expect(detector.push({ gravityX: -3 }, 1_050)).toEqual({ direction: -1, strength: 0.96 })
  })

  it('emits one command from the larger simultaneous channel candidate', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ accelerationX: 3, gravityX: -4 }, 0)).toBeNull()

    expect(detector.push({ accelerationX: -3, gravityX: 4 }, 50)).toEqual({
      direction: 1,
      strength: 1.08,
    })
  })

  it('resets accumulated history when timestamps regress', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ accelerationX: -3, gravityX: -4 }, 100)).toBeNull()
    expect(detector.push({ accelerationX: 3, gravityX: 4 }, 90)).toBeNull()
  })

  it('clears both channel histories and cooldown after reset', () => {
    const detector = new ShakeDetector()
    detector.push({ accelerationX: -3, gravityX: -4 }, 0)
    expect(detector.push({ accelerationX: 3, gravityX: 4 }, 50)).not.toBeNull()
    detector.push({ accelerationX: -3, gravityX: -4 }, 60)

    detector.reset()

    expect(detector.push({ accelerationX: 3, gravityX: 4 }, 61)).toBeNull()
    expect(detector.push({ accelerationX: -3, gravityX: -4 }, 62)).toEqual({
      direction: -1,
      strength: 1.08,
    })
  })
})
