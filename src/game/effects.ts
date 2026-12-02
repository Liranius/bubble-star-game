import { getStarColor, type StarColor, type StarKind } from './starConfig'

export const MERGE_ATTRACTION_MS = 300
export const EFFECT_LIFETIME_MS = 450
export const SUCCESSOR_SCALE_LIFETIME_MS = 240
export const COMBO_FEEDBACK_LIFETIME_MS = 700
export const MAX_EFFECT_PARTICLES = 80

interface BubblePose {
  x: number
  y: number
  angle: number
}

export interface MergeAttraction {
  from: BubblePose
  to: BubblePose
  star: StarKind
  mode: 'merge' | 'clear'
  bornAt: number
}

export interface EffectParticle {
  kind: 'star-shard' | 'highlight'
  x: number
  y: number
  velocityX: number
  velocityY: number
  radius: number
  color: string
  bornAt: number
}

export interface EffectRing {
  kind: 'merge-ring' | 'clear-ring'
  x: number
  y: number
  color: string
  startRadius: number
  endRadius: number
  bornAt: number
}

export interface CollisionEffect {
  ring: EffectRing
  particles: readonly EffectParticle[]
}

export interface ComboFeedback {
  x: number
  y: number
  count: number
  bonus: number
  color: string
  bornAt: number
}

export const createComboFeedback = (
  x: number,
  y: number,
  count: number,
  bonus: number,
  colorId: StarColor,
  bornAt: number,
): ComboFeedback => ({
  x,
  y,
  count,
  bonus,
  color: getStarColor(colorId).fill,
  bornAt,
})

export const getComboFeedbackProgress = (feedback: ComboFeedback, now: number): number | null => {
  const age = now - feedback.bornAt
  if (age > COMBO_FEEDBACK_LIFETIME_MS) return null
  return Math.min(1, Math.max(0, age / COMBO_FEEDBACK_LIFETIME_MS))
}

export const createCollisionEffect = (
  mode: 'merge' | 'clear',
  x: number,
  y: number,
  colorId: StarColor,
  bornAt: number,
): CollisionEffect => {
  const color = getStarColor(colorId)
  const shardCount = mode === 'clear' ? 18 : 12
  const highlightCount = mode === 'clear' ? 6 : 0
  const baseSpeed = mode === 'clear' ? 78 : 42
  const particles: EffectParticle[] = []

  for (let index = 0; index < shardCount; index += 1) {
    const angle = (Math.PI * 2 * index) / shardCount
    const speed = baseSpeed + (index % 3) * (mode === 'clear' ? 24 : 16)
    particles.push({
      kind: 'star-shard',
      x,
      y,
      velocityX: Math.cos(angle) * speed,
      velocityY: Math.sin(angle) * speed,
      radius: (mode === 'clear' ? 4 : 3) + (index % 3),
      color: color.fill,
      bornAt,
    })
  }

  for (let index = 0; index < highlightCount; index += 1) {
    const angle = (Math.PI * 2 * (index + 0.5)) / highlightCount
    const speed = 92 + (index % 2) * 28
    particles.push({
      kind: 'highlight',
      x,
      y,
      velocityX: Math.cos(angle) * speed,
      velocityY: Math.sin(angle) * speed,
      radius: 2.5 + (index % 2),
      color: '#ffffff',
      bornAt,
    })
  }

  return {
    ring: {
      kind: mode === 'clear' ? 'clear-ring' : 'merge-ring',
      x,
      y,
      color: color.fill,
      startRadius: mode === 'clear' ? 38 : 16,
      endRadius: mode === 'clear' ? 112 : 58,
      bornAt,
    },
    particles,
  }
}

export const appendEffectParticles = (
  current: readonly EffectParticle[],
  incoming: readonly EffectParticle[],
): EffectParticle[] => [...current, ...incoming].slice(-MAX_EFFECT_PARTICLES)

export const getSuccessorScale = (bornAt: number, now: number): number => {
  const progress = Math.min(1, Math.max(0, (now - bornAt) / SUCCESSOR_SCALE_LIFETIME_MS))
  return 0.64 + 0.36 * (1 - (1 - progress) ** 3)
}
