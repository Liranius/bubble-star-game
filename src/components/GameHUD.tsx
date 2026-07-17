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

const TIER_PRESENTATION = {
  1: { label: '小', mobileSize: 28 },
  2: { label: '中', mobileSize: 36 },
  3: { label: '大', mobileSize: 44 },
} as const

export function GameHUD(props: GameHUDProps) {
  const { score, highScore, nextStar, muted, onToggleMuted } = props
  const nextColor = getStarColor(nextStar.color)
  const nextTier = getStarTier(nextStar.tier)
  const presentation = TIER_PRESENTATION[nextStar.tier]
  const name = getStarName(nextStar)
  const previewStyle = {
    '--star-fill': nextColor.fill,
    '--star-accent': nextColor.accent,
    '--bubble-size': `${nextTier.radius}px`,
    '--mobile-bubble-size': `${presentation.mobileSize}px`,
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
          aria-label={`下一个：${name}（${presentation.label}）`}
        >
          <span className="star-preview__tier" aria-hidden="true">
            {presentation.label}
          </span>
        </div>
        <strong>{name}</strong>
      </div>
      <button
        className="sound-button"
        type="button"
        aria-label={muted ? '开启声音' : '关闭声音'}
        aria-pressed={muted}
        onClick={onToggleMuted}
      >
        <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
        <span className="sound-button__label">
          {muted ? '声音已关' : '声音已开'}
        </span>
      </button>
    </aside>
  )
}
