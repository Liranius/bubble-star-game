import type { Ref } from 'react'
import type { StarKind } from '../game/starConfig'
import type { ScoreDisplayMode } from '../ui/bubbleStarUiView'
import { PipePreview } from './PipePreview'
import { SettingsIcon } from './SettingsIcon'
import { MergeItemIcon } from './MergeItemIcon'
import { createGameItemsState, magnetProgress, type GameItemsState } from '../game/gameItems'

export interface GameHUDProps {
  score: number
  displayedScore: number
  scoreMode: ScoreDisplayMode
  nextStar: StarKind
  nextRevealId: number
  showNext: boolean
  onToggleScore: () => void
  onSwap: () => void
  onOpenSettings: () => void
  onOpenUpdate?: () => void
  onOpenShare: (button: HTMLButtonElement) => void
  mergeItemButtonRef?: Ref<HTMLButtonElement>
  items?: GameItemsState
  onToggleMergeItem?: () => void
}

export function GameHUD({
  displayedScore,
  score,
  scoreMode,
  nextStar,
  nextRevealId,
  showNext,
  onToggleScore,
  onSwap,
  onOpenSettings,
  onOpenShare,
  onOpenUpdate,
  mergeItemButtonRef,
  items = createGameItemsState(),
  onToggleMergeItem,
}: GameHUDProps) {
  return (
    <aside className="game-hud" aria-label="游戏信息">
      <button
        className="hud-score"
        type="button"
        aria-label={
          scoreMode === 'high'
            ? `最高分 ${displayedScore}，点击查看本局分数`
            : `本局分数 ${displayedScore}，点击查看最高分`
        }
        onClick={onToggleScore}
      >
        <strong>{displayedScore}</strong>
      </button>
      <PipePreview
        nextStar={nextStar}
        showNext={showNext}
        disabled={items.mergeInFlight}
        revealId={nextRevealId}
        onSwap={onSwap}
      />
      <div className="game-utility-bar">
        <MergeItemButton
          score={score}
          items={items}
          mergeItemButtonRef={mergeItemButtonRef}
          onToggleMergeItem={onToggleMergeItem}
        />
        <div className="update-notice" aria-live="polite">
          {onOpenUpdate && (
            <button type="button" aria-haspopup="dialog" onClick={onOpenUpdate}>
              <span>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18">
                  <path
                    d="M4 9 10 3 16 9M10 4v9M4 17h12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                发现新版本
              </span>
            </button>
          )}
        </div>
        <button
          className="hud-settings-button share-trigger"
          type="button"
          aria-label="分享游戏"
          aria-haspopup="dialog"
          onClick={(event) => onOpenShare(event.currentTarget)}
        >
          <span className="hud-settings-button__face" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24">
              <path
                d="M3 19.5C3.7 12 6.6 8.3 13 7.6V4.3Q13 2.7 14.4 3.7L21.6 10Q22.7 11 21.6 12L14.4 18.2Q13 19.3 13 17.6V14.4C8.8 14.4 6.1 16.2 4.2 19.9Q3 21.5 3 19.5Z"
                fill="white"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>
        <SettingsButton onOpenSettings={onOpenSettings} />
      </div>
    </aside>
  )
}
export function SettingsButton({
  onOpenSettings,
  buttonRef,
}: Pick<GameHUDProps, 'onOpenSettings'> & { buttonRef?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={buttonRef}
      className="hud-settings-button"
      type="button"
      aria-label="设置"
      aria-haspopup="dialog"
      onClick={onOpenSettings}
    >
      <span className="hud-settings-button__face" aria-hidden="true">
        <SettingsIcon size={25} />
      </span>
    </button>
  )
}

export function MergeItemButton({
  items,
  score,
  mergeItemButtonRef,
  onToggleMergeItem,
}: Pick<GameHUDProps, 'mergeItemButtonRef' | 'onToggleMergeItem'> & {
  items: GameItemsState
  score: number
}) {
  const { remaining, fraction } = magnetProgress(score)
  return (
    <button
      ref={mergeItemButtonRef}
      className="hud-merge-button"
      type="button"
      aria-label={`远距合并，剩余 ${items.mergeCount} 个${items.mergeActive ? '，点击取消' : ''}`}
      aria-pressed={items.mergeActive}
      aria-description={`再得 ${remaining} 分获得下一枚磁铁。选择两颗已落地、图案和大小都相同的气泡进行合并`}
      disabled={items.mergeCount === 0 || items.mergeInFlight}
      onClick={onToggleMergeItem}
    >
      <span className="hud-merge-button__face">
        <MergeItemIcon />
      </span>
      <span
        className="magnet-progress"
        aria-hidden="true"
        style={{
          background: `conic-gradient(from 75deg, var(--bubble-star-primary) ${fraction * 100}%, #fff9 0)`,
        }}
      />
      <span className="hud-item-count" aria-hidden="true">
        {items.mergeCount}
      </span>
    </button>
  )
}
