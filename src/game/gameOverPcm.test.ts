import { describe, expect, it } from 'vitest'
import { createGameOverPcm, GAME_OVER_PCM_SAMPLE_RATE } from './gameOverPcm'

describe('createGameOverPcm', () => {
  it('creates a deterministic 0.42-second bounded mono waveform', () => {
    const first = createGameOverPcm()
    const second = createGameOverPcm()

    expect(GAME_OVER_PCM_SAMPLE_RATE).toBe(44_100)
    expect(first).toHaveLength(18_522)
    expect(first).toEqual(second)
    expect(Math.max(...first.map(Math.abs))).toBeLessThanOrEqual(0.06)
    expect(first.some((sample) => sample > 0)).toBe(true)
    expect(first.some((sample) => sample < 0)).toBe(true)
    expect(Math.abs(first.at(-1)!)).toBeLessThan(0.00011)
  })
})
