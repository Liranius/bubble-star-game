import Matter from 'matter-js'
import { GameAudio } from './audio'
import {
  EFFECT_LIFETIME_MS,
  appendEffectParticles,
  createComboFeedback,
  createCollisionEffect,
  getComboFeedbackProgress,
  getSuccessorScale,
  type ComboFeedback,
  type EffectParticle,
  type EffectRing,
} from './effects'
import { scoreCombo } from './comboScoring'
import { CollisionLedger, DangerTracker, getStarCollisionResult } from './gameRules'
import type { ShakeDirection } from '../hooks/useDeviceShake'
import { drawBubbleStar } from './starDrawing'
import {
  getStarTier,
  randomStarKind,
  type StarKind,
} from './starConfig'
import {
  INITIAL_GENERATION_STATE,
  generateNextStar,
  type GenerationState,
} from './starGeneration'
import { getWaitingStarY } from './waitingStarLayout'

const { Body, Bodies, Composite, Engine, Events, World } = Matter

const DESIGN_WIDTH = 420
const DESIGN_HEIGHT = 640
const WALL_THICKNESS = 24
const DANGER_LINE_Y = 112
const DANGER_THRESHOLD_MS = 1500
const DANGER_GRACE_MS = 700
const DROP_COOLDOWN_MS = 450
const COMBO_WINDOW_MS = 3_000

export type NextStarUpdateReason = 'initial' | 'generated' | 'swapped'

export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
  muted: boolean
  previewEnabled: boolean
  beforeFirstDrop?: () => Promise<void>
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

