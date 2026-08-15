import Matter from 'matter-js'
import { scoreCombo } from './comboScoring'
import {
  COMBO_FEEDBACK_LIFETIME_MS,
  EFFECT_LIFETIME_MS,
  appendEffectParticles,
  createCollisionEffect,
  createComboFeedback,
  type ComboFeedback,
  type EffectParticle,
  type EffectRing,
} from './effects'
import { CollisionLedger, DangerTracker, getStarCollisionResult } from './gameRules'
import {
  getStarTier,
  randomStarKind,
  type StarKind,
  type StarTier,
} from './starConfig'
import {
  INITIAL_GENERATION_STATE,
  generateNextStar,
  type GenerationState,
} from './starGeneration'
import {
  BASE_GRAVITY,
  TiltGravityController,
  type GravityVector,
} from './tiltGravity'
import { getWaitingStarY } from './waitingStarLayout'

const { Bodies, Body, Composite, Engine, Events, Sleeping, World } = Matter

export const BUBBLE_STAR_DESIGN_WIDTH = 420
export const BUBBLE_STAR_DESIGN_HEIGHT = 640
export const BUBBLE_STAR_DANGER_LINE_Y = 112

const WALL_THICKNESS = 24
const DANGER_THRESHOLD_MS = 1500
const DANGER_GRACE_MS = 700
const DROP_COOLDOWN_MS = 450
const COMBO_WINDOW_MS = 3000
const PHYSICS_STEP_MS = 1000 / 60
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
}

export interface RenderStar {
  id: number
  x: number
  y: number
  angle: number
  star: StarKind
  sleeping?: boolean
  scaleStartedAt?: number
}

export interface BubbleStarSnapshot {
  now: number
  currentStar: StarKind
  nextStar: StarKind
  previewX: number
  waitingStarY: number
  stars: readonly RenderStar[]
  particles: readonly EffectParticle[]
  rings: readonly EffectRing[]
  comboFeedback: readonly ComboFeedback[]
  hasDanger: boolean
  gameOver: boolean
}

export interface BubbleStarEnginePort {
  start(realNow: number): void
  step(realNow: number): void
  movePreview(designX: number): void
  dropAt(designX: number, realNow: number): boolean
  swapCurrentAndNext(): boolean
  setGravityTilt(tiltRadians: number, realNow: number): boolean
  resetGravityTilt(): void
  setPreviewEnabled(enabled: boolean): void
  setPaused(paused: boolean, realNow: number): void
  getSnapshot(realNow: number): BubbleStarSnapshot
  destroy(): void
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
  private readonly tiltGravity = new TiltGravityController()
  private gravityTiltState: GravityTiltState = 0
  private lastGravityTiltAt: number | null = null
  private comboCount = 0
  private comboExpiresAt = Number.NEGATIVE_INFINITY
  private currentStar = randomStarKind()
  private nextStar = randomStarKind()
  private generationState: GenerationState = { ...INITIAL_GENERATION_STATE }
  private previewX = BUBBLE_STAR_DESIGN_WIDTH / 2
  private lastDropAt = Number.NEGATIVE_INFINITY
  private lastFrameAt: number | null = null
  private physicsAccumulatorMs = 0
  private currentNow = 0
  private gameOver = false
  private destroyed = false
  private hasDanger = false
  private paused = false
  private pauseStartedAt: number | null = null
  private totalPausedMs = 0

  constructor(private readonly events: BubbleStarEngineEvents) {}

  start(realNow: number): void {
    if (this.destroyed || this.engine) return

    const engine = Engine.create()
    engine.enableSleeping = true
    engine.positionIterations = POSITION_ITERATIONS
    engine.gravity.x = 0
    engine.gravity.y = BASE_GRAVITY
    this.engine = engine
    this.tiltGravity.reset()
    this.tiltGravity.advance(realNow)
    this.currentNow = this.gameNow(realNow)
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

    Events.on(engine, 'collisionStart', this.handleCollisions)
    this.events.onNextStar(copyStar(this.nextStar), 'initial')
  }

