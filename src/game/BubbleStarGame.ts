import { drawItemRewardFlights } from '../ui/itemRewardFlight'
import { GameAudio } from './audio'
import { drawBubbleStarBoard } from './BubbleStarBoardRenderer'
import {
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
  BubbleStarEngine,
  type BubbleStarSnapshot,
  type GameSoundEvent,
  type NextStarUpdateReason,
} from './BubbleStarEngine'
import type { StarKind } from './starConfig'
import type { GameItemsState } from './gameItems'
import { writeRun, type SavedRun } from './runStorage'
import { getBrowserStorage } from '../platform/keyValueStorage'

export type { NextStarUpdateReason } from './BubbleStarEngine'

export interface BubbleStarGameOptions {
  savedRun?: SavedRun
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
  muted: boolean
  previewEnabled: boolean
  getRewardOverlay?: () =>
    | { canvas: HTMLCanvasElement | null; target: HTMLElement | null }
    | undefined
  beforeFirstDrop?: () => Promise<void>
  onItemsChange?: (items: GameItemsState) => void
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
  private activePointerId: number | null = null
  private firstDropGateConsumed = false
  private firstDropPending = false
  private mergeActive = false
  private mergeInFlight = false
  private activeRewardCanvas: HTMLCanvasElement | null = null

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: BubbleStarGameOptions,
  ) {
    this.previewEnabled = options.previewEnabled
    this.audio = new GameAudio(options.muted)
    this.engine = new BubbleStarEngine({
      onSave: (run) => writeRun(getBrowserStorage(), run),
      onScore: (delta) => this.options.onScore(delta),
      onNextStar: (star, reason) => this.options.onNextStar(star, reason),
      onGameOver: () => {
        this.gameOver = true
        this.options.onGameOver()
      },
      onSound: this.handleSound,
      onItemsChange: (items) => {
        this.mergeActive = items.mergeActive
        this.mergeInFlight = !!items.mergeInFlight
        this.options.onItemsChange?.(items)
      },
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
    this.canvas.addEventListener('lostpointercapture', this.handlePointerCancel)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resizeCanvas()
      })
      this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas)
    }

    this.resizeCanvas()
    const realNow = performance.now()
    if (this.options.savedRun) {
      this.paused = true
      engine.start(realNow, this.options.savedRun)
    } else engine.start(realNow)
    window.addEventListener('pagehide', this.saveProgress)
    document.addEventListener('visibilitychange', this.saveIfHidden)
    if (this.paused) engine.setPaused(true, realNow)
    this.animationFrameId = requestAnimationFrame(this.animate)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.paused = false
    this.firstDropPending = false
    this.cancelActivePointer()

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    window.removeEventListener('pagehide', this.saveProgress)
    document.removeEventListener('visibilitychange', this.saveIfHidden)

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('pointermove', this.handlePointerMove)
    this.canvas.removeEventListener('pointerup', this.handlePointerUp)
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel)
    this.canvas.removeEventListener('lostpointercapture', this.handlePointerCancel)

    const engine = this.engine
    this.engine = null
    engine?.destroy()
    this.clearRewardOverlay()
    this.audio.destroy()
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted)
  }

  readonly saveProgress = () => this.engine?.saveRun(performance.now())

  private readonly saveIfHidden = () => {
    if (document.hidden) this.saveProgress()
  }

  setPreviewEnabled(enabled: boolean): void {
    this.previewEnabled = enabled
    this.engine?.setPreviewEnabled(enabled)
  }

  swapCurrentAndNext(): boolean {
    return this.engine?.swapCurrentAndNext() ?? false
  }

  toggleMergeItem(): boolean {
    this.cancelActivePointer()
    return this.engine?.toggleMergeItem(performance.now()) ?? false
  }

  setGravityTilt(tiltRadians: number, realNow = performance.now()): boolean {
    return this.engine?.setGravityTilt(tiltRadians, realNow) ?? false
  }

  resetGravityTilt(): void {
    this.engine?.resetGravityTilt()
  }

  setPaused(paused: boolean): void {
    if (this.destroyed || this.paused === paused) return
    this.paused = paused
    if (paused) this.cancelActivePointer()
    this.engine?.setPaused(paused, performance.now())
  }

  dropAt(clientX: number): void {
    if (this.mergeActive || this.mergeInFlight) return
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

    void gate
      .catch(() => undefined)
      .then(() => {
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
    if (this.destroyed || this.gameOver || this.paused || this.mergeInFlight) return
    if (this.activePointerId !== null || event.button > 0) return
    event.preventDefault()
    this.activePointerId = event.pointerId
    this.updatePreview(event.clientX)
    this.capturePointer(event.pointerId)
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.destroyed || this.gameOver || this.paused) return
    if (this.activePointerId === null) {
      if (event.pointerType !== 'mouse') return
    } else {
      if (this.activePointerId !== event.pointerId) return
      event.preventDefault()
    }
    this.updatePreview(event.clientX)
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (this.activePointerId !== event.pointerId) return
    this.cancelActivePointer()
    if (this.destroyed || this.gameOver || this.paused) return
    event.preventDefault()
    this.activateBoardPoint(event.clientX, event.clientY)
  }

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (this.activePointerId === event.pointerId) this.cancelActivePointer()
  }

  private cancelActivePointer(): void {
    const pointerId = this.activePointerId
    this.activePointerId = null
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
    if (this.mergeActive) return
    const designX = this.clientToDesignX(clientX)
    if (designX !== null) this.engine?.movePreview(designX)
  }

  private activateBoardPoint(clientX: number, clientY: number): void {
    if (!this.mergeActive) {
      this.dropAt(clientX)
      return
    }
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const { scale, offsetX, offsetY } = this.getRenderTransform(rect.width, rect.height)
    const x = (clientX - rect.left - offsetX) / scale
    const y = (clientY - rect.top - offsetY) / scale
    if (x < 0 || x > BUBBLE_STAR_DESIGN_WIDTH || y < 0 || y > BUBBLE_STAR_DESIGN_HEIGHT) return
    this.engine?.selectMergeStarAt(x, y, performance.now())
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
    drawBubbleStarBoard(context, snapshot)

    if (!snapshot.rewardFlights?.length) {
      this.clearRewardOverlay()
      return
    }
    const overlay = this.options.getRewardOverlay?.()
    if (!overlay?.canvas || !overlay.target) return
    const layer = overlay.canvas
    const bounds = layer.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    const ctx = layer.getContext('2d')
    if (!ctx) return
    this.activeRewardCanvas = layer
    const width = Math.round(bounds.width * pixelRatio)
    const height = Math.round(bounds.height * pixelRatio)
    if (layer.width !== width) layer.width = width
    if (layer.height !== height) layer.height = height
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    ctx.clearRect(0, 0, bounds.width, bounds.height)
    const slot = overlay.target.getBoundingClientRect()
    drawItemRewardFlights(
      ctx,
      snapshot.rewardFlights,
      snapshot.animationNow ?? snapshot.now,
      {
        x: rect.left - bounds.left + offsetX,
        y: rect.top - bounds.top + offsetY,
        width: BUBBLE_STAR_DESIGN_WIDTH * scale,
        height: BUBBLE_STAR_DESIGN_HEIGHT * scale,
      },
      {
        x: slot.left - bounds.left + slot.width / 2,
        y: slot.top - bounds.top + slot.height / 2,
      },
    )
  }

  private clearRewardOverlay(): void {
    if (!this.activeRewardCanvas) return
    this.activeRewardCanvas.width = 0
    this.activeRewardCanvas.height = 0
    this.activeRewardCanvas = null
  }

  private getRenderTransform(width: number, height: number) {
    const scale = Math.min(width / BUBBLE_STAR_DESIGN_WIDTH, height / BUBBLE_STAR_DESIGN_HEIGHT)
    return {
      scale,
      offsetX: (width - BUBBLE_STAR_DESIGN_WIDTH * scale) / 2,
      offsetY: (height - BUBBLE_STAR_DESIGN_HEIGHT * scale) / 2,
    }
  }
}
