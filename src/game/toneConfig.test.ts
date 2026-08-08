import { describe, expect, it } from 'vitest'
import { toneFor } from './toneConfig'

describe('toneFor', () => {
  it('maps every engine sound event to the existing Web tone parameters', () => {
    expect(toneFor({ kind: 'drop' })).toEqual({
      frequency: 185,
      duration: 0.08,
      wave: 'sine',
      volume: 0.07,
      endingFrequency: 185,
    })
    expect(toneFor({ kind: 'merge', tier: 2 })).toEqual({
      frequency: 460,
      duration: 0.16,
      wave: 'triangle',
      volume: 0.09,
      endingFrequency: 460,
    })
    expect(toneFor({ kind: 'clear' })).toEqual({
      frequency: 620,
      duration: 0.22,
      wave: 'triangle',
      volume: 0.1,
      endingFrequency: 980,
    })
    expect(toneFor({ kind: 'combo', count: 9 })).toEqual({
      frequency: 920,
      duration: 0.12,
      wave: 'sine',
      volume: 0.055,
      endingFrequency: 1040,
    })
    expect(toneFor({ kind: 'game-over' })).toEqual({
      frequency: 130,
      duration: 0.42,
      wave: 'sawtooth',
      volume: 0.06,
      endingFrequency: 72,
    })
  })

  it('caps combo pitch and ignores unsupported events', () => {
    expect(toneFor({ kind: 'combo', count: 20 })?.frequency).toBe(920)
    expect(toneFor({ kind: 'unknown' } as never)).toBeNull()
  })
})
