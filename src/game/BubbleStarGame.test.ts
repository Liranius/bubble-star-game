import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BubbleStarGame,
  type BubbleStarGameOptions,
  type NextStarUpdateReason,
} from './BubbleStarGame'
import type { BubbleStarSnapshot, GameSoundEvent } from './BubbleStarEngine'
import type { StarKind } from './starConfig'
import { ITEM_REWARD_FLIGHT_MS, type GameItemsState } from './gameItems'

const engineMock = vi.hoisted(() => {
  interface EngineEvents {
    onScore(delta: number): void
    onNextStar(star: StarKind, reason: NextStarUpdateReason): void
    onGameOver(): void
    onSound(event: GameSoundEvent): void
    onItemsChange?(items: GameItemsState): void
  }

  const initialSnapshot = (): BubbleStarSnapshot => ({
    now: 1_000,
    currentStar: { color: 'coral', tier: 1 },
    nextStar: { color: 'gold', tier: 1 },
    previewX: 210,
    waitingStarY: 70,
    stars: [],
    particles: [],
    rings: [],
    comboFeedback: [],
    items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
    hasDanger: false,
    gameOver: false,
  })

  class BubbleStarEngine {
    static instances: BubbleStarEngine[] = []
    snapshot = initialSnapshot()
    private currentStar: StarKind = { color: 'coral', tier: 1 }
    private nextStar: StarKind = { color: 'gold', tier: 1 }
    start = vi.fn(() => {
      this.events.onNextStar({ ...this.nextStar }, 'initial')
    })
    step = vi.fn()
    movePreview = vi.fn()
    dropAt = vi.fn(() => true)
    toggleMergeItem = vi.fn(() => {
      this.snapshot.items.mergeActive = !this.snapshot.items.mergeActive
      this.events.onItemsChange?.({ ...this.snapshot.items })
      return true
    })
    selectMergeStarAt = vi.fn(() => true)
    swapCurrentAndNext = vi.fn(() => {
      ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
      this.events.onNextStar({ ...this.nextStar }, 'swapped')
      return true
    })
    setGravityTilt = vi.fn(() => true)
    resetGravityTilt = vi.fn()
    setPreviewEnabled = vi.fn()
    setPaused = vi.fn()
    getSnapshot = vi.fn(() => this.snapshot)
    destroy = vi.fn()

    constructor(readonly events: EngineEvents) {
      BubbleStarEngine.instances.push(this)
    }
  }

  return { BubbleStarEngine, initialSnapshot }
})

const audio = vi.hoisted(() => ({
  destroy: vi.fn(),
  playClear: vi.fn(),
  playCombo: vi.fn(),
  playDrop: vi.fn(),
  playGameOver: vi.fn(),
  playMerge: vi.fn(),
  setMuted: vi.fn(),
}))

const boardRenderer = vi.hoisted(() => ({
  drawBubbleStarBoard: vi.fn(),
}))

const resize = vi.hoisted(() => ({
  callback: null as ResizeObserverCallback | null,
  disconnect: vi.fn(),
  observe: vi.fn(),
}))

vi.mock('./BubbleStarEngine', () => ({
  BUBBLE_STAR_DANGER_LINE_Y: 112,
  BUBBLE_STAR_DESIGN_HEIGHT: 640,
  BUBBLE_STAR_DESIGN_WIDTH: 420,
  BubbleStarEngine: engineMock.BubbleStarEngine,
}))

vi.mock('./audio', () => ({
  GameAudio: class {
    destroy = audio.destroy
    playClear = audio.playClear
    playCombo = audio.playCombo
    playDrop = audio.playDrop
    playGameOver = audio.playGameOver
    playMerge = audio.playMerge
    setMuted = audio.setMuted
  },
}))

vi.mock('./BubbleStarBoardRenderer', () => boardRenderer)

const canvasRect = (width = 420, height = 640, left = 0) => ({
  left,
  top: 0,
  right: left + width,
  bottom: height,
  width,
  height,
  x: left,
  y: 0,
  toJSON: () => ({}),
})

const drawingContext = () =>
  ({
    arc: vi.fn(),
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    closePath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    bezierCurveTo: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    restore: vi.fn(),
    rotate: vi.fn(),
    save: vi.fn(),
    scale: vi.fn(),
    setLineDash: vi.fn(),
    setTransform: vi.fn(),
    stroke: vi.fn(),
    translate: vi.fn(),
  }) as unknown as CanvasRenderingContext2D

