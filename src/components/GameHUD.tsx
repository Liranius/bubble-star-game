import type { CSSProperties } from 'react'
import { getStarColor, getStarName, type StarKind } from '../game/starConfig'
import { SettingsIcon } from './SettingsIcon'

export interface GameHUDProps {
  displayedScore: number
  nextStar: StarKind
  showNext: boolean
  onSwap: () => void
  onOpenSettings: () => void
}

const TIER_LABELS = ['', '一阶', '二阶', '三阶'] as const

export function GameHUD({
  displayedScore,
  nextStar,
  showNext,
  onSwap,
  onOpenSettings,
}: GameHUDProps) {
  const nextColor = getStarColor(nextStar.color)
  const name = getStarName(nextStar)
  const tierLabel = TIER_LABELS[nextStar.tier]
  const previewStyle = {
    '--star-fill': nextColor.fill,
    '--star-accent': nextColor.accent,
  } as CSSProperties

  return (
    <aside className="game-hud" aria-label="游戏信息">
      <div className="score-card score-card--single">
        <span>最高分</span>
        <strong>{displayedScore}</strong>
      </div>
      {showNext ? (
        <button
          className="next-card next-card--swap"
          type="button"
          onClick={onSwap}
          aria-label={`交换当前星星与待命星星：${name}`}
        >
          <div
            className="star-preview"
            data-tier={nextStar.tier}
            style={previewStyle}
            role="img"
            aria-label={`${name}（${tierLabel}）`}
          >
            <span className="star-preview__tier" aria-hidden="true">{tierLabel}</span>
          </div>
          <strong className="next-card__label">{name}</strong>
        </button>
      ) : (
        <div className="next-card next-card--hidden">
          <strong>已隐藏</strong>
        </div>
      )}
      <button
        className="settings-button hud-action-button"
        type="button"
        aria-label="设置"
        onClick={onOpenSettings}
      >
        <SettingsIcon />
        <span>设置</span>
      </button>
    </aside>
  )
}
