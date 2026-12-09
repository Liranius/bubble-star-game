import Matter from 'matter-js'
import type { SavedRun, SavedBubble } from './runStorage'
import { scoreCombo } from './comboScoring'
import {
  COMBO_FEEDBACK_LIFETIME_MS,
  EFFECT_LIFETIME_MS,
  MERGE_ATTRACTION_MS,
  appendEffectParticles,
  createCollisionEffect,
  createComboFeedback,
  type ComboFeedback,
  type EffectParticle,
  type EffectRing,
  type MergeAttraction,
} from './effects'
import {
  CollisionLedger,
  DangerTracker,
  getStarCollisionResult,
  DANGER_THRESHOLD_MS,
  DANGER_GRACE_MS,
  SUPPORT_LOSS_GRACE_MS,
  DROP_COOLDOWN_MS,
  COMBO_WINDOW_MS,
} from './gameRules'
import { getStarTier, randomStarKind, type StarKind, type StarTier } from './starConfig'
import { INITIAL_GENERATION_STATE, generateNextStar, type GenerationState } from './starGeneration'
import { BASE_GRAVITY, TiltGravityController, type GravityVector } from './tiltGravity'
import { getWaitingStarY } from './waitingStarLayout'
import {
  createGameItemsState,
  magnetProgress,
  ITEM_REWARD_FLIGHT_MS,
  type ItemRewardFlight,
  type GameItemsState,
} from './gameItems'

const { Bodies, Body, Composite, Engine, Events, Pairs, Sleeping, World } = Matter

export const BUBBLE_STAR_DESIGN_WIDTH = 420
export const BUBBLE_STAR_DESIGN_HEIGHT = 640
export const BUBBLE_STAR_DANGER_LINE_Y = 112

const WALL_THICKNESS = 24
const NO_MATCH_NOTICE_MS = 1_600
const PHYSICS_STEP_MS = 1000 / 60
const SUPPORT_CHECK_STEPS = 3
const CONTACT_TOLERANCE = 1
const MAX_PHYSICS_SUBSTEPS = 2
const MAX_ACCUMULATED_PHYSICS_MS = PHYSICS_STEP_MS * MAX_PHYSICS_SUBSTEPS
const POSITION_ITERATIONS = 8
const CONTACT_FRICTION = 0.24
const CONTACT_STATIC_FRICTION = 0.2

type GravityTiltState = -1 | 0 | 1

const gravityTiltStateFor = (angle: number): GravityTiltState =>
  angle < 0 ? -1 : angle > 0 ? 1 : 0

export type GameSoundEvent =
  | { kind: 'drop' }
  | { kind: 'merge'; tier: StarTier }
  | { kind: 'clear' }
  | { kind: 'combo'; count: number }
  | { kind: 'game-over' }

export type NextStarUpdateReason = 'initial' | 'generated' | 'swapped'

export interface BubbleStarEngineEvents {
  onScore(delta: number): void
  onNextStar(star: StarKind, reason: NextStarUpdateReason): void
  onGameOver(): void
  onSound(event: GameSoundEvent): void
  onSave?(run: SavedRun | null): void
  onItemsChange?(items: GameItemsState): void
}

export interface RenderStar {
  id: number
  x: number
  y: number
  angle: number
  star: StarKind
  sleeping?: boolean
  landed?: boolean
  canMerge?: boolean
  scaleStartedAt?: number
}

export interface BubbleStarSnapshot {
  now: number
  animationNow?: number
  currentStar: StarKind
  nextStar: StarKind
  previewX: number
  waitingStarY: number
  stars: readonly RenderStar[]
  particles: readonly EffectParticle[]
  rings: readonly EffectRing[]
  comboFeedback: readonly ComboFeedback[]
  hasDanger: boolean
  noMatchNotice?: boolean
  gameOver: boolean
  items: GameItemsState
  rewardFlights?: readonly ItemRewardFlight[]
  mergeAttractions?: readonly MergeAttraction[]
}

export interface BubbleStarEnginePort {
  start(realNow: number, saved?: SavedRun): void
  step(realNow: number): void
  movePreview(designX: number): void
  dropAt(designX: number, realNow: number): boolean
  swapCurrentAndNext(): boolean
  toggleMergeItem(realNow: number): boolean
  selectMergeStarAt(designX: number, designY: number, realNow: number): boolean
  setGravityTilt(tiltRadians: number, realNow: number): boolean
  resetGravityTilt(): void
  setPreviewEnabled(enabled: boolean): void
  setPaused(paused: boolean, realNow: number): void
  getSnapshot(realNow: number): BubbleStarSnapshot
  destroy(): void
}

interface PracticeSetup {
  current: StarKind
  next: StarKind
  score: number
  magnets?: number
  targets?: readonly { star: StarKind; x: number }[]
}