export class BubbleStarGame {
  private engine: Matter.Engine | null = null
  private readonly audio: GameAudio
  private previewEnabled: boolean
  private readonly collisionLedger = new CollisionLedger()
  private readonly dangerTracker = new DangerTracker(DANGER_THRESHOLD_MS)
  private readonly particles: EffectParticle[] = []
  private readonly rings: EffectRing[] = []
  private readonly comboFeedback: ComboFeedback[] = []
  private comboCount = 0
  private comboExpiresAt = Number.NEGATIVE_INFINITY
  private currentStar = randomStarKind()
  private nextStar = randomStarKind()
  private generationState: GenerationState = { ...INITIAL_GENERATION_STATE }
  private previewX = DESIGN_WIDTH / 2
  private lastDropAt = Number.NEGATIVE_INFINITY
  private lastFrameAt: number | null = null
  private animationFrameId: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private gameOver = false
  private destroyed = false
  private hasDanger = false
  private paused = false
  private pauseStartedAt: number | null = null
  private totalPausedMs = 0
  private activeTouchPointerId: number | null = null
  private firstDropGateConsumed = false
  private firstDropPending = false

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: BubbleStarGameOptions,
  ) {
    this.previewEnabled = options.previewEnabled
    this.audio = new GameAudio(options.muted)
  }

  start(): void {
    if (this.destroyed || this.engine) return

    const engine = Engine.create()
    engine.gravity.y = 1.05
    this.engine = engine

    World.add(engine.world, [
      Bodies.rectangle(DESIGN_WIDTH / 2, DESIGN_HEIGHT + WALL_THICKNESS / 2, DESIGN_WIDTH, WALL_THICKNESS, {
        isStatic: true,
      }),
      Bodies.rectangle(-WALL_THICKNESS / 2, DESIGN_HEIGHT / 2, WALL_THICKNESS, DESIGN_HEIGHT * 2, {
        isStatic: true,
      }),
      Bodies.rectangle(
        DESIGN_WIDTH + WALL_THICKNESS / 2,
        DESIGN_HEIGHT / 2,
        WALL_THICKNESS,
        DESIGN_HEIGHT * 2,
        { isStatic: true },
      ),
    ])

    Events.on(engine, 'collisionStart', this.handleCollisions)
    this.canvas.addEventListener('pointerdown', this.handlePointerDown)
    this.canvas.addEventListener('pointermove', this.handlePointerMove)
    this.canvas.addEventListener('pointerup', this.handlePointerUp)
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resizeCanvas()
      })
      this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas)
    }

    this.resizeCanvas()
    this.options.onNextStar(this.nextStar, 'initial')
    this.animationFrameId = requestAnimationFrame(this.animate)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.paused = false
    this.pauseStartedAt = null
    this.totalPausedMs = 0
    this.lastFrameAt = null
    this.firstDropPending = false
    this.cancelActiveTouch()

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
    this.resizeObserver?.disconnect()
    this.resizeObserver = null

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('pointermove', this.handlePointerMove)
    this.canvas.removeEventListener('pointerup', this.handlePointerUp)
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel)

    const engine = this.engine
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
    this.resetCombo()
    this.generationState = { ...INITIAL_GENERATION_STATE }
    this.audio.destroy()
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted)
  }

  setPreviewEnabled(enabled: boolean): void {
    this.previewEnabled = enabled
  }

  swapCurrentAndNext(): boolean {
    if (!this.previewEnabled || this.destroyed || this.gameOver || this.paused) return false
    ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
    this.previewX = this.clampForRadius(
      this.previewX,
      getStarTier(this.currentStar.tier).radius,
    )
    this.options.onNextStar(this.nextStar, 'swapped')
    return true
  }

  shake(direction: ShakeDirection, strength: number): boolean {
    if (!this.engine || this.destroyed || this.gameOver || this.paused) {
      return false
    }

    const safeStrength = Math.min(1.5, Math.max(0.75, strength))
    for (const body of Composite.allBodies(this.engine.world)) {
      const data = starData(body)
      if (!data || data.consumed) continue
      Body.applyForce(body, body.position, {
        x: direction * body.mass * 0.0008 * safeStrength,
        y: -body.mass * 0.00018 * safeStrength,
      })
    }
    return true
  }

  private activeBoardStars(): StarKind[] {
    if (!this.engine) return []
    return Composite.allBodies(this.engine.world).flatMap(body => {
      const data = starData(body)
      return data && !data.consumed ? [data.star] : []
    })
  }

  setPaused(paused: boolean): void {
    if (this.destroyed || this.paused === paused) return
    const now = performance.now()
    if (paused) {
      this.paused = true
      this.pauseStartedAt = now
      this.cancelActiveTouch()
      return
    }

    if (this.pauseStartedAt !== null) {
      this.totalPausedMs += Math.max(0, now - this.pauseStartedAt)
    }
    this.pauseStartedAt = null
    this.paused = false
    this.lastFrameAt = null
  }

  private gameNow(realNow = performance.now()): number {
    const activePause = this.pauseStartedAt === null ? 0 : Math.max(0, realNow - this.pauseStartedAt)
    return realNow - this.totalPausedMs - activePause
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

  dropAt(clientX: number): void {
    if (!this.options.beforeFirstDrop || this.firstDropGateConsumed) {
      this.commitDrop(clientX)
      return
    }
    if (this.firstDropPending) return
    this.firstDropPending = true

    let gate: Promise<void>
    try {
      gate = Promise.resolve(this.options.beforeFirstDrop())
    } catch {
      gate = Promise.resolve()
    }

    void gate.catch(() => undefined).then(() => {
      if (this.destroyed) return
      this.firstDropGateConsumed = true
      this.firstDropPending = false
      this.commitDrop(clientX)
    })
  }

  private commitDrop(clientX: number): void {
    if (!this.engine || this.destroyed || this.gameOver || this.paused) return

    const now = this.gameNow()
    if (now - this.lastDropAt < DROP_COOLDOWN_MS) return

    this.updatePreview(clientX)
    const waitingY = this.waitingStarY()
    const dropped = this.spawnStar(this.currentStar, this.previewX, waitingY, now)
    if (!dropped) return
    this.audio.playDrop()
    this.lastDropAt = now
    this.currentStar = this.nextStar
    const generated = generateNextStar(this.activeBoardStars(), this.generationState)
    this.nextStar = generated.star
    this.generationState = generated.state
    this.previewX = this.clampForRadius(this.previewX, getStarTier(this.currentStar.tier).radius)
    this.options.onNextStar(this.nextStar, 'generated')
  }

  private readonly animate = (realNow: number): void => {
    if (this.destroyed) return
    const now = this.gameNow(realNow)
    const engine = this.engine
    if (engine && !this.paused) {
      const elapsed = this.lastFrameAt === null
        ? 1000 / 60
        : Math.min(34, Math.max(1, now - this.lastFrameAt))
      this.lastFrameAt = now
      Engine.update(engine, elapsed)
      this.checkDanger(now)
    }
    if (engine) this.draw(now)
    if (!this.destroyed) this.animationFrameId = requestAnimationFrame(this.animate)
  }

  private readonly handleCollisions = (event: Matter.IEventCollision<Matter.Engine>): void => {
    const engine = this.engine
    if (!engine || this.destroyed || this.gameOver || this.paused) return
    const now = this.gameNow()
    this.collisionLedger.beginBatch()

    for (const pair of event.pairs) {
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
      const combo = scoreCombo(result.score, this.nextComboCount(now))
      this.options.onScore(combo.total)

      if (result.action === 'merge') {
        const radius = getStarTier(result.next.tier).radius
        const safeX = this.clampForRadius(contactX, radius)
        this.spawnStar(result.next, safeX, contactY, now, now)
        this.addCollisionEffect(contactX, contactY, result.next.color, 'merge', now)
        this.audio.playMerge(result.next.tier)
      } else {
        this.addCollisionEffect(contactX, contactY, a.star.color, 'clear', now)
        this.audio.playClear()
      }

      if (combo.bonus > 0) {
        this.comboFeedback.push(createComboFeedback(
          contactX,
          contactY,
          combo.count,
          combo.bonus,
          a.star.color,
          now,
        ))
        this.audio.playCombo(combo.count)
      }
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.destroyed || this.gameOver || this.paused) return
    if (event.pointerType === 'touch' && this.activeTouchPointerId !== null) return
    event.preventDefault()
    this.updatePreview(event.clientX)
    this.capturePointer(event.pointerId)
    if (event.pointerType === 'touch') {
      this.activeTouchPointerId = event.pointerId
    } else {
      this.dropAt(event.clientX)
    }
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.destroyed || this.gameOver || this.paused) return
    if (event.pointerType === 'touch') {
      if (this.activeTouchPointerId !== event.pointerId) return
      event.preventDefault()
    }
    this.updatePreview(event.clientX)
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const activeTouch = event.pointerType === 'touch'
      && this.activeTouchPointerId === event.pointerId
    if (!this.destroyed && !this.gameOver && !this.paused && activeTouch) {
      event.preventDefault()
      this.dropAt(event.clientX)
    }
    if (activeTouch) this.activeTouchPointerId = null
    this.releasePointer(event.pointerId)
  }

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (this.activeTouchPointerId === event.pointerId) this.activeTouchPointerId = null
    this.releasePointer(event.pointerId)
  }

  private cancelActiveTouch(): void {
    const pointerId = this.activeTouchPointerId
    this.activeTouchPointerId = null
    if (pointerId !== null) this.releasePointer(pointerId)
  }

  private capturePointer(pointerId: number): void {
    try {
      this.canvas.setPointerCapture(pointerId)
    } catch {
      // Pointer capture is optional in older browsers and test DOMs.
    }
  }

  private releasePointer(pointerId: number): void {
    try {
      if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId)
    } catch {
      // Ignore a pointer that was already released by the browser.
    }
  }

  private updatePreview(clientX: number): void {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const { scale, offsetX } = this.getRenderTransform(rect.width, rect.height)
    const designX = (clientX - rect.left - offsetX) / scale
    this.previewX = this.clampForRadius(designX, getStarTier(this.currentStar.tier).radius)
  }

  private waitingStarY(): number {
    return getWaitingStarY(getStarTier(this.currentStar.tier).radius, DANGER_LINE_Y)
  }

  private clampForRadius(x: number, radius: number): number {
    return Math.min(DESIGN_WIDTH - radius, Math.max(radius, x))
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
      friction: 0.24,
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
    World.add(engine.world, body)
    return body
  }

  private checkDanger(now: number): void {
    const engine = this.engine
    if (!engine || this.gameOver) return

    this.hasDanger = false
    for (const body of Composite.allBodies(engine.world)) {
      const data = starData(body)
      if (!data || data.consumed || now - data.bornAt < DANGER_GRACE_MS) continue

      const overLine = body.position.y - getStarTier(data.star.tier).radius < DANGER_LINE_Y
      if (overLine) this.hasDanger = true
      if (this.dangerTracker.update(body.id, overLine, now)) {
        this.gameOver = true
        this.resetCombo()
        this.options.onGameOver()
        this.audio.playGameOver()
        break
      }
    }
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect()
    const cssWidth = rect.width || this.canvas.clientWidth
    const cssHeight = rect.height || this.canvas.clientHeight
    if (cssWidth <= 0 || cssHeight <= 0) return

    const pixelRatio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
    const width = Math.round(cssWidth * pixelRatio)
    const height = Math.round(cssHeight * pixelRatio)
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
  }

  private draw(now: number): void {
    const context = this.canvas.getContext('2d')
    if (!context) return

    const rect = this.canvas.getBoundingClientRect()
    const cssWidth = rect.width || this.canvas.clientWidth
    const cssHeight = rect.height || this.canvas.clientHeight
    if (cssWidth <= 0 || cssHeight <= 0) return

    const pixelRatio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
    const { scale, offsetX, offsetY } = this.getRenderTransform(cssWidth, cssHeight)

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    context.clearRect(0, 0, cssWidth, cssHeight)
    context.translate(offsetX, offsetY)
    context.scale(scale, scale)
    context.fillStyle = '#fff4d6'
    context.fillRect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT)

    this.drawDangerLine(context)
    this.drawGuide(context)

    if (this.engine) {
      for (const body of Composite.allBodies(this.engine.world)) {
        const data = starData(body)
        if (data && !data.consumed) {
          const scale = data.scaleStartedAt === undefined
            ? 1
            : getSuccessorScale(data.scaleStartedAt, now)
          drawBubbleStar(context, body.position.x, body.position.y, data.star, body.angle, 1, scale)
        }
      }
    }

    if (!this.gameOver) {
      drawBubbleStar(
        context,
        this.previewX,
        this.waitingStarY(),
        this.currentStar,
        0,
        0.78,
      )
    }
    this.drawEffects(context, now)
    this.drawComboFeedback(context, now)
  }

  private getRenderTransform(width: number, height: number) {
    const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT)
    return {
      scale,
      offsetX: (width - DESIGN_WIDTH * scale) / 2,
      offsetY: (height - DESIGN_HEIGHT * scale) / 2,
    }
  }

  private drawDangerLine(context: CanvasRenderingContext2D): void {
    context.save()
    context.setLineDash([9, 8])
    context.lineWidth = 2
    context.strokeStyle = this.hasDanger ? '#e63946' : '#d97706'
    if (this.hasDanger) {
      context.shadowColor = '#e63946'
      context.shadowBlur = 18
    }
    context.beginPath()
    context.moveTo(12, DANGER_LINE_Y)
    context.lineTo(408, DANGER_LINE_Y)
    context.stroke()
    context.restore()
  }

  private drawGuide(context: CanvasRenderingContext2D): void {
    if (this.gameOver) return
    context.save()
    context.setLineDash([5, 9])
    context.lineWidth = 1.5
    context.strokeStyle = 'rgba(85, 107, 47, 0.45)'
    context.beginPath()
    const waitingY = this.waitingStarY()
    context.moveTo(
      this.previewX,
      waitingY + getStarTier(this.currentStar.tier).radius + 8,
    )
    context.lineTo(this.previewX, DESIGN_HEIGHT - 12)
    context.stroke()
    context.restore()
  }

  private addCollisionEffect(
    x: number,
    y: number,
    colorId: StarKind['color'],
    mode: 'merge' | 'clear',
    bornAt: number,
  ): void {
    const effect = createCollisionEffect(mode, x, y, colorId, bornAt)
    const particles = appendEffectParticles(this.particles, effect.particles)
    this.particles.splice(0, this.particles.length, ...particles)
    this.rings.push(effect.ring)
  }

  private drawEffects(context: CanvasRenderingContext2D, now: number): void {
    let ringWriteIndex = 0
    for (const ring of this.rings) {
      const age = now - ring.bornAt
      if (age > EFFECT_LIFETIME_MS) continue

      this.rings[ringWriteIndex] = ring
      ringWriteIndex += 1
      const progress = Math.max(0, age / EFFECT_LIFETIME_MS)
      const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * progress
      context.save()
      context.globalAlpha = (1 - progress) * (ring.kind === 'clear-ring' ? 0.9 : 0.65)
      context.strokeStyle = ring.color
      context.lineWidth = ring.kind === 'clear-ring' ? 4.5 : 2.5
      context.beginPath()
      context.arc(ring.x, ring.y, radius, 0, Math.PI * 2)
      context.stroke()
      context.restore()
    }
    this.rings.length = ringWriteIndex

    let writeIndex = 0
    for (const particle of this.particles) {
      const age = now - particle.bornAt
      if (age > EFFECT_LIFETIME_MS) continue

      this.particles[writeIndex] = particle
      writeIndex += 1
      const progress = Math.max(0, age / EFFECT_LIFETIME_MS)
      const seconds = age / 1000
      const x = particle.x + particle.velocityX * seconds
      const y = particle.y + particle.velocityY * seconds + 80 * seconds * seconds
      const radius = particle.radius * (1 - progress * 0.45)
      context.save()
      context.globalAlpha = 1 - progress
      context.fillStyle = particle.color
      context.beginPath()
      if (particle.kind === 'highlight') {
        context.arc(x, y, radius, 0, Math.PI * 2)
      } else {
        context.translate(x, y)
        context.rotate(progress * Math.PI)
        context.moveTo(0, -radius)
        context.lineTo(radius * 0.3, -radius * 0.3)
        context.lineTo(radius, 0)
        context.lineTo(radius * 0.3, radius * 0.3)
        context.lineTo(0, radius)
        context.lineTo(-radius * 0.3, radius * 0.3)
        context.lineTo(-radius, 0)
        context.lineTo(-radius * 0.3, -radius * 0.3)
        context.closePath()
      }
      context.fill()
      context.restore()
    }
    this.particles.length = writeIndex
  }

  private drawComboFeedback(context: CanvasRenderingContext2D, now: number): void {
    let writeIndex = 0
    for (const feedback of this.comboFeedback) {
      const progress = getComboFeedbackProgress(feedback, now)
      if (progress === null) continue

      this.comboFeedback[writeIndex] = feedback
      writeIndex += 1
      const y = feedback.y - 22 - progress * 42
      context.save()
      context.globalAlpha = 1 - progress
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.shadowColor = 'rgba(255, 255, 255, 0.9)'
      context.shadowBlur = 5
      context.fillStyle = feedback.color
      context.font = '700 22px system-ui, sans-serif'
      context.fillText(`连击 ×${feedback.count}`, feedback.x, y)
      context.font = '700 17px system-ui, sans-serif'
      context.fillText(`+${feedback.bonus}`, feedback.x, y + 22)
      context.restore()
    }
    this.comboFeedback.length = writeIndex
  }
}
