import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WatermelonGame } from './WatermelonGame'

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

vi.mock('matter-js', () => ({ default: matter.api }))

vi.mock('./audio', () => ({
  GameAudio: class {
    setMuted() {}
    playDrop() {}
    playMerge() {}
    playGameOver() {}
    destroy() {}
  },
}))

describe('WatermelonGame', () => {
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

  it('maps pointer coordinates through the centered render transform', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 500,
      bottom: 640,
      width: 500,
      height: 640,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    const game = new WatermelonGame(canvas, {
      muted: true,
      onScore: vi.fn(),
      onNextFruit: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()

    game.dropAt(140)

    expect(matter.api.Bodies.circle).toHaveBeenCalledWith(100, 70, 16, expect.any(Object))
    game.destroy()
  })

  it('timestamps merged fruit in the animation clock domain', () => {
    vi.spyOn(performance, 'now').mockReturnValue(20_000)
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 420,
      bottom: 640,
      width: 420,
      height: 640,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    const game = new WatermelonGame(canvas, {
      muted: true,
      onScore: vi.fn(),
      onNextFruit: vi.fn(),
      onGameOver: vi.fn(),
    })
    game.start()

    const first = { id: 101, position: { x: 180, y: 220 }, plugin: { game: { kind: 'fruit', level: 0, bornAt: 10, consumed: false } } }
    const second = { id: 102, position: { x: 220, y: 220 }, plugin: { game: { kind: 'fruit', level: 0, bornAt: 10, consumed: false } } }
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }], timestamp: 120 })

    const merged = matter.api.Bodies.circle.mock.results.at(-1)?.value as {
      plugin: { game: { bornAt: number } }
    }
    expect(merged.plugin.game.bornAt).toBe(20_000)
    game.destroy()
  })
})