interface StarBodyData {
  kind: 'star'
  star: StarKind
  bornAt: number
  consumed: boolean
  scaleStartedAt?: number
}

const starData = (body: Matter.Body): StarBodyData | null => {
  const data = (body.plugin as { game?: StarBodyData }).game
  return data?.kind === 'star' ? data : null
}

const starRadius = (body: Matter.Body) => getStarTier(starData(body)!.star.tier).radius

const supports = (lower: Matter.Body, upper: Matter.Body, minRiseRatio = 0) => {
  const dy = lower.position.y - upper.position.y
  if (dy <= 0) return false
  const contact = starRadius(lower) + starRadius(upper) + CONTACT_TOLERANCE
  if (dy < contact * minRiseRatio || dy > contact) return false
  const dx = upper.position.x - lower.position.x
  return dx * dx + dy * dy <= contact * contact
}

const bubblePose = (body: Matter.Body) => ({
  x: body.position.x,
  y: body.position.y,
  angle: body.angle,
})

interface PendingMerge {
  first: Matter.Body
  second: Matter.Body
  startedAt: number
}

// The board pauses for magnet selection and travel. Animations only pause with the app.
class PausableClock {
  private pausedAt: number | null = null
  private elapsedPauses = 0

  get paused() {
    return this.pausedAt !== null
  }

  now(realNow: number) {
    return (this.pausedAt ?? realNow) - this.elapsedPauses
  }

  setPaused(paused: boolean, realNow: number) {
    if (paused === this.paused) return
    if (this.pausedAt !== null) this.elapsedPauses += Math.max(0, realNow - this.pausedAt)
    this.pausedAt = paused ? realNow : null
  }
}

const copyStar = (star: StarKind): StarKind => ({ ...star })

export class BubbleStarEngine implements BubbleStarEnginePort {
  private engine: Matter.Engine | null = null
  private previewEnabled = true
  private readonly collisionLedger = new CollisionLedger()
  private readonly dangerTracker = new DangerTracker(DANGER_THRESHOLD_MS)
  private readonly particles: EffectParticle[] = []
  private readonly rings: EffectRing[] = []
  private readonly comboFeedback: ComboFeedback[] = []
  private readonly verticallyFallingStars = new Set<Matter.Body>()
  private readonly mergeCandidates = new Set<Matter.Body>()
  private noMatchUntil = 0
  private readonly tiltGravity = new TiltGravityController()
  private gravityTiltState: GravityTiltState = 0
  private lastGravityTiltAt: number | null = null
  private comboCount = 0
  private comboExpiresAt = Number.NEGATIVE_INFINITY
  private currentStar: StarKind
  private nextStar: StarKind
  private generationState: GenerationState = { ...INITIAL_GENERATION_STATE }
  private previewX = BUBBLE_STAR_DESIGN_WIDTH / 2
  private lastDropAt = Number.NEGATIVE_INFINITY
  private lastFrameAt: number | null = null
  private physicsAccumulatorMs = 0
  private physicsStartedAt = 0
  private physicsSteps = 0
  private supportCheckPending = false
  private currentNow = 0
  private gameOver = false
  private destroyed = false
  private hasDanger = false
  private readonly boardClock = new PausableClock()
  private readonly animationClock = new PausableClock()
  private frameAnimationNow = 0
  private runStarted = false
  private saveAfterStep = false
  private lastSavedAt = 0
  private lastSaveSettled = false
  private score = 0
  private readonly items = createGameItemsState()
  private readonly rewardFlights: ItemRewardFlight[] = []
  private pendingMerge: PendingMerge | null = null

  constructor(
    private readonly events: BubbleStarEngineEvents,
    private readonly practice?: PracticeSetup,
  ) {
    this.currentStar = practice?.current ?? randomStarKind()
    this.nextStar = practice?.next ?? randomStarKind()
    this.score = practice?.score ?? 0
    this.items.mergeCount = practice?.magnets ?? 0
  }

