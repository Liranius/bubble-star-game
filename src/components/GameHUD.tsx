import type { CSSProperties } from 'react'
import { getFruit, type FruitLevel } from '../game/fruitConfig'

export interface GameHUDProps {
  score: number
  highScore: number
  nextLevel: FruitLevel
  muted: boolean
  onToggleMuted: () => void
}

export function GameHUD({ score, highScore, nextLevel, muted, onToggleMuted }: GameHUDProps) {
  const nextFruit = getFruit(nextLevel)
  const previewStyle = {
    '--fruit-color': nextFruit.color,
    '--fruit-accent': nextFruit.accent,
  } as CSSProperties

  return (
    <aside className="game-hud" aria-label="游戏信息">
      <div className="score-card">
        <span>当前分数</span>
        <strong>{score}</strong>
      </div>
      <div className="score-card score-card--record">
        <span>最高纪录</span>
        <strong>{highScore}</strong>
      </div>
      <div className="next-card">
        <span>下一个</span>
        <div className="fruit-preview" style={previewStyle} aria-hidden="true" />
        <strong>{nextFruit.name}</strong>
      </div>
      <button
        className="sound-button"
        type="button"
        aria-label={muted ? '开启声音' : '关闭声音'}
        aria-pressed={muted}
        onClick={onToggleMuted}
      >
        <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
        {muted ? '声音已关' : '声音已开'}
      </button>
    </aside>
  )
}
