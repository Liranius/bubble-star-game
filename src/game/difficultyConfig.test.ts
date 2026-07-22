import { describe, expect, it } from 'vitest'
import {
  DIFFICULTIES,
  DIFFICULTY_CYCLE,
  RANKING_TIE_ORDER,
  nextDifficulty,
} from './difficultyConfig'

describe('difficultyConfig', () => {
  it('defines the approved capability matrix', () => {
    expect(DIFFICULTIES.casual).toMatchObject({
      label: '休闲', showNext: true, showGuide: true, canSwap: true, canShake: true,
    })
    expect(DIFFICULTIES.standard).toMatchObject({
      label: '标准', showNext: true, showGuide: true, canSwap: false, canShake: false,
    })
    expect(DIFFICULTIES.extreme).toMatchObject({
      label: '极限', showNext: false, showGuide: false, canSwap: false, canShake: false,
    })
  })

  it('cycles standard, extreme, casual, standard', () => {
    expect(DIFFICULTY_CYCLE).toEqual(['standard', 'extreme', 'casual'])
    expect(nextDifficulty('standard')).toBe('extreme')
    expect(nextDifficulty('extreme')).toBe('casual')
    expect(nextDifficulty('casual')).toBe('standard')
  })

  it('uses the approved stable order for tied leaderboard scores', () => {
    expect(RANKING_TIE_ORDER).toEqual(['standard', 'extreme', 'casual'])
  })
})
