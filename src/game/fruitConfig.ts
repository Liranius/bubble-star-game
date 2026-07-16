export type FruitLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export interface FruitDefinition {
  level: FruitLevel
  name: string
  radius: number
  color: string
  accent: string
  score: number
  nextLevel: FruitLevel | null
}

export const FRUITS: readonly FruitDefinition[] = [
  { level: 0, name: '樱桃', radius: 16, color: '#ef476f', accent: '#b51f45', score: 2, nextLevel: 1 },
  { level: 1, name: '草莓', radius: 21, color: '#ff5d73', accent: '#d92f4d', score: 4, nextLevel: 2 },
  { level: 2, name: '葡萄', radius: 27, color: '#8b5cf6', accent: '#6035bd', score: 7, nextLevel: 3 },
  { level: 3, name: '橘子', radius: 34, color: '#ff9f1c', accent: '#e27200', score: 11, nextLevel: 4 },
  { level: 4, name: '柠檬', radius: 41, color: '#ffd23f', accent: '#e4ad00', score: 16, nextLevel: 5 },
  { level: 5, name: '猕猴桃', radius: 49, color: '#9bc53d', accent: '#638b22', score: 22, nextLevel: 6 },
  { level: 6, name: '番茄', radius: 58, color: '#f94144', accent: '#bd2528', score: 29, nextLevel: 7 },
  { level: 7, name: '桃子', radius: 68, color: '#ff8fab', accent: '#e45f82', score: 37, nextLevel: 8 },
  { level: 8, name: '菠萝', radius: 79, color: '#f9c74f', accent: '#d89d19', score: 46, nextLevel: 9 },
  { level: 9, name: '哈密瓜', radius: 91, color: '#90be6d', accent: '#5f9140', score: 56, nextLevel: 10 },
  { level: 10, name: '大西瓜', radius: 105, color: '#43aa5f', accent: '#187a38', score: 0, nextLevel: null },
]

export const SPAWNABLE_LEVELS = [0, 1, 2, 3] as const

export const getFruit = (level: FruitLevel) => FRUITS[level]
export const getNextFruit = (level: FruitLevel) => {
  const next = getFruit(level).nextLevel
  return next === null ? null : getFruit(next)
}
export const randomSpawnLevel = (random = Math.random): FruitLevel =>
  SPAWNABLE_LEVELS[Math.min(SPAWNABLE_LEVELS.length - 1, Math.floor(random() * SPAWNABLE_LEVELS.length))]
