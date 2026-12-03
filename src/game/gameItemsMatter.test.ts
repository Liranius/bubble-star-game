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
          mode,
          from: { x: 355, y: 550 },
          to: { x: 65, y: 550 },
        },
      ])
      expect(start.rings).toEqual([])
      expect(Matter.Composite.allBodies(board.engine.world)).not.toContain(second)
      expect(start.stars).toHaveLength(tier === 3 ? 1 : 2)
      expect(onScore).toHaveBeenCalledTimes(1)

      game.setPaused(true, 1_000)
      game.step(2_000)
      expect(game.getSnapshot(2_000).mergeAttractions).toEqual(start.mergeAttractions)
      game.setPaused(false, 2_000)
      const control = new BubbleStarEngine({
        onScore: vi.fn(),
        onNextStar: vi.fn(),
        onGameOver: vi.fn(),
        onSound: vi.fn(),
      })
      control.start(2_000)
      const controlBoard = control as unknown as ItemTestBoard
      const undisturbed = controlBoard.spawnStar(star, 210, 550, 2_000)
      for (let elapsed = 10; elapsed <= MERGE_ATTRACTION_MS; elapsed += 10) {
        game.step(2_000 + elapsed)
        control.step(2_000 + elapsed)
        expect(middle.position).toEqual(undisturbed.position)
        expect(middle.velocity).toEqual(undisturbed.velocity)
      }
      const end = game.getSnapshot(2_000 + MERGE_ATTRACTION_MS)
      expect(end.mergeAttractions).toBeUndefined()
      expect(end.rings).toMatchObject([
        { kind: mode + '-ring', x: first.position.x, y: first.position.y },
      ])
      expect(end.stars).toContainEqual(expect.objectContaining({ id: middle.id, star }))
      expect(onScore).toHaveBeenCalledTimes(1)
      control.destroy()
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
    expect(first.circleRadius).toBe(38)
    expect(Matter.Composite.allBodies(internal.engine.world)).not.toContain(second)
    game.step(1_034)
    const snapshot = game.getSnapshot(1_034)
    expect(snapshot.stars).toHaveLength(1)
    expect(snapshot.stars[0].star).toEqual({ color: 'coral', tier: 3 })
    expect(onScore).toHaveBeenCalledTimes(2)
    game.destroy()
  })
})
