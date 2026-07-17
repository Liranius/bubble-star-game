export type StarColor = 'coral' | 'gold' | 'mint' | 'sky' | 'grape'
export type StarTier = 1 | 2 | 3

export interface StarKind {
  color: StarColor
  tier: StarTier
}

export interface StarColorConfig {
  id: StarColor
  name: string
  fill: string
  accent: string
  highlight: string
}

export interface StarTierConfig {
  tier: StarTier
  radius: number
  weight: number
  score: number
}

export const STAR_COLORS: readonly StarColorConfig[] = [
  { id: 'coral', name: '珊瑚红', fill: '#ff6b7a', accent: '#c73b50', highlight: '#ffd1d7' },
  { id: 'gold', name: '金黄', fill: '#ffd166', accent: '#c88b16', highlight: '#fff1b8' },
  { id: 'mint', name: '薄荷绿', fill: '#65d6a4', accent: '#238a62', highlight: '#c8f7e4' },
  { id: 'sky', name: '湖蓝', fill: '#57b8ff', accent: '#2476b8', highlight: '#ccecff' },
  { id: 'grape', name: '葡萄紫', fill: '#a779e9', accent: '#6841a7', highlight: '#e4d4ff' },
]

export const STAR_TIERS: readonly StarTierConfig[] = [
  { tier: 1, radius: 24, weight: 0.6, score: 10 },
  { tier: 2, radius: 38, weight: 0.3, score: 30 },
  { tier: 3, radius: 54, weight: 0.1, score: 80 },
]

export const getStarColor = (color: StarColor) => STAR_COLORS.find(item => item.id === color)!

export const getStarTier = (tier: StarTier) => STAR_TIERS[tier - 1]

export const getStarName = (star: StarKind) =>
  `${getStarColor(star.color).name} · ${['', '一阶', '二阶', '三阶'][star.tier]}`

export const randomStarKind = (
  colorRandom = Math.random,
  tierRandom = Math.random,
): StarKind => {
  const colorIndex = Math.min(4, Math.floor(colorRandom() * 5))
  const value = tierRandom()
  return { color: STAR_COLORS[colorIndex].id, tier: value < 0.6 ? 1 : value < 0.9 ? 2 : 3 }
}
