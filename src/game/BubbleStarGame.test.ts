import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BubbleStarGame,
  type BubbleStarGameOptions,
  type NextStarUpdateReason,
} from './BubbleStarGame'
import * as starGeneration from './starGeneration'
import type { StarKind } from './starConfig'

const matter = vi.hoisted(() => {
  const state: {
    collisionHandler: ((event: unknown) => void) | null
    nextId: number
  } = { collisionHandler: null, nextId: 1 }

  const makeBody = (x: number, y: number) => ({
    id: state.nextId++,
    position: { x, y },
    plugin: {},
    angle: 0,
    mass: 2,
  })

  return {
    state,
    api: {
      Body: {
        applyForce: vi.fn(),
      },
      Bodies: {
        circle: vi.fn((x: number, y: number) => makeBody(x, y)),
        rectangle: vi.fn((x: number, y: number) => makeBody(x, y)),
      },
      Composite: {
        allBodies: vi.fn((world: { bodies: unknown[] }) => world.bodies),
      },
      Engine: {
        create: vi.fn(() => ({ gravity: { y: 0 }, world: { bodies: [] as unknown[] } })),
        update: vi.fn(),
        clear: vi.fn(),
      },
      Events: {
        on: vi.fn((_engine: unknown, name: string, handler: (event: unknown) => void) => {
          if (name === 'collisionStart') state.collisionHandler = handler
        }),
        off: vi.fn(),
      },
      World: {
        add: vi.fn((world: { bodies: unknown[] }, value: unknown | unknown[]) => {
          world.bodies.push(...(Array.isArray(value) ? value : [value]))
        }),
        remove: vi.fn((world: { bodies: unknown[] }, value: unknown | unknown[]) => {
          const removed = new Set(Array.isArray(value) ? value : [value])
          world.bodies = world.bodies.filter((body) => !removed.has(body))
        }),
        clear: vi.fn((world: { bodies: unknown[] }) => {
          world.bodies = []
        }),
      },
    },
  }
})

const audio = vi.hoisted(() => ({
  playClear: vi.fn(),
  playCombo: vi.fn(),
  playMerge: vi.fn(),
}))

const drawing = vi.hoisted(() => ({
  drawBubbleStar: vi.fn(),
}))

vi.mock('matter-js', () => ({ default: matter.api }))

vi.mock('./audio', () => ({
  GameAudio: class {
    setMuted() {}
    playDrop() {}
    playMerge = audio.playMerge
    playClear = audio.playClear
    playCombo = audio.playCombo
    playGameOver() {}
    destroy() {}
  },
}))

vi.mock('./starDrawing', () => drawing)

const canvasRect = (width = 420) => ({
  left: 0,
  top: 0,
  right: width,
  bottom: 640,
  width,
  height: 640,
  x: 0,
  y: 0,
  toJSON: () => ({}),
})

const starBody = (
  id: number,
  x: number,
  star: { color: 'coral' | 'gold' | 'mint' | 'sky' | 'grape'; tier: 1 | 2 | 3 },
) => ({
  id,
  position: { x, y: 220 },
  plugin: { game: { kind: 'star', star, bornAt: 10, consumed: false } },
  mass: 2,
})

const drawingContext = () => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  closePath: vi.fn(),
  fill: vi.fn(),
  fillRect: vi.fn(),
  fillText: vi.fn(),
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
  { clientX, pointerId, pointerType }: {
    clientX: number
    pointerId: number
    pointerType: string
  },
) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX })
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: pointerType },
  })
  return event
}

const flushPromises = () => new Promise<void>(resolve => queueMicrotask(resolve))