  start(realNow: number, saved?: SavedRun): void {
    if (this.destroyed || this.engine) return

    const engine = Engine.create()
    engine.enableSleeping = true
    engine.positionIterations = POSITION_ITERATIONS
    engine.gravity.x = 0
    engine.gravity.y = BASE_GRAVITY
    this.engine = engine
    this.tiltGravity.reset()
    this.tiltGravity.advance(realNow)
    this.currentNow = this.boardClock.now(realNow)
    this.physicsStartedAt = this.currentNow
    this.lastFrameAt = this.currentNow
    this.physicsAccumulatorMs = 0

    const boundaries = [
      Bodies.rectangle(
        BUBBLE_STAR_DESIGN_WIDTH / 2,
        BUBBLE_STAR_DESIGN_HEIGHT + WALL_THICKNESS / 2,
        BUBBLE_STAR_DESIGN_WIDTH,
        WALL_THICKNESS,
        {
          isStatic: true,
          friction: CONTACT_FRICTION,
          frictionStatic: CONTACT_STATIC_FRICTION,
        },
      ),
      Bodies.rectangle(
        -WALL_THICKNESS / 2,
        BUBBLE_STAR_DESIGN_HEIGHT / 2,
        WALL_THICKNESS,
        BUBBLE_STAR_DESIGN_HEIGHT * 2,
        {
          isStatic: true,
          friction: CONTACT_FRICTION,
          frictionStatic: CONTACT_STATIC_FRICTION,
        },
      ),
      Bodies.rectangle(
        BUBBLE_STAR_DESIGN_WIDTH + WALL_THICKNESS / 2,
        BUBBLE_STAR_DESIGN_HEIGHT / 2,
        WALL_THICKNESS,
        BUBBLE_STAR_DESIGN_HEIGHT * 2,
        {
          isStatic: true,
          friction: CONTACT_FRICTION,
          frictionStatic: CONTACT_STATIC_FRICTION,
        },
      ),
    ]
    for (const boundary of boundaries) {
      boundary.friction = CONTACT_FRICTION
      boundary.frictionStatic = CONTACT_STATIC_FRICTION
    }
    World.add(engine.world, boundaries)
    for (const { star, x } of this.practice?.targets ?? []) {
      this.spawnStar(
        star,
        x,
        BUBBLE_STAR_DESIGN_HEIGHT - getStarTier(star.tier).radius,
        this.physicsNow,
      )
    }

    if (saved && !this.practice) this.restoreRun(saved, realNow)
    Events.on(engine, 'collisionStart', this.handleCollisions)
    this.events.onNextStar(copyStar(this.nextStar), 'initial')
  }

  step(realNow: number): void {
    const engine = this.engine
    if (!engine || this.destroyed) return

    this.frameAnimationNow = this.animationClock.now(realNow)
    if (
      this.pendingMerge &&
      !this.animationClock.paused &&
      this.frameAnimationNow - this.pendingMerge.startedAt >= MERGE_ATTRACTION_MS
    ) {
      this.finishMerge(this.pendingMerge, realNow)
    }
    const now = this.boardClock.now(realNow)
    this.currentNow = now
    if (!this.boardClock.paused) {
      const elapsed = this.lastFrameAt === null ? 0 : Math.max(0, now - this.lastFrameAt)
      this.lastFrameAt = now
      this.physicsAccumulatorMs += Math.min(elapsed, MAX_ACCUMULATED_PHYSICS_MS)
      this.applyGravity(this.tiltGravity.advance(realNow))
      let substeps = 0
      while (this.physicsAccumulatorMs >= PHYSICS_STEP_MS && substeps < MAX_PHYSICS_SUBSTEPS) {
        // Only time simulated by Matter counts towards grace periods and danger.
        this.physicsSteps += 1
        this.compensateFallingStars()
        Engine.update(engine, PHYSICS_STEP_MS)
        if (this.supportCheckPending && this.physicsSteps % SUPPORT_CHECK_STEPS === 0) {
          this.checkSleepingSupport()
        }
        this.physicsAccumulatorMs -= PHYSICS_STEP_MS
        substeps += 1
        this.checkDanger(this.physicsNow)
        if (this.gameOver) break
      }
      if (substeps === 0) this.checkDanger(this.physicsNow)
    }
    this.pruneEffects(now)
    // A collision can remove several bodies in one update. Save the finished frame.
    if (
      this.runStarted &&
      !this.gameOver &&
      !this.animationClock.paused &&
      (this.saveAfterStep || (!this.boardClock.paused && realNow - this.lastSavedAt >= 1000))
    ) {
      this.saveRun(realNow, !this.saveAfterStep)
    }
  }

  movePreview(designX: number): void {
    if (!this.engine || this.destroyed || this.gameOver || this.boardClock.paused) return
    this.previewX = this.clampForRadius(designX, getStarTier(this.currentStar.tier).radius)
  }

  dropAt(designX: number, realNow: number): boolean {
    if (!this.engine || this.destroyed || this.gameOver || this.boardClock.paused) return false

    const now = this.boardClock.now(realNow)
    this.currentNow = now
    if (now - this.lastDropAt < DROP_COOLDOWN_MS) return false

    this.movePreview(designX)
    const dropped = this.spawnStar(
      this.currentStar,
      this.previewX,
      this.waitingStarY(),
      this.physicsNow,
    )
    if (!dropped) return false
    this.verticallyFallingStars.add(dropped)

    this.events.onSound({ kind: 'drop' })
    this.lastDropAt = now
    this.currentStar = this.nextStar
    if (this.practice) {
      this.nextStar = this.practice.current
    } else {
      const generated = generateNextStar(this.activeBoardStars(), this.generationState)
      this.nextStar = generated.star
      this.generationState = generated.state
    }
    this.previewX = this.clampForRadius(this.previewX, getStarTier(this.currentStar.tier).radius)
    this.events.onNextStar(copyStar(this.nextStar), 'generated')
    this.runStarted = !this.practice && !!this.events.onSave
    this.saveRun(realNow)
    return true
  }