const pointerEvent = (
  type: string,
  {
    clientX,
    clientY = 0,
    pointerId,
    pointerType,
  }: {
    clientX: number
    clientY?: number
    pointerId: number
    pointerType: string
  },
) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY })
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: pointerType },
  })
  return event
}

const flushPromises = () => new Promise<void>((resolve) => queueMicrotask(resolve))

const createDeferred = <T>() => {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve
    reject = nextReject
  })
  return { promise, resolve, reject }
}

describe('BubbleStarGame', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    engineMock.BubbleStarEngine.instances.length = 0
    resize.callback = null
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 41),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resize.callback = callback
        }

        observe = resize.observe
        disconnect = resize.disconnect
      },
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const startGame = ({
    previewEnabled = true,
    onScore = vi.fn(),
    onNextStar = vi.fn(),
    onGameOver = vi.fn(),
    beforeFirstDrop,
    getRewardOverlay,
    draw = false,
    rect = canvasRect(),
  }: {
    previewEnabled?: boolean
    onScore?: BubbleStarGameOptions['onScore']
    onNextStar?: (star: StarKind, reason: NextStarUpdateReason) => void
    onGameOver?: BubbleStarGameOptions['onGameOver']
    beforeFirstDrop?: () => Promise<void>
    getRewardOverlay?: BubbleStarGameOptions['getRewardOverlay']
    draw?: boolean
    rect?: DOMRect
  } = {}) => {
    const canvas = document.createElement('canvas')
    const context = draw ? drawingContext() : null
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(rect)
    vi.spyOn(canvas, 'getContext').mockReturnValue(context)
    const setPointerCapture = vi.fn()
    const releasePointerCapture = vi.fn()
    const hasPointerCapture = vi.fn(() => true)
    Object.defineProperties(canvas, {
      setPointerCapture: { configurable: true, value: setPointerCapture },
      releasePointerCapture: { configurable: true, value: releasePointerCapture },
      hasPointerCapture: { configurable: true, value: hasPointerCapture },
    })
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled,
      onScore,
      onNextStar,
      onGameOver,
      beforeFirstDrop,
      getRewardOverlay,
    })
    game.start()
    const engine = engineMock.BubbleStarEngine.instances.at(-1)!
    return {
      canvas,
      context,
      engine,
      game,
      hasPointerCapture,
      onGameOver,
      onNextStar,
      onScore,
      releasePointerCapture,
      setPointerCapture,
    }
  }

  it('maps reward flights through the letterboxed board to the live HUD button', () => {
    const layer = document.createElement('canvas')
    const ctx = drawingContext()
    vi.spyOn(layer, 'getContext').mockReturnValue(ctx)
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(canvasRect(390, 844))
    const target = document.createElement('button')
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      ...canvasRect(44, 44, 8),
      top: 780,
    })
    const { engine, game } = startGame({
      rect: canvasRect(210, 400, 10),
      draw: true,
      getRewardOverlay: () => ({ canvas: layer, target }),
    })
    const tick = vi.mocked(requestAnimationFrame).mock.calls[0][0]
    const reward = { x: 100, y: 500, bornAt: 100 }
    engine.snapshot = { ...engine.snapshot, now: 100, rewardFlights: [reward] }
    tick(100)
    expect(ctx.arc).toHaveBeenCalledWith(60, expect.closeTo(290), 15, 0, Math.PI * 2)
    engine.snapshot.now += ITEM_REWARD_FLIGHT_MS
    tick(engine.snapshot.now)
    expect(ctx.arc).toHaveBeenCalledWith(30, expect.closeTo(802), 15, 0, Math.PI * 2)
    engine.snapshot.rewardFlights = undefined
    tick(engine.snapshot.now + 16)
    expect(layer.width).toBe(0)
    game.destroy()
  })

  it.each(['mouse', 'touch'])(
    'routes %s item input with scaled x/y and never drops a bubble',
    (pointerType) => {
      const { engine, game, canvas } = startGame({ rect: canvasRect(210, 400, 10) })
      game.toggleMergeItem()
      engine.movePreview.mockClear()
      const point = { clientX: 60, clientY: 290, pointerId: 1, pointerType }
      canvas.dispatchEvent(pointerEvent('pointerdown', point))
      canvas.dispatchEvent(pointerEvent('pointermove', point))
      canvas.dispatchEvent(pointerEvent('pointerup', point))
      expect(engine.selectMergeStarAt).toHaveBeenCalledExactlyOnceWith(100, 500, expect.any(Number))
      expect(engine.dropAt).not.toHaveBeenCalled()
      expect(engine.movePreview).not.toHaveBeenCalled()
      canvas.dispatchEvent(pointerEvent('pointerdown', { ...point, clientY: 10 }))
      canvas.dispatchEvent(pointerEvent('pointerup', { ...point, clientY: 10 }))
      expect(engine.selectMergeStarAt).toHaveBeenCalledTimes(1)
      game.destroy()
    },
  )

  it('ignores a gesture starting during attraction even if released after impact', () => {
    const { engine, game, canvas } = startGame({})
    const point = { clientX: 60, clientY: 290, pointerId: 1, pointerType: 'touch' }
    engine.events.onItemsChange?.({ ...engine.snapshot.items, mergeInFlight: true })
    canvas.dispatchEvent(pointerEvent('pointerdown', point))
    engine.events.onItemsChange?.(engine.snapshot.items)
    canvas.dispatchEvent(pointerEvent('pointerup', point))
    expect(engine.dropAt).not.toHaveBeenCalled()
    expect(engine.selectMergeStarAt).not.toHaveBeenCalled()
    game.destroy()
  })

  it('starts the engine with the host clock, preview setting, resize, and one frame', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1_234)
    const { canvas, engine, game } = startGame({ previewEnabled: false })

    expect(engine.setPreviewEnabled).toHaveBeenCalledWith(false)
    expect(engine.start).toHaveBeenCalledWith(1_234)
    expect(resize.observe).toHaveBeenCalledWith(canvas)
    expect(requestAnimationFrame).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('swaps before start and preserves swapped then initial callback order', () => {
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    vi.spyOn(canvas, 'getContext').mockReturnValue(null)
    const onNextStar = vi.fn()
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar,
      onGameOver: vi.fn(),
    })

    expect(game.swapCurrentAndNext()).toBe(true)
    expect(onNextStar).toHaveBeenNthCalledWith(1, { color: 'coral', tier: 1 }, 'swapped')

    game.start()

    expect(onNextStar).toHaveBeenNthCalledWith(2, { color: 'coral', tier: 1 }, 'initial')
    game.destroy()
  })

  it('forwards engine callbacks and all sound event variants in order', () => {
    const { engine, game, onGameOver, onNextStar, onScore } = startGame()
    engine.events.onScore(30)
    engine.events.onNextStar({ color: 'sky', tier: 2 }, 'generated')
    engine.events.onSound({ kind: 'drop' })
    engine.events.onSound({ kind: 'merge', tier: 3 })
    engine.events.onSound({ kind: 'clear' })
    engine.events.onSound({ kind: 'combo', count: 4 })
    engine.events.onGameOver()
    engine.events.onSound({ kind: 'game-over' })

    expect(onScore).toHaveBeenCalledWith(30)
    expect(onNextStar).toHaveBeenCalledWith({ color: 'sky', tier: 2 }, 'generated')
    expect(audio.playDrop).toHaveBeenCalledOnce()
    expect(audio.playMerge).toHaveBeenCalledWith(3)
    expect(audio.playClear).toHaveBeenCalledOnce()
    expect(audio.playCombo).toHaveBeenCalledWith(4)
    expect(onGameOver).toHaveBeenCalledBefore(audio.playGameOver)
    game.destroy()
  })

  it('preserves the public settings and command methods as engine delegates', () => {
    vi.spyOn(performance, 'now').mockReturnValue(2_000)
    const { engine, game } = startGame()

    game.setMuted(false)
    game.setPreviewEnabled(false)
    expect(game.swapCurrentAndNext()).toBe(true)
    game.setPaused(true)
    game.setPaused(false)

    expect(audio.setMuted).toHaveBeenCalledWith(false)
    expect(engine.setPreviewEnabled).toHaveBeenLastCalledWith(false)
    expect(engine.swapCurrentAndNext).toHaveBeenCalledOnce()
    expect(engine.setPaused).toHaveBeenNthCalledWith(1, true, 2_000)
    expect(engine.setPaused).toHaveBeenNthCalledWith(2, false, 2_000)
    game.destroy()
  })

  it('forwards tilt targets and reset to the shared engine', () => {
    vi.spyOn(performance, 'now').mockReturnValue(456)
    const { engine, game } = startGame()

    expect(game.setGravityTilt(Math.PI / 6, 123)).toBe(true)
    expect(engine.setGravityTilt).toHaveBeenNthCalledWith(1, Math.PI / 6, 123)
    expect(game.setGravityTilt(-Math.PI / 6)).toBe(true)
    expect(engine.setGravityTilt).toHaveBeenNthCalledWith(2, -Math.PI / 6, 456)
    game.resetGravityTilt()
    expect(engine.resetGravityTilt).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('preserves a pre-start pause when the engine is created', () => {
    vi.spyOn(performance, 'now').mockReturnValue(2_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    vi.spyOn(canvas, 'getContext').mockReturnValue(null)
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })

    game.setPaused(true)
    game.start()

    const engine = engineMock.BubbleStarEngine.instances.at(-1)!
    expect(engine.start).toHaveBeenCalledWith(2_000)
    expect(engine.setPaused).toHaveBeenCalledWith(true, 2_000)
    game.destroy()
  })

  it.each(['resolve', 'reject'] as const)(
    'continues the first intended drop after the permission gate %s',
    async (outcome) => {
      const gate =
        outcome === 'resolve'
          ? vi.fn().mockResolvedValue(undefined)
          : vi.fn().mockRejectedValue(new Error('permission blocked'))
      const { engine, game } = startGame({ beforeFirstDrop: gate })

      game.dropAt(210)
      expect(gate).toHaveBeenCalledOnce()
      expect(engine.dropAt).not.toHaveBeenCalled()
      await flushPromises()
      expect(engine.dropAt).toHaveBeenCalledWith(210, expect.any(Number))

      game.dropAt(210)
      expect(gate).toHaveBeenCalledOnce()
      game.destroy()
    },
  )

  it('continues the first intended drop when the permission gate throws synchronously', async () => {
    const gate = vi.fn((): Promise<void> => {
      throw new Error('permission API failed')
    })
    const { engine, game } = startGame({ beforeFirstDrop: gate })

    expect(() => game.dropAt(210)).not.toThrow()
    expect(engine.dropAt).not.toHaveBeenCalled()
    await flushPromises()
    expect(engine.dropAt).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('ignores duplicate drops while the first permission request is pending', async () => {
    const deferred = createDeferred<void>()
    const { engine, game } = startGame({ beforeFirstDrop: () => deferred.promise })

    game.dropAt(100)
    game.dropAt(300)
    expect(engine.dropAt).not.toHaveBeenCalled()
    deferred.resolve()
    await flushPromises()

    expect(engine.dropAt).toHaveBeenCalledWith(100, expect.any(Number))
    game.destroy()
  })

  it('does not commit a pending first drop after destruction', async () => {
    const deferred = createDeferred<void>()
    const { engine, game } = startGame({ beforeFirstDrop: () => deferred.promise })
    game.dropAt(210)
    game.destroy()
    deferred.resolve()
    await flushPromises()
    expect(engine.dropAt).not.toHaveBeenCalled()
  })

  it.each(['touch', 'mouse', 'pen'])(
    'aims on drag and drops once on %s release',
    async (pointerType) => {
      const deferred = createDeferred<void>()
      const gate = vi.fn(() => deferred.promise)
      const { canvas, engine, game, setPointerCapture, releasePointerCapture } = startGame({
        beforeFirstDrop: gate,
      })

      canvas.dispatchEvent(
        pointerEvent('pointerdown', {
          clientX: 100,
          pointerId: 7,
          pointerType,
        }),
      )
      expect(setPointerCapture).toHaveBeenCalledWith(7)
      canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 212, pointerId: 7, pointerType }))
      canvas.dispatchEvent(pointerEvent('pointerup', { clientX: 30, pointerId: 8, pointerType }))
      expect(engine.movePreview).toHaveBeenLastCalledWith(212)
      expect(gate).not.toHaveBeenCalled()
      expect(engine.dropAt).not.toHaveBeenCalled()

      canvas.dispatchEvent(
        pointerEvent('pointerup', {
          clientX: 300,
          pointerId: 7,
          pointerType,
        }),
      )
      expect(gate).toHaveBeenCalledOnce()
      expect(releasePointerCapture).toHaveBeenCalledWith(7)
      deferred.resolve()
      await flushPromises()
      expect(engine.dropAt).toHaveBeenCalledWith(300, expect.any(Number))
      game.destroy()
    },
  )

  it('cancels a drag after capture loss and accepts a fresh pointer', () => {
    const { canvas, engine, game } = startGame()
    const point = { clientX: 140, pointerId: 4, pointerType: 'mouse' }
    canvas.dispatchEvent(pointerEvent('pointerdown', point))
    canvas.dispatchEvent(pointerEvent('lostpointercapture', point))
    canvas.dispatchEvent(pointerEvent('pointerup', point))
    expect(engine.dropAt).not.toHaveBeenCalled()
    canvas.dispatchEvent(pointerEvent('pointerdown', point))
    canvas.dispatchEvent(pointerEvent('pointerup', point))
    expect(engine.dropAt).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('cancels an active touch on pause and ignores its later pointerup', () => {
    const { canvas, engine, game, releasePointerCapture } = startGame()
    canvas.dispatchEvent(
      pointerEvent('pointerdown', {
        clientX: 100,
        pointerId: 11,
        pointerType: 'touch',
      }),
    )
    game.setPaused(true)
    canvas.dispatchEvent(
      pointerEvent('pointerup', {
        clientX: 300,
        pointerId: 11,
        pointerType: 'touch',
      }),
    )

    expect(releasePointerCapture).toHaveBeenCalledWith(11)
    expect(engine.dropAt).not.toHaveBeenCalled()
    game.destroy()
  })

  it('maps pointer coordinates through the centered design transform', () => {
    const { canvas, engine, game } = startGame({ rect: canvasRect(500) })
    canvas.dispatchEvent(
      pointerEvent('pointerdown', {
        clientX: 140,
        pointerId: 1,
        pointerType: 'mouse',
      }),
    )

    canvas.dispatchEvent(
      pointerEvent('pointerup', { clientX: 140, pointerId: 1, pointerType: 'mouse' }),
    )
    expect(engine.movePreview).toHaveBeenCalledWith(100)
    expect(engine.dropAt).toHaveBeenCalledWith(100, expect.any(Number))
    game.destroy()
  })

  it('sizes the canvas for device pixels and responds to observer callbacks', () => {
    vi.stubGlobal('devicePixelRatio', 2)
    const rect = canvasRect(300, 400)
    const { canvas, game } = startGame({ rect })
    expect(canvas.width).toBe(600)
    expect(canvas.height).toBe(800)

    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect(200, 300))
    resize.callback?.([], {} as ResizeObserver)
    expect(canvas.width).toBe(400)
    expect(canvas.height).toBe(600)
    game.destroy()
  })

  it('steps, snapshots, draws, and schedules the next animation frame', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        animationFrame = callback
        return 41
      }),
    )
    const { canvas, context, engine, game } = startGame({ draw: true })
    engine.snapshot = {
      ...engineMock.initialSnapshot(),
      now: 1_050,
      currentStar: { color: 'coral', tier: 3 },
      previewX: 180,
      waitingStarY: 56,
      hasDanger: true,
      stars: [
        {
          id: 99,
          x: 200,
          y: 220,
          angle: 0.2,
          star: { color: 'sky', tier: 2 },
          scaleStartedAt: 1_000,
        },
      ],
    }
    vi.mocked(requestAnimationFrame).mockClear()
    vi.mocked(canvas.getBoundingClientRect).mockClear()

    animationFrame?.(1_050)

    expect(engine.step).toHaveBeenCalledWith(1_050)
    expect(engine.getSnapshot).toHaveBeenCalledWith(1_050)
    expect(canvas.getBoundingClientRect).toHaveBeenCalledOnce()
    expect(context?.setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 0)
    expect(context?.clearRect).toHaveBeenCalledWith(0, 0, 420, 640)
    expect(context?.translate).toHaveBeenCalledWith(0, 0)
    expect(context?.scale).toHaveBeenCalledWith(1, 1)
    expect(boardRenderer.drawBubbleStarBoard).toHaveBeenCalledWith(context, engine.snapshot)
    expect(requestAnimationFrame).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('removes host resources before destroying the engine and audio', () => {
    const { canvas, engine, game } = startGame()
    const remove = vi.spyOn(canvas, 'removeEventListener')
    game.destroy()

    expect(cancelAnimationFrame).toHaveBeenCalledWith(41)
    expect(resize.disconnect).toHaveBeenCalledOnce()
    expect(remove.mock.calls.map(([type]) => type).sort()).toEqual([
      'lostpointercapture',
      'pointercancel',
      'pointerdown',
      'pointermove',
      'pointerup',
    ])
    expect(engine.destroy).toHaveBeenCalledBefore(audio.destroy)
  })
})
