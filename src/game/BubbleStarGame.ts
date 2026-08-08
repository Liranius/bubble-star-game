import { GameAudio } from './audio'
import {
  BUBBLE_STAR_DANGER_LINE_Y,
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
  BubbleStarEngine,
  type BubbleStarSnapshot,
  type GameSoundEvent,
  type NextStarUpdateReason,
} from './BubbleStarEngine'
import {
  EFFECT_LIFETIME_MS,
  getComboFeedbackProgress,
  getSuccessorScale,
} from './effects'
import type { ShakeDirection } from './shakeDetection'
import { drawBubbleStar } from './starDrawing'
import { getStarTier, type StarKind } from './starConfig'

export type { NextStarUpdateReason } from './BubbleStarEngine'

export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
  muted: boolean
  previewEnabled: boolean
  beforeFirstDrop?: () => Promise<void>
}

export class BubbleStarGame {
  private engine: BubbleStarEngine | null = null
  private readonly audio: GameAudio
  private previewEnabled: boolean
  private animationFrameId: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private gameOver = false
  private destroyed = false
  private started = false
  private paused = false
  private activeTouchPointerId: number | null = null
  private firstDropGateConsumed = false
  private firstDropPending = false

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: BubbleStarGameOptions,
  ) {
    this.previewEnabled = options.previewEnabled
    this.audio = new GameAudio(options.muted)
    this.engine = new BubbleStarEngine({
      onScore: delta => this.options.onScore(delta),
      onNextStar: (star, reason) => this.options.onNextStar(star, reason),
      onGameOver: () => {
        this.gameOver = true
        this.options.onGameOver()
      },
      onSound: this.handleSound,
    })
    this.engine.setPreviewEnabled(this.previewEnabled)
  }

  start(): void {
    if (this.destroyed || this.started) return
    const engine = this.engine
    if (!engine) return
    this.started = true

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
    const realNow = performance.now()
    engine.start(realNow)
    if (this.paused) engine.setPaused(true, realNow)
    this.animationFrameId = requestAnimationFrame(this.animate)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.paused = false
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
    engine?.destroy()
    this.audio.destroy()
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted)
  }

  setPreviewEnabled(enabled: boolean): void {
    this.previewEnabled = enabled
    this.engine?.setPreviewEnabled(enabled)
  }

  swapCurrentAndNext(): boolean {
    return this.engine?.swapCurrentAndNext() ?? false
  }

  shake(direction: ShakeDirection, strength: number): boolean {
    return this.engine?.shake(direction, strength) ?? false
  }

  setPaused(paused: boolean): void {
    if (this.destroyed || this.paused === paused) return
    this.paused = paused
    if (paused) this.cancelActiveTouch()
    this.engine?.setPaused(paused, performance.now())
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
    const designX = this.clientToDesignX(clientX)
    if (designX === null) return
    this.engine?.dropAt(designX, performance.now())
  }

  private readonly animate = (realNow: number): void => {
    if (this.destroyed) return
    const engine = this.engine
    if (engine) {
      engine.step(realNow)
      this.draw(engine.getSnapshot(realNow))
    }
    if (!this.destroyed) this.animationFrameId = requestAnimationFrame(this.animate)
  }

  private readonly handleSound = (event: GameSoundEvent): void => {
    switch (event.kind) {
      case 'drop':
        this.audio.playDrop()
        break
      case 'merge':
        this.audio.playMerge(event.tier)
        break
      case 'clear':
        this.audio.playClear()
        break
      case 'combo':
        this.audio.playCombo(event.count)
        break
      case 'game-over':
        this.audio.playGameOver()
        break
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
      // Pointer capture is optional in older runtimes and test environments.
    }
  }

  private releasePointer(pointerId: number): void {
    try {
      if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId)
    } catch {
      // Ignore a pointer that has already been released.
    }
  }

  private updatePreview(clientX: number): void {
    const designX = this.clientToDesignX(clientX)
    if (designX !== null) this.engine?.movePreview(designX)
  }

  private clientToDesignX(clientX: number): number | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const { scale, offsetX } = this.getRenderTransform(rect.width, rect.height)
    return (clientX - rect.left - offsetX) / scale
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

  private draw(snapshot: BubbleStarSnapshot): void {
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
    context.fillRect(0, 0, BUBBLE_STAR_DESIGN_WIDTH, BUBBLE_STAR_DESIGN_HEIGHT)

    this.drawDangerLine(context, snapshot.hasDanger)
    this.drawGuide(context, snapshot)

    for (const star of snapshot.stars) {
      const starScale = star.scaleStartedAt === undefined
        ? 1
        : getSuccessorScale(star.scaleStartedAt, snapshot.now)
      drawBubbleStar(context, star.x, star.y, star.star, star.angle, 1, starScale)
    }

    if (!snapshot.gameOver) {
      drawBubbleStar(
        context,
        snapshot.previewX,
        snapshot.waitingStarY,
        snapshot.currentStar,
        0,
        0.78,
      )
    }
    this.drawEffects(context, snapshot)
    this.drawComboFeedback(context, snapshot)
  }

  private getRenderTransform(width: number, height: number) {
    const scale = Math.min(
      width / BUBBLE_STAR_DESIGN_WIDTH,
      height / BUBBLE_STAR_DESIGN_HEIGHT,
    )
    return {
      scale,
      offsetX: (width - BUBBLE_STAR_DESIGN_WIDTH * scale) / 2,
      offsetY: (height - BUBBLE_STAR_DESIGN_HEIGHT * scale) / 2,
    }
  }

  private drawDangerLine(context: CanvasRenderingContext2D, hasDanger: boolean): void {
    context.save()
    context.setLineDash([9, 8])
    context.lineWidth = 2
    context.strokeStyle = hasDanger ? '#e63946' : '#d97706'
    if (hasDanger) {
      context.shadowColor = '#e63946'
      context.shadowBlur = 18
    }
    context.beginPath()
    context.moveTo(12, BUBBLE_STAR_DANGER_LINE_Y)
    context.lineTo(408, BUBBLE_STAR_DANGER_LINE_Y)
    context.stroke()
    context.restore()
  }

  private drawGuide(context: CanvasRenderingContext2D, snapshot: BubbleStarSnapshot): void {
    if (snapshot.gameOver) return
    context.save()
    context.setLineDash([5, 9])
    context.lineWidth = 1.5
    context.strokeStyle = 'rgba(85, 107, 47, 0.45)'
    context.beginPath()
    context.moveTo(
      snapshot.previewX,
      snapshot.waitingStarY + getStarTier(snapshot.currentStar.tier).radius + 8,
    )
    context.lineTo(snapshot.previewX, BUBBLE_STAR_DESIGN_HEIGHT - 12)
    context.stroke()
    context.restore()
  }

  private drawEffects(context: CanvasRenderingContext2D, snapshot: BubbleStarSnapshot): void {
    for (const ring of snapshot.rings) {
      const age = snapshot.now - ring.bornAt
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

    for (const particle of snapshot.particles) {
      const age = snapshot.now - particle.bornAt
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
  }

  private drawComboFeedback(
    context: CanvasRenderingContext2D,
    snapshot: BubbleStarSnapshot,
  ): void {
    for (const feedback of snapshot.comboFeedback) {
      const progress = getComboFeedbackProgress(feedback, snapshot.now)
      if (progress === null) continue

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
  }
}
