import { describe, expect, it } from 'vitest'
import {
  COMBO_FEEDBACK_LIFETIME_MS,
  MAX_EFFECT_PARTICLES,
  appendEffectParticles,
  createComboFeedback,
  createCollisionEffect,
  getComboFeedbackProgress,
  getSuccessorScale,
  type EffectParticle,
} from './effects'

describe('bubble star effects', () => {
  it('creates distinct merge and clear feedback', () => {
    const merge = createCollisionEffect('merge', 120, 220, 'sky', 1_000)
    const clear = createCollisionEffect('clear', 120, 220, 'sky', 1_000)

    expect(merge.ring.kind).toBe('merge-ring')
    expect(clear.ring.kind).toBe('clear-ring')
    expect(merge.particles.every((particle) => particle.kind === 'star-shard')).toBe(true)
    expect(
      clear.particles.filter((particle) => particle.kind === 'star-shard').length,
    ).toBeGreaterThan(merge.particles.length)
  })

  it('uses explicit white highlight particles for clears', () => {
    const clear = createCollisionEffect('clear', 120, 220, 'coral', 1_000)
    const highlights = clear.particles.filter((particle) => particle.kind === 'highlight')

    expect(highlights.length).toBeGreaterThan(0)
    expect(highlights.every((particle) => particle.color === '#ffffff')).toBe(true)
  })

  it('makes the clear burst ring larger than the merge diffusion ring', () => {
    const merge = createCollisionEffect('merge', 120, 220, 'mint', 1_000)
    const clear = createCollisionEffect('clear', 120, 220, 'mint', 1_000)

    expect(clear.ring.endRadius).toBeGreaterThan(merge.ring.endRadius)
    expect(clear.ring.startRadius).toBeGreaterThan(merge.ring.startRadius)
  })

  it('returns a merged successor from a smaller scale to full size', () => {
    expect(getSuccessorScale(1_000, 1_000)).toBeLessThan(1)
    expect(getSuccessorScale(1_000, 1_120)).toBeGreaterThan(getSuccessorScale(1_000, 1_000))
    expect(getSuccessorScale(1_000, 2_000)).toBe(1)
  })

  it('keeps only the newest 80 particles', () => {
    const particles = Array.from({ length: 70 }, (_, index) => particle(index))
    const incoming = Array.from({ length: 24 }, (_, index) => particle(index + 70))

    const result = appendEffectParticles(particles, incoming)

    expect(MAX_EFFECT_PARTICLES).toBe(80)
    expect(result).toHaveLength(80)
    expect(result[0].bornAt).toBe(14)
    expect(result.at(-1)?.bornAt).toBe(93)
  })

  it('creates combo feedback at the exact contact point', () => {
    expect(createComboFeedback(10.5, 220.25, 3, 20, 'grape', 1_000)).toEqual({
      x: 10.5,
      y: 220.25,
      count: 3,
      bonus: 20,
      color: '#a779e9',
      bornAt: 1_000,
    })
  })

  it('expires combo feedback after 700 game-time milliseconds', () => {
    const feedback = createComboFeedback(120, 220, 2, 10, 'sky', 1_000)

    expect(COMBO_FEEDBACK_LIFETIME_MS).toBe(700)
    expect(getComboFeedbackProgress(feedback, 900)).toBe(0)
    expect(getComboFeedbackProgress(feedback, 1_350)).toBe(0.5)
    expect(getComboFeedbackProgress(feedback, 1_700)).toBe(1)
    expect(getComboFeedbackProgress(feedback, 1_701)).toBeNull()
  })
})

const particle = (bornAt: number): EffectParticle => ({
  kind: 'star-shard',
  x: 0,
  y: 0,
  velocityX: 0,
  velocityY: 0,
  radius: 3,
  color: '#57b8ff',
  bornAt,
})
