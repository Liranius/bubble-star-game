import { describe, expect, it } from 'vitest'
import { FRUITS, SPAWNABLE_LEVELS, getNextFruit, randomSpawnLevel } from './fruitConfig'

describe('fruitConfig', () => {
  it('forms a continuous upgrade chain ending at watermelon', () => {
    expect(FRUITS).toHaveLength(11)
    FRUITS.slice(0, -1).forEach((fruit, index) => {
      expect(fruit.level).toBe(index)
      expect(fruit.nextLevel).toBe(index + 1)
      expect(fruit.score).toBeGreaterThan(0)
    })
    expect(FRUITS.at(-1)).toMatchObject({ name: '大西瓜', nextLevel: null })
  })

  it('only spawns one of the four smallest fruits', () => {
    expect(SPAWNABLE_LEVELS).toEqual([0, 1, 2, 3])
    expect(randomSpawnLevel(() => 0)).toBe(0)
    expect(randomSpawnLevel(() => 0.9999)).toBe(3)
  })

  it('returns no successor for the watermelon', () => {
    expect(getNextFruit(10)).toBeNull()
  })
})