  step(realNow: number): void {
    const engine = this.engine
    if (!engine || this.destroyed) return

    const now = this.gameNow(realNow)
    this.currentNow = now
    if (!this.paused) {
      const elapsed = this.lastFrameAt === null
        ? 0
        : Math.max(0, now - this.lastFrameAt)
      this.lastFrameAt = now
      this.physicsAccumulatorMs += Math.min(elapsed, MAX_ACCUMULATED_PHYSICS_MS)
      this.applyGravity(this.tiltGravity.advance(realNow))
      let substeps = 0
      while (
        this.physicsAccumulatorMs >= PHYSICS_STEP_MS
        && substeps < MAX_PHYSICS_SUBSTEPS
      ) {
        this.compensateFallingStars()
        Engine.update(engine, PHYSICS_STEP_MS)
        this.physicsAccumulatorMs -= PHYSICS_STEP_MS
        substeps += 1
      }
      this.checkDanger(now)
    }
    this.pruneEffects(now)
  }

  movePreview(designX: number): void {
    if (!this.engine || this.destroyed || this.gameOver || this.paused) return
    this.previewX = this.clampForRadius(
      designX,
      getStarTier(this.currentStar.tier).radius,
    )
  }

  dropAt(designX: number, realNow: number): boolean {
    if (!this.engine || this.destroyed || this.gameOver || this.paused) return false

    const now = this.gameNow(realNow)
    this.currentNow = now
    if (now - this.lastDropAt < DROP_COOLDOWN_MS) return false

    this.movePreview(designX)
    const dropped = this.spawnStar(
      this.currentStar,
      this.previewX,
      this.waitingStarY(),
      now,
    )
    if (!dropped) return false
    this.verticallyFallingStars.add(dropped)

    this.events.onSound({ kind: 'drop' })
    this.lastDropAt = now
    this.currentStar = this.nextStar
    const generated = generateNextStar(this.activeBoardStars(), this.generationState)
    this.nextStar = generated.star
    this.generationState = generated.state
    this.previewX = this.clampForRadius(
      this.previewX,
      getStarTier(this.currentStar.tier).radius,
    )
    this.events.onNextStar(copyStar(this.nextStar), 'generated')
    return true
  }

  swapCurrentAndNext(): boolean {
    if (!this.previewEnabled || this.destroyed || this.gameOver || this.paused) return false
    ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
    this.previewX = this.clampForRadius(
      this.previewX,
      getStarTier(this.currentStar.tier).radius,
    )
    this.events.onNextStar(copyStar(this.nextStar), 'swapped')
    return true
  }

  setGravityTilt(tiltRadians: number, realNow: number): boolean {
    if (!this.engine || this.destroyed || this.gameOver || this.paused) return false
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
    if (this.destroyed || this.paused === paused) return
    if (paused) {
      this.paused = true
      this.pauseStartedAt = realNow
      this.currentNow = this.gameNow(realNow)
      this.physicsAccumulatorMs = 0
      this.resetGravityTilt()
      return
    }

    if (this.pauseStartedAt !== null) {
      this.totalPausedMs += Math.max(0, realNow - this.pauseStartedAt)
    }
    this.pauseStartedAt = null
    this.paused = false
    this.currentNow = this.gameNow(realNow)
    this.lastFrameAt = this.currentNow
    this.physicsAccumulatorMs = 0
  }

