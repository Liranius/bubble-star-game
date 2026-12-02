import { contains, type MiniGameLayout, type Point } from './layout'

export type MiniGameScreen = 'home' | 'playing' | 'settings' | 'game-over'

export type MiniGameHitAction =
  | { kind: 'none' }
  | { kind: 'start' }
  | { kind: 'board' }
  | { kind: 'swap' }
  | { kind: 'toggle-score' }
  | { kind: 'open-settings' }
  | { kind: 'merge-item' }
  | { kind: 'close-settings' }
  | { kind: 'toggle-sound' }
  | { kind: 'toggle-preview' }
  | { kind: 'restart' }

const NONE: MiniGameHitAction = { kind: 'none' }

export const resolveMiniGameHit = (
  layout: MiniGameLayout,
  screen: MiniGameScreen,
  point: Point,
  mergeItemAvailable = false,
): MiniGameHitAction => {
  if (screen === 'settings') {
    if (contains(layout.closeButton, point)) return { kind: 'close-settings' }
    if (contains(layout.soundToggle, point)) return { kind: 'toggle-sound' }
    if (contains(layout.previewToggle, point)) return { kind: 'toggle-preview' }
    return NONE
  }

  if (screen === 'game-over') {
    return contains(layout.restartButton, point) ? { kind: 'restart' } : NONE
  }

  if (screen === 'home') {
    if (contains(layout.homeSettingsButton, point)) return { kind: 'open-settings' }
    return contains(layout.startButton, point) ? { kind: 'start' } : NONE
  }

  if (contains(layout.settingsButton, point)) return { kind: 'open-settings' }
  if (mergeItemAvailable && contains(layout.mergeItemButton, point)) return { kind: 'merge-item' }
  if (contains(layout.swapButton, point)) return { kind: 'swap' }
  if (contains(layout.score, point)) return { kind: 'toggle-score' }
  if (contains(layout.board, point)) return { kind: 'board' }
  return NONE
}