  swapCurrentAndNext(): boolean {
    if (!this.previewEnabled || this.destroyed || this.gameOver || this.boardClock.paused)
      return false
    ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
    this.previewX = this.clampForRadius(this.previewX, getStarTier(this.currentStar.tier).radius)
    this.events.onNextStar(copyStar(this.nextStar), 'swapped')
    this.saveRun()
    return true
  }

  toggleMergeItem(realNow: number): boolean {
    if (
      !this.engine ||
      this.destroyed ||
      this.gameOver ||
      this.animationClock.paused ||
      this.pendingMerge ||
      this.items.mergeCount <= 0
    )
      return false
    this.mergeCandidates.clear()
    if (!this.items.mergeActive) {
      const firstByKind = new Map<string, Matter.Body>()
      for (const body of Composite.allBodies(this.engine.world)) {
        const data = starData(body)
        if (!data || data.consumed || this.verticallyFallingStars.has(body)) continue
        const key = data.star.color + data.star.tier
        const first = firstByKind.get(key)
        if (!first) firstByKind.set(key, body)
        else {
          this.mergeCandidates.add(first)
          this.mergeCandidates.add(body)
        }
      }
      if (this.mergeCandidates.size === 0) {
        this.noMatchUntil = this.boardClock.now(realNow) + NO_MATCH_NOTICE_MS
        return false
      }
      this.noMatchUntil = 0
    }
    this.items.mergeActive = !this.items.mergeActive
    this.syncPauseClock(realNow)
    this.items.selectedStarId = null
    this.publishItems()
    this.saveRun(realNow)
    return true
  }

  selectMergeStarAt(designX: number, designY: number, realNow: number): boolean {
    if (
      !this.engine ||
      this.destroyed ||
      this.gameOver ||
      this.animationClock.paused ||
      !this.items.mergeActive
    )
      return false
    const bodies = Composite.allBodies(this.engine.world)
    // Match the visible topmost bubble, excluding bubbles still making their first fall.
    const target = bodies
      .slice()
      .reverse()
      .find((body) => {
        const data = starData(body)
        return (
          data &&
          !data.consumed &&
          this.mergeCandidates.has(body) &&
          Math.hypot(body.position.x - designX, body.position.y - designY) <=
            getStarTier(data.star.tier).radius
        )
      })
    if (!target) return false
    if (target.id === this.items.selectedStarId) {
      this.items.selectedStarId = null
      this.publishItems()
      this.saveRun(realNow)
      return true
    }
    const first = bodies.find((body) => body.id === this.items.selectedStarId)
    if (!first || starData(first)?.consumed) {
      this.items.selectedStarId = target.id
      this.publishItems()
      this.saveRun(realNow)
      return true
    }
    if (!getStarCollisionResult(starData(first)!.star, starData(target)!.star)) return false

    this.pendingMerge = { first, second: target, startedAt: this.animationClock.now(realNow) }
    this.mergeCandidates.clear()
    this.items.mergeActive = false
    this.items.selectedStarId = null
    this.publishItems()
    this.saveRun(realNow)
    return true
  }

  private finishMerge({ first, second }: PendingMerge, realNow: number) {
    this.pendingMerge = null
    this.items.mergeCount -= 1
    this.syncPauseClock(realNow)
    this.resolvePair(first, second, this.currentNow, true)
    // Removing support can set any bubble above the line in motion.
    this.dangerTracker.reset()
    this.checkDanger(this.physicsNow)
    this.wakeActiveStars()
    this.publishItems()
  }

  private itemSnapshot(): GameItemsState {
    return this.pendingMerge ? { ...this.items, mergeInFlight: true } : { ...this.items }
  }

  private publishItems(): void {
    this.events.onItemsChange?.(this.itemSnapshot())
  }

  private awardScore(delta: number, x: number, y: number, now: number): boolean {
    const previousRewards = magnetProgress(this.score).earned
    this.score += delta
    const rewards = magnetProgress(this.score).earned - previousRewards
    if (rewards > 0) {
      this.items.mergeCount += rewards
      for (let i = 0; i < rewards; i++) {
        this.rewardFlights.push({ x, y, bornAt: now })
      }
    }
    this.events.onScore(delta)
    return rewards > 0
  }

