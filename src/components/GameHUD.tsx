import type { CSSProperties } from 'react'
import {
  getStarColor,
  getStarName,
  getStarTier,
  type StarKind,
} from '../game/starConfig'

export interface GameHUDProps {
  score: number
  highScore: number
  nextStar: StarKind
  muted: boolean
  onToggleMuted: () => void
}

export function GameHUD({ score, highScore, nextStar, muted, onToggleMuted }: GameHUDProps) {
  const nextColor = getStarColor(nextStar.color)
  const nextTier = getStarTier(nextStar.tier)
  const previewStyle = {
    '--star-fill': nextColor.fill,
    '--star-accent': nextColor.accent,
    '--bubble-size': `${Math.min(46, nextTier.radius)}px`,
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
        <div
          className="star-preview"
          data-tier={nextStar.tier}
          style={previewStyle}
          role="img"
          aria-label={`下一个：${getStarName(nextStar)}`}
        />
        <strong>{getStarName(nextStar)}</strong>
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