  getSnapshot(realNow: number): BubbleStarSnapshot {
    const now = this.gameNow(realNow)
    const stars = this.engine
      ? Composite.allBodies(this.engine.world).flatMap(body => {
          const data = starData(body)
          if (!data || data.consumed) return []
          const star: RenderStar = {
            id: body.id,
            x: body.position.x,
            y: body.position.y,
            angle: body.angle,
            star: copyStar(data.star),
            sleeping: body.isSleeping,
          }
          if (data.scaleStartedAt !== undefined) {
            star.scaleStartedAt = data.scaleStartedAt
          }
          return [star]
        })
      : []

    return {
      now,
      currentStar: copyStar(this.currentStar),
      nextStar: copyStar(this.nextStar),
      previewX: this.previewX,
      waitingStarY: this.waitingStarY(),
      stars,
      particles: this.particles.map(particle => ({ ...particle })),
      rings: this.rings.map(ring => ({ ...ring })),
      comboFeedback: this.comboFeedback.map(feedback => ({ ...feedback })),
      hasDanger: this.hasDanger,
      gameOver: this.gameOver,
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.paused = false
    this.pauseStartedAt = null
    this.totalPausedMs = 0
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
    this.verticallyFallingStars.clear()
    this.resetCombo()
    this.generationState = { ...INITIAL_GENERATION_STATE }
  }

  private gameNow(realNow: number): number {
    const activePause = this.pauseStartedAt === null
      ? 0
      : Math.max(0, realNow - this.pauseStartedAt)
    return realNow - this.totalPausedMs - activePause
  }

  private activeBoardStars(): StarKind[] {
    if (!this.engine) return []
    return Composite.allBodies(this.engine.world).flatMap(body => {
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
    return getWaitingStarY(
      getStarTier(this.currentStar.tier).radius,
      BUBBLE_STAR_DANGER_LINE_Y,
    )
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
    return body
  }

  private wakeActiveStars(): void {
    if (!this.engine) return
    for (const body of Composite.allBodies(this.engine.world)) {
      const data = starData(body)
      if (body.isStatic || !data || data.consumed) continue
      Sleeping.set(body, false)
    }
  }

  private checkDanger(now: number): void {
    const engine = this.engine
    if (!engine || this.gameOver) return

    this.hasDanger = false
    for (const body of Composite.allBodies(engine.world)) {
      const data = starData(body)
      if (!data || data.consumed || now - data.bornAt < DANGER_GRACE_MS) continue

      const overLine = body.position.y - getStarTier(data.star.tier).radius
        < BUBBLE_STAR_DANGER_LINE_Y
      if (overLine) this.hasDanger = true
      if (!this.dangerTracker.update(body.id, overLine, now)) continue

      this.gameOver = true
      this.physicsAccumulatorMs = 0
      this.resetGravityTilt()
      this.resetCombo()
      this.events.onGameOver()
      this.events.onSound({ kind: 'game-over' })
      break
    }
  }

  private readonly handleCollisions = (
    event: Matter.IEventCollision<Matter.Engine>,
  ): void => {
    const engine = this.engine
    if (!engine || this.destroyed || this.gameOver || this.paused) return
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

      a.consumed = true
      b.consumed = true
      this.dangerTracker.update(pair.bodyA.id, false, now)
      this.dangerTracker.update(pair.bodyB.id, false, now)

      const contactX = (pair.bodyA.position.x + pair.bodyB.position.x) / 2
      const contactY = (pair.bodyA.position.y + pair.bodyB.position.y) / 2
      World.remove(engine.world, [pair.bodyA, pair.bodyB])
      boardChanged = true
      const combo = scoreCombo(result.score, this.nextComboCount(now))
      this.events.onScore(combo.total)

      if (result.action === 'merge') {
        const radius = getStarTier(result.next.tier).radius
        const safeX = this.clampForRadius(contactX, radius)
        this.spawnStar(result.next, safeX, contactY, now, now)
        this.addCollisionEffect(contactX, contactY, result.next.color, 'merge', now)
        this.events.onSound({ kind: 'merge', tier: result.next.tier })
      } else {
        this.addCollisionEffect(contactX, contactY, a.star.color, 'clear', now)
        this.events.onSound({ kind: 'clear' })
      }

      if (combo.bonus <= 0) continue
      this.comboFeedback.push(createComboFeedback(
        contactX,
        contactY,
        combo.count,
        combo.bonus,
        a.star.color,
        now,
      ))
      this.events.onSound({ kind: 'combo', count: combo.count })
    }

    if (boardChanged) this.wakeActiveStars()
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
