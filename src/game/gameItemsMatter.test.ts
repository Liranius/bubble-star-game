// @vitest-environment node

import Matter from 'matter-js'
import { describe, expect, it, vi } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'
import { MERGE_ATTRACTION_MS } from './effects'
import type { GameItemsState } from './gameItems'
import type { StarKind } from './starConfig'

type ItemTestBoard = {
  engine: Matter.Engine
  items: GameItemsState
  spawnStar(star: StarKind, x: number, y: number, bornAt: number): Matter.Body
}

describe('merge items with Matter physics', () => {
  const mint = { color: 'mint', tier: 1 } as const
  const red = { color: 'coral', tier: 1 } as const
  const large = { color: 'mint', tier: 3 } as const

  function createBoard(magnets = 1, score = 500) {
    const events = { onGameOver: vi.fn(), onNextStar: vi.fn(), onScore: vi.fn(), onSound: vi.fn() }
    const game = new BubbleStarEngine(events, { current: mint, next: red, magnets, score })
    game.start(1_000)
    return { game, board: game as unknown as ItemTestBoard, events }
  }

  it.each([true, false])(
    'protects only the stack above an ordinary clear (supported=%s)',
    (supported) => {
      const { game, board, events } = createBoard()
      const x = supported ? 280 : 65
      Matter.Body.setStatic(board.spawnStar(large, 280, 182, 0), true)
      if (!supported) Matter.Body.setStatic(board.spawnStar(red, x, 152, 0), true)
      const top = board.spawnStar({ color: 'gold', tier: 1 }, x, 104, 0)
      for (let t = 1_000; t <= 2_490; t += 10) game.step(t)
      board.spawnStar(large, 174, 182, 2_490)
      game.step(2_507)
      expect(events.onScore).toHaveBeenCalledWith(80)
      expect(game.getSnapshot(2_507).gameOver).toBe(!supported)
      if (supported) {
        for (let t = 2_524; t <= 3_500; t += 17) game.step(t)
        expect(top.position.y).toBeGreaterThan(136)
        expect(events.onGameOver).not.toHaveBeenCalled()
      }
      game.destroy()
    },
  )

  it('counts simulated time for both new bubble grace and loss on a stalled frame', () => {
    const { game, board, events } = createBoard()
    Matter.Body.setStatic(board.spawnStar(red, 220, 104, 1_000), true)
    game.step(4_000)
    expect(game.getSnapshot(4_000).hasDanger).toBe(false)
    for (let t = 4_010; t <= 4_800; t += 10) game.step(t)
    expect(game.getSnapshot(4_800).hasDanger).toBe(true)
    game.step(8_000)
    expect(events.onGameOver).not.toHaveBeenCalled()
    for (let t = 8_010; t <= 9_500; t += 10) game.step(t)
    expect(events.onGameOver).toHaveBeenCalledOnce()
    game.destroy()
  })

  it('keeps the board moving when the only matching bubble is still falling', () => {
    const { game, board } = createBoard()
    board.spawnStar(mint, 80, 616, 0)
    game.dropAt(320, 1_000)
    expect(game.toggleMergeItem(1_010)).toBe(false)
    expect(game.getSnapshot(1_010)).toMatchObject({
      noMatchNotice: true,
      items: { mergeCount: 1, mergeActive: false },
    })
    for (let t = 1_020; t <= 3_500; t += 20) game.step(t)
    expect(game.getSnapshot(3_500).noMatchNotice).toBeFalsy()
    expect(game.toggleMergeItem(3_500)).toBe(true)
    game.destroy()
  })

  it.each(['cancel', 'merge', 'turn'] as const)(
    'resumes the latest tilt after magnet %s',
    (action) => {
      const { game, board } = createBoard()
      board.spawnStar(mint, 80, 616, 0)
      board.spawnStar(mint, 320, 616, 0)
      game.setGravityTilt(0.25, 1_000)
      game.step(1_120)
      expect(board.engine.gravity.x).toBeGreaterThan(0)
      expect(game.toggleMergeItem(1_120)).toBe(true)
      if (action === 'turn') game.setGravityTilt(-0.25, 1_200)
      game.step(2_000)
      if (action === 'merge') {
        game.selectMergeStarAt(80, 616, 2_000)
        expect(game.selectMergeStarAt(320, 616, 2_000)).toBe(true)
        game.step(2_000 + MERGE_ATTRACTION_MS)
      } else game.toggleMergeItem(2_000)
      game.step(action === 'merge' ? 2_017 + MERGE_ATTRACTION_MS : 2_017)
      expect(Math.sign(board.engine.gravity.x)).toBe(action === 'turn' ? -1 : 1)
      game.destroy()
    },
  )

  it('blocks new actions until impact, then allows the next selection', () => {
    const { game, board } = createBoard(2)
    board.spawnStar(large, 70, 586, 0)
    board.spawnStar(large, 350, 586, 0)
    board.spawnStar(red, 145, 616, 0)
    board.spawnStar(red, 225, 616, 0)
    game.toggleMergeItem(1_000)
    game.selectMergeStarAt(70, 586, 1_000)
    game.selectMergeStarAt(350, 586, 1_000)
    expect(game.getSnapshot(1_200).mergeAttractions).toHaveLength(1)
    expect(game.toggleMergeItem(1_200)).toBe(false)
    expect(game.selectMergeStarAt(145, 616, 1_200)).toBe(false)
    expect(game.swapCurrentAndNext()).toBe(false)
    expect(game.dropAt(100, 1_200)).toBe(false)
    game.movePreview(100)
    expect(game.getSnapshot(1_200).previewX).toBe(210)
    game.step(1_300)
    expect(game.getSnapshot(1_300).mergeAttractions).toBeUndefined()
    expect(game.getSnapshot(1_300).stars).toHaveLength(2)
    expect(game.toggleMergeItem(1_300)).toBe(true)
    game.destroy()
  })

  it('awards exactly once at impact, and lets the reward fly during the next selection', () => {
    const { game, board, events } = createBoard(1, 990)
    board.spawnStar(mint, 70, 616, 0)
    board.spawnStar(mint, 350, 616, 0)
    board.spawnStar(red, 145, 616, 0)
    board.spawnStar(red, 225, 616, 0)
    game.toggleMergeItem(1_000)
    game.selectMergeStarAt(70, 616, 1_010)
    game.selectMergeStarAt(350, 616, 1_020)
    game.step(1_120)
    game.setPaused(true, 1_120)
    game.step(9_120)
    expect(game.getSnapshot(9_120).animationNow).toBe(1_120)
    game.setPaused(false, 9_120)
    game.step(9_319)
    expect(events.onScore).not.toHaveBeenCalled()
    expect(events.onSound).not.toHaveBeenCalled()
    expect(game.getSnapshot(9_319).rewardFlights).toBeUndefined()
    game.step(9_320)
    const hit = game.getSnapshot(9_320)
    expect(hit.items.mergeCount).toBe(1)
    expect(hit.rewardFlights).toMatchObject([{ bornAt: hit.animationNow }])
    expect(hit.rings).toHaveLength(1)
    expect(game.toggleMergeItem(9_340)).toBe(true)
    game.step(10_300)
    expect(game.getSnapshot(10_300).rewardFlights).toBeUndefined()
    expect(game.getSnapshot(10_300).items.mergeActive).toBe(true)
    expect(events.onScore).toHaveBeenCalledExactlyOnceWith(10)
    expect(events.onSound).toHaveBeenCalledExactlyOnceWith({ kind: 'merge', tier: 2 })
    game.destroy()
  })

  it('lets a bubble fall below the line when a magnet removes its support just before timeout', () => {
    const onGameOver = vi.fn()
    const game = new BubbleStarEngine({
      onGameOver,
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onSound: vi.fn(),
    })
    game.start(1_000)
    const board = game as unknown as ItemTestBoard
    const pair = { color: 'mint', tier: 1 } as const
    board.spawnStar(pair, 80, 616, 0)
    const support = board.spawnStar(pair, 320, 152, 0)
    Matter.Body.setStatic(support, true)
    board.spawnStar({ color: 'coral', tier: 1 }, 320, 104, 0)
    board.items.mergeCount = 1
    for (let t = 1_000; t <= 2_490; t += 10) game.step(t)
    expect(game.getSnapshot(2_490).hasDanger).toBe(true)
    game.toggleMergeItem(2_490)
    game.selectMergeStarAt(80, 616, 3_000)
    expect(game.selectMergeStarAt(320, 152, 8_000)).toBe(true)
    game.step(8_299)
    expect(game.getSnapshot(8_299).stars.find((s) => s.id === support.id)).toBeUndefined()
    expect(Matter.Composite.allBodies(board.engine.world)).toContain(support)
    game.step(8_300)
    for (let t = 8_550; t <= 10_300; t += 250) game.step(t)
    expect(onGameOver).not.toHaveBeenCalled()
    expect(game.getSnapshot(10_300).hasDanger).toBe(false)
    game.destroy()
  })

  it.each([1, 3] as const)(
    'animates a tier %s pair across a third bubble without a travelling body',
    (tier) => {
      const onScore = vi.fn()
      const game = new BubbleStarEngine({
        onScore,
        onNextStar: vi.fn(),
        onGameOver: vi.fn(),
        onSound: vi.fn(),
      })
      game.start(1_000)
      const board = game as unknown as ItemTestBoard
      const star = { color: 'mint', tier } as const
      const first = board.spawnStar(star, 65, 550, 1_000)
      const middle = board.spawnStar(star, 210, 550, 1_000)
      const second = board.spawnStar(star, 355, 550, 1_000)
      board.items.mergeCount = 1
      game.toggleMergeItem(1_000)
      game.selectMergeStarAt(65, 550, 1_000)
      game.selectMergeStarAt(355, 550, 1_000)
      const mode = tier === 3 ? 'clear' : 'merge'
      const start = game.getSnapshot(1_000)
      expect(start.mergeAttractions).toMatchObject([
        {
          star,
          from: { x: 355, y: 550 },
          to: { x: 65, y: 550 },
        },
      ])
      expect(start.rings).toEqual([])
      expect(Matter.Composite.allBodies(board.engine.world)).toContain(second)
      expect(start.stars).toHaveLength(2)
      expect(start.stars[0]).toMatchObject({ id: first.id, star, x: 65, y: 550 })
      expect(start.items).toMatchObject({ mergeCount: 1, mergeInFlight: true })
      expect(onScore).not.toHaveBeenCalled()

      game.setPaused(true, 1_000)
      game.step(2_000)
      expect(game.getSnapshot(2_000).mergeAttractions).toEqual(start.mergeAttractions)
      game.setPaused(false, 2_000)
      for (let elapsed = 10; elapsed < MERGE_ATTRACTION_MS; elapsed += 10) {
        game.step(2_000 + elapsed)
        expect(middle.position).toEqual({ x: 210, y: 550 })
        expect(first.position).toEqual({ x: 65, y: 550 })
        expect(onScore).not.toHaveBeenCalled()
      }
      game.step(2_000 + MERGE_ATTRACTION_MS)
      const end = game.getSnapshot(2_000 + MERGE_ATTRACTION_MS)
      expect(Matter.Composite.allBodies(board.engine.world)).not.toContain(second)
      expect(end.stars).toHaveLength(tier === 3 ? 1 : 2)
      expect(end.items.mergeCount).toBe(0)
      expect(end.mergeAttractions).toBeUndefined()
      expect(end.rings).toMatchObject([
        { kind: mode + '-ring', x: first.position.x, y: first.position.y },
      ])
      expect(end.stars).toContainEqual(expect.objectContaining({ id: middle.id, star }))
      expect(onScore).toHaveBeenCalledTimes(1)
      game.destroy()
    },
  )

  it('lets an upgraded bubble merge with a matching neighbour that was already touching it', () => {
    const onScore = vi.fn()
    const game = new BubbleStarEngine({
      onScore,
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
      onSound: vi.fn(),
    })
    game.start(1_000)
    // Seed a board and inventory to exercise real contact rebuilding after an item upgrade.
    const internal = game as unknown as ItemTestBoard
    const first = internal.spawnStar({ color: 'coral', tier: 1 }, 80, 500, 1_000)
    const neighbour = internal.spawnStar({ color: 'coral', tier: 2 }, 140, 500, 1_000)
    const second = internal.spawnStar({ color: 'coral', tier: 1 }, 340, 500, 1_000)
    game.step(1_017)
    expect(
      internal.engine.pairs.list.some(
        (pair: Matter.Pair) =>
          (pair.bodyA === first && pair.bodyB === neighbour) ||
          (pair.bodyB === first && pair.bodyA === neighbour),
      ),
    ).toBe(true)
    internal.items.mergeCount = 1
    game.toggleMergeItem(1_017)
    game.selectMergeStarAt(first.position.x, first.position.y, 1_017)
    game.selectMergeStarAt(second.position.x, second.position.y, 1_017)
    game.step(1_034)
    expect(first.circleRadius).toBe(24)
    expect(onScore).not.toHaveBeenCalled()
    game.step(1_317)
    expect(first.circleRadius).toBe(38)
    expect(onScore).toHaveBeenCalledTimes(1)
    expect(Matter.Composite.allBodies(internal.engine.world)).not.toContain(second)
    game.step(1_334)
    const snapshot = game.getSnapshot(1_334)
    expect(snapshot.stars).toHaveLength(1)
    expect(snapshot.stars[0].star).toEqual({ color: 'coral', tier: 3 })
    expect(onScore).toHaveBeenCalledTimes(2)
    game.destroy()
  })
})
