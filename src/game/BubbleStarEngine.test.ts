// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'
import { MERGE_ATTRACTION_MS } from './effects'
import engineSource from './BubbleStarEngine.ts?raw'
import { magnetProgress } from './gameItems'
import * as starGeneration from './starGeneration'
import type { StarKind } from './starConfig'

const matter = vi.hoisted(() => {
  const state: {
    collisionHandler: ((event: unknown) => void) | null
    nextId: number
    updateGravities: Array<{ x: number; y: number }>
  } = { collisionHandler: null, nextId: 1, updateGravities: [] }

  const makeBody = (x: number, y: number, isStatic = false) => ({
    id: state.nextId++,
    position: { x, y },
    plugin: {},
    angle: 0,
    mass: 2,
    isStatic,
    isSleeping: false,
  })

  return {
    state,
    api: {
      Body: {
        applyForce: vi.fn(),
        scale: vi.fn(),
        setPosition: vi.fn(
          (body: { position: { x: number; y: number } }, position: { x: number; y: number }) => {
            body.position = { ...position }
          },
        ),
      },
      Bodies: {
        circle: vi.fn((x: number, y: number) => makeBody(x, y)),
        rectangle: vi.fn(
          (
            x: number,
            y: number,
            _width: number,
            _height: number,
            options?: { isStatic?: boolean },
          ) => makeBody(x, y, options?.isStatic ?? false),
        ),
      },
      Composite: {
        allBodies: vi.fn((world: { bodies: unknown[] }) => world.bodies),
      },
      Engine: {
        create: vi.fn(() => ({
          gravity: { x: 0, y: 0 },
          positionIterations: 6,
          enableSleeping: false,
          world: { bodies: [] as unknown[] },
        })),
        update: vi.fn((engine: { gravity: { x: number; y: number } }, _delta?: number) => {
          state.updateGravities.push({ ...engine.gravity })
        }),
        clear: vi.fn(),
      },
      Events: {
        on: vi.fn((_engine: unknown, name: string, handler: (event: unknown) => void) => {
          if (name === 'collisionStart') state.collisionHandler = handler
        }),
        off: vi.fn(),
      },
      Sleeping: {
        set: vi.fn((body: { isSleeping: boolean }, sleeping: boolean) => {
          body.isSleeping = sleeping
        }),
      },
      Pairs: { clear: vi.fn() },
      World: {
        add: vi.fn((world: { bodies: unknown[] }, value: unknown) => {
          world.bodies.push(...(Array.isArray(value) ? value : [value]))
        }),
        remove: vi.fn((world: { bodies: unknown[] }, value: unknown) => {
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

interface TestStarBody {
  id: number
  position: { x: number; y: number }
  plugin: {
    game: {
      kind: 'star'
      star: StarKind
      bornAt: number
      consumed: boolean
      scaleStartedAt?: number
    }
  }
  angle: number
  mass: number
  isStatic: boolean
  isSleeping: boolean
}

const starBody = (
  id: number,
  x: number,
  star: StarKind,
  { bornAt = 10, y = 220 }: { bornAt?: number; y?: number } = {},
): TestStarBody => ({
  id,
  position: { x, y },
  plugin: { game: { kind: 'star', star, bornAt, consumed: false } },
  angle: 0,
  mass: 2,
  isStatic: false,
  isSleeping: false,
})

describe('BubbleStarEngine', () => {
  beforeEach(() => {
    matter.state.collisionHandler = null
    matter.state.nextId = 1
    matter.state.updateGravities.length = 0
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const startEngine = ({
    now = 1_000,
    previewEnabled = true,
  }: {
    now?: number
    previewEnabled?: boolean
  } = {}) => {
    const events = {
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
      onSound: vi.fn(),
      onItemsChange: vi.fn(),
    }
    const engine = new BubbleStarEngine(events)
    engine.setPreviewEnabled(previewEnabled)
    engine.start(now)
    const matterEngine = matter.api.Engine.create.mock.results.at(-1)?.value as {
      gravity: { x: number; y: number }
      positionIterations: number
      enableSleeping: boolean
      world: { bodies: unknown[] }
    }
    return { engine, events, matterEngine }
  }

  const collide = (
    engine: BubbleStarEngine,
    first: TestStarBody,
    second: TestStarBody,
    now: number,
  ) => {
    engine.step(now)
    matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })
  }

  const scorePair = (engine: BubbleStarEngine, tier: StarKind['tier'], now: number) => {
    collide(
      engine,
      starBody(50_000 + now, 190, { color: 'sky', tier }),
      starBody(50_001 + now, 230, { color: 'sky', tier }),
      now,
    )
  }

  const earnItem = (engine: BubbleStarEngine, startAt = 4_000): number => {
    const tiers = [3, 3, 3, 3, 3, 3, 1, 1] as const
    tiers.forEach((tier, index) => scorePair(engine, tier, startAt + index * 4_000))
    return startAt + tiers.length * 4_000
  }

  it('awards the first two magnets at 500 and 1000 points and returns detached inventory', () => {
    const { engine, events } = startEngine()
    expect(engine.toggleMergeItem(1_000)).toBe(false)
    for (let index = 1; index <= 6; index++) scorePair(engine, 3, index * 4_000)
    scorePair(engine, 1, 28_000)
    expect(engine.getSnapshot(28_000).rewardFlights).toBeUndefined()
    expect(engine.getSnapshot(28_000).items.mergeCount).toBe(0)
    scorePair(engine, 1, 32_000)
    expect(engine.getSnapshot(32_000).items.mergeCount).toBe(1)
    expect(engine.getSnapshot(32_000).rewardFlights).toEqual([{ x: 210, y: 220, bornAt: 32_000 }])
    expect(events.onItemsChange).toHaveBeenCalledTimes(1)
    engine.getSnapshot(32_000).items.mergeCount = 999
    engine.step(33_000)
    expect(engine.getSnapshot(33_000).rewardFlights).toBeUndefined()
    expect(engine.getSnapshot(33_000).items.mergeCount).toBe(1)
    earnItem(engine, 36_000)
    expect(engine.getSnapshot(68_000).items.mergeCount).toBe(2)
    engine.destroy()
    const fresh = startEngine().engine
    expect(fresh.getSnapshot(1_000).items.mergeCount).toBe(0)
    fresh.destroy()
  })

  it('uses cumulative thresholds even after spending and carries surplus into the next ring', () => {
    expect(magnetProgress(490)).toEqual({ earned: 0, remaining: 10, fraction: 0.98 })
    expect(magnetProgress(1_750)).toEqual({ earned: 3, remaining: 1000, fraction: 0 })
    expect(magnetProgress(2_750)).toEqual({ earned: 4, remaining: 1250, fraction: 0 })
    expect(magnetProgress(10_000).earned).toBe(8)
    expect(magnetProgress(20_000).earned).toBe(12)
    const { engine, matterEngine } = startEngine()
    let now = earnItem(engine)
    const first = starBody(901, 80, { color: 'mint', tier: 1 }, { y: 500 })
    const second = starBody(902, 340, { color: 'mint', tier: 1 }, { y: 500 })
    matterEngine.world.bodies.push(first, second)
    engine.toggleMergeItem(now)
    engine.selectMergeStarAt(80, 500, now)
    engine.selectMergeStarAt(340, 500, now)
    engine.step(now + MERGE_ATTRACTION_MS)
    for (let i = 0; i < 15; i++) {
      now += 4_000
      scorePair(engine, 3, now)
    }
    expect(engine.getSnapshot(now).items.mergeCount).toBe(1)
    now += 4_000
    scorePair(engine, 3, now)
    expect(engine.getSnapshot(now).items.mergeCount).toBe(2)
    expect(magnetProgress(1790)).toEqual({ earned: 3, remaining: 960, fraction: 0.04 })
    engine.destroy()
  })

  const advance = (engine: BubbleStarEngine, from: number, duration: number) => {
    for (let elapsed = 10; elapsed < duration; elapsed += 10) engine.step(from + elapsed)
    engine.step(from + duration)
  }

  it('freezes an existing danger countdown across selection, backgrounding and cancellation', () => {
    const { engine, events, matterEngine } = startEngine()
    const now = earnItem(engine)
    engine.step(now)
    matterEngine.world.bodies.push(
      starBody(901, 200, { color: 'mint', tier: 1 }, { y: 100, bornAt: 0 }),
      starBody(902, 320, { color: 'mint', tier: 1 }, { y: 500 }),
    )
    engine.step(now)
    advance(engine, now, 1001)
    expect(engine.toggleMergeItem(now + 1001)).toBe(true)
    const updates = matter.api.Engine.update.mock.calls.length
    engine.step(now + 3000)
    expect(engine.setGravityTilt(0.5, now + 3000)).toBe(true)
    engine.setPaused(true, now + 4000)
    engine.setPaused(false, now + 8000)
    engine.step(now + 11000)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(updates)
    expect(engine.getSnapshot(now + 11000).now).toBe(now + 1001)
    engine.toggleMergeItem(now + 11000)
    advance(engine, now + 11000, 499)
    expect(events.onGameOver).not.toHaveBeenCalled()
    engine.step(now + 11501)
    expect(events.onGameOver).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it.each([1, 3] as const)(
    'restarts the full danger countdown for other bubbles after a tier %s magnet pair',
    (tier) => {
      const { engine, events, matterEngine } = startEngine()
      const now = earnItem(engine)
      engine.step(now)
      const pair = { color: 'coral', tier } as const
      matterEngine.world.bodies.push(
        starBody(901, 200, { color: 'mint', tier: 1 }, { y: 100 }),
        starBody(902, 80, pair, { y: 500 }),
        starBody(903, 340, pair, { y: 500 }),
      )
      engine.step(now)
      advance(engine, now, 1_490)
      engine.toggleMergeItem(now + 1_490)
      engine.selectMergeStarAt(80, 500, now + 2_000)
      const selected = now + 8_000
      expect(engine.selectMergeStarAt(340, 500, selected)).toBe(true)
      const resumed = selected + MERGE_ATTRACTION_MS
      advance(engine, selected, MERGE_ATTRACTION_MS)
      expect(events.onGameOver).not.toHaveBeenCalled()
      advance(engine, resumed, 1_499)
      expect(events.onGameOver).not.toHaveBeenCalled()
      engine.step(resumed + 1_501)
      expect(events.onGameOver).toHaveBeenCalledOnce()
      engine.destroy()
    },
  )

  it('preserves the combo window and starts merge effects on the resumed clock', () => {
    const { engine, matterEngine, events } = startEngine()
    const now = earnItem(engine)
    scorePair(engine, 3, now)
    const star = { color: 'coral', tier: 1 } as const
    matterEngine.world.bodies.push(
      starBody(801, 80, star, { y: 500 }),
      starBody(802, 340, star, { y: 500 }),
    )
    engine.toggleMergeItem(now + 2_900)
    engine.selectMergeStarAt(80, 500, now + 6_000)
    engine.step(now + 12_000)
    engine.selectMergeStarAt(340, 500, now + 15_000)
    const flying = engine.getSnapshot(now + 15_100)
    expect(flying.now).toBe(now + 2_900)
    expect(flying.mergeAttractions?.[0].bornAt).toBe(now + 15_000)
    expect(flying.items.mergeInFlight).toBe(true)
    expect(events.onScore).toHaveBeenLastCalledWith(80)
    engine.step(now + 15_000 + MERGE_ATTRACTION_MS)
    expect(events.onScore).toHaveBeenLastCalledWith(20)
    const resumed = engine.getSnapshot(now + 15_000 + MERGE_ATTRACTION_MS)
    expect(resumed.now).toBe(now + 2_900)
    expect(resumed.rings.at(-1)?.bornAt).toBe(resumed.now)
    expect(resumed.mergeAttractions).toBeUndefined()
    expect(resumed.items.mergeActive).toBe(false)
    engine.destroy()
  })

  it.each([false, true])(
    'upgrades the first selected bubble in place across the board (reverse=%s)',
    (reverse) => {
      const { engine, events, matterEngine } = startEngine()
      const now = earnItem(engine)
      const left = starBody(801, 80, { color: 'coral', tier: 1 }, { y: 500 })
      const right = starBody(802, 340, { color: 'coral', tier: 1 }, { y: 500 })
      left.isSleeping = right.isSleeping = true
      matterEngine.world.bodies.push(left, right)
      const [first, second] = reverse ? [right, left] : [left, right]
      expect(engine.toggleMergeItem(now)).toBe(true)
      expect(engine.selectMergeStarAt(first.position.x, 500, now)).toBe(true)
      expect(engine.getSnapshot(now).items).toMatchObject({
        mergeCount: 1,
        selectedStarId: first.id,
      })
      expect(engine.selectMergeStarAt(second.position.x, 500, now)).toBe(true)
      engine.step(now + MERGE_ATTRACTION_MS)
      expect(matterEngine.world.bodies).toContain(first)
      expect(matterEngine.world.bodies).not.toContain(second)
      expect(first.plugin.game.star).toEqual({ color: 'coral', tier: 2 })
      expect(first.position).toEqual({ x: reverse ? 340 : 80, y: 500 })
      expect(first.isSleeping).toBe(false)
      expect(matter.api.Body.scale).toHaveBeenCalledWith(first, 38 / 24, 38 / 24)
      expect(events.onScore).toHaveBeenLastCalledWith(10)
      expect(engine.getSnapshot(now).items).toEqual({
        mergeCount: 0,
        mergeActive: false,
        selectedStarId: null,
      })
      expect(engine.selectMergeStarAt(first.position.x, 500, now)).toBe(false)
      engine.destroy()
    },
  )

  it.each([2, 3] as const)('applies the existing merge/clear rule to tier %s', (tier) => {
    const { engine, events, matterEngine } = startEngine()
    const now = earnItem(engine)
    const first = starBody(801, 80, { color: 'mint', tier }, { y: 500 })
    const second = starBody(802, 340, { color: 'mint', tier }, { y: 500 })
    matterEngine.world.bodies.push(first, second)
    engine.toggleMergeItem(now)
    engine.selectMergeStarAt(80, 500, now)
    engine.selectMergeStarAt(340, 500, now)
    engine.step(now + MERGE_ATTRACTION_MS)
    expect(matterEngine.world.bodies).not.toContain(second)
    if (tier === 3) {
      expect(matterEngine.world.bodies).not.toContain(first)
      expect(events.onSound).toHaveBeenLastCalledWith({ kind: 'clear' })
    } else {
      expect(first.plugin.game.star.tier).toBe(3)
      expect(matterEngine.world.bodies).toContain(first)
    }
    expect(events.onScore).toHaveBeenLastCalledWith(tier === 3 ? 80 : 30)
    expect(engine.getSnapshot(now).items.mergeCount).toBe(0)
    engine.destroy()
  })

  it('rejects air, falling bubbles, and mismatches without spending; supports deselect and cancel', () => {
    const { engine, matterEngine } = startEngine()
    const now = earnItem(engine)
    engine.dropAt(100, now)
    const falling = engine.getSnapshot(now).stars.at(-1)!
    const first = starBody(801, 80, { color: 'coral', tier: 1 }, { y: 500 })
    const wrongColor = starBody(802, 340, { color: 'gold', tier: 1 }, { y: 500 })
    const wrongTier = starBody(803, 200, { color: 'coral', tier: 2 }, { y: 500 })
    const partner = starBody(804, 80, first.plugin.game.star, { y: 600 })
    matterEngine.world.bodies.push(first, wrongColor, wrongTier, partner)
    engine.toggleMergeItem(now)
    expect(engine.selectMergeStarAt(340, 500, now)).toBe(false)
    expect(engine.getSnapshot(now).stars.find((s) => s.id === wrongColor.id)?.canMerge).toBe(false)
    expect(falling.landed).toBe(false)
    expect(engine.selectMergeStarAt(falling.x, falling.y, now)).toBe(false)
    expect(engine.selectMergeStarAt(20, 300, now)).toBe(false)
    engine.selectMergeStarAt(80, 500, now)
    expect(engine.selectMergeStarAt(340, 500, now)).toBe(false)
    expect(engine.selectMergeStarAt(200, 500, now)).toBe(false)
    expect(engine.getSnapshot(now).items.selectedStarId).toBe(first.id)
    expect(engine.dropAt(100, now + 1_000)).toBe(false)
    expect(engine.swapCurrentAndNext()).toBe(false)
    engine.selectMergeStarAt(80, 500, now)
    expect(engine.getSnapshot(now).items.selectedStarId).toBeNull()
    engine.toggleMergeItem(now)
    expect(engine.getSnapshot(now).items).toEqual({
      mergeCount: 1,
      mergeActive: false,
      selectedStarId: null,
    })
    engine.destroy()
  })

  it('keeps a magnet selection stable while physics is frozen', () => {
    const { engine, matterEngine } = startEngine()
    const now = earnItem(engine)
    const first = starBody(801, 80, { color: 'coral', tier: 1 }, { y: 500 })
    const second = starBody(802, 100, { color: 'coral', tier: 1 }, { y: 500 })
    matterEngine.world.bodies.push(first, second)
    engine.toggleMergeItem(now)
    engine.selectMergeStarAt(60, 500, now)
    expect(engine.getSnapshot(now).items.selectedStarId).toBe(first.id)
    collide(engine, first, second, now)
    expect(engine.getSnapshot(now).items).toEqual({
      mergeCount: 1,
      mergeActive: true,
      selectedStarId: first.id,
    })
    engine.destroy()
  })

  it('blocks paused and destroyed item input and counts item-generated points toward rewards', () => {
    const { engine, matterEngine } = startEngine()
    let now = earnItem(engine)
    for (let index = 0; index < 6; index++) {
      scorePair(engine, 3, now)
      now += 4_000
    }
    scorePair(engine, 1, now)
    now += 4_000
    const first = starBody(801, 80, { color: 'coral', tier: 1 }, { y: 500 })
    const second = starBody(802, 340, { color: 'coral', tier: 1 }, { y: 500 })
    matterEngine.world.bodies.push(first, second)
    engine.toggleMergeItem(now)
    engine.selectMergeStarAt(80, 500, now)
    engine.setPaused(true, now)
    expect(engine.toggleMergeItem(now)).toBe(false)
    expect(engine.selectMergeStarAt(340, 500, now)).toBe(false)
    expect(engine.getSnapshot(now).items.mergeCount).toBe(1)
    engine.setPaused(false, now)
    expect(engine.selectMergeStarAt(340, 500, now)).toBe(true)
    now += MERGE_ATTRACTION_MS
    engine.step(now)
    expect(engine.getSnapshot(now).rewardFlights).toEqual([{ x: 80, y: 500, bornAt: now }])
    // 990 + 10 points awards another item as the previous one is spent.
    expect(engine.getSnapshot(now).items).toEqual({
      mergeCount: 1,
      mergeActive: false,
      selectedStarId: null,
    })
    engine.destroy()
    expect(engine.toggleMergeItem(now)).toBe(false)
    expect(engine.selectMergeStarAt(80, 500, now)).toBe(false)
  })

  it('starts, drops, steps, and reports a render snapshot without DOM globals', () => {
    const onNextStar = vi.fn()
    const onSound = vi.fn()
    const engine = new BubbleStarEngine({
      onScore: vi.fn(),
      onNextStar,
      onGameOver: vi.fn(),
      onSound,
    })
    engine.start(1000)
    expect(engine.dropAt(210, 1000)).toBe(true)
    engine.step(1016)
    const snapshot = engine.getSnapshot(1016)
    expect(snapshot.stars).toHaveLength(1)
    expect(snapshot.previewX).toBe(210)
    expect(onNextStar).toHaveBeenCalledWith(expect.any(Object), 'initial')
    expect(onSound).toHaveBeenCalledWith({ kind: 'drop' })
    engine.destroy()
  })

  it('enables sleeping and creates dropped stars awake', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })

    expect(matterEngine.enableSleeping).toBe(true)
    expect(engine.dropAt(210, 1_000)).toBe(true)
    const star = matterEngine.world.bodies.find(
      (body) => (body as TestStarBody).plugin.game?.kind === 'star',
    ) as TestStarBody
    expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
  })

  it('wakes active stars once per accepted left/upright/right state change', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    expect(engine.dropAt(210, 1_000)).toBe(true)
    const star = matterEngine.world.bodies.find(
      (body) => (body as TestStarBody).plugin.game?.kind === 'star',
    ) as TestStarBody
    matter.api.Sleeping.set.mockClear()

    engine.setGravityTilt((15 * Math.PI) / 180, 1_001)
    expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
    matter.api.Sleeping.set.mockClear()
    engine.setGravityTilt((15 * Math.PI) / 180, 1_002)
    expect(matter.api.Sleeping.set).not.toHaveBeenCalled()
    engine.resetGravityTilt()
    expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
  })

  it('does not wake walls or consumed stars during a gravity state change', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    const consumed = starBody(900, 200, { color: 'coral', tier: 1 })
    consumed.plugin.game.consumed = true
    matterEngine.world.bodies.push(consumed)
    matter.api.Sleeping.set.mockClear()

    engine.setGravityTilt((-15 * Math.PI) / 180, 1)

    expect(matter.api.Sleeping.set).not.toHaveBeenCalledWith(consumed, false)
    expect(
      matter.api.Sleeping.set.mock.calls.every(([body]) => !(body as TestStarBody).isStatic),
    ).toBe(true)
  })

  it('smooths a tilt target into the Matter world gravity before updating', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    expect(engine.setGravityTilt(Math.PI / 6, 0)).toBe(true)
    engine.step(120)
    expect(matterEngine.gravity.x).toBeGreaterThan(0)
    expect(matterEngine.gravity.y).toBeLessThan(1.05)
    expect(Math.hypot(matterEngine.gravity.x, matterEngine.gravity.y)).toBeCloseTo(1.05)
    expect(matter.state.updateGravities.at(-1)).toEqual(matterEngine.gravity)
    expect(matter.api.Engine.update).toHaveBeenCalled()
  })

  it('runs fixed 60 Hz physics steps and carries fractional host-frame time', () => {
    const { engine } = startEngine({ now: 0 })

    engine.step(10)
    expect(matter.api.Engine.update).not.toHaveBeenCalled()

    engine.step(20)
    expect(matter.api.Engine.update).toHaveBeenCalledOnce()
    expect(matter.api.Engine.update).toHaveBeenLastCalledWith(expect.anything(), 1000 / 60)

    engine.step(1_000)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(3)

    engine.step(1_014)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(4)
  })

  it('limits a slow host frame to two fixed physics substeps', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })

    engine.step(1_000)

    expect(matterEngine.positionIterations).toBe(8)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(2)
    expect(matter.api.Engine.update.mock.calls.map(([, delta]) => delta)).toEqual([
      1000 / 60,
      1000 / 60,
    ])
  })

  it('rejects tilt updates outside the active lifecycle', () => {
    const events = {
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
      onSound: vi.fn(),
    }
    const engine = new BubbleStarEngine(events)
    expect(engine.setGravityTilt(Math.PI / 6, 0)).toBe(false)
    engine.start(0)
    engine.setPaused(true, 1)
    expect(engine.setGravityTilt(Math.PI / 6, 2)).toBe(false)
    engine.setPaused(false, 3)
    engine.destroy()
    expect(engine.setGravityTilt(Math.PI / 6, 4)).toBe(false)
  })

  it('resets horizontal gravity immediately on pause and explicit reset', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    engine.setGravityTilt(Math.PI / 6, 0)
    engine.step(120)
    expect(matterEngine.gravity.x).toBeGreaterThan(0)
    engine.setPaused(true, 121)
    expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
    engine.setPaused(false, 122)
    engine.setGravityTilt(-Math.PI / 6, 122)
    engine.step(242)
    engine.resetGravityTilt()
    expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
  })

  it('stays upright after resume until a new tilt target arrives', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    engine.setGravityTilt(Math.PI / 6, 0)
    engine.step(120)
    expect(matterEngine.gravity.x).toBeGreaterThan(0)

    engine.setPaused(true, 121)
    engine.setPaused(false, 122)
    engine.step(242)

    expect(matterEngine.gravity).toEqual({ x: 0, y: 1.05 })
  })

  it('resets horizontal gravity immediately on destroy', () => {
    const { engine, matterEngine } = startEngine({ now: 0 })
    engine.setGravityTilt(Math.PI / 6, 0)
    engine.step(120)
    expect(matterEngine.gravity.x).toBeGreaterThan(0)

    engine.destroy()

    expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
  })

  it('does not depend on browser or WeChat globals', () => {
    expect(engineSource).not.toMatch(
      /\b(window|document|navigator|wx|HTMLCanvasElement|PointerEvent)\b/,
    )
  })

  it('labels initial, swapped, and generated next-star updates', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { engine, events } = startEngine()

    expect(events.onNextStar).toHaveBeenNthCalledWith(1, { color: 'coral', tier: 1 }, 'initial')
    expect(engine.swapCurrentAndNext()).toBe(true)
    expect(events.onNextStar).toHaveBeenNthCalledWith(2, { color: 'coral', tier: 1 }, 'swapped')
    expect(engine.dropAt(210, 1_000)).toBe(true)
    expect(events.onNextStar).toHaveBeenNthCalledWith(3, { color: 'coral', tier: 1 }, 'generated')
    engine.destroy()
  })

  it('generates from only active board stars and not from the initial queue', () => {
    const generation = vi.spyOn(starGeneration, 'generateNextStar')
    const { engine, matterEngine } = startEngine()
    expect(generation).not.toHaveBeenCalled()

    const active = starBody(101, 200, { color: 'sky', tier: 2 })
    const consumed = starBody(102, 240, { color: 'coral', tier: 1 })
    consumed.plugin.game.consumed = true
    matterEngine.world.bodies.push(active, consumed)

    expect(engine.dropAt(210, 1_000)).toBe(true)
    expect(generation).toHaveBeenCalledWith([{ color: 'sky', tier: 2 }, expect.any(Object)], {
      consecutiveMisses: 0,
    })
    engine.destroy()
  })

  it('returns false without advancing generation for unavailable drop attempts', () => {
    const generation = vi.spyOn(starGeneration, 'generateNextStar')
    const events = {
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
      onSound: vi.fn(),
    }
    const notStarted = new BubbleStarEngine(events)
    expect(notStarted.dropAt(210, 1_000)).toBe(false)
    notStarted.destroy()

    const { engine } = startEngine()
    expect(engine.dropAt(210, 1_000)).toBe(true)
    expect(engine.dropAt(210, 1_449)).toBe(false)
    engine.setPaused(true, 1_500)
    expect(engine.dropAt(210, 2_000)).toBe(false)
    expect(generation).toHaveBeenCalledOnce()
    engine.destroy()
    expect(engine.dropAt(210, 3_000)).toBe(false)
  })

  it('allows swaps only when preview and active play permit it', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.65)
      .mockReturnValueOnce(0.7)
    const { engine, events } = startEngine({ previewEnabled: false })

    expect(engine.swapCurrentAndNext()).toBe(false)
    engine.setPreviewEnabled(true)
    expect(engine.swapCurrentAndNext()).toBe(true)
    expect(events.onNextStar).toHaveBeenLastCalledWith({ color: 'coral', tier: 1 }, 'swapped')
    expect(engine.dropAt(-1_000, 1_000)).toBe(true)
    expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(38, 70, 38, expect.any(Object))
    engine.setPaused(true, 1_100)
    expect(engine.swapCurrentAndNext()).toBe(false)
    engine.destroy()
    expect(engine.swapCurrentAndNext()).toBe(false)
  })

  it.each([
    [0.1, 24, 70],
    [0.7, 38, 70],
    [0.95, 54, 56],
  ] as const)(
    'clamps a tier selected at %s and reports its waiting-star y',
    (tierRandom, radius, y) => {
      vi.spyOn(Math, 'random')
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(tierRandom)
        .mockReturnValue(0)
      const { engine } = startEngine()

      expect(engine.dropAt(-1_000, 1_000)).toBe(true)
      expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
        radius,
        y,
        radius,
        expect.any(Object),
      )
      const snapshot = engine.getSnapshot(1_000)
      expect(snapshot.previewX).toBe(radius)
      engine.destroy()
    },
  )

  it('merges matching stars and emits score, effect, and tiered sound data', () => {
    const { engine, events } = startEngine({ now: 20_000 })
    const first = starBody(101, 180, { color: 'sky', tier: 2 })
    const second = starBody(102, 220, { color: 'sky', tier: 2 })

    collide(engine, first, second, 20_000)

    expect(events.onScore).toHaveBeenCalledWith(30)
    expect(events.onSound).toHaveBeenCalledWith({ kind: 'merge', tier: 3 })
    const snapshot = engine.getSnapshot(20_000)
    expect(snapshot.stars).toContainEqual({
      id: expect.any(Number),
      x: 200,
      y: 220,
      angle: 0,
      sleeping: false,
      landed: true,
      canMerge: false,
      star: { color: 'sky', tier: 3 },
      scaleStartedAt: 20_000,
    })
    expect(snapshot.rings).toContainEqual(
      expect.objectContaining({
        kind: 'merge-ring',
        x: 200,
        y: 220,
      }),
    )
    engine.destroy()
  })

  it('creates merged stars awake', () => {
    const { engine, matterEngine } = startEngine({ now: 20_000 })
    const first = starBody(101, 180, { color: 'sky', tier: 2 })
    const second = starBody(102, 220, { color: 'sky', tier: 2 })
    matter.api.Sleeping.set.mockClear()

    collide(engine, first, second, 20_000)

    const merged = matterEngine.world.bodies.find(
      (body) => (body as TestStarBody).plugin.game?.star.tier === 3,
    ) as TestStarBody
    expect(matter.api.Sleeping.set).toHaveBeenCalledWith(merged, false)
    expect(merged.isSleeping).toBe(false)
  })

  it('clears matching tier-three stars and ignores mismatched colors', () => {
    const { engine, events } = startEngine()
    const clearA = starBody(101, 180, { color: 'coral', tier: 3 })
    const clearB = starBody(102, 220, { color: 'coral', tier: 3 })
    collide(engine, clearA, clearB, 1_000)

    expect(events.onScore).toHaveBeenCalledWith(80)
    expect(events.onSound).toHaveBeenCalledWith({ kind: 'clear' })
    expect(engine.getSnapshot(1_000).rings).toContainEqual(
      expect.objectContaining({
        kind: 'clear-ring',
        x: 200,
        y: 220,
      }),
    )

    const mismatchA = starBody(103, 180, { color: 'coral', tier: 2 })
    const mismatchB = starBody(104, 220, { color: 'sky', tier: 2 })
    collide(engine, mismatchA, mismatchB, 1_100)
    expect(events.onScore).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('wakes each remaining star once after a collision batch with multiple clears', () => {
    const { engine, matterEngine } = startEngine()
    const firstA = starBody(101, 150, { color: 'coral', tier: 3 })
    const firstB = starBody(102, 190, { color: 'coral', tier: 3 })
    const secondA = starBody(103, 230, { color: 'gold', tier: 3 })
    const secondB = starBody(104, 270, { color: 'gold', tier: 3 })
    const survivor = starBody(105, 210, { color: 'sky', tier: 1 }, { y: 180 })
    survivor.isSleeping = true
    matterEngine.world.bodies.push(firstA, firstB, secondA, secondB, survivor)
    engine.step(1_000)
    matter.api.Sleeping.set.mockClear()

    matter.state.collisionHandler?.({
      pairs: [
        { bodyA: firstA, bodyB: firstB },
        { bodyA: secondA, bodyB: secondB },
      ],
    })

    expect(
      matter.api.Sleeping.set.mock.calls.filter(
        ([body, sleeping]) => body === survivor && sleeping === false,
      ),
    ).toHaveLength(1)
    engine.destroy()
  })

  it('does not wake sleeping stars after a collision batch without a merge or clear', () => {
    const { engine, matterEngine } = startEngine()
    const mismatchA = starBody(101, 180, { color: 'mint', tier: 2 })
    const mismatchB = starBody(102, 220, { color: 'sky', tier: 2 })
    const survivor = starBody(103, 210, { color: 'coral', tier: 1 }, { y: 180 })
    survivor.isSleeping = true
    matterEngine.world.bodies.push(mismatchA, mismatchB, survivor)
    engine.step(1_000)
    matter.api.Sleeping.set.mockClear()

    matter.state.collisionHandler?.({
      pairs: [{ bodyA: mismatchA, bodyB: mismatchB }],
    })

    expect(survivor.isSleeping).toBe(true)
    expect(matter.api.Sleeping.set).not.toHaveBeenCalledWith(survivor, false)
    engine.destroy()
  })

  it('resets collision batches but keeps already consumed bodies ineligible', () => {
    const { engine, events } = startEngine()
    const first = starBody(101, 180, { color: 'gold', tier: 1 })
    const second = starBody(102, 220, { color: 'gold', tier: 1 })
    collide(engine, first, second, 1_000)
    collide(engine, first, second, 1_100)
    expect(events.onScore).toHaveBeenCalledOnce()

    const nextA = starBody(101, 180, { color: 'mint', tier: 1 })
    const nextB = starBody(103, 220, { color: 'mint', tier: 1 })
    collide(engine, nextA, nextB, 1_200)
    expect(events.onScore).toHaveBeenCalledTimes(2)
    engine.destroy()
  })

  it('continues combos inside three game-time seconds and resets at the boundary', () => {
    const { engine, events } = startEngine()
    collide(
      engine,
      starBody(201, 180, { color: 'mint', tier: 1 }),
      starBody(202, 220, { color: 'mint', tier: 1 }),
      1_000,
    )
    collide(
      engine,
      starBody(203, 180, { color: 'sky', tier: 1 }),
      starBody(204, 220, { color: 'sky', tier: 1 }),
      3_999,
    )
    expect(events.onScore).toHaveBeenLastCalledWith(20)
    expect(events.onSound).toHaveBeenLastCalledWith({ kind: 'combo', count: 2 })

    collide(
      engine,
      starBody(205, 180, { color: 'gold', tier: 1 }),
      starBody(206, 220, { color: 'gold', tier: 1 }),
      6_999,
    )
    expect(events.onScore).toHaveBeenLastCalledWith(10)
    engine.destroy()
  })

  it('preserves combo time and feedback age across a pause', () => {
    const { engine, events } = startEngine()
    collide(
      engine,
      starBody(301, 180, { color: 'mint', tier: 1 }),
      starBody(302, 220, { color: 'mint', tier: 1 }),
      1_000,
    )
    engine.setPaused(true, 2_000)
    engine.step(12_000)
    engine.setPaused(false, 12_000)
    collide(
      engine,
      starBody(303, 0, { color: 'sky', tier: 1 }),
      starBody(304, 20, { color: 'sky', tier: 1 }),
      12_999,
    )

    expect(events.onScore).toHaveBeenLastCalledWith(20)
    const feedback = engine.getSnapshot(12_999).comboFeedback
    expect(feedback).toContainEqual(
      expect.objectContaining({
        x: 10,
        count: 2,
        bonus: 10,
        bornAt: 2_999,
      }),
    )
    engine.destroy()
  })

  it('caps combo bonuses and prunes expired effects during step', () => {
    const { engine, events } = startEngine()
    for (let index = 0; index < 7; index += 1) {
      collide(
        engine,
        starBody(401 + index * 2, 180, { color: 'coral', tier: 2 }),
        starBody(402 + index * 2, 220, { color: 'coral', tier: 2 }),
        1_000,
      )
    }
    expect(events.onScore.mock.calls.slice(-2).map(([score]) => score)).toEqual([80, 80])
    expect(engine.getSnapshot(1_000).particles.length).toBeGreaterThan(0)
    expect(engine.getSnapshot(1_000).comboFeedback.length).toBeGreaterThan(0)

    engine.step(1_701)
    const snapshot = engine.getSnapshot(1_701)
    expect(snapshot.particles).toEqual([])
    expect(snapshot.rings).toEqual([])
    expect(snapshot.comboFeedback).toEqual([])
    engine.destroy()
  })

  it('returns detached snapshot collections and nested values', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { engine } = startEngine()
    expect(engine.dropAt(210, 1_000)).toBe(true)
    const first = engine.getSnapshot(1_000)
    ;(first.stars as unknown as Array<{ x: number; star: StarKind }>)[0].x = -1
    ;(first.stars as unknown as Array<{ x: number; star: StarKind }>)[0].star.tier = 3
    ;(first.stars as unknown[]).length = 0

    const second = engine.getSnapshot(1_000)
    expect(second.stars).toHaveLength(1)
    expect(second.stars[0]).toEqual(
      expect.objectContaining({
        x: 210,
        star: { color: 'coral', tier: 1 },
      }),
    )
    engine.destroy()
  })

  it('freezes physics and game time while paused, then resumes without a time jump', () => {
    const { engine } = startEngine()
    engine.step(1_000)
    const updatesBeforePause = matter.api.Engine.update.mock.calls.length
    engine.setPaused(true, 2_000)
    engine.step(12_000)
    expect(matter.api.Engine.update).toHaveBeenCalledTimes(updatesBeforePause)
    expect(engine.dropAt(210, 12_000)).toBe(false)

    engine.setPaused(false, 12_000)
    engine.step(12_017)
    expect(matter.api.Engine.update).toHaveBeenLastCalledWith(expect.anything(), 1000 / 60)
    expect(engine.getSnapshot(12_017).now).toBe(2_017)
    engine.destroy()
  })

  it('excludes paused real time from the danger threshold', () => {
    const { engine, events, matterEngine } = startEngine()
    const danger = starBody(501, 210, { color: 'coral', tier: 1 }, { bornAt: 0, y: 100 })
    matterEngine.world.bodies.push(danger)

    engine.step(1_000)
    advance(engine, 1_000, 101)
    engine.setPaused(true, 1_101)
    engine.step(5_000)
    expect(events.onGameOver).not.toHaveBeenCalled()
    engine.setPaused(false, 5_000)
    advance(engine, 5_000, 1_399)
    expect(events.onGameOver).not.toHaveBeenCalled()
    engine.step(6_401)
    expect(events.onGameOver).toHaveBeenCalledOnce()
    expect(events.onSound).toHaveBeenCalledWith({ kind: 'game-over' })
    expect(engine.getSnapshot(6_401)).toEqual(
      expect.objectContaining({
        hasDanger: true,
        gameOver: true,
      }),
    )
    expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
    expect(engine.dropAt(210, 7_000)).toBe(false)
    expect(engine.swapCurrentAndNext()).toBe(false)
    expect(engine.setGravityTilt(Math.PI / 6, 7_000)).toBe(false)
    engine.destroy()
  })

  it('resets existing horizontal gravity immediately on game over', () => {
    const { engine, events, matterEngine } = startEngine({ now: 1_000 })
    const danger = starBody(601, 210, { color: 'coral', tier: 1 }, { bornAt: 0, y: 100 })
    matterEngine.world.bodies.push(danger)

    engine.setGravityTilt(Math.PI / 6, 1_000)
    engine.step(1_120)
    expect(matterEngine.gravity.x).toBeGreaterThan(0)
    expect(events.onGameOver).not.toHaveBeenCalled()

    advance(engine, 1_120, 1_499)
    engine.setGravityTilt(Math.PI / 6, 2_621)
    engine.step(2_621)

    expect(events.onGameOver).toHaveBeenCalledOnce()
    expect(matterEngine.gravity).toEqual({ x: 0, y: 1.05 })
  })
})
