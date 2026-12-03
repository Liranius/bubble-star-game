import type { Ref } from 'react'
import type { StarKind } from '../game/starConfig'
import type { ScoreDisplayMode } from '../ui/bubbleStarUiView'
import { PipePreview } from './PipePreview'
import { SettingsIcon } from './SettingsIcon'
import { MergeItemIcon } from './MergeItemIcon'
import { createGameItemsState, type GameItemsState } from '../game/gameItems'

export interface GameHUDProps {
  displayedScore: number
  scoreMode: ScoreDisplayMode
  nextStar: StarKind
  nextRevealId: number
  showNext: boolean
  onToggleScore: () => void
  onSwap: () => void
  onOpenSettings: () => void
  mergeItemButtonRef?: Ref<HTMLButtonElement>
  items?: GameItemsState
  onToggleMergeItem?: () => void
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
        revealId={nextRevealId}
        onSwap={onSwap}
      />
      <div className="game-utility-bar">
        <MergeItemButton
          items={items}
          mergeItemButtonRef={mergeItemButtonRef}
          onToggleMergeItem={onToggleMergeItem}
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
      </div>
    </aside>
  )
}
export function MergeItemButton({
  items,
  mergeItemButtonRef,
  onToggleMergeItem,
}: Pick<GameHUDProps, 'mergeItemButtonRef' | 'onToggleMergeItem'> & { items: GameItemsState }) {
  return (
    <button
      ref={mergeItemButtonRef}
      className="hud-merge-button"
      type="button"
      aria-label={`远距合并，剩余 ${items.mergeCount} 个${items.mergeActive ? '，点击取消' : ''}`}
      aria-pressed={items.mergeActive}
      aria-description="选择两颗已落地、图案和大小都相同的气泡进行合并"
      disabled={items.mergeCount === 0}
      onClick={onToggleMergeItem}
    >
      <span className="hud-merge-button__face">
        <MergeItemIcon />
      </span>
      <span className="hud-item-count" aria-hidden="true">
        {items.mergeCount}
      </span>
    </button>
  )
}
