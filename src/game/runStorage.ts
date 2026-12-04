import type { KeyValueStorage } from '../platform/keyValueStorage'
import { STAR_COLORS, STAR_TIERS, type StarKind } from './starConfig'
import { MERGE_ATTRACTION_MS } from './effects'
import {
  getStarCollisionResult,
  type SavedDanger,
  DANGER_THRESHOLD_MS,
  DANGER_GRACE_MS,
  SUPPORT_LOSS_GRACE_MS,
  DROP_COOLDOWN_MS,
  COMBO_WINDOW_MS,
} from './gameRules'

export const RUN_KEY = 'bubble-star:run:v1'

export interface SavedBubble {
  star: StarKind
  x: number
  y: number
  angle: number
  vx: number
  vy: number
  spin: number
  sleeping: boolean
  falling: boolean
  age: number
  danger: SavedDanger | null
}

export interface SavedRun {
  version: 1
  score: number
  magnets: number
  current: StarKind
  next: StarKind
  previewX: number
  misses: number
  cooldown: number
  combo: number
  comboRemaining: number
  bubbles: SavedBubble[]
  // References are indices into this save, independent of Matter's runtime IDs.
  magnet: { first: number | null; second: number | null; elapsed: number } | null
}

const between = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high

const count = (value: unknown) => Number.isSafeInteger(value) && between(value, 0, 1_000_000_000)
const validStar = (star: StarKind) =>
  !!star &&
  STAR_COLORS.some((c) => c.id === star.color) &&
  STAR_TIERS.some((t) => t.tier === star.tier)

function validBubble(b: SavedBubble) {
  return (
    !!b &&
    validStar(b.star) &&
    between(b.x, -420, 840) &&
    between(b.y, -1280, 1280) &&
    Number.isFinite(b.angle) &&
    between(b.vx, -2000, 2000) &&
    between(b.vy, -2000, 2000) &&
    between(b.spin, -100, 100) &&
    typeof b.sleeping === 'boolean' &&
    typeof b.falling === 'boolean' &&
    between(b.age, 0, DANGER_GRACE_MS) &&
    (b.danger === null ||
      (!!b.danger &&
        between(b.danger.remaining, -SUPPORT_LOSS_GRACE_MS, DANGER_THRESHOLD_MS) &&
        between(b.danger.settling, 0, SUPPORT_LOSS_GRACE_MS)))
  )
}

export function validRun(value: unknown): value is SavedRun {
  if (!value || typeof value !== 'object') return false
  const run = value as SavedRun
  if (
    !count(run.score) ||
    !count(run.magnets) ||
    run.version !== 1 ||
    !validStar(run.current) ||
    !validStar(run.next) ||
    !between(run.previewX, 0, 420) ||
    !count(run.misses) ||
    run.misses > 4 ||
    !between(run.cooldown, 0, DROP_COOLDOWN_MS) ||
    !count(run.combo) ||
    !between(run.comboRemaining, 0, COMBO_WINDOW_MS) ||
    !Array.isArray(run.bubbles) ||
    run.bubbles.length > 512 ||
    !run.bubbles.every(validBubble) ||
    (!run.bubbles.length && run.score === 0)
  )
    return false
  if (run.magnet === null) return true
  if (!run.magnet || !run.magnets) return false
  const { first, second, elapsed } = run.magnet
  if (!between(elapsed, 0, MERGE_ATTRACTION_MS)) return false
  const eligible = (i: number) => count(i) && i < run.bubbles.length && !run.bubbles[i].falling
  if (first === null) return second === null && elapsed === 0
  if (!eligible(first)) return false
  if (second === null) return elapsed === 0
  return (
    eligible(second) &&
    first !== second &&
    !!getStarCollisionResult(run.bubbles[first].star, run.bubbles[second].star)
  )
}

export function readRun(storage?: KeyValueStorage): SavedRun | null {
  try {
    const raw = storage?.getItem(RUN_KEY)
    if (!raw || raw.length > 500_000) return null
    const value: unknown = JSON.parse(raw)
    return validRun(value) ? value : null
  } catch {
    return null
  }
}

export function writeRun(storage: KeyValueStorage | undefined, run: SavedRun | null): boolean {
  if (!storage) return false
  try {
    if (!run && storage.removeItem) storage.removeItem(RUN_KEY)
    else storage.setItem(RUN_KEY, run ? JSON.stringify(run) : '')
    return true
  } catch {
    return false
  }
}