  setGravityTilt(tiltRadians: number, realNow: number): boolean {
    // Sensor adapters emit direction changes only. Keep the target live while selecting.
    if (!this.engine || this.destroyed || this.gameOver || this.animationClock.paused) return false
    const accepted = this.tiltGravity.setTarget(tiltRadians, realNow)
    if (!accepted) return false
    const nextState = gravityTiltStateFor(tiltRadians)
    const timestampRegressed = this.lastGravityTiltAt !== null && realNow < this.lastGravityTiltAt
    this.lastGravityTiltAt = realNow
    if (nextState !== this.gravityTiltState || timestampRegressed) {
      this.gravityTiltState = nextState
      this.wakeActiveStars()
    }
    return true
  }

  resetGravityTilt(): void {
    const shouldWake = this.gravityTiltState !== 0
    this.gravityTiltState = 0
    this.lastGravityTiltAt = null
    this.applyGravity(this.tiltGravity.reset())
    if (shouldWake) this.wakeActiveStars()
  }

  setPreviewEnabled(enabled: boolean): void {
    this.previewEnabled = enabled
  }

  setPaused(paused: boolean, realNow: number): void {
    if (this.destroyed || this.animationClock.paused === paused) return
    this.animationClock.setPaused(paused, realNow)
    if (paused) this.resetGravityTilt()
    this.syncPauseClock(realNow)
    if (paused) this.saveRun(realNow)
  }

  private syncPauseClock(realNow: number): void {
    const paused = this.animationClock.paused || this.items.mergeActive || !!this.pendingMerge
    if (paused === this.boardClock.paused) return
    this.boardClock.setPaused(paused, realNow)
    this.currentNow = this.boardClock.now(realNow)
    this.lastFrameAt = this.currentNow
    this.physicsAccumulatorMs = 0
  }

