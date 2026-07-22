export type DifficultyId = 'casual' | 'standard' | 'extreme'

export interface DifficultyConfig {
  id: DifficultyId
  label: '休闲' | '标准' | '极限'
  description: string
  showNext: boolean
  showGuide: boolean
  canSwap: boolean
  canShake: boolean
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyConfig>> = {
  casual: {
    id: 'casual',
    label: '休闲',
    description: '可交换星星、显示瞄准线、支持摇晃重排',
    showNext: true,
    showGuide: true,
    canSwap: true,
    canShake: true,
  },
  standard: {
    id: 'standard',
    label: '标准',
    description: '显示下一颗和瞄准线，不支持交换或摇晃',
    showNext: true,
    showGuide: true,
    canSwap: false,
    canShake: false,
  },
  extreme: {
    id: 'extreme',
    label: '极限',
    description: '隐藏下一颗和瞄准线',
    showNext: false,
    showGuide: false,
    canSwap: false,
    canShake: false,
  },
}

export const DIFFICULTY_CYCLE = ['standard', 'extreme', 'casual'] as const
export const RANKING_TIE_ORDER = ['standard', 'extreme', 'casual'] as const

export const nextDifficulty = (id: DifficultyId): DifficultyId => {
  const index = DIFFICULTY_CYCLE.indexOf(id)
  return DIFFICULTY_CYCLE[(index + 1) % DIFFICULTY_CYCLE.length]
}
