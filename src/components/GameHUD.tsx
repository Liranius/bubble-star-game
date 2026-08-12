import type { StarKind } from '../game/starConfig'
import type { ScoreDisplayMode } from '../ui/bubbleStarUiView'
import { PipePreview } from './PipePreview'
import { SettingsIcon } from './SettingsIcon'

export interface GameHUDProps {
  displayedScore: number
  scoreMode: ScoreDisplayMode
  nextStar: StarKind
  nextRevealId: number
  showNext: boolean
  onToggleScore: () => void
  onSwap: () => void
  onOpenSettings: () => void
}

export function GameHUD({
  displayedScore,
  scoreMode,
  nextStar,
  nextRevealId,
  showNext,
  onToggleScore,
  onSwap,
  onOpenSettings,
}: GameHUDProps) {
  return (
    <aside className="game-hud" aria-label="游戏信息">
      <button
        className="hud-score"
        type="button"
        aria-label={scoreMode === 'high'
          ? `最高分 ${displayedScore}，点击查看本局分数`
          : `本局分数 ${displayedScore}，点击查看最高分`}
        onClick={onToggleScore}
      >
        <strong>{displayedScore}</strong>
      </button>
      <PipePreview
        nextStar={nextStar}
        showNext={showNext}
        revealId={nextRevealId}
        onSwap={onSwap}
      />
      <button
        className="hud-settings-button"
        type="button"
        aria-label="设置"
        onClick={onOpenSettings}
      >
        <span className="hud-settings-button__face" aria-hidden="true">
          <SettingsIcon size={25} />
        </span>
      </button>
    </aside>
  )
}