const createDeferred = <T,>() => {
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
    matter.state.collisionHandler = null
    matter.state.nextId = 1
    vi.clearAllMocks()
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 41))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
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
    draw = false,
  }: {
    previewEnabled?: boolean
    onScore?: BubbleStarGameOptions['onScore']
    onNextStar?: (star: StarKind, reason: NextStarUpdateReason) => void
    onGameOver?: BubbleStarGameOptions['onGameOver']
    beforeFirstDrop?: () => Promise<void>
    draw?: boolean
  } = {}) => {
    const canvas = document.createElement('canvas')
    const context = draw ? drawingContext() : null
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    vi.spyOn(canvas, 'getContext').mockReturnValue(context)
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled,
      onScore,
      onNextStar,
      onGameOver,
      beforeFirstDrop,
    })
    game.start()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    return { canvas, context, engine, game, onScore, onNextStar, onGameOver }
  }

  it('labels initial, swapped, and generated next-star updates', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const onNextStar = vi.fn()
    const { game } = startGame({ onNextStar })

    expect(onNextStar).toHaveBeenNthCalledWith(
      1,
      { color: 'coral', tier: 1 },
      'initial',
    )

    expect(game.swapCurrentAndNext()).toBe(true)
    expect(onNextStar).toHaveBeenNthCalledWith(
      2,
      { color: 'coral', tier: 1 },
      'swapped',
    )

    game.dropAt(210)
    expect(onNextStar).toHaveBeenNthCalledWith(
      3,
      { color: 'coral', tier: 1 },
      'generated',
    )
    game.destroy()
  })

  it.each(['resolve', 'reject'] as const)(
    'continues the first intended drop after the motion gate %s',
    async outcome => {
      const gate = outcome === 'resolve'
        ? vi.fn().mockResolvedValue(undefined)
        : vi.fn().mockRejectedValue(new Error('permission blocked'))
      const { game } = startGame({ beforeFirstDrop: gate })
      const before = matter.api.Bodies.circle.mock.calls.length

      game.dropAt(210)

      expect(gate).toHaveBeenCalledTimes(1)
      expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)
      await flushPromises()
      expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
      game.dropAt(210)
      expect(gate).toHaveBeenCalledTimes(1)
      game.destroy()
    },
  )

  it('continues the first intended drop when the motion gate throws synchronously', async () => {
    const gate = vi.fn((): Promise<void> => {
      throw new Error('permission API failed')
    })
    const { game } = startGame({ beforeFirstDrop: gate })
    const before = matter.api.Bodies.circle.mock.calls.length

    expect(() => game.dropAt(210)).not.toThrow()
    expect(gate).toHaveBeenCalledOnce()
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)
    await flushPromises()
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
    game.destroy()
  })

  it('ignores duplicate drops while the first permission request is pending', async () => {
    const deferred = createDeferred<void>()
    const { game } = startGame({ beforeFirstDrop: () => deferred.promise })
    const before = matter.api.Bodies.circle.mock.calls.length

    game.dropAt(100)
    game.dropAt(300)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)
    deferred.resolve()
    await flushPromises()

    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
      100,
      expect.any(Number),
      expect.any(Number),
      expect.any(Object),
    )
    game.destroy()
  })

  it('starts the first-drop gate synchronously from the pointer user gesture', () => {
    const gate = vi.fn(() => new Promise<void>(() => undefined))
    const { canvas, game } = startGame({ beforeFirstDrop: gate })

    canvas.dispatchEvent(pointerEvent('pointerdown', {
      clientX: 210,
      pointerId: 1,
      pointerType: 'mouse',
    }))

    expect(gate).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('starts the touch permission gate on pointerup and commits one drop at that coordinate', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const deferred = createDeferred<void>()
    const gate = vi.fn(() => deferred.promise)
    const { canvas, game } = startGame({ beforeFirstDrop: gate })
    const before = matter.api.Bodies.circle.mock.calls.length

    canvas.dispatchEvent(pointerEvent('pointerdown', {
      clientX: 100,
      pointerId: 7,
      pointerType: 'touch',
    }))
    expect(gate).not.toHaveBeenCalled()

    canvas.dispatchEvent(pointerEvent('pointerup', {
      clientX: 300,
      pointerId: 7,
      pointerType: 'touch',
    }))
    expect(gate).toHaveBeenCalledOnce()
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)

    deferred.resolve()
    await flushPromises()

    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
      300,
      70,
      expect.any(Number),
      expect.any(Object),
    )
    game.destroy()
  })

  it.each(['paused', 'game-over', 'destroyed'] as const)(
    'rechecks %s after the first-drop gate resolves',
    async state => {
      let animationFrame: FrameRequestCallback | undefined
      if (state === 'game-over') {
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
          animationFrame = callback
          return 41
        }))
      }
      const deferred = createDeferred<void>()
      const { engine, game } = startGame({ beforeFirstDrop: () => deferred.promise })
      const before = matter.api.Bodies.circle.mock.calls.length
      game.dropAt(210)

      if (state === 'paused') game.setPaused(true)
      else if (state === 'game-over') {
        const dangerBody = starBody(301, 210, { color: 'coral', tier: 1 })
        dangerBody.position.y = 100
        dangerBody.plugin.game.bornAt = 0
        engine.world.bodies.push(dangerBody)
        animationFrame?.(1_000)
        animationFrame?.(2_501)
      }
      else game.destroy()
      deferred.resolve()
      await flushPromises()

      expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)
      game.destroy()
    },
  )

  it('does not count the two initial queue stars toward protection', () => {
    const generation = vi.spyOn(starGeneration, 'generateNextStar')

    const { game } = startGame()

    expect(generation).not.toHaveBeenCalled()
    game.dropAt(210)
    expect(generation).toHaveBeenCalledTimes(1)
    game.destroy()
  })

  it('passes only active world stars into protected generation', () => {
    const { game, engine } = startGame()
    const active = starBody(101, 200, { color: 'sky', tier: 2 })
    const consumed = starBody(102, 240, { color: 'coral', tier: 1 })
    consumed.plugin.game.consumed = true
    matter.api.World.add(engine.world, [active, consumed])
    const generation = vi.spyOn(starGeneration, 'generateNextStar')

    game.dropAt(210)

    expect(generation).toHaveBeenCalledWith(
      [{ color: 'sky', tier: 2 }, expect.any(Object)],
      { consecutiveMisses: 0 },
    )
    game.destroy()
  })

  it('does not advance generation for cooldown or paused drop attempts', () => {
    let realNow = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const generation = vi.spyOn(starGeneration, 'generateNextStar')
    const { game } = startGame()

    game.dropAt(210)
    realNow = 1_449
    game.dropAt(210)
    game.setPaused(true)
    realNow = 2_000
    game.dropAt(210)

    expect(generation).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('refuses swapping while preview is disabled and resumes without rebuild', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.65)
      .mockReturnValueOnce(0.7)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const { game, onNextStar } = startGame({ previewEnabled: false })

    expect(game.swapCurrentAndNext()).toBe(false)
    game.setPreviewEnabled(true)
    expect(game.swapCurrentAndNext()).toBe(true)
    expect(onNextStar).toHaveBeenLastCalledWith(
      { color: 'coral', tier: 1 },
      'swapped',
    )
    game.dropAt(-1_000)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(38, 70, 38, expect.any(Object))
    game.destroy()
  })

  it.each(['preview-disabled', 'paused', 'game-over', 'destroyed'] as const)(
    'rejects swap while %s without next-star, random, or world side effects',
    (state) => {
      let animationFrame: FrameRequestCallback | undefined
      if (state === 'game-over') {
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
          animationFrame = callback
          return 41
        }))
      }
      const random = vi.spyOn(Math, 'random')
      const onNextStar = vi.fn()
      const { game } = startGame({
        previewEnabled: state !== 'preview-disabled',
        onNextStar,
      })

      if (state === 'paused') game.setPaused(true)
      if (state === 'game-over') {
        const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
          world: { bodies: unknown[] }
        }
        const dangerBody = starBody(301, 210, { color: 'coral', tier: 1 })
        dangerBody.position.y = 100
        dangerBody.plugin.game.bornAt = 0
        engine.world.bodies.push(dangerBody)
        animationFrame?.(1_000)
        animationFrame?.(2_501)
      }
      if (state === 'destroyed') game.destroy()

      const nextStarCalls = onNextStar.mock.calls.length
      const randomCalls = random.mock.calls.length
      const worldAddCalls = matter.api.World.add.mock.calls.length
      const worldRemoveCalls = matter.api.World.remove.mock.calls.length
      const worldClearCalls = matter.api.World.clear.mock.calls.length
      const circleCalls = matter.api.Bodies.circle.mock.calls.length

      expect(game.swapCurrentAndNext()).toBe(false)
      expect(onNextStar).toHaveBeenCalledTimes(nextStarCalls)
      expect(random).toHaveBeenCalledTimes(randomCalls)
      expect(matter.api.World.add).toHaveBeenCalledTimes(worldAddCalls)
      expect(matter.api.World.remove).toHaveBeenCalledTimes(worldRemoveCalls)
      expect(matter.api.World.clear).toHaveBeenCalledTimes(worldClearCalls)
      expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(circleCalls)

      game.destroy()
    },
  )

  it('shakes only active star bodies with a horizontal and slight upward force', () => {
    const { game } = startGame()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    const first = starBody(101, 180, { color: 'sky', tier: 1 })
    const second = starBody(102, 220, { color: 'gold', tier: 2 })
    engine.world.bodies.push(first, second)

    expect(game.shake(1, 1.2)).toBe(true)

    expect(matter.api.Body.applyForce).toHaveBeenCalledTimes(2)
    const [firstBody, firstPosition, firstForce] = matter.api.Body.applyForce.mock.calls[0]
    const [secondBody, secondPosition, secondForce] = matter.api.Body.applyForce.mock.calls[1]
    expect([firstBody, firstPosition]).toEqual([first, first.position])
    expect([secondBody, secondPosition]).toEqual([second, second.position])
    expect(firstForce.x).toBeCloseTo(0.00192)
    expect(firstForce.y).toBeCloseTo(-0.000432)
    expect(secondForce.x).toBeCloseTo(0.00192)
    expect(secondForce.y).toBeCloseTo(-0.000432)
    game.destroy()
  })

  it('rejects shake outside active play', () => {
    const paused = startGame()
    paused.game.setPaused(true)
    expect(paused.game.shake(-1, 1)).toBe(false)
    expect(matter.api.Body.applyForce).not.toHaveBeenCalled()
    paused.game.destroy()

    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    const ended = startGame()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    const dangerBody = starBody(301, 210, { color: 'coral', tier: 1 })
    dangerBody.position.y = 100
    dangerBody.plugin.game.bornAt = 0
    engine.world.bodies.push(dangerBody)
    animationFrame?.(1_000)
    animationFrame?.(2_501)
    expect(ended.game.shake(1, 1)).toBe(false)
    expect(matter.api.Body.applyForce).not.toHaveBeenCalled()
    ended.game.destroy()

    const destroyed = startGame()
    destroyed.game.destroy()
    expect(destroyed.game.shake(1, 1)).toBe(false)
    expect(matter.api.Body.applyForce).not.toHaveBeenCalled()
  })

  it('skips consumed stars while shaking active stars', () => {
    const { game } = startGame()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    const consumed = starBody(101, 180, { color: 'sky', tier: 1 })
    consumed.plugin.game.consumed = true
    const active = starBody(102, 220, { color: 'gold', tier: 2 })
    engine.world.bodies.push(consumed, active)

    expect(game.shake(1, 1)).toBe(true)
    expect(matter.api.Body.applyForce).toHaveBeenCalledOnce()
    expect(matter.api.Body.applyForce).toHaveBeenCalledWith(
      active,
      active.position,
      expect.any(Object),
    )
    game.destroy()
  })

  it('accepts shake when the active world has no star yet', () => {
    const { game } = startGame()

    expect(game.shake(1, 1)).toBe(true)
    expect(matter.api.Body.applyForce).not.toHaveBeenCalled()
    game.destroy()
  })

  it.each([
    [0.1, 0.75],
    [2, 1.5],
  ] as const)('clamps shake strength %s to %s', (input, expectedStrength) => {
    const { game } = startGame()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    const star = starBody(101, 180, { color: 'mint', tier: 1 })
    engine.world.bodies.push(star)

    expect(game.shake(1, input)).toBe(true)
    const force = matter.api.Body.applyForce.mock.calls[0][2]
    expect(force.x).toBeCloseTo(star.mass * 0.0008 * expectedStrength)
    expect(force.y).toBeCloseTo(-star.mass * 0.00018 * expectedStrength)
    game.destroy()
  })

  it('always draws the guide and allows shake without mode selection', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(Math, 'random').mockReturnValue(0)

    const { context, game } = startGame({ previewEnabled: true, draw: true })
    animationFrame?.(16)
    expect(context?.setLineDash).toHaveBeenCalledWith([5, 9])
    expect(context?.lineTo).toHaveBeenCalledWith(210, 628)
    expect(drawing.drawBubbleStar).toHaveBeenCalledWith(
      context,
      210,
      70,
      { color: 'coral', tier: 1 },
      0,
      0.78,
    )
    expect(game.shake(1, 1)).toBe(true)
    game.destroy()
  })

  it('spawns a tier-three waiting star above the danger line', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.95)
      .mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const { game } = startGame()

    game.dropAt(210)

    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
      210,
      56,
      54,
      expect.any(Object),
    )
    game.destroy()
  })

  it('draws the tier-three preview and guide from the adjusted y position', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.95)
      .mockReturnValue(0)
    const { context, game } = startGame({ draw: true })

    animationFrame?.(16)

    expect(drawing.drawBubbleStar).toHaveBeenCalledWith(
      context,
      210,
      56,
      { color: 'coral', tier: 3 },
      0,
      0.78,
    )
    expect(context?.moveTo).toHaveBeenCalledWith(210, 118)
    game.destroy()
  })

  it('spawns one successor for matching tier two stars', () => {
    vi.spyOn(performance, 'now').mockReturnValue(20_000)
    const { game, onScore } = startGame()
    const first = starBody(101, 180, { color: 'sky', tier: 2 })
    const second = starBody(102, 220, { color: 'sky', tier: 2 })
    const countBefore = matter.api.Bodies.circle.mock.calls.length

    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    expect(onScore).toHaveBeenCalledOnce()
    expect(onScore).toHaveBeenCalledWith(30)
    expect(matter.api.World.remove).toHaveBeenCalledWith(expect.anything(), [first, second])
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(countBefore + 1)
    const merged = matter.api.Bodies.circle.mock.results.at(-1)?.value as {
      plugin: { game: { star: unknown; bornAt: number } }
    }
    expect(merged.plugin.game.star).toEqual({ color: 'sky', tier: 3 })
    expect(merged.plugin.game.bornAt).toBe(20_000)
    expect(audio.playMerge).toHaveBeenCalledWith(3)
    expect(audio.playClear).not.toHaveBeenCalled()
    game.destroy()
  })

  it('clears matching tier three stars without creating a successor', () => {
    const { game, onScore } = startGame()
    const first = starBody(101, 180, { color: 'coral', tier: 3 })
    const second = starBody(102, 220, { color: 'coral', tier: 3 })
    const countBefore = matter.api.Bodies.circle.mock.calls.length

    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    expect(onScore).toHaveBeenCalledWith(80)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(countBefore)
    expect(matter.api.World.remove).toHaveBeenCalledWith(expect.anything(), [first, second])
    expect(audio.playClear).toHaveBeenCalledOnce()
    expect(audio.playMerge).not.toHaveBeenCalled()
    game.destroy()
  })

  it('ignores same-tier stars with different colors', () => {
    const { game, onScore } = startGame()
    const first = starBody(101, 180, { color: 'coral', tier: 2 })
    const second = starBody(102, 220, { color: 'sky', tier: 2 })
    const countBefore = matter.api.Bodies.circle.mock.calls.length

    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    expect(onScore).not.toHaveBeenCalled()
    expect(matter.api.World.remove).not.toHaveBeenCalled()
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(countBefore)
    expect(audio.playMerge).not.toHaveBeenCalled()
    expect(audio.playClear).not.toHaveBeenCalled()
    game.destroy()
  })

  it('starts each collision event with an empty batch ledger', () => {
    const { game, onScore } = startGame()
    const firstBatch = [
      starBody(101, 180, { color: 'gold', tier: 1 }),
      starBody(102, 220, { color: 'gold', tier: 1 }),
    ]
    const nextBatch = [
      starBody(101, 180, { color: 'mint', tier: 1 }),
      starBody(103, 220, { color: 'mint', tier: 1 }),
    ]

    matter.state.collisionHandler?.({ pairs: [{ bodyA: firstBatch[0], bodyB: firstBatch[1] }] })
    matter.state.collisionHandler?.({ pairs: [{ bodyA: nextBatch[0], bodyB: nextBatch[1] }] })

    expect(onScore).toHaveBeenCalledTimes(2)
    game.destroy()
  })

  it('keeps consumed bodies ineligible across collision events', () => {
    const { game, onScore } = startGame()
    const first = starBody(101, 180, { color: 'gold', tier: 1 })
    const second = starBody(102, 220, { color: 'gold', tier: 1 })

    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    expect(onScore).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('continues a combo across two successful drops inside three seconds', () => {
    let realNow = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game, onScore } = startGame()
    const collide = (id: number, color: StarKind['color']) => {
      const first = starBody(id, 180, { color, tier: 1 })
      const second = starBody(id + 1, 220, { color, tier: 1 })
      matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
    }

    collide(201, 'mint')
    expect(onScore).toHaveBeenLastCalledWith(10)

    game.dropAt(210)
    realNow = 3_999
    collide(301, 'sky')

    expect(onScore).toHaveBeenLastCalledWith(20)
    expect(audio.playCombo).toHaveBeenLastCalledWith(2)
    game.destroy()
  })

  it('starts again at one when the three-second boundary expires', () => {
    let realNow = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game, onScore } = startGame()
    const firstPair = [
      starBody(401, 180, { color: 'mint', tier: 1 }),
      starBody(402, 220, { color: 'mint', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: firstPair[0], bodyB: firstPair[1] }] })

    realNow = 4_000
    const secondPair = [
      starBody(403, 180, { color: 'sky', tier: 1 }),
      starBody(404, 220, { color: 'sky', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: secondPair[0], bodyB: secondPair[1] }] })

    expect(onScore).toHaveBeenLastCalledWith(10)
    expect(audio.playCombo).not.toHaveBeenCalled()
    game.destroy()
  })

  it('keeps the remaining combo window across pause time', () => {
    let realNow = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game, onScore } = startGame()
    const firstPair = [
      starBody(501, 180, { color: 'mint', tier: 1 }),
      starBody(502, 220, { color: 'mint', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: firstPair[0], bodyB: firstPair[1] }] })

    realNow = 2_000
    game.setPaused(true)
    realNow = 12_000
    game.setPaused(false)
    realNow = 12_999
    const secondPair = [
      starBody(503, 180, { color: 'sky', tier: 1 }),
      starBody(504, 220, { color: 'sky', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: secondPair[0], bodyB: secondPair[1] }] })

    expect(onScore).toHaveBeenLastCalledWith(20)
    game.destroy()
  })

  it('keeps an active combo through successful, cooldown, and invalid drop attempts', () => {
    let realNow = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game, onScore } = startGame()
    const collide = (id: number, color: StarKind['color']) => {
      const first = starBody(id, 180, { color, tier: 1 })
      const second = starBody(id + 1, 220, { color, tier: 1 })
      matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
    }

    collide(601, 'mint')
    realNow = 1_450
    game.dropAt(210)
    realNow = 1_600
    game.dropAt(210)
    game.setPaused(true)
    game.dropAt(210)
    game.setPaused(false)
    realNow = 3_999
    collide(603, 'sky')

    expect(onScore).toHaveBeenLastCalledWith(20)
    game.destroy()
  })

  it('caps each combo event bonus at 50 points', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const { game, onScore } = startGame()
    game.dropAt(210)

    for (let index = 0; index < 7; index += 1) {
      const first = starBody(501 + index * 2, 180, { color: 'coral', tier: 2 })
      const second = starBody(502 + index * 2, 220, { color: 'coral', tier: 2 })
      matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
    }

    expect(vi.mocked(onScore).mock.calls.slice(-2).map(([score]) => score)).toEqual([80, 80])
    game.destroy()
  })

  it('starts combo sound and contact-point text at event two and freezes it while paused', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { context, game } = startGame({ draw: true })
    const fillText = vi.mocked(context!.fillText)
    game.dropAt(210)

    const firstPair = [
      starBody(601, 180, { color: 'sky', tier: 1 }),
      starBody(602, 220, { color: 'sky', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: firstPair[0], bodyB: firstPair[1] }] })
    animationFrame?.(1_000)
    expect(audio.playCombo).not.toHaveBeenCalled()
    expect(fillText).not.toHaveBeenCalled()

    const secondPair = [
      starBody(603, 0, { color: 'grape', tier: 1 }),
      starBody(604, 20, { color: 'grape', tier: 1 }),
    ]
    matter.state.collisionHandler?.({ pairs: [{ bodyA: secondPair[0], bodyB: secondPair[1] }] })
    expect(audio.playCombo).toHaveBeenCalledOnce()
    expect(audio.playCombo).toHaveBeenCalledWith(2)

    realNow = 1_050
    animationFrame?.(1_050)
    expect(fillText).toHaveBeenCalledWith('连击 ×2', 10, expect.any(Number))
    expect(fillText).toHaveBeenCalledWith('+10', 10, expect.any(Number))
    const beforePause = fillText.mock.calls.map(call => call.slice())

    fillText.mockClear()
    game.setPaused(true)
    realNow = 11_050
    animationFrame?.(11_050)
    expect(fillText.mock.calls).toEqual(beforePause)
    game.destroy()
  })

  it('reads layout once per frame without resizing the canvas in draw', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    const canvas = document.createElement('canvas')
    const rect = vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      closePath: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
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
    } as unknown as CanvasRenderingContext2D
    vi.spyOn(canvas, 'getContext').mockReturnValue(context)
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()
    const readsAfterStart = rect.mock.calls.length

    animationFrame?.(16)

    expect(rect).toHaveBeenCalledTimes(readsAfterStart + 1)
    game.destroy()
  })

  it('draws a merged successor from a smaller scale back to one', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    vi.spyOn(canvas, 'getContext').mockReturnValue({
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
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
    } as unknown as CanvasRenderingContext2D)
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()
    const first = starBody(101, 180, { color: 'sky', tier: 1 })
    const second = starBody(102, 220, { color: 'sky', tier: 1 })
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
    drawing.drawBubbleStar.mockClear()

    animationFrame?.(1_000)
    const initial = drawing.drawBubbleStar.mock.calls.find(call => call[1] === 200 && call[2] === 220)
    drawing.drawBubbleStar.mockClear()
    animationFrame?.(1_240)
    const settled = drawing.drawBubbleStar.mock.calls.find(call => call[1] === 200 && call[2] === 220)

    expect(initial?.[6]).toBeLessThan(1)
    expect(settled?.[6]).toBe(1)
    game.destroy()
  })

  it('keeps merge feedback at the contact point when the successor is clamped', () => {
    let animationFrame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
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
    } as unknown as CanvasRenderingContext2D
    vi.spyOn(canvas, 'getContext').mockReturnValue(context)
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()
    const first = starBody(101, 0, { color: 'sky', tier: 1 })
    const second = starBody(102, 20, { color: 'sky', tier: 1 })
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    animationFrame?.(1_000)

    expect(context.arc).toHaveBeenCalledWith(10, 220, 16, 0, Math.PI * 2)
    expect(drawing.drawBubbleStar).toHaveBeenCalledWith(
      context,
      38,
      220,
      { color: 'sky', tier: 2 },
      0,
      1,
      expect.any(Number),
    )
    game.destroy()
  })

  it('freezes physics and game time while paused, then resumes without a time jump', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game } = startGame()

    animationFrame?.(1_000)
    const updatesBeforePause = matter.api.Engine.update.mock.calls.length
    realNow = 2_000
    game.setPaused(true)
    realNow = 12_000
    animationFrame?.(12_000)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(updatesBeforePause)

    const circlesBeforePausedDrop = matter.api.Bodies.circle.mock.calls.length
    game.dropAt(210)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(circlesBeforePausedDrop)

    game.setPaused(false)
    realNow = 12_016
    animationFrame?.(12_016)
    expect(matter.api.Engine.update).toHaveBeenLastCalledWith(expect.anything(), 1000 / 60)
    game.destroy()
  })

  it('freezes successor animation progress throughout a long pause', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game } = startGame({ draw: true })
    const first = starBody(101, 180, { color: 'sky', tier: 1 })
    const second = starBody(102, 220, { color: 'sky', tier: 1 })
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

    realNow = 1_050
    animationFrame?.(1_050)
    const beforePause = drawing.drawBubbleStar.mock.calls.find(
      call => call[1] === 200 && call[2] === 220,
    )?.[6]
    drawing.drawBubbleStar.mockClear()
    game.setPaused(true)

    realNow = 5_000
    animationFrame?.(5_000)
    const duringPause = drawing.drawBubbleStar.mock.calls.find(
      call => call[1] === 200 && call[2] === 220,
    )?.[6]
    expect(duringPause).toBe(beforePause)

    game.setPaused(false)
    drawing.drawBubbleStar.mockClear()
    realNow = 5_190
    animationFrame?.(5_190)
    const afterResume = drawing.drawBubbleStar.mock.calls.find(
      call => call[1] === 200 && call[2] === 220,
    )?.[6]
    expect(afterResume).toBe(1)
    game.destroy()
  })

  it('excludes paused real time from the danger threshold', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    const { game, onGameOver } = startGame()
    const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      world: { bodies: unknown[] }
    }
    const dangerBody = starBody(301, 210, { color: 'coral', tier: 1 })
    dangerBody.position.y = 100
    dangerBody.plugin.game.bornAt = 0
    engine.world.bodies.push(dangerBody)

    animationFrame?.(1_000)
    realNow = 1_100
    game.setPaused(true)
    realNow = 5_000
    animationFrame?.(5_000)
    expect(onGameOver).not.toHaveBeenCalled()

    game.setPaused(false)
    realNow = 6_399
    animationFrame?.(6_399)
    expect(onGameOver).not.toHaveBeenCalled()
    realNow = 6_401
    animationFrame?.(6_401)
    expect(onGameOver).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('ignores touch down, move, and up while paused', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { canvas, game } = startGame({ draw: true })
    const circlesBeforeGesture = matter.api.Bodies.circle.mock.calls.length
    game.setPaused(true)

    canvas.dispatchEvent(pointerEvent('pointerdown', {
      clientX: 100,
      pointerId: 7,
      pointerType: 'touch',
    }))
    canvas.dispatchEvent(pointerEvent('pointermove', {
      clientX: 300,
      pointerId: 7,
      pointerType: 'touch',
    }))
    canvas.dispatchEvent(pointerEvent('pointerup', {
      clientX: 300,
      pointerId: 7,
      pointerType: 'touch',
    }))
    drawing.drawBubbleStar.mockClear()
    realNow = 2_000
    animationFrame?.(2_000)
    const preview = drawing.drawBubbleStar.mock.calls.find(call => call[5] === 0.78)

    expect(preview?.[1]).toBe(210)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(circlesBeforeGesture)
    game.destroy()
  })

  it('cancels a touch gesture paused before its pointerup', () => {
    let animationFrame: FrameRequestCallback | undefined
    let realNow = 1_000
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrame = callback
      return 41
    }))
    vi.spyOn(performance, 'now').mockImplementation(() => realNow)
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { canvas, game } = startGame({ draw: true })
    const circlesBeforeGesture = matter.api.Bodies.circle.mock.calls.length

    canvas.dispatchEvent(pointerEvent('pointerdown', {
      clientX: 100,
      pointerId: 11,
      pointerType: 'touch',
    }))
    game.setPaused(true)
    canvas.dispatchEvent(pointerEvent('pointermove', {
      clientX: 300,
      pointerId: 11,
      pointerType: 'touch',
    }))
    drawing.drawBubbleStar.mockClear()
    realNow = 2_000
    animationFrame?.(2_000)
    const pausedPreview = drawing.drawBubbleStar.mock.calls.find(call => call[5] === 0.78)
    expect(pausedPreview?.[1]).toBe(100)

    game.setPaused(false)
    canvas.dispatchEvent(pointerEvent('pointerup', {
      clientX: 300,
      pointerId: 11,
      pointerType: 'touch',
    }))

    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(circlesBeforeGesture)
    game.destroy()
  })

  it.each([
    [0.1, 24, 70],
    [0.7, 38, 70],
    [0.95, 54, 56],
  ] as const)('clamps tier random %s to the left wall', (tierRandom, radius, expectedY) => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(tierRandom)
      .mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const { game } = startGame()

    game.dropAt(-1_000)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
      radius,
      expectedY,
      radius,
      expect.any(Object),
    )
    game.destroy()
  })

  it.each([
    [0.1, 24, 70],
    [0.7, 38, 70],
    [0.95, 54, 56],
  ] as const)('clamps tier random %s to the right wall', (tierRandom, radius, expectedY) => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(tierRandom)
      .mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const { game } = startGame()

    game.dropAt(1_000)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
      420 - radius,
      expectedY,
      radius,
      expect.any(Object),
    )
    game.destroy()
  })

  it('maps pointer coordinates through the centered render transform', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect(500))
    const game = new BubbleStarGame(canvas, {
      muted: true,
      previewEnabled: true,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()

    game.dropAt(140)

    expect(matter.api.Bodies.circle).toHaveBeenCalledWith(100, 70, 24, expect.any(Object))
    game.destroy()
  })
})
