import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BubbleStarGame } from './BubbleStarGame'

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
  })

  return {
    state,
    api: {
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
  playMerge: vi.fn(),
}))

vi.mock('matter-js', () => ({ default: matter.api }))

vi.mock('./audio', () => ({
  GameAudio: class {
    setMuted() {}
    playDrop() {}
    playMerge = audio.playMerge
    playClear = audio.playClear
    playGameOver() {}
    destroy() {}
  },
}))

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
})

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

  const startGame = (onScore = vi.fn()) => {
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
    const game = new BubbleStarGame(canvas, {
      muted: true,
      onScore,
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()
    return { game, onScore }
  }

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

  it('maps pointer coordinates through the centered render transform', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect(500))
    const game = new BubbleStarGame(canvas, {
      muted: true,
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
