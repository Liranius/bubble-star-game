import Matter from 'matter-js'
import { GameAudio } from './audio'
import { CollisionLedger, DangerTracker, getStarCollisionResult } from './gameRules'
import { drawBubbleStar } from './starDrawing'
import {
  getStarColor,
  getStarTier,
  randomStarKind,
  type StarKind,
} from './starConfig'

const { Bodies, Composite, Engine, Events, World } = Matter

const DESIGN_WIDTH = 420
const DESIGN_HEIGHT = 640
const WALL_THICKNESS = 24
const DANGER_LINE_Y = 112
const DANGER_THRESHOLD_MS = 1500
const DANGER_GRACE_MS = 700
const DROP_COOLDOWN_MS = 450
const PREVIEW_Y = 70
const PARTICLE_LIFETIME_MS = 450
const MAX_PARTICLES = 80

export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind) => void
  onGameOver: () => void
  muted: boolean
}

interface StarBodyData {
  kind: 'star'
  star: StarKind
  bornAt: number
  consumed: boolean
}

interface StarParticle {
  x: number
  y: number
  velocityX: number
  velocityY: number
  radius: number
  color: string
  bornAt: number
}

const starData = (body: Matter.Body): StarBodyData | null => {
  const data = (body.plugin as { game?: StarBodyData }).game
  return data?.kind === 'star' ? data : null
}

export class BubbleStarGame {
  private engine: Matter.Engine | null = null
  private readonly audio: GameAudio
  private readonly collisionLedger = new CollisionLedger()
  private readonly dangerTracker = new DangerTracker(DANGER_THRESHOLD_MS)
  private readonly particles: StarParticle[] = []
  private currentStar = randomStarKind()
  private nextStar = randomStarKind()
  private previewX = DESIGN_WIDTH / 2
  private lastDropAt = Number.NEGATIVE_INFINITY
  private lastFrameAt: number | null = null
  private animationFrameId: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private gameOver = false
  private destroyed = false
  private hasDanger = false

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: BubbleStarGameOptions,
  ) {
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
    this.options.onNextStar(this.nextStar)
    this.animationFrameId = requestAnimationFrame(this.animate)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true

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
    this.audio.destroy()
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted)
  }

  dropAt(clientX: number): void {
    if (!this.engine || this.destroyed || this.gameOver) return

    const now = performance.now()
    if (now - this.lastDropAt < DROP_COOLDOWN_MS) return

    this.updatePreview(clientX)
    this.spawnStar(this.currentStar, this.previewX, PREVIEW_Y, now)
    this.audio.playDrop()
    this.lastDropAt = now
    this.currentStar = this.nextStar
    this.nextStar = randomStarKind()
    this.previewX = this.clampForRadius(this.previewX, getStarTier(this.currentStar.tier).radius)
    this.options.onNextStar(this.nextStar)
  }

  private readonly animate = (now: number): void => {
    if (this.destroyed) return

    const engine = this.engine
    if (engine) {
      const elapsed = this.lastFrameAt === null ? 1000 / 60 : Math.min(34, Math.max(1, now - this.lastFrameAt))
      this.lastFrameAt = now
      Engine.update(engine, elapsed)
      this.checkDanger(now)
      this.draw(now)
    }

    if (!this.destroyed) this.animationFrameId = requestAnimationFrame(this.animate)
  }

  private readonly handleCollisions = (event: Matter.IEventCollision<Matter.Engine>): void => {
    const engine = this.engine
    if (!engine || this.destroyed || this.gameOver) return
    const now = performance.now()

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
      this.options.onScore(result.score)

      if (result.action === 'merge') {
        const radius = getStarTier(result.next.tier).radius
        const safeX = this.clampForRadius(contactX, radius)
        this.spawnStar(result.next, safeX, contactY, now)
        this.addStarParticles(safeX, contactY, result.next.color, 'merge', now)
        this.audio.playMerge(result.next.tier)
      } else {
        this.addStarParticles(contactX, contactY, a.star.color, 'clear', now)
        this.audio.playClear()
      }
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.destroyed || this.gameOver) return
    event.preventDefault()
    this.updatePreview(event.clientX)
    this.capturePointer(event.pointerId)
    if (event.pointerType !== 'touch') this.dropAt(event.clientX)
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.destroyed || this.gameOver) return
    if (event.pointerType === 'touch') event.preventDefault()
    this.updatePreview(event.clientX)
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.destroyed && !this.gameOver && event.pointerType === 'touch') {
      event.preventDefault()
      this.dropAt(event.clientX)
    }
    this.releasePointer(event.pointerId)
  }

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    this.releasePointer(event.pointerId)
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

  private clampForRadius(x: number, radius: number): number {
    return Math.min(DESIGN_WIDTH - WALL_THICKNESS / 2 - radius, Math.max(WALL_THICKNESS / 2 + radius, x))
  }

  private spawnStar(star: StarKind, x: number, y: number, bornAt: number): Matter.Body | null {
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

    this.resizeCanvas()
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
          drawBubbleStar(context, body.position.x, body.position.y, data.star, body.angle)
        }
      }
    }

    if (!this.gameOver) drawBubbleStar(context, this.previewX, PREVIEW_Y, this.currentStar, 0, 0.78)
    this.drawParticles(context, now)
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
    context.moveTo(this.previewX, PREVIEW_Y + getStarTier(this.currentStar.tier).radius + 8)
    context.lineTo(this.previewX, DESIGN_HEIGHT - 12)
    context.stroke()
    context.restore()
  }

  private addStarParticles(
    x: number,
    y: number,
    colorId: StarKind['color'],
    mode: 'merge' | 'clear',
    bornAt: number,
  ): void {
    const color = getStarColor(colorId)
    const count = mode === 'clear' ? 24 : 12
    const baseSpeed = mode === 'clear' ? 78 : 42
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count
      const speed = baseSpeed + (index % 3) * (mode === 'clear' ? 24 : 16)
      this.particles.push({
        x,
        y,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed,
        radius: (mode === 'clear' ? 4 : 3) + (index % 3),
        color: index % 2 === 0 ? color.fill : color.highlight,
        bornAt,
      })
    }
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES)
    }
  }

  private drawParticles(context: CanvasRenderingContext2D, now: number): void {
    let writeIndex = 0
    for (const particle of this.particles) {
      const age = now - particle.bornAt
      if (age > PARTICLE_LIFETIME_MS) continue

      this.particles[writeIndex] = particle
      writeIndex += 1
      const progress = age / PARTICLE_LIFETIME_MS
      const seconds = age / 1000
      context.save()
      context.globalAlpha = 1 - progress
      context.fillStyle = particle.color
      context.beginPath()
      context.arc(
        particle.x + particle.velocityX * seconds,
        particle.y + particle.velocityY * seconds + 80 * seconds * seconds,
        particle.radius * (1 - progress * 0.45),
        0,
        Math.PI * 2,
      )
      context.fill()
      context.restore()
    }
    this.particles.length = writeIndex
  }
}