  getSnapshot(realNow: number): BubbleStarSnapshot {
    const now = this.boardClock.now(realNow)
    const flight = this.pendingMerge
    const stars = this.engine
      ? Composite.allBodies(this.engine.world).flatMap((body) => {
          const data = starData(body)
          if (!data || data.consumed || body === flight?.second) return []
          const star: RenderStar = {
            id: body.id,
            x: body.position.x,
            y: body.position.y,
            angle: body.angle,
            star: copyStar(data.star),
            sleeping: body.isSleeping,
            landed: !this.verticallyFallingStars.has(body),
            canMerge: this.mergeCandidates.has(body),
          }
          if (data.scaleStartedAt !== undefined) {
            star.scaleStartedAt = data.scaleStartedAt
          }
          return [star]
        })
      : []

    return {
      now,
      animationNow: this.animationClock.now(realNow),
      currentStar: copyStar(this.currentStar),
      nextStar: copyStar(this.nextStar),
      previewX: this.previewX,
      waitingStarY: this.waitingStarY(),
      stars,
      particles: this.particles.map((particle) => ({ ...particle })),
      rings: this.rings.map((ring) => ({ ...ring })),
      comboFeedback: this.comboFeedback.map((feedback) => ({ ...feedback })),
      hasDanger: this.hasDanger,
      noMatchNotice: !this.gameOver && now < this.noMatchUntil,
      gameOver: this.gameOver,
      items: this.itemSnapshot(),
      mergeAttractions: flight
        ? [
            {
              from: bubblePose(flight.second),
              to: bubblePose(flight.first),
              star: copyStar(starData(flight.second)!.star),
              bornAt: flight.startedAt,
            },
          ]
        : undefined,
      rewardFlights: this.rewardFlights.length
        ? this.rewardFlights.map((flight) => ({ ...flight }))
        : undefined,
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.pendingMerge = null
    this.lastFrameAt = null
    this.physicsAccumulatorMs = 0

    const engine = this.engine
    this.resetGravityTilt()
    this.engine = null
    if (engine) {
      Events.off(engine, 'collisionStart', this.handleCollisions)
      World.clear(engine.world, false)
      Engine.clear(engine)
    }

    this.collisionLedger.clear()
    this.particles.length = 0
    this.rings.length = 0
    this.comboFeedback.length = 0
    this.rewardFlights.length = 0
    this.verticallyFallingStars.clear()
    this.mergeCandidates.clear()
    this.dangerTracker.reset()
    this.resetCombo()
    this.generationState = { ...INITIAL_GENERATION_STATE }
  }

  saveRun(realNow?: number, periodic = false): void {
    if (!this.engine || !this.runStarted || this.destroyed || this.gameOver || !this.events.onSave)
      return
    const now = realNow === undefined ? this.currentNow : this.boardClock.now(realNow)
    const animationNow =
      realNow === undefined ? this.frameAnimationNow : this.animationClock.now(realNow)
    const physicsNow = this.physicsNow
    const comboRemaining = Math.min(COMBO_WINDOW_MS, Math.max(0, this.comboExpiresAt - now))
    const cooldown = Math.min(
      DROP_COOLDOWN_MS,
      Math.max(0, this.lastDropAt + DROP_COOLDOWN_MS - now),
    )
    const bodies = Composite.allBodies(this.engine.world).filter((body) => {
      const data = starData(body)
      return data && !data.consumed
    })
    const settled =
      !this.hasDanger &&
      !comboRemaining &&
      !cooldown &&
      !this.pendingMerge &&
      bodies.every(
        (body) => body.isSleeping && physicsNow - starData(body)!.bornAt >= DANGER_GRACE_MS,
      )
    this.lastSavedAt = realNow ?? this.lastSavedAt
    this.saveAfterStep = false
    if (periodic && settled && this.lastSaveSettled) return
    this.lastSaveSettled = settled
    const bubbles = bodies.map((body): SavedBubble => {
      const data = starData(body)!
      return {
        star: copyStar(data.star),
        x: body.position.x,
        y: body.position.y,
        angle: body.angle,
        vx: body.velocity.x,
        vy: body.velocity.y,
        spin: body.angularVelocity,
        sleeping: body.isSleeping,
        falling: this.verticallyFallingStars.has(body),
        age: Math.min(DANGER_GRACE_MS, physicsNow - data.bornAt),
        danger: this.dangerTracker.save(body.id, physicsNow),
      }
    })
    let magnet: SavedRun['magnet'] = null
    if (this.pendingMerge) {
      const { first, second, startedAt } = this.pendingMerge
      magnet = {
        first: bodies.indexOf(first),
        second: bodies.indexOf(second),
        elapsed: Math.max(0, Math.min(MERGE_ATTRACTION_MS, animationNow - startedAt)),
      }
    } else if (this.items.mergeActive) {
      const index = bodies.findIndex((body) => body.id === this.items.selectedStarId)
      magnet = { first: index < 0 ? null : index, second: null, elapsed: 0 }
    }
    this.events.onSave({
      version: 1,
      score: this.score,
      magnets: this.items.mergeCount,
      current: copyStar(this.currentStar),
      next: copyStar(this.nextStar),
      previewX: this.previewX,
      misses: this.generationState.consecutiveMisses,
      cooldown,
      combo: comboRemaining ? this.comboCount : 0,
      comboRemaining,
      bubbles,
      magnet,
    })
  }

  private restoreRun(run: SavedRun, realNow: number) {
    this.score = run.score
    this.items.mergeCount = run.magnets
    this.currentStar = copyStar(run.current)
    this.nextStar = copyStar(run.next)
    this.previewX = this.clampForRadius(run.previewX, getStarTier(run.current.tier).radius)
    this.generationState = { consecutiveMisses: run.misses }
    this.lastDropAt = this.currentNow + run.cooldown - DROP_COOLDOWN_MS
    this.comboCount = run.combo
    this.comboExpiresAt = this.currentNow + run.comboRemaining
    const bodies = run.bubbles.map((b) => {
      const body = this.spawnStar(copyStar(b.star), b.x, b.y, this.physicsNow - b.age)!
      Body.setAngle(body, b.angle)
      Body.setVelocity(body, { x: b.vx, y: b.vy })
      Body.setAngularVelocity(body, b.spin)
      if (b.sleeping) Sleeping.set(body, true)
      if (b.falling) this.verticallyFallingStars.add(body)
      if (b.danger) {
        this.hasDanger = true
        this.dangerTracker.restore(body.id, this.physicsNow, b.danger)
      }
      return body
    })
    this.checkSleepingSupport()
    if (run.magnet) {
      const { first, second, elapsed } = run.magnet
      if (first !== null && second !== null) {
        this.pendingMerge = {
          first: bodies[first],
          second: bodies[second],
          startedAt: this.animationClock.now(realNow) - elapsed,
        }
        this.syncPauseClock(realNow)
      } else if (
        this.toggleMergeItem(realNow) &&
        first !== null &&
        this.mergeCandidates.has(bodies[first])
      ) {
        this.items.selectedStarId = bodies[first].id
      }
    }
    this.runStarted = true
    this.lastSavedAt = realNow
    this.publishItems()
  }

  private get physicsNow(): number {
    return this.physicsStartedAt + Math.round(this.physicsSteps * PHYSICS_STEP_MS)
  }

  private activeBoardStars(): StarKind[] {
    if (!this.engine) return []
    return Composite.allBodies(this.engine.world).flatMap((body) => {
      const data = starData(body)
      return data && !data.consumed ? [data.star] : []
    })
  }

  private nextComboCount(now: number): number {
    if (now >= this.comboExpiresAt) this.comboCount = 0
    this.comboCount += 1
    this.comboExpiresAt = now + COMBO_WINDOW_MS
    return this.comboCount
  }

  private resetCombo(): void {
    this.comboCount = 0
    this.comboExpiresAt = Number.NEGATIVE_INFINITY
  }

  private waitingStarY(): number {
    return getWaitingStarY(getStarTier(this.currentStar.tier).radius, BUBBLE_STAR_DANGER_LINE_Y)
  }

  private clampForRadius(x: number, radius: number): number {
    return Math.min(BUBBLE_STAR_DESIGN_WIDTH - radius, Math.max(radius, x))
  }

  private spawnStar(
    star: StarKind,
    x: number,
    y: number,
    bornAt: number,
    scaleStartedAt?: number,
  ): Matter.Body | null {
    const engine = this.engine
    if (!engine) return null

    const body = Bodies.circle(x, y, getStarTier(star.tier).radius, {
      density: 0.0016,
      friction: CONTACT_FRICTION,
      frictionStatic: CONTACT_STATIC_FRICTION,
      frictionAir: 0.008,
      restitution: 0.12,
    })
    ;(body.plugin as { game?: StarBodyData }).game = {
      kind: 'star',
      star,
      bornAt,
      consumed: false,
      scaleStartedAt,
    }
    Sleeping.set(body, false)
    World.add(engine.world, body)
    this.supportCheckPending = true
    return body
  }

  private wakeActiveStars(): void {
    if (!this.engine) return
    this.supportCheckPending = true
    for (const body of Composite.allBodies(this.engine.world)) {
      const data = starData(body)
      if (body.isStatic || !data || data.consumed) continue
      Sleeping.set(body, false)
    }
  }

  private checkSleepingSupport(): void {
    if (!this.engine) return
    const bodies = Composite.allBodies(this.engine.world)
    if (!bodies.some((body) => !body.isStatic && body.isSleeping)) {
      this.supportCheckPending = bodies.some((body) => !body.isStatic)
      return
    }

    // A sleeping body loses gravity when its support rolls away. Matter can omit
    // sleeping pairs, so trace contacts from the floor using the current positions.
    const stars = bodies.filter((body) => !body.isStatic && starData(body)?.consumed === false)
    stars.sort((a, b) => b.position.y - a.position.y)
    const grounded: Matter.Body[] = []
    this.supportCheckPending = false
    for (const star of stars) {
      if (
        star.position.y + starRadius(star) >= BUBBLE_STAR_DESIGN_HEIGHT - CONTACT_TOLERANCE ||
        grounded.some((lower) => supports(lower, star))
      ) {
        grounded.push(star)
      } else if (star.isSleeping) {
        Sleeping.set(star, false)
      }
      if (!star.isSleeping) this.supportCheckPending = true
    }
  }

  private protectSupportedStars(first: Matter.Body, second: Matter.Body): void {
    if (!this.hasDanger || !this.engine) return
    // Follow upward contacts, including sleeping stacks, before removing the supports.
    const affected = new Set([first, second])
    const bodies = Composite.allBodies(this.engine.world)
    for (const lower of affected) {
      for (const upper of bodies) {
        if (affected.has(upper) || upper.position.y >= lower.position.y) continue
        const data = starData(upper)
        // Shallow contacts can hold a sleeping wedge but don't grant extra danger time.
        if (!data || data.consumed || !supports(lower, upper, 0.2)) continue
        affected.add(upper)
        this.dangerTracker.allowFall(upper.id, this.physicsNow, SUPPORT_LOSS_GRACE_MS)
      }
    }
  }

  private checkDanger(now: number): void {
    const engine = this.engine
    if (!engine || this.gameOver) return

    this.hasDanger = false
    for (const body of Composite.allBodies(engine.world)) {
      const data = starData(body)
      if (!data || data.consumed || now - data.bornAt < DANGER_GRACE_MS) continue

      const overLine =
        body.position.y - getStarTier(data.star.tier).radius < BUBBLE_STAR_DANGER_LINE_Y
      if (overLine) this.hasDanger = true
      if (!this.dangerTracker.update(body.id, overLine, now)) continue

      this.gameOver = true
      if (this.runStarted) this.events.onSave?.(null)
      this.runStarted = false
      this.items.mergeActive = false
      this.items.selectedStarId = null
      this.publishItems()
      this.physicsAccumulatorMs = 0
      this.resetGravityTilt()
      this.resetCombo()
      this.events.onGameOver()
      this.events.onSound({ kind: 'game-over' })
      break
    }
  }

  private readonly handleCollisions = (event: Matter.IEventCollision<Matter.Engine>): void => {
    const engine = this.engine
    if (!engine || this.destroyed || this.gameOver || this.boardClock.paused) return
    const now = this.currentNow
    this.collisionLedger.beginBatch()
    let boardChanged = false

    for (const pair of event.pairs) {
      this.verticallyFallingStars.delete(pair.bodyA)
      this.verticallyFallingStars.delete(pair.bodyB)
      const a = starData(pair.bodyA)
      const b = starData(pair.bodyB)
      if (!a || !b || a.consumed || b.consumed) continue

      const result = getStarCollisionResult(a.star, b.star)
      if (!result || !this.collisionLedger.tryConsume(pair.bodyA.id, pair.bodyB.id)) continue

      this.resolvePair(pair.bodyA, pair.bodyB, now)
      boardChanged = true
    }

    if (boardChanged) this.wakeActiveStars()
  }

  private resolvePair(first: Matter.Body, second: Matter.Body, now: number, remote = false): void {
    const engine = this.engine!
    const a = starData(first)!
    const b = starData(second)!
    this.saveAfterStep = true
    const result = getStarCollisionResult(a.star, b.star)!
    const x = remote ? first.position.x : (first.position.x + second.position.x) / 2
    const y = remote ? first.position.y : (first.position.y + second.position.y) / 2
    if (!remote) this.protectSupportedStars(first, second)
    a.consumed = !remote || result.action === 'clear'
    b.consumed = true
    this.dangerTracker.update(first.id, false, now)
    this.dangerTracker.update(second.id, false, now)
    this.verticallyFallingStars.delete(first)
    this.verticallyFallingStars.delete(second)
    World.remove(engine.world, a.consumed ? [first, second] : [second])
    if (this.items.selectedStarId === first.id || this.items.selectedStarId === second.id) {
      this.items.selectedStarId = null
      this.publishItems()
    }
    const combo = scoreCombo(result.score, this.nextComboCount(now))
    const earnedItem = this.awardScore(combo.total, x, y, this.frameAnimationNow)
    // A magnet publishes its final inventory once, including any reward earned here.
    if (earnedItem && !remote) this.publishItems()

    if (result.action === 'merge') {
      const radius = getStarTier(result.next.tier).radius
      const safeX = this.clampForRadius(x, radius)
      if (remote) {
        const scale = radius / getStarTier(a.star.tier).radius
        Body.scale(first, scale, scale)
        Body.setPosition(first, { x: safeX, y: Math.min(y, BUBBLE_STAR_DESIGN_HEIGHT - radius) })
        a.star = result.next
        a.bornAt = this.physicsNow
        a.scaleStartedAt = now
        // Existing contacts must restart so the new tier can merge with touching neighbours.
        Pairs.clear(engine.pairs)
      } else {
        this.spawnStar(result.next, safeX, y, this.physicsNow, now)
      }
      this.events.onSound({ kind: 'merge', tier: result.next.tier })
    } else {
      this.events.onSound({ kind: 'clear' })
    }
    this.addCollisionEffect(x, y, b.star.color, result.action, now)
    if (combo.bonus > 0) {
      this.comboFeedback.push(
        createComboFeedback(x, y, combo.count, combo.bonus, a.star.color, now),
      )
      this.events.onSound({ kind: 'combo', count: combo.count })
    }
  }

  private addCollisionEffect(
    x: number,
    y: number,
    color: StarKind['color'],
    mode: 'merge' | 'clear',
    bornAt: number,
  ): void {
    const effect = createCollisionEffect(mode, x, y, color, bornAt)
    const particles = appendEffectParticles(this.particles, effect.particles)
    this.particles.splice(0, this.particles.length, ...particles)
    this.rings.push(effect.ring)
  }

  private applyGravity(vector: GravityVector): void {
    if (!this.engine) return
    this.engine.gravity.x = vector.x
    this.engine.gravity.y = vector.y
  }

  private compensateFallingStars(): void {
    const engine = this.engine
    if (!engine || this.verticallyFallingStars.size === 0) return
    const gravityScale = engine.gravity.scale ?? 0.001
    const forceXPerMass = -engine.gravity.x * gravityScale
    const forceYPerMass = (BASE_GRAVITY - engine.gravity.y) * gravityScale
    if (forceXPerMass === 0 && forceYPerMass === 0) return

    for (const body of this.verticallyFallingStars) {
      Body.applyForce(body, body.position, {
        x: body.mass * forceXPerMass,
        y: body.mass * forceYPerMass,
      })
    }
  }

  private pruneEffects(now: number): void {
    this.pruneByAge(this.particles, now, EFFECT_LIFETIME_MS)
    this.pruneByAge(this.rewardFlights, this.frameAnimationNow, ITEM_REWARD_FLIGHT_MS)
    this.pruneByAge(this.rings, now, EFFECT_LIFETIME_MS)
    this.pruneByAge(this.comboFeedback, now, COMBO_FEEDBACK_LIFETIME_MS)
  }

  private pruneByAge<T extends { bornAt: number }>(
    values: T[],
    now: number,
    lifetime: number,
  ): void {
    let writeIndex = 0
    for (const value of values) {
      if (now - value.bornAt > lifetime) continue
      values[writeIndex] = value
      writeIndex += 1
    }
    values.length = writeIndex
  }
}
