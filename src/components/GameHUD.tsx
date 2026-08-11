import type { StarKind } from '../game/starConfig'
import { PipePreview } from './PipePreview'
import { SettingsIcon } from './SettingsIcon'

export interface GameHUDProps {
  displayedScore: number
  nextStar: StarKind
  nextRevealId: number
  showNext: boolean
  onSwap: () => void
  onOpenSettings: () => void
}

export function GameHUD({
  displayedScore,
  nextStar,
  nextRevealId,
  showNext,
  onSwap,
  onOpenSettings,
}: GameHUDProps) {
  return (
    <aside className="game-hud" aria-label="游戏信息">
      <div className="hud-score" aria-label={`最高分 ${displayedScore}`}>
        <strong>{displayedScore}</strong>
      </div>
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
