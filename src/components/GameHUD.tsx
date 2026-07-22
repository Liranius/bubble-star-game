import type { CSSProperties } from 'react'
import { DIFFICULTIES, type DifficultyId } from '../game/difficultyConfig'
import {
  getStarColor,
  getStarName,
  type StarKind,
} from '../game/starConfig'
import { SoundIcon } from './SoundIcon'
import type { MotionPermissionStatus } from '../hooks/useDeviceShake'

export interface GameHUDProps {
  score: number
  highScore: number
  nextStar: StarKind
  difficulty: DifficultyId
  motionStatus: MotionPermissionStatus
  muted: boolean
  onToggleMuted: () => void
  onSwap: () => void
  onRequestHome: () => void
}

const TIER_PRESENTATION = {
  1: { label: '小' },
  2: { label: '中' },
  3: { label: '大' },
} as const

export function GameHUD(props: GameHUDProps) {
  const {
    score,
    highScore,
    nextStar,
    difficulty,
    motionStatus,
    muted,
    onToggleMuted,
    onSwap,
    onRequestHome,
  } = props
  const config = DIFFICULTIES[difficulty]
  const nextColor = getStarColor(nextStar.color)
  const presentation = TIER_PRESENTATION[nextStar.tier]
  const name = getStarName(nextStar)
  const previewStyle = {
    '--star-fill': nextColor.fill,
    '--star-accent': nextColor.accent,
  } as CSSProperties

  const renderPreviewBody = () => (
    <>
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
    </>
  )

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
      {!config.showNext ? (
        <div className="next-card next-card--extreme">
          <strong className="next-card__mode-label">极限模式</strong>
        </div>
      ) : config.canSwap ? (
        <button
          className="next-card next-card--swap"
          type="button"
          aria-label={`交换当前星星与下一个：${name}`}
          onClick={onSwap}
        >
          {renderPreviewBody()}
        </button>
      ) : (
        <div className="next-card">{renderPreviewBody()}</div>
      )}
      {config.canShake && (motionStatus === 'denied' || motionStatus === 'unsupported') && (
        <p className="game-hud__motion-note">摇晃功能不可用</p>
      )}
      <div className="hud-actions">
        <button
          className="sound-button hud-action-button"
          type="button"
          aria-label={muted ? '开启声音' : '关闭声音'}
          aria-pressed={muted}
          onClick={onToggleMuted}
        >
          <SoundIcon muted={muted} />
          <span className="sound-button__label">
            {muted ? '声音已关' : '声音已开'}
          </span>
        </button>
        <button
          className="home-button hud-action-button"
          type="button"
          aria-label="返回首页"
          onClick={onRequestHome}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            aria-hidden="true"
            focusable="false"
          >
            <rect width="24" height="24" rx="6" fill="#ffd166" />
            <path
              d="m4 11 8-7 8 7v9h-5v-6H9v6H4v-9Z"
              fill="#fbfcff"
              stroke="#28335f"
              strokeLinejoin="round"
            />
          </svg>
          <span className="sound-button__label">返回首页</span>
        </button>
      </div>
    </aside>
  )
}
