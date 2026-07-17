import { getStarTier, type StarKind, type StarTier } from './starConfig'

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
  private currentBatch = new Set<number>()

  beginBatch(): void {
    this.currentBatch.clear()
  }

  tryConsume(a: number, b: number): boolean {
    if (this.currentBatch.has(a) || this.currentBatch.has(b)) return false
    this.currentBatch.add(a)
    this.currentBatch.add(b)
    return true
  }

  clear(): void {
    this.currentBatch.clear()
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
