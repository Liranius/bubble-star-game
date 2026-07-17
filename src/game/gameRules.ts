import { getFruit, getNextFruit, type FruitLevel } from './fruitConfig'
import { getStarTier, type StarKind, type StarTier } from './starConfig'

export interface MergeResult {
  nextLevel: FruitLevel
  score: number
}

export const getMergeResult = (a: FruitLevel, b: FruitLevel): MergeResult | null => {
  if (a !== b) return null
  const source = getFruit(a)
  const next = getNextFruit(a)
  return next ? { nextLevel: next.level, score: source.score } : null
}

export type StarCollisionResult =
  | { action: 'merge'; next: StarKind; score: number }
  | { action: 'clear'; score: number }

export const getStarCollisionResult = (a: StarKind, b: StarKind): StarCollisionResult | null => {
  if (a.color !== b.color || a.tier !== b.tier) return null
  const score = getStarTier(a.tier).score
  if (a.tier === 3) return { action: 'clear', score }
  return { action: 'merge', next: { color: a.color, tier: (a.tier + 1) as StarTier }, score }
}

export class CollisionLedger {
  private consumed = new Set<number>()

  tryConsume(a: number, b: number): boolean {
    if (this.consumed.has(a) || this.consumed.has(b)) return false
    this.consumed.add(a)
    this.consumed.add(b)
    return true
  }

  clear(): void {
    this.consumed.clear()
  }
}

export class DangerTracker {
  private startedAt = new Map<number, number>()

  constructor(private readonly thresholdMs: number) {}

  update(id: number, isOverLine: boolean, now: number): boolean {
    if (!isOverLine) {
      this.startedAt.delete(id)
      return false
    }

    const startedAt = this.startedAt.get(id)
    if (startedAt === undefined) {
      this.startedAt.set(id, now)
      return false
    }

    return now - startedAt >= this.thresholdMs
  }
}
