import { getStarTier, type StarKind, type StarTier } from './starConfig'

export const DANGER_THRESHOLD_MS = 1500
export const DANGER_GRACE_MS = 700
export const SUPPORT_LOSS_GRACE_MS = 400
export const DROP_COOLDOWN_MS = 450
export const COMBO_WINDOW_MS = 3000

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

export interface SavedDanger {
  remaining: number
  settling: number
}

export class DangerTracker {
  private crossings = new Map<number, { deadline: number; settleUntil: number }>()

  constructor(private readonly thresholdMs: number) {}

  reset(): void {
    this.crossings.clear()
  }

  save(id: number, now: number): SavedDanger | null {
    const crossing = this.crossings.get(id)
    return crossing
      ? { remaining: crossing.deadline - now, settling: Math.max(0, crossing.settleUntil - now) }
      : null
  }

  restore(id: number, now: number, saved: SavedDanger) {
    this.crossings.set(id, { deadline: now + saved.remaining, settleUntil: now + saved.settling })
  }

  allowFall(id: number, now: number, duration: number): void {
    const crossing = this.crossings.get(id)
    if (!crossing) return
    // Repeated clears cannot keep extending the original deadline.
    crossing.settleUntil = Math.min(now, crossing.deadline) + duration
  }

  update(id: number, isOverLine: boolean, now: number): boolean {
    if (!isOverLine) {
      this.crossings.delete(id)
      return false
    }

    const crossing = this.crossings.get(id)
    if (!crossing) {
      this.crossings.set(id, { deadline: now + this.thresholdMs, settleUntil: 0 })
      return false
    }

    return now >= crossing.deadline && now >= crossing.settleUntil
  }
}
